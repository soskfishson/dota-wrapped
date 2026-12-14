import { dialog, Cancelled } from "./dialog";
import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { open, link, unlink, readdir, lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import {
  identity,
  parseSeason,
  maxBytes,
  type Season,
} from "../../packages/core/schema";
import { merge } from "../../packages/core/report";
import { replay, replaySeason } from "../../packages/sources/replay";
class Diagnostic extends Error {}
const context = z.object({
  gameMode: z.int().nonnegative().nullish(),
  lobbyType: z.int().nonnegative().nullish(),
});
const row = z.object({
  context_json: z.string().nullable(),
  match_id: z.string(),
  hero_id: z.int().positive().nullable(),
  start_time: z.iso.datetime({ offset: true }),
  duration_seconds: z.int().nonnegative().nullable(),
  team: z.enum(["radiant", "dire"]).nullable(),
  won: z.union([z.literal(1), z.literal(0), z.null()]),
  kills: z.int().nullable(),
  deaths: z.int().nullable(),
  assists: z.int().nullable(),
  provider: z
    .enum(["opendota", "stratz", "dotabuff", "dotabuff-html"])
    .nullable()
    .transform((v) => (v === "dotabuff-html" ? "dotabuff" : v)),
  parser_version: z.string().min(1).max(100),
});
export function belowminus(path: string, accountId: string) {
  const db = new Database(path, { readonly: true });
  try {
    db.exec(
      "PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1000; BEGIN",
    );
    for (const name of ["players", "player_matches"]) {
      if (
        !db
          .query(
            "SELECT name FROM sqlite_master WHERE type='table' AND name=? AND sql NOT LIKE 'CREATE VIRTUAL%'",
          )
          .get(name)
      )
        throw new Diagnostic("Unsupported Belowminus schema.");
    }
    if (
      !db
        .query("SELECT 1 FROM players WHERE dota_account_id=? LIMIT 1")
        .get(Number(accountId))
    )
      throw new Diagnostic("Account not found.");
    const withContext = db
      .query(
        "SELECT name FROM pragma_table_info('player_matches') WHERE name='context_json'",
      )
      .get();
    const records = db
      .query(
        `SELECT CAST(m.match_id AS TEXT) match_id,m.hero_id,m.start_time,m.duration_seconds,lower(m.team) team,${withContext ? "m.context_json" : "NULL"} context_json,m.won,m.kills,m.deaths,m.assists,m.provider,m.parser_version
 FROM players p JOIN player_matches m ON m.player_id=p.id
 WHERE p.dota_account_id=? ORDER BY m.start_time,m.match_id LIMIT 50001`,
      )
      .all(Number(accountId));
    db.exec("COMMIT");
    if (records.length > 50000)
      throw new Diagnostic("Over 50000 observations. Narrow the export.");
    const sources = new Map();
    const observations = records.map((record) => {
      const parsed = row.safeParse(record);
      if (!parsed.success)
        throw new Diagnostic("Incompatible Belowminus columns or timestamps.");
      const r = parsed.data,
        key = JSON.stringify([r.provider, r.parser_version]);
      if (!sources.has(key))
        sources.set(key, {
          id: "db" + sources.size,
          kind: "belowminus",
          scope: "saved",
          identity: "matched",
          parser: r.parser_version,
          upstream: r.provider,
          skipped: 0,
        });
      const info = context.safeParse(
        r.context_json ? JSON.parse(r.context_json) : {},
      );
      return {
        source: sources.get(key).id,
        matchId: r.match_id,
        heroId: r.hero_id,
        start: new Date(r.start_time).toISOString(),
        end: null,
        duration: r.duration_seconds,
        team: r.team,
        won: r.won === null ? null : !!r.won,
        kills: r.kills,
        deaths: r.deaths,
        assists: r.assists,
        mode: info.data?.gameMode ?? null,
        lobby: info.data?.lobbyType ?? null,
      };
    });
    return parseSeason({
      format: "dota-wrapped",
      version: 1,
      accountId,
      createdAt: new Date().toISOString(),
      sources: [...sources.values()],
      observations,
    });
  } catch (e) {
    if (e instanceof Diagnostic) throw e;
    throw new Diagnostic(
      e instanceof Error && /locked|busy/i.test(e.message)
        ? "Database busy. Retry with a consistent backup."
        : "Cannot read Belowminus schema.",
    );
  } finally {
    db.close();
  }
}
export async function collect(paths: string[], accountId: string) {
  const rows = [],
    seen = new Set<string>();
  let skipped = 0;
  for (const root of paths) {
    const dir = await realpath(root);
    if (seen.has(dir)) continue;
    seen.add(dir);
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!/\.dem$/i.test(entry.name)) continue;
      if (rows.length + skipped >= 50000)
        throw new Diagnostic("Too many files.");
      const path = join(dir, entry.name);
      try {
        const before = await lstat(path);
        if (!before.isFile()) throw Error();
        const f = await open(path, "r");
        try {
          const matched = await replay(
            async (offset, length) => {
              const bytes = new Uint8Array(length);
              const { bytesRead } = await f.read(bytes, 0, length, offset);
              return bytes.subarray(0, bytesRead);
            },
            before.size,
            accountId,
          );
          const after = await f.stat();
          if (
            before.ino !== after.ino ||
            before.size !== after.size ||
            before.mtimeMs !== after.mtimeMs
          )
            throw Error();
          rows.push(matched);
        } finally {
          await f.close();
        }
      } catch {
        skipped++;
      }
    }
  }
  return replaySeason(accountId, rows, skipped);
}
export async function writeNew(path: string, season: Season) {
  const text = JSON.stringify(season);
  if (Buffer.byteLength(text) > maxBytes)
    throw new Diagnostic("Output exceeds 20 MiB.");
  const tmp = path + "." + randomUUID() + ".tmp";
  const handle = await open(tmp, "wx", 0o600);
  try {
    try {
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(tmp, path);
  } finally {
    await unlink(tmp);
  }
}
async function run() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd) {
    const account = dialog("account");
    if (!identity(account)) throw new Diagnostic("Проверь ID игрока.");
    const dem = dialog("source") === "DEM";
    args.push(
      "--account",
      account,
      dem ? "--replays" : "--belowminus",
      dialog(dem ? "directory" : "database"),
    );
  }
  const { values } = parseArgs({
    args,
    options: {
      account: { type: "string" },
      replays: { type: "string", multiple: true },
      belowminus: { type: "string" },
      out: { type: "string" },
    },
  });
  const id = identity(values.account ?? "")?.accountId;
  if (
    !id ||
    id === "4294967295" ||
    (cmd && !["inspect", "export"].includes(cmd)) ||
    (!values.replays && !values.belowminus) ||
    (cmd === "export" && !values.out) ||
    (cmd === "inspect" && values.out)
  )
    throw new Diagnostic(
      "inspect|export --account ID [--replays DIR] [--belowminus FILE] [--out NEW.dwr.json]",
    );
  const files = [];
  if (values.belowminus) files.push(belowminus(values.belowminus, id));
  if (values.replays) files.push(await collect(values.replays, id));
  const season = parseSeason({
    ...files[0],
    sources: files.flatMap((f) => f.sources),
    observations: files.flatMap((f) => f.observations),
  });
  const data = merge([season]);
  const dates = data.dated.map((r) => r.start!.slice(0, 10)).sort();
  const skipped = data.sources.reduce((n, s) => n + s.skipped, 0);
  console.log({
    dated: dates.length,
    first: dates[0],
    last: dates.at(-1),
    endOnly: data.highlights.length,
    duplicates: data.duplicates,
    conflicts: data.conflicts.length,
    skipped,
  });
  if (!cmd) {
    if (!season.observations.length) {
      dialog("info", "Не найдено матчей этого игрока. Пропущено — " + skipped);
      return 3;
    }
    const summary =
      "Матчей с датой — " +
      dates.length +
      " · " +
      (dates[0] ?? "") +
      " — " +
      (dates.at(-1) ?? "") +
      "\nТолько с датой окончания — " +
      data.highlights.length +
      " · пропущено — " +
      skipped +
      "\nФайл содержит ID игрока. Храни его локально.\n\n";
    dialog("preview", summary + JSON.stringify(season));
    await writeNew(dialog("save"), season);
    dialog(
      "info",
      "Файл сохранён. Открой Dota Wrapped и выбери «Загрузить файл».",
    );
  }
  if (!season.observations.length) return 3;
  if (values.out) await writeNew(values.out, season);
  return skipped || data.conflicts.length ? 2 : 0;
}
if (import.meta.main)
  run()
    .then((status) => (process.exitCode = status))
    .catch((e) => {
      if (e instanceof Cancelled) return;
      const message =
        e instanceof Diagnostic
          ? e.message
          : "Проверь аргументы, доступ к файлам и выбери новое имя для сохранения.";
      if (process.argv.length === 2) {
        try {
          dialog("info", message);
        } catch {
          console.error(message);
        }
      } else console.error(message);
      process.exitCode = e instanceof Diagnostic ? 4 : 1;
    });

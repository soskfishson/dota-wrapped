import { Cooldown, retryTime } from "./limits";
export { Cooldown } from "./limits";
import type { Lineup } from "../core/squad";
import { z } from "zod";
import { parseSeason, type Season } from "../core/schema";
const number = z.int().nonnegative().nullish();
const page = z
  .array(
    z.object({
      match_id: z.int().positive(),
      lane: number,
      heroes: z.unknown().optional(),
      player_slot: number,
      radiant_win: z.boolean().nullish(),
      hero_id: number,
      start_time: number,
      duration: number,
      kills: number,
      deaths: number,
      assists: number,
      game_mode: number,
      lobby_type: number,
    }),
  )
  .max(100);
const slots = [0, 1, 2, 3, 4, 128, 129, 130, 131, 132];
const roster = z.record(
  z.string(),
  z.object({ hero_id: z.int().positive(), account_id: number }),
);
function lineup(
  row: z.infer<typeof page>[number],
  owner: string,
): Lineup | undefined {
  const parsed = roster.safeParse(row.heroes);
  const slot = row.player_slot;
  if (!parsed.success || slot == null || !slots.includes(slot)) return;
  const people = parsed.data;
  if (
    Object.keys(people).length !== 10 ||
    slots.some((k) => !people[k]) ||
    new Set(slots.map((k) => people[k].hero_id)).size !== 10 ||
    people[slot].account_id !== Number(owner) ||
    people[slot].hero_id !== row.hero_id
  )
    return;
  const allies = [],
    enemies = [];
  for (const k of slots) {
    if (k === slot) continue;
    const { account_id: id, hero_id: hero } = people[k];
    if (slot < 128 !== k < 128) enemies.push(hero);
    else
      allies.push({
        hero,
        id:
          id &&
          id < 4294967295 &&
          slots.filter((s) => people[s].account_id === id).length === 1
            ? id
            : undefined,
      });
  }
  return { allies, enemies };
}
export async function peerNames(id: string, signal: AbortSignal) {
  const names = new Map<number, string>();
  try {
    const res = await fetch(
      "https://api.opendota.com/api/players/" + id + "/peers?significant=0",
      {
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      },
    );
    checkLimit(res);
    if (res.ok) {
      const entries = z
        .array(z.unknown())
        .max(10000)
        .parse(await res.json());
      for (const entry of entries) {
        const p = z
          .object({
            account_id: z.int().positive(),
            personaname: z.string().trim().min(1).max(100),
          })
          .safeParse(entry);
        if (p.success) names.set(p.data.account_id, p.data.personaname);
      }
    }
  } catch (e) {
    if (e instanceof Cooldown) throw e;
    /* Missing names do not invalidate observed games. */
  }
  return names;
}
export function normalize(
  data: unknown,
  accountId: string,
  matches?: Map<string, Lineup>,
) {
  const parsed = page.safeParse(data);
  if (!parsed.success) throw Error("Неожиданный формат ответа OpenDota.");
  return parseSeason(
    {
      format: "dota-wrapped",
      version: 2,
      accountId,
      createdAt: new Date().toISOString(),
      sources: [
        {
          id: "od",
          kind: "opendota",
          upstream: null,
          parser: "od-1",
          scope: "visible-pages",
          identity: "matched",
          skipped: 0,
        },
      ],
      observations: parsed.data.map((r) => {
        const slot = r.player_slot;
        if (matches) {
          const team = lineup(r, accountId);
          if (team && !matches.has(String(r.match_id)))
            matches.set(String(r.match_id), team);
        }
        const team =
          slot == null
            ? null
            : slot <= 4
              ? "radiant"
              : slot >= 128 && slot <= 132
                ? "dire"
                : null;
        return {
          source: "od",
          lane:
            r.lane === 1
              ? "bottom"
              : r.lane === 2
                ? "mid"
                : r.lane === 3
                  ? "top"
                  : null,
          laneResult: null,
          position: null,
          role: null,
          counted: null,
          matchId: String(r.match_id),
          team,
          won:
            team && r.radiant_win != null
              ? r.radiant_win === (team === "radiant")
              : null,
          heroId: r.hero_id || null,
          start: r.start_time
            ? new Date(r.start_time * 1000).toISOString()
            : null,
          end: null,
          duration: r.duration ?? null,
          kills: r.kills ?? null,
          deaths: r.deaths ?? null,
          assists: r.assists ?? null,
          mode: r.game_mode ?? null,
          lobby: r.lobby_type ?? null,
        };
      }),
    },
    accountId,
  );
}
export class BudgetReached extends Error {}
function checkLimit(response: Response) {
  const retry = response.headers.get("Retry-After");
  if (response.status === 429 || (response.status === 503 && retry))
    throw new Cooldown(retryTime(retry));
}
class Transient extends Error {}
async function request(
  accountId: string,
  offset: number,
  signal: AbortSignal,
  matches?: Map<string, Lineup>,
) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      return await pageRequest(accountId, offset, signal, matches);
    } catch (e) {
      if (!(e instanceof Transient) || attempt >= 2 || signal.aborted) throw e;
      await new Promise((resolve) =>
        setTimeout(resolve, 300 * 2 ** attempt + Math.random() * 180),
      );
    }
  }
}
async function pageRequest(
  accountId: string,
  offset: number,
  signal: AbortSignal,
  matches?: Map<string, Lineup>,
) {
  const url = new URL(
    "https://api.opendota.com/api/players/" + accountId + "/matches",
  );
  url.search = "limit=100&offset=" + offset + "&significant=0";
  for (const field of [
    "hero_id",
    "heroes",
    "lane",
    "start_time",
    "duration",
    "kills",
    "deaths",
    "assists",
    "game_mode",
    "lobby_type",
  ])
    url.searchParams.append("project", field);
  const response = await fetch(url, {
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  }).catch(() => {
    throw new Transient(
      "Нет доступа к OpenDota. Проверь сеть или ограничения браузера.",
    );
  });
  checkLimit(response);
  if (response.status >= 500)
    throw new Transient("Сервис OpenDota недоступен · HTTP " + response.status);
  if (
    !response.ok ||
    !response.body ||
    response.headers.get("content-type")?.includes("html")
  )
    throw Error("Ошибка доступа OpenDota · HTTP " + response.status);
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let bytes = 0,
    body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 2097152) {
      await reader.cancel();
      throw Error("Страница больше 2 МиБ.");
    }
    body += decoder.decode(value, { stream: true });
  }
  try {
    return normalize(JSON.parse(body + decoder.decode()), accountId, matches);
  } catch {
    throw Error("Некорректная страница OpenDota.");
  }
}
function fingerprint(rows: Season["observations"]) {
  return rows
    .map((r) => r.matchId)
    .sort()
    .join(",");
}
export function cursor() {
  return {
    fingerprints: new Set<string>(),
    snapshot: undefined as Season | undefined,
    first: "",
    matches: new Map<string, Lineup>(),
  };
}
export async function* scan(
  id: string,
  signal: AbortSignal,
  read = request,
  state = cursor(),
  maxRows = 50000,
) {
  if (state.snapshot && state.snapshot.accountId !== id)
    throw Error("Другой аккаунт.");
  for (let i = 0; i < 30; i++) {
    signal.throwIfAborted();
    const part = await read(
      id,
      state.snapshot?.observations.length ?? 0,
      signal,
      state.matches,
    );
    signal.throwIfAborted();
    const rows = part.observations;
    if (!rows.length) {
      if (
        state.fingerprints.size >= 10 &&
        fingerprint((await read(id, 0, signal)).observations) !== state.first
      )
        throw Error(
          "Список изменился за время поиска. Возможно, часть матчей пропущена.",
        );
      return;
    }
    const key = fingerprint(rows);
    if (state.fingerprints.has(key)) throw Error("Повтор страницы OpenDota.");
    if (!state.first) state.first = key;
    if ((state.snapshot?.observations.length ?? 0) + rows.length > maxRows)
      throw Error("Достигнут предел записей отчёта.");
    state.fingerprints.add(key);
    state.snapshot = state.snapshot
      ? {
          ...state.snapshot,
          observations: [...state.snapshot.observations, ...rows],
        }
      : part;
    yield state.snapshot;
  }
  throw new BudgetReached("Загружено 30 страниц. Можно продолжить поиск.");
}

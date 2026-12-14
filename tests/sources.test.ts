import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtemp, readFile, rm, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compress } from "snappyjs";
import { table } from "../packages/sources/tables";
import { replay } from "../packages/sources/replay";
import { belowminus, collect, writeNew } from "../apps/exporter";
import { merge, report } from "../packages/core/report";
import { parseSeason } from "../packages/core/schema";
import { example } from "../fixtures/rich";
import { cursor, normalize, scan } from "../packages/sources/opendota";
const account = "123456789";
const header = [
  "MatchID",
  "StartTime",
  "Duration",
  "Hero",
  "MatchOutcome",
  "PlayerSlot",
  "GameMode",
  ...Array.from({ length: 26 }, (_, i) => "Slot" + i),
  "Kills",
  "Deaths",
  "Assists",
];
const data = Array.from({ length: 860 }, (_, i) => [
  String(i + 1),
  (i < 370 ? "2025" : "2026") + "-02-01 20:10:00 GMT",
  "1:00:15",
  ["-127", "-118", "-106", "Ringmaster", "Unknown"][i % 5],
  i === 0 ? "65" : i % 2 ? "3" : "2",
  i % 2 ? "-124" : "0",
  "23",
  ...Array(26).fill(""),
  "0",
  "",
  String(i),
]);
test("Steam 36 columns preserve empty cells, signed codes and outcomes", () => {
  const tsv = [header, ...data].map((r) => r.join("\t")).join("\r\n");
  const html =
    "<table>" +
    [header, ...data]
      .map(
        (row) =>
          "<tr>" + row.map((s) => "<td>" + s + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</table>";
  const file = table(html, account);
  expect(file.observations).toEqual(table(tsv, account).observations);
  expect(file.observations.map((r) => r.matchId)).toEqual(
    data.map((r) => r[0]),
  );
  expect(file.observations.slice(0, 5).map((r) => r.heroId)).toEqual([
    129,
    138,
    150,
    131,
    null,
  ]);
  expect(file.observations[0]).toMatchObject({
    rawOutcome: 65,
    counted: false,
    won: null,
    deaths: null,
    kills: 0,
    duration: 3615,
  });
  expect(file.observations[1]).toMatchObject({
    team: "dire",
    won: true,
    assists: 1,
  });
  expect(
    report(merge([file, file]), 2025, "UTC", new Date("2027-01-01")),
  ).toMatchObject({ n: 370, wins: 369, kda: 0 });
  for (const bad of [
    html + html,
    tsv.replace("Hero", "Kills"),
    tsv.replace("1:00:15", "0:80:01"),
    tsv.replace("GMT", "UTC"),
    tsv + "\n5",
  ])
    expect(() => table(bad, account)).toThrow();
  expect(() => table(tsv)).toThrow();
});
test("saved Dotabuff page needs matching metadata and exact timestamps", () => {
  const html =
    '<link rel="canonical" href="https://www.dotabuff.com/players/123456789/matches"><table><tr><td><a href="/matches/50">match</a><a href="/heroes/ringmaster"></a><time datetime="2026-03-04T13:00:00+03:00"></time></td><td><a class="lost" href="/matches/50">Lost Match</a><div>2026-03-04</div></td><td>23:32</td><td>3 / 0 / 8</td></tr></table>';
  expect(table(html).observations[0]).toMatchObject({
    heroId: 131,
    won: false,
    start: "2026-03-04T10:00:00.000Z",
    duration: 1412,
    deaths: 0,
  });
  expect(() => table(html, "9")).toThrow();
  expect(() => table(html.replace("13:00:00", "13:00"))).toThrow();
  expect(() => table(html.replace("<tr>", "<tr hidden>"))).toThrow();
});
function vint(n: bigint | number): number[] {
  let v = BigInt(n);
  const bytes = [];
  while (v > 127n) {
    bytes.push(Number(v & 127n) | 128);
    v >>= 7n;
  }
  return [...bytes, Number(v)];
}
function bytes(tag: number, b: number[]) {
  return [tag * 8 + 2, ...vint(b.length), ...b];
}
function dem(compressed = true) {
  const p = [
    ...bytes(1, [...Buffer.from("npc_dota_hero_axe")]),
    32,
    ...vint(76561198083722517n),
    40,
    3,
  ];
  const game = [
    8,
    ...vint(18446744073709551614n),
    16,
    23,
    24,
    3,
    ...bytes(4, p),
    88,
    ...vint(1780000000),
  ];
  const info = new Uint8Array(bytes(4, bytes(4, game)));
  const raw = compressed ? compress(info) : info;
  return Buffer.from([
    ...Buffer.from("PBDEMS2\0"),
    12,
    0,
    0,
    0,
    compressed ? 66 : 2,
    0,
    ...vint(raw.length),
    ...raw,
  ]);
}
test("replays preserve exact IDs and separate end time, reject bad pointers, bombs and spectators", async () => {
  function read(b: Buffer, id = account) {
    return replay(async (a, n) => b.subarray(a, a + n), b.length, id);
  }
  for (const compressed of [true, false])
    expect(await read(dem(compressed))).toMatchObject({
      matchId: "18446744073709551614",
      heroId: 2,
      team: "dire",
      won: true,
      start: null,
      duration: null,
      kills: null,
    });
  const broken = dem();
  broken[8] = 255;
  await expect(read(broken)).rejects.toThrow();
  await expect(read(dem(), "8")).rejects.toThrow();
  const bomb = Buffer.concat([
    dem().subarray(0, 14),
    Buffer.from([4, ...vint(3000000)]),
  ]);
  await expect(read(bomb)).rejects.toThrow();
});
test("SQLite and directory exporter excludes other players and never overwrites", async () => {
  const dir = await mkdtemp(join(tmpdir(), "история dota "));
  try {
    const path = join(dir, "a.db"),
      out = join(dir, "data.json");
    const db = new Database(path);
    db.exec(`CREATE TABLE players(id INTEGER,dota_account_id INTEGER);INSERT INTO players VALUES(1,123456789),(2,5);
 CREATE TABLE player_matches (player_id,match_id,hero_id,start_time,duration_seconds,team,won,kills,deaths,assists,provider,parser_version,notes,context_json);
 INSERT INTO player_matches VALUES(1,500,2,'2026-01-02T03:04:05+03:00',60,'DIRE',0,0,5,7,'opendota','v1','secret','{"gameMode":23,"lobbyType":0,"notes":"secret"}'),(2,501,2,'2026-01-02T03:04:05+03:00',60,'dire',0,0,5,7,'opendota','v1','secret','{"gameMode":23,"lobbyType":0,"notes":"secret"}')`);
    db.close();
    const file = belowminus(path, account);
    expect(file.observations).toHaveLength(1);
    expect(file.observations[0]).toMatchObject({
      matchId: "500",
      won: false,
      team: "dire",
      mode: 23,
      lobby: 0,
      start: "2026-01-02T00:04:05.000Z",
    });
    expect(() => belowminus(path, "4")).toThrow("Account not found");
    await writeNew(out, file);
    const content = await readFile(out, "utf8");
    expect(content).not.toContain("secret");
    await expect(writeNew(out, file)).rejects.toThrow();
    expect(await readFile(out, "utf8")).toBe(content);
    await writeFile(join(dir, "renamed.dem"), dem());
    await symlink(path, join(dir, "skip.dem"));
    const replays = await collect([dir, dir], account);
    expect(replays.observations).toHaveLength(1);
    expect(replays.sources[0].skipped).toBe(1);
  } finally {
    await rm(dir, { recursive: true });
  }
});
test("lane and match rankings are independent, filter removes team claims and sparse pairs", () => {
  const season = parseSeason(example("UTC"));
  const input = merge([season]);
  const now = new Date("2026-12-14");
  const all = report(input, 2026, "UTC", now);
  expect(all.posters).toHaveLength(6);
  expect(
    all.scenes
      .find((s) => s.kind === "nightmare")
      ?.choices?.map((s) => s.opponent),
  ).toEqual(["Juggernaut + Witch Doctor", "Kunkka + Luna"]);
  expect(
    all.scenes
      .find((s) => s.kind === "pairs")
      ?.choices?.map((o) => [o.label, o.laneScore, o.matchScore]),
  ).toEqual([
    ["Juggernaut + Witch Doctor", "0/24", "24/24"],
    ["Kunkka + Luna", "20/24", "0/24"],
  ]);
  const turbo = report(input, 2026, "UTC", now, "turbo");
  expect(turbo.n).toBe(24);
  expect(
    turbo.scenes.some(
      (s) =>
        s.title === "Частый союзник" ||
        s.kind === "nightmare" ||
        s.kind === "pairs",
    ),
  ).toBe(false);
  const small = report(
    merge([{ ...season, observations: season.observations.slice(0, 8) }]),
    2026,
    "UTC",
    now,
  );
  expect(
    small.scenes.some((s) => s.kind === "nightmare" || s.kind === "pairs"),
  ).toBe(false);
});
test("continuation resumes at the raw offset and detects drift", async () => {
  const state = cursor(),
    signal = new AbortController().signal;
  let drift = false;
  const request = async (id: string, offset: number) =>
    normalize(
      offset >= 31 ? [] : [{ match_id: offset + 1 + (drift ? 100 : 0) }],
      id,
    );
  const run = async () => {
    for await (const s of scan(account, signal, request, state)) {
      expect(s.observations.length).toBe(state.fingerprints.size);
    }
  };
  await expect(run()).rejects.toThrow("30");
  expect(state.snapshot?.observations).toHaveLength(30);
  drift = true;
  await expect(run()).rejects.toThrow("изменился");
  expect(state.snapshot?.observations).toHaveLength(31);
});

test("sparse pairs compare individuals with shared rank and independent denominators", () => {
  const season = parseSeason(example("UTC"));
  season.observations.forEach((r, i) => {
    if (r.mode !== 22) return;
    r.opponents = (i % 2 ? "8" : "23") + "," + (50 + i);
    r.laneResult = i % 6 < 2 ? "draw" : null;
    r.won = i % 6 < 2 ? null : i % 2 === 0;
  });
  const out = report(merge([season]), 2026, "UTC", new Date("2026-12-14"));
  const scene = out.scenes.find((s) => s.kind === "nightmare");
  expect(scene?.choices?.map((o) => o.opponent)).toEqual([
    "Juggernaut",
    "Kunkka",
    "Juggernaut",
  ]);
  expect(scene?.choices?.[0].detail).toContain("12 Н");
  expect(scene?.choices?.[0].detail).toContain("делят место: 2");
  expect(out.scenes.find((s) => s.kind === "pairs")?.value).toBe("Соперники");
});

import { readChapters } from "../packages/sources/chapters";
test("STRATZ summaries retain tied rivals and allied heroes, ignoring unsupported modes", () => {
  const file = readChapters(
    "<title>Dota Wrapped · Линии 2026</title><p>UTC · STRATZ</p><article><small>Соперник · линия</small><h3>Luna · 0/6 (ничьих: 4)<br>Rubick · 0/5</h3>ALL_PICK_RANKED · Четвёрка · сложная<br></article><article><small>Союзник · линия</small><h3>Dragon Knight · 5/9</h3>ALL_PICK_RANKED · Четвёрка · сложная<br></article><article><small>Соперник · линия</small><h3>Lina · 0/7</h3>EVENT · Четвёрка · сложная<br></article><details><summary>ALL_PICK_RANKED · Четвёрка · сложная · 15</summary></details><details><summary>EVENT · Четвёрка · сложная · 7</summary></details>",
  );
  expect(file?.cards[0].choices?.map((c) => c.opponent)).toEqual([
    "Luna",
    "Rubick",
  ]);
  expect(file?.cards[0].total).toBe(15);
  expect(file?.cards[0].detail).toContain("ничьих 4");
  expect(file?.cards[1].value).toBe("Dragon Knight");
});
import { combine, decodeTeam } from "../packages/sources/stratz";
test("profile enrichment merges one game once and never exports names", () => {
  const profile = normalize(
    [
      {
        match_id: 1,
        game_mode: 22,
        player_slot: 0,
        start_time: 1780000000,
        hero_id: 1,
        lane: 1,
      },
    ],
    account,
  );
  const raw = {
    season: {
      ...profile,
      social: {
        year: 2026,
        zone: "UTC",
        total: 1,
        eligible: 1,
        party: 0,
        together: 0,
        days: 0,
        trio: 0,
        switches: 0,
        recovered: 0,
        lost: 0,
      },
      sources: [{ ...profile.sources[0], id: "stratz", kind: "stratz" }],
      observations: [
        {
          ...profile.observations[0],
          source: "stratz",
          partner: 2,
          opponents: "6,7",
          laneResult: "draw",
        },
      ],
    },
    names: [[1, "Ally"]],
    games: [
      {
        matchId: "1",
        allies: [{ hero: 2, id: 1 }, { hero: 3 }, { hero: 4 }, { hero: 5 }],
        enemies: [6, 7, 8, 9, 10],
      },
    ],
  };
  const team = decodeTeam(raw, account, 2026, "UTC");
  expect(team.squad.names.get(1)).toBe("Ally");
  const combined = combine(profile, team.season);
  expect(JSON.stringify(combined)).not.toContain("Ally");
  const data = merge([combined]);
  expect(data.dated).toHaveLength(1);
  expect(data.dated[0]).toMatchObject({
    lane: "bottom",
    partner: 2,
    laneResult: "draw",
  });
  expect(() => decodeTeam(raw, "456", 2026, "UTC")).toThrow();
  expect(() => decodeTeam(raw, account, 2025, "UTC")).toThrow();
});

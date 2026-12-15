import { test, expect } from "bun:test";
import fixture from "../fixtures/v1.json";
import { identity, parseSeason } from "../packages/core/schema";
import { merge, report, calendar } from "../packages/core/report";
import { normalize, scan } from "../packages/sources/opendota";
const a = fixture.accountId;
const [one, replay] = fixture.observations;
const season = (...observations: unknown[]) =>
  parseSeason({ ...fixture, observations });
const analyze = (files: ReturnType<typeof season>[]) =>
  report(merge(files), 2026, "UTC", new Date("2027-01-01"));
test("identity allowlist and bounds", () => {
  for (const id of [
    a,
    "76561198083722517",
    "https://steamcommunity.com/profiles/76561198083722517",
    "https://www.dotabuff.com/players/" + a + "/matches?x=3",
    "https://stratz.com/players/" + a,
    "https://opendota.com/players/" + a,
  ])
    expect(identity(id)?.accountId).toBe(a);
  for (const id of [
    "0",
    "4294967296",
    "76561197960265728",
    "https://steamcommunity.com/id/me",
    "https://opendota.com.evil/players/1",
    "https://x@opendota.com/players/1",
    "https://opendota.com/players/1%2Fmatches",
    "https://stratz.com/matches/1",
    "1".repeat(2049),
  ])
    expect(identity(id)).toBeNull();
});
test("untrusted inputs and version roundtrip", () => {
  expect(parseSeason(parseSeason(fixture))).toEqual(parseSeason(fixture));
  for (const change of [
    { version: 3 },
    { sources: [] },
    { sources: [...fixture.sources, ...fixture.sources] },
    { accountId: "0" },
  ])
    expect(() => parseSeason({ ...fixture, ...change })).toThrow();
  for (const change of [
    { matchId: "18446744073709551616" },
    { kills: -1 },
    { start: "2026-02-29T00:00:00Z" },
    { end: "2020-01-01T00:00:00Z" },
    { position: 1 },
  ])
    expect(() => season({ ...one, ...change })).toThrow();
  expect(() => parseSeason(fixture, "9")).toThrow();
  expect(analyze([]).cards).toEqual([]);
});
test("worked example and order-independent conflicts", () => {
  const first = season({ ...one, duration: 1800 }, replay);
  const second = season(
    { ...one, matchId: "3", duration: 2400, won: false },
    { ...replay, matchId: "4", start: one.start, end: null, won: null },
    { ...one, source: "s2", duration: null },
  );
  const result = analyze([first, second]);
  expect(result).toMatchObject({
    seconds: 4200,
    n: 3,
    timed: 2,
    wins: 1,
    losses: 1,
    kda: 2,
  });
  expect(result.cards[2].value).toBe("50%");
  expect(merge([first, second]).highlights).toHaveLength(1);
  expect(analyze([second, first, second, first])).toEqual(result);
  const disagreement = season({ ...one, won: false });
  expect(analyze([first, disagreement, first]).wins).toBe(0);
  expect(analyze([first]).wins).toBe(1);
  expect(analyze([first, season({ ...one, heroId: 99 })]).n).toBe(0);
});
test("local dates, leap day, DST, cutoff and unknown fields", () => {
  const row = {
    ...replay,
    start: "2025-12-31T22:00:00Z",
    end: null,
    heroId: 9999,
    won: null,
  };
  const data = merge([
    season(row, { ...row, matchId: "5", start: "2026-12-31T23:59:59Z" }),
  ]);
  const now = new Date("2026-10-01");
  expect(report(data, 2026, "UTC", now).n).toBe(0);
  const r = report(data, 2026, "Europe/Minsk", now);
  expect(r.cards.map((c) => c.value)).toEqual(["1", "Герой №9999", "1"]);
  expect(calendar("UTC")("2024-02-29").date).toBe("2024-02-29");
  expect(calendar("America/New_York")("2026-03-08T07:00:00Z").hour).toBe(3);
});
test("raw offsets, short pages, repeated pages, cancellation and outcomes", async () => {
  const offsets: number[] = [];
  const pages = [
    Array.from({ length: 100 }, (_, i) => ({ match_id: i + 1 })),
    [{ match_id: 100 }, { match_id: 101 }],
    [
      {
        match_id: 102,
        game_mode: 23,
        start_time: 1780000000,
        player_slot: 128,
        radiant_win: false,
      },
    ],
    [],
  ];
  const run = new AbortController();
  let last;
  for await (const snapshot of scan(a, run.signal, async (id, offset) => {
    offsets.push(offset);
    return normalize(pages.shift(), id);
  }))
    last = snapshot;
  expect(offsets).toEqual([0, 100, 102, 103]);
  expect(analyze([last!])).toMatchObject({ wins: 1, n: 1 });
  const repeated = scan(a, run.signal, async () =>
    normalize([{ match_id: 1, player_slot: 0, radiant_win: null }], a),
  );
  await repeated.next();
  await expect(repeated.next()).rejects.toThrow("Повтор");
  const stale = scan(a, run.signal, async () => {
    run.abort();
    return normalize([{ match_id: 1 }], a);
  });
  await expect(stale.next()).rejects.toThrow();
  expect(() => normalize([{ match_id: 2 ** 53 }], a)).toThrow();
  expect(
    normalize(
      [{ match_id: 1, player_slot: 5, radiant_win: true, game_mode: 666 }],
      a,
    ).observations[0],
  ).toMatchObject({ won: null, mode: 666 });
});
test("unscored, unknown mode, sparse history and shifting year boundaries", () => {
  const file = parseSeason(fixture);
  const one = file.observations[0];
  const observations = Array.from({ length: 5 }, (_, i) => ({
    ...one,
    matchId: String(i + 1),
    counted: false,
    won: true,
    mode: 22,
    heroId: null,
    start: "2026-12-31T23:59:00Z",
    end: "2027-01-01T00:05:00Z",
  }));
  const data = merge([{ ...file, observations }]);
  const now = new Date("2027-02-01");
  const all = report(data, 2026, "UTC", now);
  expect(all).toMatchObject({
    n: 5,
    wins: 0,
    losses: 0,
    known: 0,
    unscored: 5,
  });
  expect(
    all.scenes.some(
      (s) => s.title === "Твой счёт" || s.title === "Главный герой",
    ),
  ).toBe(false);
  const mixed = merge([
    season(
      ...[999, null, 18, 19, 4, 22, 23, 1].map((mode, i) => ({
        ...fixture.observations[0],
        matchId: String(i + 1),
        mode,
      })),
    ),
  ]);
  const selected = report(mixed, 2026, "UTC", now);
  expect(selected.n).toBe(4);
  expect(selected.otherModes).toBe(4);
  expect(report(mixed, 2026, "UTC", now, "pick").n).toBe(2);
  expect(report(mixed, 2026, "UTC", now, "turbo").n).toBe(1);
  expect(report(mixed, 2026, "UTC", now, "single").n).toBe(1);
  expect(
    report(
      merge([season({ ...fixture.observations[0], mode: 999 })]),
      2026,
      "UTC",
      now,
    ).n,
  ).toBe(0);
  expect(report(data, 2027, "Europe/Minsk", now).n).toBe(5);
});
test("both All Pick codes merge once, events cannot affect records or the busiest date", () => {
  const main = Array.from({ length: 6 }, (_, i) => ({
    ...one,
    matchId: String(i + 1),
    kills: i,
    assists: i,
    mode: i % 2 ? 1 : 22,
  }));
  const events = Array.from({ length: 9 }, (_, i) => ({
    ...one,
    matchId: String(i + 50),
    kills: 99,
    assists: 99,
    mode: 19,
    start: "2026-03-07T08:30:00Z",
  }));
  const result = analyze([
    season(...main, ...events),
    season({ ...main[0], mode: 1 }),
  ]);
  expect(result.n).toBe(6);
  expect(
    result.scenes.find((c) => c.kind === "timeline")?.choices,
  ).toHaveLength(6);
  expect(
    result.scenes.find((c) => c.kind === "modes")?.choices?.map((c) => c.label),
  ).toEqual(["All Pick"]);
  expect(
    result.scenes
      .find((c) => c.kind === "records")
      ?.choices?.map((c) => c.matchId),
  ).toEqual(["6"]);
});
test("explains missing titles and positions without requiring a private export", () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({
    ...one,
    matchId: String(i + 1),
    start: "2026-03-01T14:00:00Z",
    heroId: (i % 5) + 1,
    mode: i < 10 ? 23 : 22,
  }));
  const { omitted } = analyze([season(...rows)]);
  expect(omitted.join(" ")).toContain("10 из 40 (нужно 70%)");
  expect(omitted.join(" ")).not.toContain("JSON v2");
});

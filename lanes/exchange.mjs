import { classify, group } from "./core.mjs";
import { team } from "./team.mjs";
const modes = {
  ALL_PICK: 1,

  SINGLE_DRAFT: 4,

  ALL_PICK_RANKED: 22,
  TURBO: 23,
};
export function exchange(
  rows,
  accountId,
  year,
  zone,
  teammates = false,
  partial = false,
) {
  const fmt = new Intl.DateTimeFormat("en", {
    year: "numeric",
    timeZone: zone,
  });
  const accepted = [],
    observations = [];
  let skipped = 0;
  for (const [id, list] of group(rows, (m) => m.id)) {
    const m = list[0];
    if (Number(fmt.format(m.startDateTime * 1000)) !== year) continue;
    const r = classify(m);
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      list.some((other) => JSON.stringify(other) !== JSON.stringify(m)) ||
      ["mode", "owner"].includes(r.reason)
    ) {
      skipped++;
      continue;
    }
    const [p] = m.me;
    if (
      teammates &&
      m.players.find((x) => x.playerSlot === p.playerSlot)?.steamAccountId !==
        Number(accountId)
    ) {
      skipped++;
      continue;
    }
    accepted.push(m);
    observations.push({
      source: "stratz",
      matchId: String(id),
      start: new Date(m.startDateTime * 1000).toISOString(),
      end: null,
      heroId: p.heroId,
      duration: m.durationSeconds ?? null,
      team: p.playerSlot < 128 ? "radiant" : "dire",
      won: r.game ? r.game === "W" : null,
      kills: p.kills ?? null,
      deaths: p.deaths ?? null,
      assists: p.assists ?? null,
      mode: modes[m.gameMode] ?? null,
      lobby: null,
      counted: null,
      position: r.position,
      role: null,
      lane: r.side,
      laneResult: { W: "win", D: "draw", L: "loss" }[r.lane] ?? null,
      partner: r.partner,
      opponents: r.pair?.join(",") ?? null,
    });
  }
  const data = {
    format: "dota-wrapped",
    version: 2,
    accountId: String(accountId),
    createdAt: new Date().toISOString(),
    sources: [
      {
        id: "stratz",
        kind: "stratz",
        upstream: null,
        identity: "matched",
        scope: "visible-pages",
        parser: "stratz-1",
        skipped,
        partial,
      },
    ],
    observations,
  };
  if (teammates) {
    const a = team(accepted, year, zone, Number(accountId)),
      f = a.friends[0];
    data.social = {
      year,
      zone,
      total: a.total,
      eligible: a.eligible,
      party: a.withParty,
      together: f?.n ?? 0,
      days: f?.days ?? 0,
      trio: a.trio?.[1].length ?? 0,
      switches: a.sideChanges.length,
      recovered: f?.recovered ?? 0,
      lost: f?.lost ?? 0,
    };
  }
  return data;
}

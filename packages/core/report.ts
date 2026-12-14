import { squadStories, type Squad } from "./squad";
import { heroName } from "../catalog";
import { seasonMode } from "./modes";
import { deck } from "./deck";
export const filters = {
  all: "All Pick, Turbo и Single Draft",
  pick: "All Pick",
  single: "Single Draft",
  ranked: "Рейтинг",
  turbo: "Turbo",

  scored: "Подтверждённый зачёт",
};
export type Filter = keyof typeof filters;
import type { Observation, Season } from "./schema";
type Field = Exclude<keyof Observation, "source" | "matchId">;
export type Match = Omit<Observation, "source">;
type Evidence = {
  row: Match;
  origins: Partial<Record<Field, string[]>>;
  conflicts: Set<Field>;
};
export function merge(files: Season[]) {
  const groups = new Map<string, Evidence>();
  const sources = [];
  let duplicates = 0,
    raw = 0;
  for (const [index, file] of files.entries()) {
    if (file.accountId !== files[0].accountId)
      throw Error("История другого игрока.");
    if (
      (raw += file.observations.length) > 50000 ||
      sources.length + file.sources.length > 256
    )
      throw Error("Лимит отчёта — 50 000 записей и 256 источников.");
    const counts = new Map<string, number>();
    for (const { source, ...row } of file.observations) {
      counts.set(source, (counts.get(source) ?? 0) + 1);
      const id = index + "/" + source;
      let group = groups.get(row.matchId);
      if (!group) {
        group = { row: { ...row }, origins: {}, conflicts: new Set() };
        groups.set(row.matchId, group);
      } else duplicates++;
      function collect<K extends Field>(key: K, g: Evidence) {
        const value = row[key];
        if (value === null) return;
        const refs: string[] = (g.origins[key] ??= []);
        if (!refs.includes(id)) refs.push(id);
        if (
          key === "mode" &&
          seasonMode(row.mode) === 1 &&
          seasonMode(g.row.mode) === 1 &&
          !g.conflicts.has("mode")
        ) {
          g.row.mode = 1;
          return;
        }
        if (g.row[key] !== null && g.row[key] !== value) g.conflicts.add(key);
        g.row[key] = g.conflicts.has(key) ? null : value;
      }
      for (const field of Object.keys(row))
        if (field !== "matchId") collect(field as Field, group);
    }
    for (const s of file.sources)
      sources.push({
        ...s,
        id: index + "/" + s.id,
        rows: counts.get(s.id) ?? 0,
      });
  }
  const dated: Match[] = [],
    highlights: Match[] = [],
    conflicts = [];
  let excluded = 0,
    undated = 0;
  for (const { row, conflicts: bad, origins } of groups.values()) {
    if (row.start && row.end && row.end < row.start) bad.add("start");
    if (bad.size)
      conflicts.push({ matchId: row.matchId, fields: [...bad], origins });
    if (bad.has("heroId") || bad.has("team") || bad.has("start")) excluded++;
    else if (row.start) dated.push(row);
    else if (row.end) highlights.push(row);
    else undated++;
  }
  return {
    sources,
    social: files.length === 1 ? files[0].social : undefined,
    duplicates,
    excluded,
    undated,
    highlights,
    conflicts,
    dated,
    groups,
  };
}
export function calendar(zone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    calendar: "gregory",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  return (date: Date | string) => {
    const p = Object.fromEntries(
      fmt.formatToParts(new Date(date)).map((t) => [t.type, t.value]),
    );
    return {
      year: Number(p.year),
      date: [p.year, p.month, p.day].join("-"),
      hour: Number(p.hour),
    };
  };
}
export function report(
  data: ReturnType<typeof merge>,
  year: number,
  zone: string,
  now = new Date(),
  filter: Filter = "all",
  squad?: Squad,
) {
  const local = calendar(zone);
  const years = new Set<number>();
  const dates: string[] = [];
  const rows = [];
  let otherModes = 0;
  const highlights = data.highlights.filter((r) => {
    if (!r.end || Date.parse(r.end) > now.getTime()) return false;
    const y = local(r.end).year;
    years.add(y);
    return y === year && seasonMode(r.mode) !== null;
  });
  const heroes = new Map<number, { id: number; games: number; last: string }>();
  let timed = 0,
    seconds = 0,
    wins = 0,
    losses = 0,
    known = 0,
    kda = 0,
    night = 0;
  for (let row of data.dated) {
    if (!row.start || Date.parse(row.start) > now.getTime()) continue;
    const day = local(row.start);
    years.add(day.year);
    if (day.year !== year) continue;
    const mode = seasonMode(row.mode);
    if (!mode) {
      otherModes++;
      continue;
    }
    row = { ...row, mode };
    if (
      (filter === "ranked" && ![5, 6, 7].includes(row.lobby ?? 0)) ||
      (filter === "turbo" && row.mode !== 23) ||
      (filter === "pick" && mode !== 1) ||
      (filter === "single" && mode !== 4) ||
      (filter === "scored" && row.counted !== true)
    )
      continue;
    if (row.counted === false) row = { ...row, won: null };
    rows.push({ ...row, ...day });
    dates.push(day.date);
    if (day.hour < 5) night++;
    if (row.duration) {
      timed++;
      seconds += row.duration;
    }
    if (row.won === true) wins++;
    if (row.won === false) losses++;
    if (row.kills !== null && row.assists !== null && row.deaths !== null)
      kda++;
    if (row.heroId) {
      known++;
      const h = heroes.get(row.heroId) ?? {
        id: row.heroId,
        games: 0,
        last: "",
      };
      h.games++;
      if (row.start && row.start > h.last) h.last = row.start;
      heroes.set(h.id, h);
    }
  }
  dates.sort();
  const top = [...heroes.values()].sort(
    (a, b) => b.games - a.games || b.last.localeCompare(a.last) || a.id - b.id,
  );
  const n = dates.length,
    decided = wins + losses,
    days = new Set(dates).size;
  const cards: Card[] = [],
    skipped: string[] = [];
  function add(
    kind: Card["kind"],
    title: string,
    value: string,
    detail: string,
    eligible: number,
  ) {
    if (eligible)
      cards.push({
        kind,
        title,
        value,
        detail,
        eligible,
        total: n,
        scope:
          filter === "all"
            ? "По найденным матчам"
            : filters[filter] + " · найденные матчи",
      });
    else skipped.push(title);
  }
  add(
    "opening",
    "Ещё одну?",
    String(n),
    "Матчей за год · дней в игре — " + days,
    n,
  );
  const minutes = Math.round(seconds / 60);
  add(
    "time",
    "Время в игре",
    minutes < 60
      ? minutes + " мин"
      : Math.floor(minutes / 60) + " ч " + (minutes % 60) + " мин",
    "Без очередей и загрузок",
    timed,
  );
  add(
    "score",
    "Твой счёт",
    decided ? Math.round((100 * wins) / decided) + "%" : "",
    "Победы — " +
      wins +
      " · поражения — " +
      losses +
      " · без результата — " +
      (n - decided),
    decided,
  );
  const hero = top[0];
  if (hero)
    add(
      "favorite",
      "Главный герой",
      heroName(hero.id),
      "Выборов — " +
        hero.games +
        " (" +
        Math.round((hero.games / known) * 100) +
        "%)" +
        (top[1]?.games === hero.games ? " · поровну с другим героем" : ""),
      known,
    );
  else skipped.push("Главный герой");
  add(
    "night",
    "После полуночи",
    String(night),
    "Старт с 00:00 до 04:59 · " + zone,
    n,
  );
  const story = deck(
    rows,
    cards,
    top,
    year,
    zone,
    local(now).date,
    filter === "all" ? data.social : undefined,
  );
  const lanes = rows.filter((g) => g.lane && g.team);
  if (rows.length >= 5) {
    const extra = squadStories(rows, squad);
    if (lanes.length && squad) {
      const picks = ["Лёгкая", "Центр", "Сложная"]
        .map((value, i) => {
          const games = lanes.filter(
            (g) =>
              (g.lane === "mid"
                ? 1
                : (g.team === "radiant") === (g.lane === "bottom")
                  ? 0
                  : 2) === i,
          );
          const decided = games.filter((g) => g.laneResult);
          return {
            value,
            label: value,
            eligible: games.length,
            detail:
              games.length +
              " из " +
              lanes.length +
              " игр с известной линией" +
              (decided.length
                ? " · побед на линии " +
                  decided.filter((g) => g.laneResult === "win").length +
                  " из " +
                  decided.length
                : ""),
          };
        })
        .filter((p) => p.eligible)
        .sort((a, b) => b.eligible - a.eligible);
      extra.push({
        kind: "social",
        title: "Где ты стоял чаще",
        total: n,
        scope: "Известные линии",
        ...picks[0],
        choices: picks,
      });
    }
    const partner = rows.filter(
      (g) => g.partner && g.lane && g.lane !== "mid" && g.team && g.position,
    );
    if (partner.length) {
      const picks = new Map<number, typeof partner>();
      for (const row of partner) {
        const list = picks.get(row.partner!) ?? [];
        list.push(row);
        picks.set(row.partner!, list);
      }
      const choices = [...picks]
        .sort((a, b) => b[1].length - a[1].length)
        .filter(([, g]) => g.length >= 2)
        .slice(0, 5)
        .map(([id, g], i) => ({
          label: "№ " + (i + 1),
          value: heroName(id),
          eligible: g.length,
          detail:
            "Вместе на линии · " +
            g.length +
            " игр · побед на линии " +
            g.filter((x) => x.laneResult === "win").length +
            " из " +
            g.filter((x) => x.laneResult).length,
        }));
      if (choices.length)
        extra.unshift({
          kind: "combo",
          title: "Напарник по линии",
          value: choices[0].value,
          detail: choices[0].detail,
          eligible: partner.length,
          total: n,
          scope: "Линии 2×2",
          choices,
        });
    }
    const add = extra.filter(
      (c) =>
        c.kind !== "nightmare" ||
        !story.scenes.some((x) => x.kind === "nightmare"),
    );
    const at = story.scenes.findIndex(
      (c) => c.kind === "swap" || c.kind === "draft" || c.kind === "last",
    );
    story.scenes.splice(at < 0 ? story.scenes.length : at, 0, ...add);
  }
  return {
    otherModes,
    laneCount: lanes.length,
    rosterCount: rows.filter((g) => squad?.matches.has(g.matchId)).length,
    ...story,
    highlights,
    unscored: rows.filter((r) => r.counted === false).length,
    n,
    days,
    first: dates[0],
    last: dates.at(-1),
    cutoff: local(now).date,
    years: [...years],
    timed,
    seconds,
    wins,
    losses,
    known,
    kda,
    night,
    top,
    cards,
    skipped,
  };
}
export type Card = {
  kind:
    | "opening"
    | "time"
    | "score"
    | "favorite"
    | "night"
    | "month"
    | "guess"
    | "first"
    | "date"
    | "timeline"
    | "modes"
    | "positions"
    | "role"
    | "nightmare"
    | "pairs"
    | "marathon"
    | "kda"
    | "records"
    | "record"
    | "social"
    | "friend"
    | "combo"
    | "ally"
    | "party"
    | "swap"
    | "draft"
    | "pick"
    | "top"
    | "badge"
    | "last";
  title: string;
  value: string;
  detail: string;
  eligible: number;
  total: number;
  scope: string;
  series?: number[];
  context?: string;
  rates?: (number | null)[];
  choices?: {
    label: string;
    value: string;
    detail: string;
    eligible?: number;
    opponent?: string;
    peak?: string;
    combo?: string;
    paired?: number;
    hero?: string;
    average?: string;
    result?: string;
    startTime?: string;
    matchId?: string;
    laneScore?: string;
    matchScore?: string;
  }[];
  question?: boolean;
  pack?: boolean;
};

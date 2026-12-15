import { mode } from "./modes";
import { heroName } from "../catalog";
import type { Card, Match } from "./report";
import type { Season } from "./schema";
type Row = Match & { date: string; hour: number };
const months =
  "Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь".split(
    " ",
  );
const pct = (wins: number, n: number) => Math.round((wins * 100) / n) + "%";
function groups<T>(rows: Row[], key: (r: Row) => T) {
  const map = new Map<T, Row[]>();
  for (const row of rows) {
    const k = key(row);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(row);
  }
  return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
}
const hero = (r: Row) => (r.heroId ? heroName(r.heroId) : "Герой неизвестен");
const result = (r: Row) =>
  r.won === true
    ? "Победа"
    : r.won === false
      ? "Поражение"
      : r.counted === false
        ? "Без зачёта"
        : "Исход неизвестен";
const kda = (r: Row) =>
  r.kills !== null && r.deaths !== null && r.assists !== null
    ? [r.kills, r.deaths, r.assists].join(" / ")
    : "";
const memory = (r: Row) =>
  [r.date, result(r), kda(r)].filter(Boolean).join(" · ");
const score = (list: Row[]) => {
  const wins = list.filter((r) => r.won).length,
    n = list.filter((r) => r.won !== null).length;
  return n ? "Победы — " + wins + " из " + n : "Нет результатов";
};
const clock = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
type Top = { id: number; games: number; last: string };
export type Poster = { name: string; items: Card[] };
export function deck(
  rows: Row[],
  basic: Card[],
  top: Top[],
  year: number,
  zone: string,
  cutoff: string,
  social?: Season["social"],
) {
  const n = rows.length;
  const scenes: Card[] = [],
    posters: Poster[] = [],
    omitted: string[] = [];
  if (!n) return { scenes, posters, omitted };
  rows.sort(
    (a, b) =>
      a.start!.localeCompare(b.start!) ||
      Number(BigInt(a.matchId) - BigInt(b.matchId)),
  );
  const make = (
    kind: Card["kind"],
    title: string,
    value: string,
    detail: string,
    eligible = n,
    extra: Partial<Card> = {},
  ): Card => ({
    kind,
    title,
    value,
    detail,
    eligible,
    total: n,
    scope: basic[0].scope,
    ...extra,
  });
  const timeOfDay = new Intl.DateTimeFormat("ru", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const localStart = (r: Row) => timeOfDay.format(new Date(r.start!));
  const [opening] = basic;
  const time = basic.find((c) => c.title === "Время в игре"),
    scoreboard = basic.find((c) => c.title === "Твой счёт"),
    favorite = basic.find((c) => c.title === "Главный герой"),
    night = basic.at(-1)!;
  const overview = [...basic];
  posters.push({ name: "Обзор года", items: overview });
  if (n < 5)
    return {
      scenes: basic,
      posters,
      omitted: ["Короткая история · для полного набора нужно 5 матчей"],
    };
  scenes.push(opening);
  if (time) scenes.push(time);
  const monthCounts = months.map(
    (_, i) => rows.filter((r) => +r.date.slice(5, 7) === i + 1).length,
  );
  const best = monthCounts.indexOf(Math.max(...monthCounts));
  const month = make(
    "month",
    "Самый активный месяц",
    months[best],
    "Матчей — " +
      monthCounts[best] +
      (monthCounts.filter((x) => x === monthCounts[best]).length > 1
        ? " · первый из равных"
        : ""),
    n,
    { series: monthCounts },
  );
  if (monthCounts.filter(Boolean).length >= 3) scenes.push(month);
  const heroes = rows.filter((r) => r.heroId);
  const first = heroes[0];
  if (first) {
    const choices = Array.from(
      new Set([hero(first), ...top.slice(0, 3).map((h) => heroName(h.id))]),
    )
      .slice(0, 3)
      .sort()
      .map((label) => ({ label, value: label, detail: "" }));
    if (choices.length > 1)
      scenes.push(
        make(
          "guess",
          "Кто был первым?",
          "?",
          first.date + " · первый известный герой",
          heroes.length,
          { question: true, choices },
        ),
      );
    scenes.push(
      make(
        "first",
        "Первый известный герой",
        hero(first),
        localStart(first) + " · " + memory(first),
        heroes.length,
      ),
    );
  }
  const hours = Array.from(
    { length: 24 },
    (_, i) => rows.filter((r) => r.hour === i).length,
  );
  const rhythm = {
    ...night,
    series: hours,
    choices: [
      {
        label: "00–05",
        value: night.value,
        detail: score(rows.filter((r) => r.hour < 5)),
      },
      {
        label: "05–24",
        value: String(n - Number(night.value)),
        detail: score(rows.filter((r) => r.hour >= 5)),
      },
    ],
  };
  scenes.push(rhythm);
  const [date, peak] = groups(rows, (r) => r.date)[0];
  if (peak.length > 1) {
    scenes.push(
      make(
        "date",
        "Самый загруженный день",
        date,
        "Матчей — " + peak.length + " · " + score(peak),
        n,
        {
          series: Array.from(
            {
              length: new Date(
                Date.UTC(year, +date.slice(5, 7), 0),
              ).getUTCDate(),
            },
            (_, i) =>
              rows.filter(
                (r) =>
                  r.date.slice(0, 7) === date.slice(0, 7) &&
                  +r.date.slice(-2) === i + 1,
              ).length,
          ),
        },
      ),
    );
    scenes.push(
      make(
        "timeline",
        "Ещё одну в тот день?",
        String(peak.length),
        date + " · по порядку начала",
        peak.length,
        {
          choices: peak.map((r, i) => ({
            label: String(i + 1),
            startTime: localStart(r),
            matchId: r.matchId,
            result: result(r),
            value: hero(r),
            detail: memory(r),
          })),
        },
      ),
    );
  }
  if (scoreboard)
    scenes.push({
      ...scoreboard,
      series: rows.filter((r) => r.won !== null).map((r) => Number(r.won)),
    });
  const knownModes = rows.filter((r) => r.mode);
  const modeGroups = groups(knownModes, (r) => r.mode);
  if (modeGroups.length) {
    const choices = modeGroups.map(([id, list]) => {
      const timed = list.filter((r) => r.duration);
      const average = timed.length
        ? Math.round(
            timed.reduce((s, r) => s + r.duration!, 0) / timed.length / 60,
          ) +
          " мин · " +
          timed.length +
          " игр"
        : undefined;
      return {
        label: mode(id),
        value: "Матчей — " + list.length,
        eligible: list.length,
        average,
        detail: score(list) + (average ? " · в среднем " + average : ""),
      };
    });
    scenes.push(
      make(
        "modes",
        "Режимы игры",
        choices[0].label,
        "Самый частый режим · " + choices[0].value,
        knownModes.length,
        { choices },
      ),
    );
  }
  const positions = rows.filter((r) => r.position);
  const roles = groups(positions, (r) => r.position);
  if (roles.length) {
    const rates = Array.from({ length: 5 }, (_, i) => {
      const decided = positions.filter(
        (r) => r.position === i + 1 && r.won !== null,
      );
      return decided.length >= 10
        ? Math.round(
            (100 * decided.filter((r) => r.won).length) / decided.length,
          )
        : null;
    });
    const choices = roles.map(([id, list]) => {
      const fav = groups(
        list.filter((r) => r.heroId),
        hero,
      )[0];
      return {
        label: "Поз. " + id,
        hero: fav?.[0],
        value: String(list.length),
        eligible: list.length,
        detail:
          score(list) +
          (rates[id! - 1] !== null ? " · " + rates[id! - 1] + "%" : "") +
          (fav ? " · чаще всего " + fav[0] : ""),
      };
    });
    const position = make(
      "positions",
      "Твоя позиция",
      "№ " + roles[0][0],
      choices.map((c) => c.label + " — " + c.value).join(" · "),
      positions.length,
      {
        rates,
        series: Array.from(
          { length: 5 },
          (_, i) => positions.filter((r) => r.position === i + 1).length,
        ),
      },
    );
    scenes.push(
      position,
      make(
        "role",
        "По позициям",
        choices[0].value,
        choices[0].detail,
        positions.length,
        { choices },
      ),
    );
    overview.push(position);
    const lanes = positions.filter(
      (r) =>
        r.position === roles[0][0] &&
        r.opponents &&
        r.mode &&
        r.team &&
        r.lane &&
        r.lane !== "mid",
    );
    const contexts = groups(
      lanes,
      (r) =>
        mode(r.mode) +
        " · " +
        ((r.lane === "bottom") === (r.team === "radiant")
          ? "лёгкая"
          : "сложная") +
        " · поз. " +
        r.position,
    );
    // Compare pairs in a single context. Fall back to individuals only
    // when no context has two qualifying pairs on either metric.
    function rivalry(individual: boolean) {
      for (const [context, list] of contexts) {
        const sets = individual
          ? groups(
              list.flatMap((r) =>
                r.opponents!.split(",").map((id) => ({ ...r, opponents: id })),
              ),
              (r) => r.opponents!,
            )
          : groups(list, (r) => r.opponents!);
        const opponents = sets.map(([key, games]) => {
          const lane = games.filter((g) => g.laneResult !== null);
          const match = games.filter((g) => g.won !== null);
          return {
            key,
            games,
            name: key
              .split(",")
              .map((id) => heroName(+id))
              .join(" + "),
            lane: {
              wins: lane.filter((g) => g.laneResult === "win").length,
              draws: lane.filter((g) => g.laneResult === "draw").length,
              n: lane.length,
            },
            match: {
              wins: match.filter((g) => g.won).length,
              draws: 0,
              n: match.length,
            },
          };
        });
        const winners = [];
        const qualified = new Set<(typeof opponents)[number]>();
        for (const metric of ["lane", "match"] as const) {
          const ranked = opponents
            .filter((p) => p[metric].n >= 5)
            .sort(
              (a, b) =>
                a[metric].wins * b[metric].n - b[metric].wins * a[metric].n ||
                b[metric].n - a[metric].n ||
                a.key.localeCompare(b.key, undefined, { numeric: true }),
            );
          if (ranked.length < 2) continue;
          ranked.forEach((p) => qualified.add(p));
          const leader = ranked[0][metric];
          const tied = ranked.filter(
            (p) => p[metric].wins * leader.n === leader.wins * p[metric].n,
          );
          for (const [i, p] of tied.entries()) {
            const { wins, draws, n } = p[metric];
            const lane = metric === "lane";
            winners.push({
              label:
                (lane ? "По исходу линии" : "По исходу матча") +
                (tied.length > 1 ? " · " + (i + 1) : ""),
              value: pct(wins, n),
              opponent: p.name,
              eligible: n,
              detail:
                (lane ? "Побед на линии" : "Побед в матчах") +
                " · " +
                wins +
                " В / " +
                (n - wins - draws) +
                " П" +
                (lane ? " / " + draws + " Н" : "") +
                " · всего " +
                n +
                " · минимум из " +
                ranked.length +
                (individual ? " героев" : " пар") +
                (tied.length > 1 ? " · делят место: " + tied.length : ""),
            });
          }
        }
        if (!winners.length) continue;
        const first = winners[0];
        const fraction = ({ wins, n }: { wins: number; n: number }) =>
          n ? wins + "/" + n : "—";
        const table = [...qualified].map((p) => ({
          label: p.name,
          value: p.name,
          eligible: p.games.length,
          laneScore: fraction(p.lane),
          matchScore: fraction(p.match),
          detail:
            "Линия " +
            fraction(p.lane) +
            " · ничьих " +
            p.lane.draws +
            " · матч " +
            fraction(p.match),
        }));
        return [
          make(
            "nightmare",
            "Твой ночной кошмар",
            first.opponent,
            context + " · " + first.detail,
            first.eligible,
            { choices: winners, context },
          ),
          make(
            "pairs",
            "А потом?",
            individual ? "Соперники" : "Пары соперников",
            context,
            list.length,
            { choices: table },
          ),
        ];
      }
    }
    const comparisons = rivalry(false) ?? rivalry(true);
    if (comparisons) {
      scenes.push(...comparisons);
      overview.push(comparisons[0]);
    } else
      omitted.push(
        "Твой ночной кошмар · нужны две пары или два соперника с 5+ исходами в одном режиме, позиции и линии",
      );
  } else
    omitted.push(
      "Позиции и «Твой ночной кошмар» · в этой выборке нет данных о позициях для сравнения соперников на линии.",
    );
  const timed = rows
    .filter((r) => r.duration)
    .sort((a, b) => b.duration! - a.duration!);
  const marathon = timed.length
    ? make(
        "marathon",
        "Самый долгий матч",
        clock(timed[0].duration!),
        hero(timed[0]) + " · " + memory(timed[0]),
        timed.length,
      )
    : null;
  if (marathon) {
    const game = timed[0];
    const end = new Date(Date.parse(game.start!) + game.duration! * 1000);
    const stamp = new Intl.DateTimeFormat("ru", {
      timeZone: zone,
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const range =
      stamp.format(new Date(game.start!)) + " → " + stamp.format(end);
    scenes.push({
      ...marathon,
      detail: hero(game) + " · " + range,
      choices: [
        {
          label: "К таймеру",
          value: marathon.value,
          detail: hero(game) + " · " + range,
        },
        { label: "Оно того стоило?", value: hero(game), detail: memory(game) },
      ],
    });
  }
  const triples = rows.filter((r) => kda(r));
  if (triples.length) {
    const sums = triples.reduce(
      (s, r) => [s[0] + r.kills!, s[1] + r.deaths!, s[2] + r.assists!],
      [0, 0, 0],
    );
    scenes.push(
      make(
        "kda",
        "Командный вклад",
        ((sums[0] + sums[2]) / Math.max(1, sums[1])).toFixed(2) + " KDA",
        sums.join(" / ") +
          " · без смертей — " +
          triples.filter((r) => !r.deaths).length +
          " · делитель не меньше 1",
        triples.length,
      ),
    );
    const ranked = triples.filter((r) => r.counted !== false && r.mode);
    const rankings = groups(ranked, (r) => r.mode).flatMap(([id, list]) =>
      ["kills", "assists"].map((key) => {
        const best = [...list].sort(
          (a, b) =>
            (key === "kills" ? b.kills! - a.kills! : b.assists! - a.assists!) ||
            b.assists! - a.assists! ||
            a.deaths! - b.deaths! ||
            Number(BigInt(a.matchId) - BigInt(b.matchId)),
        )[0];
        return {
          label: mode(id) + (key === "kills" ? " · убийства" : " · помощь"),
          value: hero(best),
          matchId: best.matchId,
          eligible: list.length,
          detail:
            localStart(best) +
            " · " +
            memory(best) +
            " · из " +
            list.length +
            (list.filter((r) =>
              key === "kills"
                ? r.kills === best.kills
                : r.assists === best.assists,
            ).length > 1
              ? " · равный рекорд"
              : ""),
        };
      }),
    );
    const byGame = new Map<string, (typeof rankings)[number]>();
    for (const entry of rankings) {
      const previous = byGame.get(entry.matchId);
      if (previous) previous.label += " + помощь";
      else byGame.set(entry.matchId, entry);
    }
    const records = [...byGame.values()];
    if (records.length) {
      const record = make(
        "records",
        "Личные рекорды",
        records[0].value,
        records[0].label + " · " + records[0].detail,
        ranked.length,
        { choices: records },
      );
      scenes.push(record);
      const leaders = groups(ranked, (r) => r.mode)[0][1];
      const kills = Math.max(...leaders.map((r) => r.kills!)),
        assists = Math.max(...leaders.map((r) => r.assists!));
      overview.push(
        make(
          "record",
          "Рекорды · " + mode(leaders[0].mode),
          kills + " / " + assists + (marathon ? " / " + marathon.value : ""),
          "Убийства · помощь" +
            (marathon ? " · время по всем режимам (" + timed.length + ")" : ""),
          leaders.length,
        ),
      );
    }
  }
  if (
    social &&
    social.year === year &&
    social.zone === zone &&
    social.total === n &&
    social.together > 1
  ) {
    scenes.push(
      make(
        "ally",
        "Частый союзник",
        String(social.together),
        "Совместных матчей за " +
          social.days +
          " дн. · побед после проигранной линии " +
          social.recovered +
          " из " +
          social.lost,
        social.eligible,
      ),
    );
    if (social.party)
      scenes.push(
        make(
          "party",
          "В одной группе",
          String(social.party),
          "С одинаковой тройкой — " +
            social.trio +
            " · смен стороны среди знакомых игроков — " +
            social.switches,
          social.eligible,
        ),
      );
  }
  const current = year === Number(cutoff.slice(0, 4));
  const end = current ? Date.parse(cutoff) : Date.UTC(year + 1, 0, 1);
  const start = Date.UTC(year, 0, 1),
    mid = current
      ? start + Math.floor((end - start) / 172800000) * 86400000
      : Date.UTC(year, 6, 1),
    finish = current ? 2 * mid - start : end;
  const left = groups(
      heroes.filter((r) => Date.parse(r.date) < mid),
      hero,
    ),
    right = groups(
      heroes.filter(
        (r) => Date.parse(r.date) >= mid && Date.parse(r.date) < finish,
      ),
      hero,
    );
  const size = (g: typeof left) =>
    g.reduce((n, [, list]) => n + list.length, 0);
  if (
    size(left) >= 15 &&
    size(right) >= 15 &&
    left[0][0] !== right[0][0] &&
    left[0][1].length !== left[1]?.[1].length &&
    right[0][1].length !== right[1]?.[1].length
  ) {
    const day = (d: number) => new Date(d).toISOString().slice(5, 10);
    scenes.push(
      make(
        "swap",
        "Смена фаворита",
        left[0][0] + " → " + right[0][0],
        "01-01 — " +
          day(mid - 86400000) +
          " и " +
          day(mid) +
          " — " +
          day(finish - 86400000),
        size(left) + size(right),
      ),
    );
  }
  if (favorite) {
    const picks = top.slice(0, 5).map((h, i) => {
      const games = heroes.filter((r) => r.heroId === h.id);
      return {
        label: "№ " + (i + 1),
        value: heroName(h.id),
        detail:
          "Выборов — " +
          h.games +
          " · " +
          score(games) +
          " · пик активности " +
          groups(games, (r) => r.date.slice(0, 7))[0][0],
      };
    });
    if (picks.length > 1) {
      const pack = make(
        "draft",
        "Твой драфт",
        String(top.length),
        "Разных героев · на первых " +
          picks.length +
          " пришлось " +
          top.slice(0, 5).reduce((s, h) => s + h.games, 0) +
          " игр",
        heroes.length,
        { pack: true, choices: [...picks].reverse() },
      );
      scenes.push(pack);
      posters.push({
        name: "Мой драфт",
        items: picks.map((c) =>
          make("pick", c.label, c.value, c.detail, heroes.length),
        ),
      });
      overview.push(
        make(
          "top",
          "Самые частые пики",
          picks.map((c) => c.value).join(" · "),
          top
            .slice(0, 5)
            .map((h) => h.games)
            .join(" / "),
          heroes.length,
        ),
      );
    }
    scenes.push(favorite);
    posters.splice(1, 0, { name: "Герой года", items: [favorite, opening] });
  }
  posters.splice(favorite ? 2 : 1, 0, {
    name: "Мой ритм",
    items: [month, night, ...(time ? [time] : [])],
  });
  const turbo = rows.filter((r) => r.mode === 23).length;
  const title =
    Number(night.value) / n >= 0.4
      ? ["Ночная смена", Number(night.value), n, "стартов до 05:00"]
      : heroes.length >= 0.8 * n && top[0].games / heroes.length >= 0.35
        ? ["Верность пику", top[0].games, heroes.length, heroName(top[0].id)]
        : knownModes.length >= 0.8 * n && turbo / knownModes.length >= 0.7
          ? ["Турбо-режим", turbo, knownModes.length, "Turbo"]
          : null;
  if (title && Number(title[2]) >= 30) {
    const badge = make(
      "badge",
      "Твой титул",
      String(title[0]),
      title[1] + " из " + title[2] + " · " + title[3],
      Number(title[2]),
    );
    scenes.push(badge);
    posters.push({ name: "Мой титул", items: [badge, opening] });
  } else
    omitted.push(
      n < 30
        ? "Титул · нужно хотя бы 30 матчей."
        : [
            "Титул · достаточно одного условия.",
            "Ночные старты — " + night.value + " из " + n + " (нужно 40%).",
            heroes.length >= 30 && heroes.length >= 0.8 * n
              ? "Самый частый герой — " +
                heroName(top[0].id) +
                ", " +
                top[0].games +
                " из " +
                heroes.length +
                " (нужно 35%)."
              : "Для титула за героя нужно знать пик в 80% игр и минимум в 30 матчах.",
            "Turbo — " + turbo + " из " + knownModes.length + " (нужно 70%).",
          ].join(" "),
    );
  if (marathon) posters.push({ name: "Матч года", items: [marathon, opening] });
  const last = rows.at(-1)!;
  scenes.push(
    make(
      "last",
      "Последний найденный матч",
      last.heroId ? hero(last) : last.date,
      memory(last),
      1,
    ),
  );
  return { scenes, posters, omitted };
}

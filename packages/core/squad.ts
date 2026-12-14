import { heroName } from "../catalog";
import type { Card, Match } from "./report";
export type Lineup = {
  allies: { hero: number; id?: number; party?: boolean }[];
  enemies: number[];
};
export type Squad = {
  provider?: "STRATZ";
  matches: Map<string, Lineup>;
  names: Map<number, string>;
};
type Game = Match & { date: string };
function frequent<T>(list: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of list) {
    const k = key(item);
    const group = groups.get(k) ?? [];
    group.push(item);
    groups.set(k, group);
  }
  return [...groups.entries()].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]),
  );
}
function score(games: Game[]) {
  const n = games.filter((g) => g.won !== null).length;
  return n
    ? "победы " + games.filter((g) => g.won).length + " из " + n
    : "нет исходов";
}
export function squadStories(rows: Game[], squad?: Squad) {
  const friends: { game: Game; id: number; hero: number; party?: boolean }[] =
    [];
  const combos: { game: Game; pair: string }[] = [];
  const enemies: { game: Game; hero: number }[] = [];
  let covered = 0;
  const cards: Card[] = [];
  for (const game of rows) {
    const lineup = squad?.matches.get(game.matchId);
    if (!lineup || !game.heroId) continue;
    covered++;
    for (const mate of lineup.allies) {
      if (mate.id)
        friends.push({ game, id: mate.id, hero: mate.hero, party: mate.party });
      combos.push({
        game,
        pair: heroName(game.heroId) + " + " + heroName(mate.hero),
      });
    }
    if (game.won !== null)
      for (const hero of lineup.enemies) enemies.push({ game, hero });
  }
  const base = {
    eligible: covered,
    total: rows.length,
    scope: "Составы " + (squad?.provider ?? "OpenDota"),
  };
  const people = frequent(friends, (f) => String(f.id)).filter(
    ([, games]) => games.length >= 2,
  );
  const choices = people.map(([id, list], i) => {
    const games = list.map((f) => f.game);
    const [day, peak] = frequent(games, (g) => g.date)[0];
    const [combo, paired] = frequent(
      list,
      (f) => heroName(f.game.heroId!) + " + " + heroName(f.hero),
    )[0];
    const mins = Math.floor(
      games.reduce((sum, g) => sum + (g.duration ?? 0), 0) / 60,
    );
    const name = squad?.names.get(+id) ?? "Напарник №" + (i + 1);
    return {
      label: name + " · " + games.length,
      value: name,
      eligible: games.length,
      detail:
        score(games) +
        (list.some((f) => f.party)
          ? " · в пати " + list.filter((f) => f.party).length
          : "") +
        (mins
          ? " · " + Math.floor(mins / 60) + " ч " + (mins % 60) + " мин"
          : "") +
        " · " +
        new Set(games.map((g) => g.date)).size +
        " дн.",
      peak: day + " · игр " + peak.length + " · " + score(peak),
      combo: paired.length > 1 ? combo : undefined,
      paired: paired.length,
    };
  });
  if (choices.length) {
    const first = choices[0];
    cards.push({
      ...base,
      kind: "friend",
      title: "Твой тиммейт года",
      value: first.value,
      detail: first.detail,
      choices,
    });
  }
  if (choices[0]?.combo) {
    const best = choices[0];
    cards.push({
      ...base,
      kind: "combo",
      title: "Ваша любимая связка",
      value: choices[0].combo,
      detail: best.value + " · вместе на этих героях " + best.paired + " раз",
      eligible: best.paired,
    });
  }
  if (squad?.provider && choices.length) {
    const party = new Set(
      friends.filter((f) => f.party).map((f) => f.game.matchId),
    );
    if (party.size) {
      const together = rows.filter((g) => party.has(g.matchId));
      cards.push({
        ...base,
        kind: "party",
        title: "В одной группе",
        value: String(party.size),
        detail: "С известными напарниками · " + score(together),
      });
    }
    const byMonth = frequent(friends, (f) => f.game.date.slice(0, 7)).sort(
      ([a], [b]) => a.localeCompare(b),
    );
    const months = byMonth.flatMap(([month, items]) => {
      const [id, list] = frequent(items, (f) => String(f.id))[0];
      const name = squad.names.get(+id);
      if (!name || list.length < 2) return [];
      return [
        {
          label: month,
          value: name,
          eligible: list.length,
          detail:
            month +
            " · вместе " +
            list.length +
            " игр · " +
            score(list.map((f) => f.game)),
        },
      ];
    });
    if (months.length >= 2)
      cards.push({
        ...base,
        kind: "social",
        title: "Кто был рядом",
        ...months[0],
        choices: months,
      });
  }
  const pairs = frequent(combos, (c) => c.pair)
    .filter(([, games]) => games.length >= 2)
    .slice(0, 5)
    .map(([pair, items], i) => ({
      label: "№ " + (i + 1),
      value: pair,
      eligible: items.length,
      detail:
        "В одной команде · " +
        items.length +
        " игр · " +
        score(items.map((x) => x.game)),
    }));
  if (pairs.length)
    cards.push({
      ...base,
      kind: "combo",
      title: "Любимая связка",
      value: pairs[0].value,
      detail: pairs[0].detail,
      choices: pairs,
    });
  const foes = frequent(enemies, (x) => String(x.hero))
    .filter(([, games]) => games.length >= 5)
    .map(([hero, items]) => ({
      hero: heroName(+hero),
      wins: items.filter((i) => i.game.won).length,
      n: items.length,
    }))
    .sort((a, b) => a.wins * b.n - b.wins * a.n || b.n - a.n);
  if (foes.length >= 2) {
    const picks = foes.slice(0, 5).map((f, i) => ({
      label: "№ " + (i + 1),
      opponent: f.hero,
      value: Math.round((f.wins * 100) / f.n) + "%",
      detail:
        "Побед против " +
        f.hero +
        " — " +
        f.wins +
        " из " +
        f.n +
        " · среди " +
        foes.length +
        " героев с 5+ встречами",
      eligible: f.n,
    }));
    cards.push({
      ...base,
      kind: "nightmare",
      title: "Твой ночной кошмар",
      context: "По исходу матча · вся команда противника",
      value: picks[0].opponent,
      detail: picks[0].detail,
      choices: picks,
    });
  }
  return cards;
}

import { parseDocument } from "htmlparser2";
import { findAll, textContent, removeElement } from "domutils";
import { isTag, type Element, type AnyNode } from "domhandler";
import { heroId } from "../catalog";
import { identity, parseSeason } from "../core/schema";

const find = (nodes: AnyNode[], tag: string) =>
  findAll((e) => e.name === tag, nodes);
const text = (el: Element) => textContent(el).trim().replace(/\s+/g, " ");
const headings = [
  "matchid",
  "starttime",
  "duration",
  "kills",
  "deaths",
  "assists",
  "matchoutcome",
  "playerslot",
  "hero",
  "gamemode",
];
const key = (s: string) => s.toLowerCase().replace(/[\s_]/g, "");
function duration(s: string, short = false) {
  if (!s) return null;
  if (short && /^\d+:[0-5]\d$/.test(s))
    return Number(s.split(":")[0]) * 60 + Number(s.slice(-2));
  if (!/^\d+:[0-5]\d:[0-5]\d$/.test(s))
    throw Error("Ожидается длительность Ч:ММ:СС.");
  return s.split(":").reduce((n, k) => 60 * n + Number(k), 0);
}
function integer(s: string) {
  if (!s) return null;
  if (!/^\d+$/.test(s)) throw Error("Некорректное число в таблице.");
  return Number(s);
}
function wrap(
  kind: "dotabuff" | "steam-table",
  accountId: string,
  observations: unknown[],
) {
  if (!observations.length) throw Error("Нет строк матчей.");
  return parseSeason({
    format: "dota-wrapped",
    version: 2,
    accountId,
    createdAt: new Date().toISOString(),
    sources: [
      {
        id: "local",
        kind,
        upstream: null,
        parser: "table-1",
        scope: "saved",
        identity: kind === "dotabuff" ? "matched" : "user-confirmed",
        skipped: 0,
      },
    ],
    observations,
  });
}
const empty = {
  source: "local",
  end: null,
  lobby: null,
  position: null,
  role: null,
  lane: null,
  laneResult: null,
};
function steam([header, ...rows]: string[][], owner?: string) {
  if (!owner)
    throw Error("Для таблицы Steam укажи ID друга или ссылку на профиль.");
  const names = header?.map(key) ?? [];
  if (
    !headings.every((h) => names.includes(h)) ||
    names.includes("") ||
    new Set(names).size !== names.length
  )
    throw Error("Проверь заголовок таблицы Steam Match History.");
  return wrap(
    "steam-table",
    owner,
    rows.map((row, i) => {
      if (row.length !== names.length)
        throw Error("Неверное число ячеек в строке " + (i + 2));
      const cell = (name: string) => row[names.indexOf(name)].trim();
      const stamp = cell("starttime");
      if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d GMT$/.test(stamp))
        throw Error("Ожидается дата Steam в GMT, строка " + (i + 2));
      const slot = cell("playerslot").replace("−", "-");
      const signed = /^-?\d+$/.test(slot) ? Number(slot) : NaN;
      const n = signed < 0 && signed >= -128 ? signed + 256 : signed;
      const team =
        n >= 0 && n <= 4 ? "radiant" : n >= 128 && n <= 132 ? "dire" : null;
      const rawOutcome = integer(cell("matchoutcome"));
      const decided = rawOutcome === 2 || rawOutcome === 3;
      return {
        ...empty,
        matchId: cell("matchid"),
        start: stamp.slice(0, 19).replace(" ", "T") + "Z",
        duration: duration(cell("duration")),
        heroId: heroId(cell("hero")),
        team,
        rawOutcome,
        counted: decided ? true : rawOutcome === 65 ? false : null,
        won:
          decided && team ? (team === "radiant") === (rawOutcome === 2) : null,
        mode: integer(cell("gamemode")),
        kills: integer(cell("kills")),
        deaths: integer(cell("deaths")),
        assists: integer(cell("assists")),
      };
    }),
  );
}
function dotabuff(nodes: AnyNode[], urls: string[], owner?: string) {
  const ids = urls.map((url) =>
    /^https:\/\/(?:www\.)?dotabuff\.com\//i.test(url)
      ? identity(url)?.accountId
      : null,
  );
  const id = ids[0];
  if (!id || ids.some((x) => x !== id) || (owner && id !== owner))
    throw Error("Не совпадает профиль Dotabuff.");
  if (
    /private profile|profile is private|just a moment|captcha|профиль скрыт/i.test(
      textContent(nodes),
    )
  )
    throw Error(
      "Вместо истории сохранена закрытая страница или проверка доступа.",
    );
  const rows = [];
  const hasClass = (e: Element, k: string) =>
    e.attribs.class?.split(/\s+/).includes(k);
  const overview = findAll(
    (e) => hasClass(e, "performances-overview") ?? false,
    nodes,
  );
  const candidates = overview.length
    ? overview.flatMap((el) =>
        el.children.filter(isTag).filter((e) => hasClass(e, "r-row")),
      )
    : find(nodes, "tr");
  for (const tr of candidates) {
    const paths = find(tr.children, "a").map(
      (a) =>
        a.attribs.href?.replace(/^https:\/\/(www\.)?dotabuff\.com/, "") ?? "",
    );
    const matches = new Set(
      paths.flatMap((p) => p.match(/^\/matches\/(\d+)\/?$/)?.slice(1) ?? []),
    );
    if (!matches.size) {
      if (overview.length || find(tr.children, "time").length)
        throw Error("Нет ссылки на матч Dotabuff.");
      continue;
    }
    const times = find(tr.children, "time");
    const cells = (
      overview.length
        ? findAll((e) => hasClass(e, "r-body") ?? false, tr.children)
        : tr.children.filter(isTag)
    ).map(text);
    const stats = cells.find((c) => /^\d+\s*\/\s*\d+\s*\/\s*\d+$/.test(c));
    const resultLinks = find(tr.children, "a").filter((a) =>
      /^(won|lost)$/.test(a.attribs.class ?? ""),
    );
    if (resultLinks.length > 1)
      throw Error("Неоднозначный результат Dotabuff.");
    const result = resultLinks.length
      ? text(resultLinks[0])
      : cells.find((c) => /^(Won Match|Lost Match|Победа|Поражение)$/i.test(c));
    const clock = cells.find((c) => /^\d+:(?:\d\d:)?\d\d$/.test(c));
    const time = times[0]?.attribs.datetime;
    const hero = paths.find((p) => /^\/heroes\/[a-z0-9-]+\/?$/.test(p));
    if (
      matches.size !== 1 ||
      times.length !== 1 ||
      !time ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(time) ||
      !stats ||
      !clock ||
      !result ||
      !hero
    )
      throw Error("Не удалось проверить строку Dotabuff.");
    if (
      resultLinks.length &&
      ((resultLinks[0].attribs.class === "won") !==
        /^(Won|Победа)/i.test(result) ||
        !resultLinks[0].attribs.href?.endsWith("/matches/" + [...matches][0]))
    )
      throw Error("Конфликт результата Dotabuff.");
    const [kills, deaths, assists] = stats.split("/").map(Number);
    rows.push({
      ...empty,
      matchId: [...matches][0],
      heroId: heroId(hero.slice(8)),
      start: new Date(time).toISOString(),
      duration: duration(clock, true),
      kills,
      deaths,
      assists,
      won: /^(Won|Победа)/i.test(result),
      team: null,
      counted: true,
      mode:
        cells
          .map((cell) => cell.trim().toLowerCase())
          .map((c) =>
            /^(?:turbo|турбо)$/.test(c)
              ? 23
              : /^(?:all pick|all draft|рейтинговый all pick)$/.test(c)
                ? 1
                : /^single draft$/.test(c)
                  ? 4
                  : null,
          )
          .find(Boolean) ?? null,
    });
  }
  if (rows.length > 100) throw Error("Слишком много строк Dotabuff.");
  return wrap("dotabuff", id, rows);
}
export function table(raw: string, owner?: string) {
  if (!raw.trimStart().startsWith("<"))
    return steam(
      raw
        .replace(/^\uFEFF/, "")
        .split(/\r?\n/)
        .filter(Boolean)
        .map((r) => r.split("\t")),
      owner,
    );
  const nodes = parseDocument(raw).children;
  for (const el of findAll(
    (e) =>
      ["script", "style", "template", "noscript"].includes(e.name) ||
      e.attribs.hidden !== undefined ||
      e.attribs["aria-hidden"] === "true" ||
      /display\s*:\s*none|visibility\s*:\s*hidden/i.test(e.attribs.style ?? ""),
    nodes,
  ))
    removeElement(el);
  const urls = findAll(
    (e) =>
      (e.name === "link" && e.attribs.rel === "canonical") ||
      (e.name === "meta" && e.attribs.property === "og:url"),
    nodes,
  ).map((e) => e.attribs.href ?? e.attribs.content ?? "");
  if (urls.some((u) => /dotabuff\.com/i.test(u))) {
    if (new TextEncoder().encode(raw).length > 2097152)
      throw Error("Страница Dotabuff больше 2 МиБ.");
    return dotabuff(nodes, urls, owner);
  }
  for (const url of urls) {
    const id = identity(url.replace(/\/gcpd\/570.*$/, ""));
    if (id && id.accountId !== owner)
      throw Error("Другой владелец сохранённой страницы.");
  }
  const tables = find(nodes, "table")
    .map((t) =>
      find(t.children, "tr").map((tr) =>
        tr.children
          .filter(isTag)
          .filter((e) => ["th", "td"].includes(e.name))
          .map(text),
      ),
    )
    .filter((rows) => rows[0]?.some((h) => key(h) === "matchid"));
  if (tables.length !== 1)
    throw Error(
      "Нужна одна таблица Steam Match History с заголовком или страница матчей Dotabuff.",
    );
  return steam(tables[0], owner);
}

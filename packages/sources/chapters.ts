import { parseDocument } from "htmlparser2";
import { findAll, textContent } from "domutils";
import { isTag, type AnyNode } from "domhandler";
import type { Card } from "../core/report";
import { heroId } from "../catalog";

export type ChapterFile = {
  section: "team" | "lanes";
  year: number;
  zone: string;
  cards: Card[];
};
const tags = (nodes: AnyNode[], name: string) =>
  findAll((e) => e.name === name, nodes);
const text = (node: AnyNode | undefined) =>
  node ? textContent(node).replace(/\s+/g, " ").trim() : "";
const part = (nodes: AnyNode[], name: string) => text(tags(nodes, name)[0]);
function rows(nodes: AnyNode[]) {
  return tags(nodes, "tr")
    .map((r) =>
      r.children
        .filter(isTag)
        .filter((c) => c.name === "td")
        .map(text),
    )
    .filter((r) => r.length);
}
function integer(value: string) {
  if (!/^\d{1,5}$/.test(value) || +value > 50000)
    throw Error("Некорректное число игр STRATZ.");
  return +value;
}
function pair(value: string) {
  const names = value.split(" + ");
  return names.length === 2 && names.every((s) => heroId(s))
    ? names
    : undefined;
}
export function readChapters(raw: string): ChapterFile | undefined {
  if (!raw.includes("STRATZ") || !raw.includes("<article>")) return;
  const root = parseDocument(raw).children;
  const title = part(root, "title");
  const team = /^Свои · (\d{4})$/.exec(title);
  const lanes = /^Dota Wrapped · Линии (\d{4})$/.exec(title);
  if (!team && !lanes) return;
  const intro = part(root, "p");
  const year = Number(team?.[1] ?? lanes?.[1]);
  const zone = intro.replace(/^STRATZ · /, "").split(" · ")[0];
  if (zone.length > 90 || !zone) throw Error("Нет часового пояса STRATZ.");
  const cards: Card[] = [];
  const sections = tags(root, "article");
  if (team) {
    const total = integer(/в анализе — (\d+) из/.exec(intro)?.[1] ?? "");
    const table = rows(root).sort((a, b) => integer(b[1]) - integer(a[1]));
    const base = { total, scope: "STRATZ · команда" };
    const choices = table.map(([name, n, party, score, lane]) => {
      const eligible = integer(n);
      if (
        !name ||
        name.length > 100 ||
        eligible > total ||
        integer(party) > eligible ||
        !score ||
        !lane ||
        score.length > 30 ||
        lane.length > 30
      )
        throw Error("Ошибка таблицы напарников.");
      return {
        label: name + " · " + n,
        value: name,
        eligible,
        detail: "В пати " + party + " · победы " + score + " · линия " + lane,
      };
    });
    const best = choices[0];
    if (best && best.eligible >= 2) {
      const lead = sections.find((s) =>
        part(s.children, "label").startsWith("01 /"),
      );
      if (lead && part(lead.children, "h2") === best.value) {
        const details = part(lead.children, "p");
        const days = /играми — (\d+)/.exec(details)?.[1],
          time = /(\d+ ч \d+ мин)/.exec(details)?.[1];
        if (days && time) best.detail += " · " + days + " дн. · " + time;
      }
      cards.push({
        ...base,
        kind: "friend",
        title: "Твой тиммейт года",
        ...best,
        choices,
      });
    }
    for (const a of sections) {
      const label = part(a.children, "label"),
        value = part(a.children, "h2"),
        detail = part(a.children, "p");
      if (
        !/^0[2-7] \/ /.test(label) ||
        !value ||
        value.length > 240 ||
        detail.length > 500
      )
        continue;
      if (label.startsWith("04") && pair(value))
        cards.push({
          ...base,
          kind: "combo",
          title: "Ваша любимая связка",
          value,
          detail,
          eligible: best?.eligible ?? total,
        });
      else
        cards.push({
          ...base,
          kind: "social",
          title: label.slice(5),
          value,
          detail,
          eligible: total,
        });
    }
    const months = tags(root, "summary")
      .map(text)
      .map((line) => line.split(" · "))
      .filter((parts) => parts.length === 3 && parts[1].length <= 100)
      .map(([label, value, n]) => ({
        label,
        value,
        detail: "Больше всего игр вместе · " + n,
        eligible: integer(n),
      }));
    if (months.length)
      cards.push({
        ...base,
        kind: "social",
        title: "Кто был рядом",
        ...months[0],
        choices: months,
      });
  } else {
    const total = tags(root, "summary")
      .map(text)
      .filter((s) =>
        /^(ALL_PICK_RANKED|ALL_PICK|SINGLE_DRAFT|TURBO) · /.test(s),
      )
      .reduce((count, s) => count + integer(s.split(" · ").at(-1) ?? ""), 0);
    if (total <= 0 || total > 50000)
      throw Error("Нет поддерживаемых линий STRATZ.");
    const base = { total, scope: "STRATZ · линии 2×2" };
    const options: NonNullable<Card["choices"]> = [];
    const allies: NonNullable<Card["choices"]> = [];
    for (const a of sections) {
      const label = part(a.children, "small");
      if (!["Соперник · линия", "Союзник · линия"].includes(label)) continue;
      const context = a.children
        .filter((n) => n.type === "text")
        .map(text)
        .find((s) =>
          /^(ALL_PICK_RANKED|ALL_PICK|SINGLE_DRAFT|TURBO) · /.test(s),
        );
      if (!context) continue;
      const description = context
        .replace(/^ALL_PICK(_RANKED)?/, "All Pick")
        .replace(/^SINGLE_DRAFT/, "Single Draft")
        .replace(/^TURBO/, "Turbo");
      const header = tags(a.children, "h3")[0];
      if (!header) continue;
      for (const line of header.children.map(text)) {
        const m = /^(.+?) · (\d+)\/(\d+)(?: \(ничьих: (\d+)\))?$/.exec(line);
        if (!m || !heroId(m[1])) continue;
        const [, hero, w, n, d = "0"] = m;
        const eligible = integer(n);
        if (
          eligible < 5 ||
          eligible > total ||
          integer(w) + integer(d) > eligible
        )
          continue;
        const detail =
          description + " · побед на линии " + w + "/" + n + " · ничьих " + d;
        if (label.startsWith("Союзник"))
          allies.push({
            label: hero + " · " + description,
            value: hero,
            detail,
            eligible,
          });
        else
          options.push({
            label: hero + " · " + description,
            opponent: hero,
            detail,
            eligible,
            value: Math.round((100 * +w) / eligible) + "%",
          });
      }
    }
    if (options.length)
      cards.push({
        ...base,
        kind: "nightmare",
        title: "Твой ночной кошмар",
        context: "По исходу линии · соперники",
        ...options[0],
        eligible: options[0].eligible ?? total,
        choices: options,
      });
    if (allies.length)
      cards.push({
        ...base,
        kind: "combo",
        title: "Лучшая связка на линии",
        ...allies[0],
        eligible: allies[0].eligible ?? total,
        choices: allies,
      });
  }
  if (!cards.length) throw Error("Нет доступных глав в отчёте STRATZ.");
  return { section: team ? "team" : "lanes", year, zone, cards };
}

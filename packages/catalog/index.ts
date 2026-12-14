import names from "./heroes.json";
import aliases from "./aliases.json";
const byId = new Map(Object.entries(names).map(([k, v]) => [Number(k), v]));
const key = (name: string) =>
  name
    .toLowerCase()
    .replace(/^npc_dota_hero_/, "")
    .replace(/[^a-z0-9]/g, "");
const byName = new Map([
  ...Array.from(byId, ([id, name]) => [key(name), id] as const),
  ...Object.entries(aliases).map(([k, v]) => [key(k), v] as const),
]);
byName.set("bexbogg", 150);
byName.set("outworlddestroyer", 76);
export function heroId(value: string) {
  if (/^-?\d+$/.test(value)) {
    const n = Number(value);
    const id = n < 0 && n >= -128 ? n + 256 : n;
    return byId.has(id) ? id : null;
  }
  return byName.get(key(value)) ?? null;
}
export function heroName(id: number) {
  return byId.get(id) ?? "Герой №" + id;
}

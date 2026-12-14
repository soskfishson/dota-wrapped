import { createContext } from "react";
import aliases from "../../packages/catalog/aliases.json";
import { heroId } from "../../packages/catalog";
export const Portraits = createContext(true);
const slugs = new Map(
  Object.entries(aliases)
    .filter(([alias]) => /^npc_dota_hero_[a-z0-9_]+$/.test(alias))
    .map(([alias, id]) => [id, alias.slice("npc_dota_hero_".length)]),
);
export function portrait(name: string) {
  const slug = slugs.get(heroId(name) ?? 0);
  return slug
    ? "https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/" +
        slug +
        ".png"
    : undefined;
}
export const cover =
  "https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/home/radiant_dire5.jpg";
export const banner =
  "https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/home/heroes_full.jpg";

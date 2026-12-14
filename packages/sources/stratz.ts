import { Cooldown, retryTime } from "./limits";
import { z } from "zod";
import { parseSeason, type Season } from "../core/schema";
import type { Squad } from "../core/squad";

const positive = z.int().positive();
const result = z.object({
  season: z.unknown(),
  names: z
    .array(z.tuple([positive, z.string().trim().min(1).max(100)]))
    .max(2000),
  games: z
    .array(
      z.object({
        matchId: z.string().regex(/^[1-9]\d{0,19}$/),
        allies: z
          .array(
            z.object({
              hero: positive,
              id: positive.optional(),
              party: z.boolean().optional(),
            }),
          )
          .length(4),
        enemies: z.array(positive).length(5),
      }),
    )
    .max(1000),
});
export function decodeTeam(
  raw: unknown,
  id: string,
  year: number,
  zone: string,
) {
  const input = result.parse(raw);
  const season = parseSeason(input.season, id);
  if (
    season.social?.year !== year ||
    season.social.zone !== zone ||
    season.sources.length !== 1 ||
    season.sources[0].kind !== "stratz" ||
    season.observations.length > 1000
  )
    throw Error("Некорректный сезон STRATZ");
  const heroes = new Map(season.observations.map((g) => [g.matchId, g.heroId]));
  const squad: Squad = {
    matches: new Map(),
    names: new Map(input.names),
    provider: "STRATZ",
  };
  for (const { matchId, allies, enemies } of input.games) {
    const hero = heroes.get(matchId);
    if (
      !hero ||
      squad.matches.has(matchId) ||
      new Set([hero, ...allies.map((p) => p.hero), ...enemies]).size !== 10
    )
      throw Error("Ошибка состава STRATZ");
    squad.matches.set(matchId, { allies, enemies });
  }
  return { season, squad };
}
export async function fetchTeam(
  origin: string,
  id: string,
  year: number,
  zone: string,
  signal: AbortSignal,
) {
  const url = new URL("/season", origin);
  url.search = new URLSearchParams({ id, year: String(year), zone }).toString();
  const res = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(165000)]),
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
  const kind = res.headers.get("X-Season-Limit");
  const retry = res.headers.get("Retry-After");
  const limit =
    res.status === 429 || kind === "quota" || (res.status === 503 && retry)
      ? new Cooldown(retryTime(retry), "STRATZ", kind === "busy")
      : undefined;
  if (!res.ok) throw limit ?? Error("Нет ответа STRATZ");
  return { ...decodeTeam(await res.json(), id, year, zone), limit };
}
export function combine(history: Season | undefined, details: Season) {
  if (!history) return details;
  if (history.accountId !== details.accountId)
    throw Error("Другой профиль STRATZ");
  return parseSeason(
    {
      ...history,
      sources: [...history.sources, ...details.sources],
      observations: [...history.observations, ...details.observations],
    },
    history.accountId,
  );
}

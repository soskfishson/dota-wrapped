import { retryTime } from "../../packages/sources/limits.ts";
import { readFileSync } from "node:fs";
import { exchange } from "../../lanes/exchange.mjs";
import { classify } from "../../lanes/core.mjs";
const query = readFileSync(
  new URL("../../lanes/team.graphql", import.meta.url),
  "utf8",
);
const valid = (n) => Number.isSafeInteger(n) && n > 0;
const pageSize = 20;
class Limited extends Error {
  constructor(until) {
    super("Request limit");
    this.until = until;
  }
}
function throttled(error) {
  const code = error?.extensions?.code;
  return (
    [
      "RATE_LIMITED",
      "RATE_LIMIT_EXCEEDED",
      "TOO_MANY_REQUESTS",
      "THROTTLED",
      429,
      "429",
    ].includes(code) ||
    /rate[ _-]?limit|too many requests|request limit exceeded/i.test(
      error?.message ?? "",
    )
  );
}

// Keep account numbers server-side. Local aliases are unique only within this response.
function lineups(rows, season) {
  const accepted = new Set(season.observations.map((r) => Number(r.matchId)));
  const aliases = new Map(),
    names = new Map(),
    games = [];
  for (const m of rows) {
    if (!accepted.delete(m.id) || classify(m).reason === "roster") continue;
    const self = m.players.find((p) => p.playerSlot === m.me[0].playerSlot);
    const allies = [],
      enemies = [];
    for (const p of m.players) {
      if (p === self) continue;
      if (p.isRadiant !== self.isRadiant) {
        enemies.push(p.heroId);
        continue;
      }
      const id = p.steamAccountId;
      const mate = { hero: p.heroId };
      if (
        valid(id) &&
        id < 4294967295 &&
        m.players.filter((q) => q.steamAccountId === id).length === 1
      ) {
        if (!aliases.has(id)) aliases.set(id, aliases.size + 1);
        mate.id = aliases.get(id);
        const name = p.steamAccount?.name?.trim();
        if (name && !names.has(mate.id)) names.set(mate.id, name.slice(0, 100));
        if (
          Number.isSafeInteger(self.partyId) &&
          self.partyId >= 0 &&
          self.partyId === p.partyId &&
          m.players.every(
            (q) => q.partyId !== self.partyId || q.isRadiant === self.isRadiant,
          )
        )
          mate.party = true;
      }
      allies.push(mate);
    }
    games.push({ matchId: String(m.id), allies, enemies });
  }
  const counts = new Map();
  for (const g of games)
    for (const m of g.allies)
      if (m.id) counts.set(m.id, (counts.get(m.id) || 0) + 1);
  return {
    games,
    names: [...names].filter(([alias]) => counts.get(alias) > 1),
  };
}

export async function collectSeason(id, year, zone, read, signal, pace = 850) {
  const fmt = new Intl.DateTimeFormat("en", {
    timeZone: zone,
    year: "numeric",
  });
  const rows = [],
    seen = new Set();
  let limitedUntil;
  let partial = true,
    previous = Infinity,
    first;
  for (let skip = 0; skip < 1000; skip += pageSize) {
    try {
      if (skip && pace)
        await new Promise((resolve) => setTimeout(resolve, pace));
      signal.throwIfAborted();
      const page = await read({ id, skip, take: pageSize }, signal);
      if (!Array.isArray(page) || page.length > pageSize)
        throw Error("Invalid page");
      if (!skip) first = page.map((m) => m.id).join(",");
      for (const m of page) {
        if (
          !valid(m?.id) ||
          !valid(m.startDateTime) ||
          m.startDateTime > previous ||
          seen.has(m.id) ||
          !Array.isArray(m.players) ||
          !Array.isArray(m.me) ||
          m.players.length === 1
        )
          throw Error("Unstable page");
        previous = m.startDateTime;
        seen.add(m.id);
        if (Number(fmt.format(previous * 1000)) === year) rows.push(m);
      }
      if (!page.length || Number(fmt.format(previous * 1000)) < year) {
        if (
          skip &&
          first !==
            (await read({ id, skip: 0, take: pageSize }, signal))
              .map((m) => m.id)
              .join(",")
        )
          throw Error("Changed history");
        partial = false;
        break;
      }
    } catch (e) {
      if (!rows.length || signal.aborted) throw e;
      if (e instanceof Limited) limitedUntil = e.until;
      break;
    }
  }
  const season = exchange(rows, id, year, zone, true, partial);
  return { season, ...lineups(rows, season), limitedUntil };
}
export function service({ token, origin, request = fetch, pace }) {
  if (
    !token ||
    !origin ||
    new URL(origin).origin !== origin ||
    origin === "null"
  )
    throw Error("Set STRATZ_API_TOKEN and SITE_ORIGIN");
  const active = new Set();
  let pauseUntil = 0,
    windowStart = 0,
    budget = 0;
  const cache = new Map();
  async function read(variables, signal) {
    if (pauseUntil > Date.now()) throw new Limited(pauseUntil);
    if (Date.now() - windowStart >= 60000) {
      windowStart = Date.now();
      budget = 0;
    }
    if (++budget > 55) throw new Limited(windowStart + 60000);
    const response = await request("https://api.stratz.com/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "STRATZ_API",
        Authorization: "Bearer " + token,
      },
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      body: JSON.stringify({ query, variables }),
    });
    const retry = response.headers.get("Retry-After");
    function pause() {
      pauseUntil = Math.max(pauseUntil, retryTime(retry));
      throw new Limited(pauseUntil);
    }
    if (response.status === 429 || (response.status === 503 && retry)) pause();
    if (!response.ok) throw Error("Provider error");
    const payload = await response.json();
    if (Array.isArray(payload.errors) && payload.errors.some(throttled))
      pause();
    if (payload.errors?.length) throw Error("GraphQL error");
    return payload.data?.player?.matches;
  }
  return async (req) => {
    const url = new URL(req.url);
    if (req.method === "GET" && url.pathname === "/health")
      return new Response("ok");
    const headers = {
      "Access-Control-Expose-Headers": "Retry-After, X-Season-Limit",
      "Access-Control-Allow-Origin": origin,
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    function limit(until, kind = "quota") {
      headers["Retry-After"] = String(
        Math.max(1, Math.ceil((until - Date.now()) / 1000)),
      );
      headers["X-Season-Limit"] = kind;
    }
    const fail = (status) => new Response(null, { status, headers });
    if (
      req.method !== "GET" ||
      url.pathname !== "/season" ||
      req.headers.get("Origin") !== origin
    )
      return fail(403);
    const id = Number(url.searchParams.get("id")),
      year = Number(url.searchParams.get("year")),
      zone = url.searchParams.get("zone");
    if (
      !valid(id) ||
      id >= 4294967295 ||
      !Number.isInteger(year) ||
      year < 2011 ||
      year > new Date().getUTCFullYear() + 1 ||
      !zone ||
      zone.length > 90
    )
      return fail(400);
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
    } catch {
      return fail(400);
    }
    const key = JSON.stringify([id, year, zone]);
    for (const [k, v] of cache) if (v.expires <= Date.now()) cache.delete(k);
    const hit = cache.get(key);
    if (hit?.expires > Date.now()) return Response.json(hit.data, { headers });
    if (pauseUntil > Date.now()) {
      limit(pauseUntil);
      return fail(429);
    }
    if (active.size >= 2 || active.has(key)) {
      limit(Date.now() + 10000, "busy");
      return fail(429);
    }
    active.add(key);
    try {
      const data = await collectSeason(
        id,
        year,
        zone,
        read,
        AbortSignal.any([req.signal, AbortSignal.timeout(90000)]),
        pace,
      );
      if (data.limitedUntil) limit(data.limitedUntil);
      if (!data.season.sources[0].partial) {
        if (cache.size >= 20) cache.delete(cache.keys().next().value);
        cache.set(key, { data, expires: Date.now() + 300000 });
      }
      return Response.json(data, { headers });
    } catch (e) {
      if (e instanceof Limited) {
        limit(e.until);
        return fail(429);
      }
      return fail(502);
    } finally {
      active.delete(key);
    }
  };
}
if (import.meta.main)
  Bun.serve({
    hostname: process.env.HOST || "127.0.0.1",
    port: Number(process.env.PORT || 8787),
    idleTimeout: 110,
    fetch: service({
      token: process.env.STRATZ_API_TOKEN || process.env.STRATZ_API_KEY,
      origin: process.env.SITE_ORIGIN,
    }),
  });

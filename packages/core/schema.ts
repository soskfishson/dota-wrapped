import { z } from "zod";
z.config({ jitless: true });
const base = 76561197960265728n;
const uint = (max: bigint) =>
  z
    .string()
    .regex(/^[1-9]\d{0,19}$/)
    .refine((v) => /^\d{1,20}$/.test(v) && BigInt(v) <= max);
const account = uint(4294967295n);
export function identity(input: string) {
  if (input.length > 2048) return null;
  const raw = input.trim();
  const url =
    /^https:\/\/(?:www\.)?(?:(steamcommunity\.com)(?::443)?\/profiles\/(\d{17})|(?:opendota\.com|stratz\.com|dotabuff\.com)(?::443)?\/players\/(\d{1,10})(?:\/matches)?)\/?(?:[?#].*)?$/i.exec(
      raw,
    );
  const digits = url?.[2] ?? url?.[3] ?? raw;
  if (!/^[1-9]\d{0,16}$/.test(digits)) return null;
  const id = BigInt(digits) - (digits.length === 17 ? base : 0n);
  return account.safeParse(String(id)).success
    ? { accountId: String(id), steamId: String(id + base) }
    : null;
}
const scopes = {
  opendota: "visible-pages",
  stratz: "visible-pages",
  "steam-table": "saved",
  dotabuff: "saved",
  belowminus: "saved",
  replay: "selected-files",
  gsi: "recorded-sessions",
} as const;
const kind = z.enum(Object.keys(scopes) as (keyof typeof scopes)[]);
const label = z.string().trim().min(1).max(100);
const count = z.int().nonnegative();
const source = z
  .strictObject({
    id: label,
    kind,
    upstream: kind.nullable(),
    parser: label,
    identity: z.enum(["matched", "user-confirmed"]),
    scope: label,
    skipped: count,
    partial: z.boolean().optional(),
  })
  .refine((s) => s.scope === scopes[s.kind]);
const instant = z.iso.datetime().transform((v) => new Date(v).toISOString());
const fields = z.strictObject({
  source: label,
  matchId: uint(18446744073709551615n),
  heroId: z.int().positive().nullable(),
  start: instant.nullable(),
  end: instant.nullable(),
  duration: count.nullable(),
  team: z.enum(["radiant", "dire"]).nullable(),
  won: z.boolean().nullable(),
  kills: count.nullable(),
  deaths: count.nullable(),
  assists: count.nullable(),
  mode: count.nullable(),
  lobby: count.nullable(),
});
const extra = z.object({
  counted: z.boolean().nullable(),
  position: z.int().min(1).max(5).nullable(),
  role: z.enum(["core", "support"]).nullable(),
  lane: z.enum(["top", "mid", "bottom"]).nullable(),
  laneResult: z.enum(["win", "draw", "loss"]).nullable(),
});
const enriched = fields.extend({
  ...extra.shape,
  rawOutcome: count.nullable().default(null),
  partner: z.int().positive().nullable().default(null),
  opponents: z
    .string()
    .regex(/^[1-9]\d{0,7},[1-9]\d{0,7}$/)
    .nullable()
    .default(null)
    .transform((value) => {
      if (!value) return null;
      const [a, b] = value.split(",").map(Number);
      return a === b ? null : [a, b].sort((a, b) => a - b).join(",");
    }),
});
export type Observation = z.infer<typeof enriched>;
const header = {
  format: z.literal("dota-wrapped"),
  accountId: account,
  createdAt: instant,
  sources: z.array(source).max(256),
};
const social = z
  .strictObject({
    year: z.int().min(2011).max(9999),
    zone: label,
    total: count,
    eligible: count,
    party: count,
    together: count,
    days: count,
    trio: count,
    switches: count,
    recovered: count,
    lost: count,
  })
  .refine(
    (s) =>
      s.recovered <= s.lost &&
      s.lost <= s.together &&
      s.days <= s.together &&
      s.together <= s.eligible &&
      s.trio <= s.party &&
      s.party <= s.eligible &&
      s.eligible <= s.total,
  );
const schema = z.discriminatedUnion("version", [
  z.strictObject({
    ...header,
    version: z.literal(1),
    observations: z.array(fields).max(50000),
  }),
  z.strictObject({
    ...header,
    version: z.literal(2),
    social: social.optional(),
    observations: z.array(enriched).max(50000),
  }),
]);
export function parseSeason(input: unknown, owner?: string) {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw Error("Неверный формат истории. Нужен dota-wrapped v1 или v2.");
  const data = parsed.data;
  if (owner && owner !== data.accountId)
    throw Error("История другого игрока. Сначала очисти данные.");
  const ids = new Set(data.sources.map((s) => s.id));
  if (ids.size !== data.sources.length)
    throw Error("Повторяется код источника.");
  const observations = data.observations.map((r): Observation => {
    if (!ids.has(r.source) || (r.start && r.end && r.end < r.start))
      throw Error("Ошибка источника или дат матча.");
    return {
      rawOutcome: null,
      opponents: null,
      partner: null,
      counted: null,
      position: null,
      role: null,
      lane: null,
      laneResult: null,
      ...r,
    };
  });
  if (
    data.version === 2 &&
    data.social &&
    data.social.total !== observations.length
  )
    throw Error("Размер отчёта команды не совпадает с историей.");
  return {
    ...data,
    version: 2 as const,
    observations,
    social: data.version === 2 ? data.social : undefined,
  };
}
export type Season = ReturnType<typeof parseSeason>;
export const maxBytes = 20 * 1024 * 1024;

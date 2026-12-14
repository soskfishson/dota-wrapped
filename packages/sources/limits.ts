export type Provider = "OpenDota" | "STRATZ";
export function retryTime(value: string | null, now = Date.now()) {
  const time =
    value && /^\d+$/.test(value)
      ? now + Number(value) * 1000
      : Date.parse(value ?? "");
  return Number.isFinite(time) && time > now && time <= 8640000000000000
    ? time
    : now + 60000;
}
export class Cooldown extends Error {
  readonly until: number;
  readonly provider: Provider;
  constructor(until: number, provider: Provider = "OpenDota", busy = false) {
    const time = new Date(until).toLocaleString("ru", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    super(
      (busy ? "Сервер STRATZ занят." : "Лимит запросов " + provider + ".") +
        " Повтори после " +
        time +
        " по местному времени.",
    );
    this.until = until;
    this.provider = provider;
  }
}

import demo from "./demo.json";
// Synthetic matches are used only in the explicitly selected demo.
export function example(zone: string) {
  const observations = Array.from({ length: 72 }, (_, i) => {
    const slot = i % 6;
    const position = slot < 4 ? 3 : 1 + (i % 5);
    const heroId =
      slot < 4 || slot === 5 ? (i < 36 ? 74 : 14) : [1, 2, 5, 131, 138][i % 5];
    const month = [3, 8, 13, 22, 25, 33, 37, 44, 47, 59, 68, 72].findIndex(
      (end) => i < end,
    );
    const start = new Date(
      Date.UTC(
        2026,
        month,
        i >= 48 && i < 54 ? 11 : 1 + ((i * 7) % (month === 11 ? 10 : 27)),
        i >= 48 && i < 54 ? (i - 48) * 2 + 9 : (i * 5 + Math.floor(i / 4)) % 24,
        (i * 17) % 60,
      ),
    );
    return {
      ...demo.observations[i % 8],
      matchId: String(8000001 + i),
      start: start.toISOString(),
      heroId,
      mode: slot < 4 ? 22 : 23,
      lobby: slot < 4 ? 7 : 0,
      team: "radiant",
      position,
      role: position < 4 ? "core" : "support",
      lane: position === 3 ? "top" : null,
      opponents: position === 3 ? (i % 2 ? "8,30" : "23,48") : null,
      laneResult:
        position === 3 ? (i % 7 === 0 ? "draw" : i % 2 ? "loss" : "win") : null,
      won: i % 2 !== 0,
      counted: true,
      duration: 1600 + i * 25,
      kills: i % 19,
      deaths: i % 8,
      assists: i % 23,
    };
  });
  return {
    ...demo,
    version: 2,
    observations,
    sources: [
      {
        ...demo.sources[0],
        kind: "stratz",
        scope: "visible-pages",
        upstream: null,
        parser: "fiction",
      },
    ],
    social: {
      year: 2026,
      zone,
      total: 72,
      eligible: 70,
      party: 26,
      together: 20,
      days: 12,
      trio: 6,
      switches: 2,
      recovered: 3,
      lost: 5,
    },
  };
}

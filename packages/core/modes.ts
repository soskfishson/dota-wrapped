export const modeNames = {
  1: "All Pick",
  4: "Single Draft",
  23: "Turbo",
} as const;
export function seasonMode(id: number | null) {
  // STRATZ ALL_PICK_RANKED and OpenDota All Draft share code 22.
  if (id === 22 || id === 1) return 1;
  if (id === 4 || id === 23) return id;
  return null;
}
export function mode(id: number | null) {
  const key = seasonMode(id);
  return key ? modeNames[key] : "Вне выборки";
}

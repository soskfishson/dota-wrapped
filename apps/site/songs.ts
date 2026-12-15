import type { Card } from "../../packages/core/report";

const streaming =
  "℗ 2021 Streaming Club · эксклюзивная лицензия Rhymes Music Inc.";
const soyuz = "℗ 2023 Союз Мьюзик";
const fence = "℗ 2026 The Fence";
export const tracks = {
  fan: {
    title: "Почему ты еще не фанат?",
    video: "2unj_28yW8M",
    credit: streaming,
  },
  water: { title: "в аквапарке", video: "h3PdMD4WE9I", credit: fence },
  cowboy: { title: "современный ковбой", video: "h0NO_h4Uq8E", credit: fence },
  alone: {
    title: "всем на меня наплевать",
    video: "0xCkt3xuU-Q",
    credit: fence,
  },
  tp: { title: "Тп на аме", video: "7mvsDGLyuCU", credit: streaming },
  crowe: { title: "Рассел кроу", video: "sHn836ZB6sg", credit: soyuz },
  axe: { title: "Мой топор", video: "32A7UBmoPN0", credit: soyuz },
  sorry: {
    title: "прости я не знаю",
    video: "fvJREjH7GUs",
    credit: "Официальный канал исполнителя",
  },
  gym: { title: "Качалка", video: "7cIVLb9qPQY", credit: soyuz },
  party: {
    title: "В этой оу е",
    video: "1PcNTj49Yu0",
    credit: "℗ 2025 Союз Мьюзик",
  },
  thief: { title: "Ну и что, что я вор?", video: "mdyoqCeBPxc", credit: soyuz },
  strong: {
    title: "Как же он силен",
    video: "kTEwuw9vgu8",
    credit: "Союз Мьюзик",
  },
  you: { title: "А ты?", video: "QsHW_pp4v8M", credit: streaming },
};
export type Song = keyof typeof tracks;

export const themes = {
  opening: "fan",
  time: "water",
  month: "water",
  guess: "cowboy",
  first: "cowboy",
  night: "alone",
  date: "tp",
  timeline: "tp",
  score: "crowe",
  modes: "crowe",
  role: "axe",
  positions: "axe",
  nightmare: "sorry",
  pairs: "sorry",
  marathon: "gym",
  kda: "gym",
  record: "gym",
  records: "gym",
  ally: "party",
  friend: "party",
  combo: "party",
  party: "party",
  social: "party",
  swap: "thief",
  draft: "thief",
  pick: "thief",
  favorite: "strong",
  top: "strong",
  badge: "strong",
  last: "you",
} satisfies Record<Card["kind"], Song>;

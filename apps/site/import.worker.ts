import { readChapters } from "../../packages/sources/chapters";
import { maxBytes, parseSeason } from "../../packages/core/schema";
import { table } from "../../packages/sources/tables";
import { replay, replaySeason } from "../../packages/sources/replay";

async function read(files: File[], owner?: string) {
  const file = files[0];
  if (files.length > 50000) throw Error("Выбери не более 50 000 файлов.");
  if (files.every((f) => /\.dem$/i.test(f.name))) {
    if (!owner) throw Error("Укажи ID игрока для реплеев.");
    const rows = [];
    for (const f of files) {
      try {
        rows.push(
          await replay(
            async (a, n) =>
              new Uint8Array(await f.slice(a, a + n).arrayBuffer()),
            f.size,
            owner,
          ),
        );
      } catch (e) {
        if (files.length === 1) throw e;
      }
      postMessage({
        progress: rows.length + " из " + files.length + " реплеев прочитано",
      });
    }
    if (!rows.length)
      throw Error("Нет подходящих реплеев. Проверь ID и формат .dem.");
    return replaySeason(owner, rows, files.length - rows.length);
  }
  if (files.length !== 1)
    throw Error("Загружай таблицы и JSON по одному файлу.");
  if (/\.(bz2|zip|gz|xz)$/i.test(file.name))
    throw Error("Сначала распакуй реплей в .dem.");
  const json = /\.json$/i.test(file.name);
  if (file.size > (json ? maxBytes : 32 * 1024 * 1024))
    throw Error(json ? "Файл больше 20 МиБ." : "Таблица больше 32 МиБ.");
  const raw = await file.text();
  return json ? parseSeason(JSON.parse(raw), owner) : table(raw, owner);
}
self.onmessage = async ({
  data,
}: {
  data: { files: File[]; owner?: string };
}) => {
  try {
    if (
      data.files.length <= 2 &&
      data.files.every(
        (f) => /\.html?$/i.test(f.name) && f.size <= 2 * 1024 * 1024,
      )
    ) {
      const chapters = [];
      for (const file of data.files) {
        const pack = readChapters(await file.text());
        if (pack) chapters.push(pack);
      }
      if (chapters.length === data.files.length && chapters.length) {
        postMessage({ chapters });
        return;
      }
    }
    postMessage({ season: await read(data.files, data.owner) });
  } catch (e) {
    postMessage({
      error:
        e instanceof SyntaxError
          ? "Неверный формат JSON."
          : e instanceof Error
            ? e.message
            : "Не удалось прочитать файл.",
    });
  }
};

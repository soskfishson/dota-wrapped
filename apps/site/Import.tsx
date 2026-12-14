import { merge, report } from "../../packages/core/report";
import type { Season } from "../../packages/core/schema";
export function Transfer({
  load,
  paste,
  setPaste,
}: {
  load: (files: File[]) => void;
  paste: string;
  setPaste: (value: string) => void;
}) {
  function send(text: string) {
    if (text.trim()) load([new File([text], "steam.tsv")]);
  }
  return (
    <details
      className="transfer"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer.files.length) load(Array.from(e.dataTransfer.files));
        else
          send(
            e.dataTransfer.getData("text/html") ||
              e.dataTransfer.getData("text/plain"),
          );
      }}
    >
      <summary>Как добавить закрытую историю Steam?</summary>
      <ol>
        <li>
          Введи ID друга выше. Открой{" "}
          <a
            href="https://steamcommunity.com/my/gcpd/570?category=Matches&tab=PlayerMatchHistory"
            target="_blank"
            rel="noreferrer"
          >
            Steam · Match History ↗
          </a>
          . Входи в аккаунт только на Steam.
        </li>
        <li>
          Нажимай «Загрузить ещё» до начала нужного года и немного раньше.
        </li>
        <li>
          Сохрани страницу целиком (Ctrl+S) и выбери основной HTML. Или перетащи
          сюда таблицу с заголовками, либо вставь её ниже.
        </li>
      </ol>
      <textarea
        aria-label="Таблица Steam"
        value={paste}
        onChange={(e) => setPaste(e.target.value)}
        placeholder="MatchID     StartTime     Duration …"
      />
      <button disabled={!paste.trim()} onClick={() => send(paste)}>
        Проверить таблицу
      </button>
      <p>
        Также принимаются TSV, JSON, сохранённый список матчей Dotabuff и
        несколько распакованных .dem с твоим участием.
      </p>
    </details>
  );
}
export function Preview({
  file,
  existing,
  year,
  zone,
  cancel,
  commit,
}: {
  file: Season;
  existing: ReturnType<typeof merge>;
  year: number;
  zone: string;
  cancel: () => void;
  commit: () => void;
}) {
  const incoming = merge([file]);
  const stats = report(incoming, year, zone);
  const added = Array.from(incoming.groups.keys()).filter(
    (id) => !existing.groups.has(id),
  ).length;
  const steam = file.sources.some((s) => s.kind === "steam-table");
  return (
    <section className="panel preview">
      <small>ПРОВЕРКА ИСТОРИИ · {file.accountId}</small>
      <h2>{file.sources[0]?.kind}</h2>
      <p>
        Новых матчей — {added}. Повторов — {file.observations.length - added}.
        Без даты старта — {incoming.highlights.length + incoming.undated}.
      </p>
      <p>
        За {year} год — {stats.n}.{" "}
        {stats.first && stats.first + " — " + stats.last}. Без K/D/A —{" "}
        {stats.n - stats.kda}, без героя — {stats.n - stats.known}, без
        результата — {stats.n - stats.wins - stats.losses}, без зачёта —{" "}
        {stats.unscored}.
      </p>
      {steam && (
        <p>
          В таблице Steam нет ID владельца. Подтверди, что это матчи выбранного
          игрока. {file.observations.length === 20 && "Только 20 строк. "}
          История может быть неполной. Загрузи более ранние матчи и сохрани
          страницу целиком.
        </p>
      )}
      <div className="actions">
        <button onClick={cancel}>Отмена</button>
        <button className="primary" onClick={commit}>
          Подтвердить ID {file.accountId}
        </button>
      </div>
    </section>
  );
}

import { fetchTeam, combine } from "../../packages/sources/stratz";
const seasonApi = document.querySelector<HTMLMetaElement>(
  'meta[name="season-api"]',
)?.content;
import type { ChapterFile } from "../../packages/sources/chapters";
import type { Squad } from "../../packages/core/squad";
import ImportWorker from "./import.worker?worker&inline";

import { cover, Portraits, banner } from "./visuals";
import "@fontsource-variable/oswald";
import { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "@fontsource-variable/unbounded";
import "./style.css";
import "./motion.css";
import {
  identity,
  parseSeason,
  maxBytes,
  type Season,
} from "../../packages/core/schema";
import { Preview, Transfer } from "./Import";
import {
  filters,
  type Filter,
  merge,
  report,
  calendar,
} from "../../packages/core/report";
import {
  scan,
  peerNames,
  cursor,
  BudgetReached,
  Cooldown,
} from "../../packages/sources/opendota";
import { example } from "../../fixtures/rich";
import { heroName } from "../../packages/catalog";
import { Story } from "./Story";

function matches(n: number) {
  switch (new Intl.PluralRules("ru").select(n)) {
    case "one":
      return "матч";
    case "few":
      return "матча";
    default:
      return "матчей";
  }
}
const zones = Array.from(
  new Set([
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    "UTC",
    ...Intl.supportedValuesOf("timeZone"),
  ]),
);
function App() {
  const [raw, input] = useState("");
  const [paste, setPaste] = useState("");
  const player = identity(raw);
  const [zone, setZone] = useState(zones[0]);
  const current = calendar(zone)(new Date()).year;
  const preview = location.hash === "#demo-nightmare";
  const [year, setYear] = useState(preview ? 2026 : current);
  const [pending, stage] = useState<Season>();
  const [filter, setFilter] = useState<Filter>("all");
  const [files, save] = useState<Season[]>(() =>
    preview ? [parseSeason(example(zone))] : [],
  );
  const [supplements, setSupplements] = useState<ChapterFile[]>([]);
  const [squad, setSquad] = useState<
    Squad & { year?: number; otherYears?: Squad }
  >();
  const [remote, setRemote] = useState<Season>();
  const [portraits, setPortraits] = useState(true);
  const [demo, setDemo] = useState(preview);
  const [view, show] = useState<"data" | "story" | "summary">(
    preview ? "story" : "data",
  );
  const [{ notice, limited }, setNotice] = useState({
    notice: "",
    limited: false,
  });
  function tell(notice: string, limited = false) {
    setNotice({ notice, limited });
  }
  const [error, warn] = useState("");
  const [busy, work] = useState<"scan" | "file" | null>(null);
  const pagesRef = useRef(cursor());
  const [more, offer] = useState(false);
  const [provider, chooseProvider] = useState(seasonApi ? "auto" : "OpenDota");
  const limits = useRef(new Map<string, Cooldown>());
  const controller = useRef<AbortController | null>(null);
  const worker = useRef<Worker | null>(null);
  const data = useMemo(
    () => merge(remote ? [remote, ...files] : files),
    [remote, files],
  );
  const stats = useMemo(
    () =>
      report(
        data,
        year,
        zone,
        new Date(),
        filter,
        squad?.year && squad.year !== year ? squad.otherYears : squad,
      ),
    [data, year, zone, filter, squad],
  );
  const extras = useMemo(
    () =>
      filter === "all"
        ? supplements
            .filter((s) => s.year === year && s.zone === zone)
            .flatMap((s) => s.cards)
        : [],
    [supplements, filter, year, zone],
  );
  const scenes = useMemo(() => {
    if (!extras.length) return stats.scenes;
    const cards = stats.scenes.filter(
      (c) => !(extras.some((e) => e.kind === "friend") && c.kind === "friend"),
    );
    const at = cards.findIndex((c) =>
      ["combo", "nightmare", "swap", "draft", "last"].includes(c.kind),
    );
    cards.splice(at < 0 ? cards.length : at, 0, ...extras);
    return cards;
  }, [stats, extras]);
  const ready = !!remote || !!files.length;
  function stop() {
    if (!worker.current) {
      controller.current?.abort();
      pagesRef.current = cursor();
      offer(false);
    }
    worker.current?.terminate();
    worker.current = null;
    work(null);
  }
  function reset() {
    stop();
    pagesRef.current = cursor();
    offer(false);
    save([]);
    stage(undefined);
    setFilter("all");
    setRemote(undefined);
    setSquad(undefined);
    setSupplements([]);
    setDemo(false);
    setPortraits(true);
    show("data");
    tell("");
    warn("");
    input("");
    setPaste("");
    setYear(current);
  }
  async function lookup(resume = false) {
    if (busy) return;
    if (!player) {
      warn(
        "Укажи числовой ID друга или ссылку на профиль Steam /profiles/…, OpenDota, STRATZ или Dotabuff.",
      );
      return;
    }
    for (const [name, limit] of limits.current)
      if (limit.until <= Date.now()) limits.current.delete(name);
    const wantOpen = provider !== "STRATZ";
    const wantTeam = !!seasonApi && provider !== "OpenDota";
    const useOpen = wantOpen && !limits.current.has("OpenDota");
    const useTeam = wantTeam && !limits.current.has("STRATZ");
    function guidance() {
      const blocked = [...limits.current.values()].filter(
        (e) => e.provider === provider || provider === "auto",
      );
      if (!blocked.length) return "";
      const alt = blocked[0].provider === "OpenDota" ? "STRATZ" : "OpenDota";
      const tip =
        seasonApi && provider !== "auto" && !limits.current.has(alt)
          ? "Выбери " + alt + " в источниках."
          : !seasonApi || limits.current.size === 2
            ? "Можно загрузить историю Steam или подождать."
            : "";
      return [...blocked.map((e) => e.message), tip].join(" ").trim();
    }
    if (!useOpen && !useTeam) {
      tell(guidance(), true);
      return;
    }
    const run = new AbortController();
    controller.current = run;
    work("scan");
    warn("");
    tell("Ищем матчи…");
    if (!resume) {
      setRemote(undefined);
      setSquad(undefined);
      pagesRef.current = cursor();
    }
    offer(false);
    let pages = pagesRef.current.fingerprints.size;
    let message = "";
    const details =
      useTeam && seasonApi
        ? fetchTeam(seasonApi, player.accountId, year, zone, run.signal).catch(
            (e: unknown) => {
              if (e instanceof Cooldown && !run.signal.aborted)
                limits.current.set(e.provider, e);
              return null;
            },
          )
        : null;
    if (useOpen)
      try {
        if (files.reduce((n, f) => n + f.sources.length, 0) >= 256)
          throw Error("Лимит источников.");
        for await (const season of scan(
          player.accountId,
          run.signal,
          undefined,
          pagesRef.current,
          50000 - files.reduce((n, f) => n + f.observations.length, 0),
        )) {
          if (run.signal.aborted) return;

          setRemote(season);
          const hint = guidance();
          tell(
            [hint, "OpenDota · загружено страниц — " + ++pages]
              .filter(Boolean)
              .join(" "),
            !!hint,
          );
        }
        message = pages
          ? "Достигнут конец открытого списка. История может быть неполной."
          : "OpenDota не вернула открытых матчей.";
      } catch (e) {
        if (run.signal.aborted) return;
        if (e instanceof BudgetReached) offer(true);
        if (e instanceof Cooldown) {
          limits.current.set(e.provider, e);
          message = pages ? "OpenDota загрузила часть матчей." : "";
        } else
          message =
            "Поиск OpenDota не завершён. " +
            (e instanceof Error ? e.message : "Ошибка загрузки.");
      }
    if (run.signal.aborted) return;
    const history = pagesRef.current.snapshot;
    const matches = pagesRef.current.matches;
    const pendingHint = guidance();
    tell(
      [
        pendingHint,
        details
          ? "Ищем напарников, связки и соперников по линии…"
          : "Считаем совместные матчи…",
      ]
        .filter(Boolean)
        .join(" "),
      !!pendingHint,
    );
    const [team, names] = await Promise.all([
      details,
      matches.size && !limits.current.has("OpenDota")
        ? peerNames(player.accountId, run.signal).catch((e: unknown) => {
            if (e instanceof Cooldown && !run.signal.aborted)
              limits.current.set(e.provider, e);
            return new Map<number, string>();
          })
        : new Map<number, string>(),
    ]);
    if (run.signal.aborted) return;
    setSquad({ matches, names });
    let loaded = !!history;
    if (team?.limit) limits.current.set("STRATZ", team.limit);
    if (team?.season.observations.length) {
      try {
        const enriched = combine(history, team.season);
        merge([enriched, ...files]);
        setRemote(enriched);
        loaded = true;
        if (team.squad.matches.size)
          setSquad({ ...team.squad, year, otherYears: { matches, names } });
        message =
          "STRATZ · " +
          team.season.observations.length +
          " игр за " +
          year +
          (team.season.sources[0].partial ? " · неполная выборка." : ". ") +
          (message ? " " + message : "");
      } catch {
        message += " Не удалось объединить данные STRATZ.";
      }
    } else if (details && !limits.current.has("STRATZ"))
      message += team
        ? " Нет открытых матчей STRATZ за этот год."
        : " STRATZ сейчас недоступен.";
    const hint = guidance();
    if (hint && history && !team?.season.observations.length)
      message = "Доступны матчи OpenDota. " + message;
    if (!loaded && remote?.accountId === player.accountId) {
      setRemote(remote);
      setSquad(squad);
      message += " Сохранены результаты предыдущего поиска.";
    }
    tell([hint, message].filter(Boolean).join(" "), !!hint);
    work(null);
  }
  function download() {
    const inputs = remote ? [remote, ...files] : files;
    const first = inputs[0];
    if (!first) return;
    const season = {
      ...first,
      createdAt: new Date().toISOString(),
      social: data.social,
      sources: inputs.flatMap((f, i) =>
        f.sources.map((s, k) => ({ ...s, id: i + "-" + k })),
      ),
      observations: inputs.flatMap((f, i) => {
        const ids = new Map(f.sources.map((s, k) => [s.id, i + "-" + k]));
        return f.observations.map((r) => ({ ...r, source: ids.get(r.source) }));
      }),
    };
    const file = new Blob([JSON.stringify(season)], {
      type: "application/json",
    });
    if (file.size > maxBytes) {
      warn("Объём превышает 20 МиБ. Убери часть источников.");
      return;
    }
    const a = document.createElement("a");
    const url = URL.createObjectURL(file);
    a.href = url;
    a.download = "season.dwr.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function load(selected: File[]) {
    warn("");
    if (!selected.length || busy || pending) return;
    if (raw.trim() && !player) {
      warn("Проверь ID игрока или очисти поле.");
      return;
    }
    setPaste("");
    const task = new ImportWorker();
    worker.current = task;
    work("file");
    task.onmessage = ({
      data,
    }: {
      data: {
        chapters?: ChapterFile[];
        season?: Season;
        error?: string;
        progress?: string;
      };
    }) => {
      if (worker.current !== task) return;
      if (data.progress) {
        tell(data.progress);
        return;
      }
      stop();
      if (data.chapters) {
        if (!ready) {
          warn("Сначала загрузи историю матчей, затем добавь отчёты STRATZ.");
          return;
        }
        const next = new Map(supplements.map((s) => [s.section, s]));
        for (const pack of data.chapters) next.set(pack.section, pack);
        setSupplements(
          [...next.values()].sort((a, b) => b.section.localeCompare(a.section)),
        );
        tell(
          "Добавлены отдельные главы STRATZ. Проверь год и владельца отчёта, в HTML нет ID.",
        );
        return;
      }
      if (!data.season) {
        warn(data.error ?? "Ошибка файла.");
        return;
      }
      if (
        files.some(
          (f) =>
            JSON.stringify(f.observations) ===
              JSON.stringify(data.season?.observations) &&
            JSON.stringify(f.sources) ===
              JSON.stringify(data.season?.sources) &&
            JSON.stringify(f.social) === JSON.stringify(data.season?.social),
        )
      ) {
        warn("Этот файл уже добавлен.");
        return;
      }
      const next = [...files, data.season];
      try {
        merge(remote ? [remote, ...next] : next);
      } catch {
        warn("Превышен лимит записей или источников.");
        return;
      }
      if (
        !/\.json$/i.test(selected[0].name) ||
        data.season.sources.some((s) => s.kind === "steam-table")
      ) {
        stage(data.season);
        return;
      }
      input(data.season.accountId);
      save(next);
    };
    task.onerror = () => {
      if (worker.current !== task) return;
      stop();
      warn("Ошибка чтения файла.");
    };
    task.postMessage({ files: selected, owner: player?.accountId });
  }
  return (
    <main
      className={
        view !== "data"
          ? "playback"
          : !ready && !pending
            ? "landing"
            : "evidence"
      }
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();

        if (view === "data" && !demo && e.dataTransfer.files.length)
          load(Array.from(e.dataTransfer.files));
      }}
    >
      <header>
        <b>
          <i>✦</i> DOTA WRAPPED
        </b>
        {ready || busy || raw || pending || paste ? (
          <button onClick={reset}>Очистить данные ×</button>
        ) : (
          <small>СЕЗОН / {year}</small>
        )}
      </header>
      {pending ? (
        <Preview
          file={pending}
          year={year}
          zone={zone}
          existing={data}
          cancel={() => stage(undefined)}
          commit={() => {
            save([...files, pending]);
            input(pending.accountId);
            stage(undefined);
          }}
        />
      ) : view !== "data" ? (
        <Portraits.Provider value={portraits}>
          <Story
            startAt={
              preview
                ? stats.scenes.findIndex((c) => c.kind === "nightmare")
                : 0
            }
            cards={scenes}
            posters={stats.posters}
            demo={demo}
            year={year}
            summary={view === "summary"}
            close={() => show("data")}
          />
        </Portraits.Provider>
      ) : (
        <div className="layout">
          <section>
            {ready ? (
              <>
                <small>
                  {demo ? "ДЕМО · ВЫМЫШЛЕННЫЕ ДАННЫЕ" : "ПО НАЙДЕННЫМ МАТЧАМ"}
                </small>
                <div
                  className="seasonArt"
                  style={{
                    backgroundImage:
                      'linear-gradient(90deg,#101010e8,transparent),url("' +
                      banner +
                      '")',
                  }}
                >
                  <h2>
                    Сезон
                    <br />
                    {year}
                  </h2>
                </div>
              </>
            ) : (
              <>
                <h1>
                  Твой год
                  <br />
                  <span>в Dota</span>
                </h1>
                <p>От первой катки до последнего «ещё одну».</p>
              </>
            )}
            {!demo && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void lookup();
                }}
              >
                <label>
                  ID друга или ссылка на профиль
                  <input
                    disabled={!!busy}
                    value={raw}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (
                        (ready || supplements.length > 0) &&
                        identity(v)?.accountId !== player?.accountId
                      ) {
                        stop();
                        setPortraits(true);
                        setRemote(undefined);
                        setSquad(undefined);
                        setSupplements([]);
                        save([]);
                        stage(undefined);
                        setFilter("all");
                      }
                      input(v);
                      warn("");
                      tell("");
                    }}
                    placeholder="123456789 или https://…"
                  />
                </label>
                <small>
                  {player ? "ID " + player.accountId + " · " : ""}
                  {provider !== "OpenDota"
                    ? (provider === "auto" ? "OpenDota получит ID. " : "") +
                      "Для STRATZ сервер сайта получит ID, год и часовой пояс."
                    : "OpenDota получит ID для загрузки матчей, открытых ников и линий."}
                </small>
                {seasonApi && (
                  <label className="provider">
                    Источник данных
                    <select
                      disabled={!!busy}
                      value={provider}
                      onChange={(e) => {
                        chooseProvider(e.target.value);
                        offer(false);
                      }}
                    >
                      <option value="auto">Авто · оба источника</option>
                      <option value="OpenDota">Только OpenDota</option>
                      <option value="STRATZ">Только STRATZ</option>
                    </select>
                  </label>
                )}
              </form>
            )}
            {limited && (
              <p role="status" className="quotaNotice">
                {notice}
              </p>
            )}
            <div className="row">
              <label>
                Год
                <select
                  disabled={!!busy}
                  value={year}
                  onChange={(e) => setYear(+e.target.value)}
                >
                  {Array.from(
                    new Set([current, current - 1, year, ...stats.years]),
                  )
                    .sort((a, b) => b - a)
                    .map((y) => (
                      <option key={y}>{y}</option>
                    ))}
                </select>
              </label>
              <label>
                Часовой пояс
                <select
                  disabled={!!busy}
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                >
                  {zones.map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </label>
            </div>
            {!demo && (
              <>
                {busy ? (
                  <button
                    onClick={() => {
                      if (pagesRef.current.matches.size)
                        setSquad({
                          matches: pagesRef.current.matches,
                          names: new Map(),
                        });
                      stop();
                      tell(
                        "Загрузка остановлена. История может быть неполной.",
                      );
                    }}
                  >
                    Остановить загрузку
                  </button>
                ) : (
                  <div className="actions">
                    <button
                      className={ready ? "" : "primary"}
                      disabled={!!files.length && !player}
                      onClick={() => lookup()}
                    >
                      {notice
                        ? "Повторить поиск"
                        : ready
                          ? "Дополнить по профилю"
                          : "Найти матчи"}{" "}
                      ↗
                    </button>
                    <label className="file">
                      ↑ {ready ? "Добавить файл" : "Загрузить файл"}
                      <input
                        type="file"
                        multiple
                        accept=".json,.html,.htm,.tsv,.dem"
                        onChange={(e) => {
                          load(Array.from(e.target.files ?? []));
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                )}
                <small>
                  {ready
                    ? "Ники напарников видны только в истории. В PNG и JSON их нет."
                    : "Для открытого профиля достаточно ссылки. Файлы нужны только для дополнения истории."}
                </small>
                {!busy && (
                  <Transfer load={load} paste={paste} setPaste={setPaste} />
                )}
              </>
            )}
            {more && !busy && (
              <button onClick={() => lookup(true)}>Ещё 30 страниц</button>
            )}
            {!limited && <p role="status">{notice}</p>}
            {error && <p role="alert">{error}</p>}
            {!ready && !busy && (
              <button
                className="demo"
                onClick={() => {
                  reset();
                  save([parseSeason(example(zone))]);
                  setDemo(true);
                  setYear(2026);
                }}
              >
                ▷ Посмотреть демо на вымышленных данных
              </button>
            )}
          </section>
          {!ready ? (
            <div className="art" aria-hidden="true">
              <img src={cover} alt="" />

              <div className="yearMark">{year}</div>
            </div>
          ) : (
            <section className="panel">
              <small>
                {year === current
                  ? "ПО " + stats.cutoff
                  : "ЗА " + year + " ГОД"}
              </small>
              <label>
                Выборка
                <select
                  value={filter}
                  onChange={(e) => {
                    const key = Object.keys(filters).find(
                      (k) => k === e.target.value,
                    );
                    if (key) setFilter(key as Filter);
                  }}
                >
                  {Object.entries(filters).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {!!stats.highlights.length && (
                <p>
                  Реплеев с окончанием в {year} году — {stats.highlights.length}
                  . У них нет даты старта, они не вошли в статистику.
                </p>
              )}
              {squad?.year && squad.year !== year && !busy && (
                <p>
                  Чтобы получить линии и напарников STRATZ за {year} год,
                  повтори поиск.
                </p>
              )}
              {stats.otherModes > 0 && (
                <small>
                  Пропущено игр в других и неизвестных режимах —{" "}
                  {stats.otherModes}
                </small>
              )}
              {!!stats.highlights.length && (
                <details>
                  <summary>Посмотреть реплеи</summary>
                  {stats.highlights.map((r) => (
                    <p key={r.matchId}>
                      {calendar(zone)(r.end!).date} ·{" "}
                      {r.heroId ? heroName(r.heroId) : "Герой неизвестен"} ·{" "}
                      {r.won === null
                        ? "Без результата"
                        : r.won
                          ? "Победа"
                          : "Поражение"}
                    </p>
                  ))}
                </details>
              )}
              {stats.n ? (
                <>
                  <h2>
                    {stats.n} <em>{matches(stats.n)}</em>
                  </h2>
                  <p>
                    {stats.first} — {stats.last}
                  </p>
                  <dl>
                    {[
                      ["Известен результат", stats.wins + stats.losses],
                      ["Полный K/D/A", stats.kda],
                      ["Есть длительность", stats.timed],
                      ["Известен герой", stats.known],
                      ...(remote
                        ? [
                            ["Известны составы", stats.rosterCount],
                            ["Известна линия", stats.laneCount],
                          ]
                        : []),
                      ["Без зачёта", stats.unscored],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>
                          {v} / {stats.n}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {!busy && (
                    <div className="portraitSetting">
                      <label>
                        <input
                          type="checkbox"
                          checked={portraits}
                          onChange={(e) => setPortraits(e.target.checked)}
                        />{" "}
                        Портреты героев Dota 2
                      </label>
                      <small>
                        Valve получает IP и названия показанных героев.
                      </small>
                    </div>
                  )}
                  {!busy && (
                    <div className="actions">
                      <button className="primary" onClick={() => show("story")}>
                        Смотреть →
                      </button>
                      <button onClick={() => show("summary")}>
                        Итоги и PNG
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <p>
                  Нет подходящих матчей с известным режимом и датой начала за
                  этот год.{" "}
                  {stats.years.length
                    ? "Выбери год из списка: " + stats.years.join(", ")
                    : "Добавь историю с датами начала."}
                </p>
              )}
              {supplements.map((pack) => (
                <div key={pack.section} className="sourcePack">
                  STRATZ · {pack.section === "team" ? "Команда" : "Линии"} ·{" "}
                  {pack.year} · {pack.zone}
                  <small>
                    {extras.includes(pack.cards[0])
                      ? "Отдельная выборка · " + pack.cards.length + " глав"
                      : "Выбери указанный год, пояс и все три режима"}
                  </small>
                  <button
                    onClick={() =>
                      setSupplements(supplements.filter((p) => p !== pack))
                    }
                  >
                    Убрать отчёт
                  </button>
                </div>
              ))}
              {stats.n >= 5 &&
                !extras.some((e) => e.kind === "nightmare") &&
                !busy &&
                stats.omitted
                  .filter((s) => s.includes("ночной кошмар"))
                  .map((reason) => (
                    <p key={reason} className="missingChapter">
                      {reason}{" "}
                      <a
                        href="?demo=lanes#demo-nightmare"
                        target="_blank"
                        rel="noopener"
                      >
                        Открыть пример на вымышленных данных ↗
                      </a>
                    </p>
                  ))}
              <details>
                <summary>Источники и пропуски</summary>
                {data.sources.map((s) => (
                  <p key={s.id}>
                    {s.kind} · записей {s.rows}, пропущено {s.skipped}
                    {s.partial ? " · неполная загрузка" : ""}
                  </p>
                ))}
                <p>
                  Повторные записи — {data.duplicates}. Конфликты —{" "}
                  {data.conflicts.length}, исключено матчей — {data.excluded}.
                  Без дат — {data.undated}. Только с датой окончания —{" "}
                  {data.highlights.length}.
                </p>
                {stats.omitted.map((reason) => (
                  <p key={reason}>{reason}</p>
                ))}
                {data.conflicts.map((c) => (
                  <p key={c.matchId}>
                    Матч {c.matchId} · расходятся поля {c.fields.join(", ")}
                  </p>
                ))}
                {!!stats.skipped.length && (
                  <p>Нет данных для глав — {stats.skipped.join(", ")}</p>
                )}
                {!busy && !demo && (
                  <>
                    <p>
                      Личный JSON содержит ID аккаунта и матчи за все годы. Не
                      публикуй его.
                    </p>
                    <button onClick={download}>Скачать личный JSON</button>
                    {remote && (
                      <button
                        onClick={() => {
                          stop();
                          setPortraits(true);
                          setRemote(undefined);
                          setSquad(undefined);
                          setSupplements([]);
                          tell("");
                        }}
                      >
                        Убрать данные профиля
                      </button>
                    )}
                  </>
                )}
                {!busy &&
                  !demo &&
                  files.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        setSupplements([]);
                        save(files.filter((_, k) => k !== i));
                      }}
                    >
                      Убрать файл {i + 1}
                    </button>
                  ))}
              </details>
            </section>
          )}
        </div>
      )}
      {view === "data" && (
        <footer className="author" role="contentinfo">
          <strong>@soskfishson</strong>
          <a
            href="https://github.com/soskfishson"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub <span aria-hidden="true">↗</span>
          </a>
          <a
            href="https://t.me/soskfishson"
            target="_blank"
            rel="noopener noreferrer"
          >
            Telegram <span aria-hidden="true">↗</span>
          </a>
        </footer>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

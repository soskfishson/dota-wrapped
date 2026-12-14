import { Crystal } from "./Crystal";
import { useContext, useEffect, useRef, useState } from "react";
import type { Card } from "../../packages/core/report";
import { cover, Portraits, portrait } from "./visuals";
const titles: Partial<Record<Card["kind"], string>> = {
  opening: "Ещё одну?",
  time: "Время в игре",
  guess: "С кого всё началось?",
  first: "Первый пик",
  night: "Пока город спал",
  date: "Вот это день!",
  timeline: "Как всё прошло?",
  score: "Победы и поражения",
  modes: "В каком режиме?",
  positions: "Твоя позиция",
  role: "В каждой роли",
  marathon: "Затянулось…",
  records: "Твои рекорды",
  draft: "Твой драфт",
  favorite: "Герой года",
  badge: "Твой титул",
  last: "На этом всё?",
};
function Sprite({ name }: { name: string }) {
  const url = useContext(Portraits) ? portrait(name) : undefined;
  return (
    <span
      aria-hidden
      className="sprite"
      data-mark={name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)}
    >
      {url && (
        <img
          key={url}
          alt=""
          className="heroStill"
          referrerPolicy="no-referrer"
          src={url}
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
    </span>
  );
}
function Count({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    const match = /^(\d+)(.*)$/.exec(value);
    if (
      !node ||
      !match ||
      +match[1] < 10 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const [, digits, suffix] = match;
    const start = performance.now();
    let raf = 0;
    function tick(now: number) {
      const elapsed = Math.max(0, Math.min(1, (now - start) / 1650));
      if (node)
        node.textContent =
          Math.round(+digits * (1 - (1 - elapsed) ** 3)) + suffix;
      if (elapsed < 1) raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span aria-label={value} ref={ref}>
      {value}
    </span>
  );
}
function Orbit({ clock }: { clock?: number[] }) {
  const count = clock ? 24 : 48;
  const max = Math.max(1, ...(clock ?? []));
  return (
    <svg className="orbit" viewBox="-160 -160 320 320" aria-hidden>
      {[75, 100, 130, 155].map((r) => (
        <circle
          key={r}
          r={r}
          stroke="currentColor"
          fill="none"
          strokeDasharray={r === 100 ? "2 6" : undefined}
          opacity=".35"
        />
      ))}
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={"rotate(" + (i * 360) / count + ")"}>
          <path
            d={
              "M0 -" +
              (clock ? 66 : 109) +
              "V-" +
              (clock ? 70 + (clock[i] / max) * 60 : i % 4 ? 119 : 143)
            }
            stroke={clock && i < 5 ? "#edff32" : "currentColor"}
            strokeWidth={clock ? 11 : 3}
            pathLength="1"
            style={{ animationDelay: i * 18 + "ms" }}
          />
        </g>
      ))}
      {clock &&
        ["00", "06", "12", "18"].map((t, i) => (
          <text
            key={t}
            x={[0, 144, 0, -144][i]}
            y={[-140, 5, 150, 5][i]}
            textAnchor="middle"
            fill="currentColor"
            fontSize="12"
          >
            {t}
          </text>
        ))}
    </svg>
  );
}
function Bars({
  values,
  roles,
  rates,
}: {
  values: number[];
  roles: boolean;
  rates?: (number | null)[];
}) {
  const max = Math.max(...values);
  return (
    <div className="histogram">
      {values.map((v, i) => (
        <div key={i} className={v === max ? "high" : ""}>
          <b>{rates ? (rates[i] === null ? "—" : rates[i] + "%") : v || ""}</b>
          <i
            style={{
              height: Math.max(1, (v * 79) / max) + "%",
              animationDelay: i * 65 + "ms",
            }}
          />
          <span>{roles ? i + 1 : "ЯФМАМИИАСОНД"[i]}</span>
        </div>
      ))}
    </div>
  );
}
function Calendar({ date, values }: { date: string; values: number[] }) {
  const offset = (new Date(date.slice(0, 7) + "-01").getUTCDay() + 6) % 7;
  return (
    <div className="calendar">
      {[..."ПВСЧПСВ"].map((_, i) => (
        <em key={i}>{"ПВСЧПСВ"[i]}</em>
      ))}
      {Array.from({ length: offset }, (_, i) => (
        <i key={i} />
      ))}
      {values.map((n, i) => (
        <b
          key={i}
          className={+date.slice(-2) === i + 1 ? "peak" : n ? "played" : ""}
          style={{ animationDelay: 20 * i + "ms" }}
        >
          {i + 1}
        </b>
      ))}
    </div>
  );
}
function Results({ values }: { values: number[] }) {
  const cols = Math.ceil(Math.sqrt(values.length * 1.6));
  return (
    <div
      className="results"
      style={{ gridTemplateColumns: "repeat(" + cols + ",1fr)" }}
      aria-label="Результаты по порядку"
    >
      {values.map((won, i) => (
        <i
          className={won ? "won" : ""}
          key={i}
          style={{
            animationDelay: Math.round((1150 * i) / values.length) + "ms",
          }}
        />
      ))}
    </div>
  );
}
function Split({ names }: { names: string[] }) {
  return (
    <div className="split">
      {names.map((name, i) => (
        <div key={i}>
          <Sprite name={name} />
          <b>{name}</b>
        </div>
      ))}
    </div>
  );
}
function Ticket({ time }: { time: string }) {
  return (
    <div className="ticket">
      <div>
        DOTA WRAPPED <b>✦</b>
      </div>
      <strong>{time}</strong>
      <div>САМЫЙ ДОЛГИЙ МАТЧ</div>
      <i />
    </div>
  );
}
type Pick = NonNullable<Card["choices"]>[number];
function Pack({
  item,
  flipped,
  turn,
}: {
  item?: Pick;
  flipped: boolean;
  turn: () => void;
}) {
  return (
    <button
      key={item?.label}
      className={"collectible" + (item ? " dealt" : " sealed")}
      onClick={turn}
      aria-label={item ? "Повернуть карту" : "Распечатать колоду"}
    >
      <span className={"paper" + (flipped ? " turned" : "")}>
        <span className="front">
          {item ? (
            <>
              <Sprite name={item.value} />
              <em>{item.label}</em>
              <b>{item.value}</b>
              <small>✦ DOTA WRAPPED</small>
            </>
          ) : (
            <>
              <Crystal />
              <b>
                DOTA
                <br />
                WRAPPED
              </b>
              <em>✦</em>
            </>
          )}
        </span>
        {item && (
          <span className="reverse">
            <b>{item.value}</b>
            {item.detail.split(" · ").map((s, i) => (
              <span key={i}>{s}</span>
            ))}
            <em>✦</em>
          </span>
        )}
      </span>
    </button>
  );
}
export function Scene({
  card,
  next,
  guess,
  answer,
}: {
  card: Card;
  next: () => void;
  guess: string;
  answer: (s: string) => void;
}) {
  const [index, select] = useState(
    ["nightmare", "friend", "combo", "records", "social"].includes(card.kind)
      ? 0
      : -1,
  );
  const [compare, setCompare] = useState(false);
  const [back, flip] = useState(false);
  const item = card.choices?.[index];
  const { kind, series = [], choices = [] } = card;
  const compactChoices =
    kind === "friend" ||
    (kind === "nightmare" &&
      choices.length > 2 &&
      choices.some((c) => c.label.length > 12)) ||
    (card.scope.startsWith("STRATZ") && choices.length > 1) ||
    (choices.length > 5 && ["combo", "nightmare", "social"].includes(kind));
  const value = item?.value ?? card.value;
  const detail = item?.detail ?? card.detail;
  const title = titles[kind] ?? card.title;
  const timedModes = choices.filter((o) => o.average);
  const comparison =
    kind === "positions" && card.rates?.some((v) => v !== null)
      ? "Сравнить винрейты"
      : kind === "modes" && timedModes.length > 1
        ? "Сравнить время"
        : null;
  const guessed = kind === "first" && guess;
  const day = (date: string) =>
    new Date(date).toLocaleDateString("ru", {
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
  const sentence = detail.replace(/\d{4}-\d{2}-\d{2}/g, day);
  const caption =
    kind === "timeline" && !item
      ? "Матчей за день — " + value + ". Нажми на игру для подробностей."
      : kind === "timeline" && item
        ? item.startTime + " · " + sentence
        : kind === "draft" && item
          ? item.label + " · " + item.value
          : sentence;
  const number = (
    <strong
      className="big"
      key={value}
      style={{
        fontSize: Math.min(34, 139 / Math.max(value.length, 1)) + "cqw",
      }}
    >
      <Count value={value} />
    </strong>
  );
  const art = (name: string) => (
    <div className="portrait" key={name}>
      <Sprite name={name} />
    </div>
  );
  function deal() {
    if (index === choices.length - 1) next();
    else {
      select(index + 1);
      flip(false);
    }
  }
  function body() {
    switch (kind) {
      case "opening":
        return (
          <>
            <img className="cover" src={cover} alt="" />
            <div className="intro">
              <h2>{title}</h2>
              <p>
                Матчей за год — <Count value={value} />
              </p>
            </div>
          </>
        );
      case "time":
        return (
          <>
            <Orbit />
            <div className="clockBox">
              <h2>{title}</h2>
              {number}
              <p>И это без поиска игры.</p>
            </div>
          </>
        );
      case "month":
      case "positions":
        if (compare && card.rates)
          return (
            <>
              <h2>Победы по позициям</h2>
              <Bars
                values={card.rates.map((v) => v ?? 0)}
                rates={card.rates}
                roles
              />
              <p>Проценты показаны от 10 известных исходов на позиции.</p>
            </>
          );
        return (
          <>
            <h2>{kind === "month" ? "Пик сезона" : title}</h2>
            {number}
            <Bars values={series} roles={kind === "positions"} />
          </>
        );
      case "guess":
        return (
          <>
            <h2>{title}</h2>
            <div className="mystery">
              <span>?</span>
            </div>
          </>
        );
      case "timeline":
        if (!item)
          return (
            <>
              <h2>{title}</h2>
              <strong className="name">{day(detail.slice(0, 10))}</strong>
              <div className="dayList">
                {choices.map((o, i) => (
                  <button
                    key={o.matchId}
                    data-match={o.matchId}
                    onClick={() => select(i)}
                  >
                    <time>{o.startTime}</time>
                    <b>{o.value}</b>
                    <span>{o.result}</span>
                  </button>
                ))}
              </div>
            </>
          );
      case "first":
      case "favorite":
      case "last":
      case "records":
        return (
          <>
            <h2>
              {guessed
                ? guess === value
                  ? "В точку!"
                  : "А вот и ответ"
                : title}
            </h2>
            {art(value)}
            <strong className="name" key={value}>
              {value}
            </strong>
          </>
        );
      case "night":
        return (
          <>
            <div className="nocturne" />
            <h2>{title}</h2>
            <div className="dial">
              <Orbit clock={series.length ? series : undefined} />
              {number}
            </div>
          </>
        );
      case "date":
        return (
          <>
            <h2>{title}</h2>
            <strong className="name">
              {new Date(value).toLocaleDateString("ru", {
                day: "numeric",
                month: "long",
                timeZone: "UTC",
              })}
            </strong>
            <Calendar values={series} date={value} />
          </>
        );
      case "score":
        return (
          <>
            <h2>{title}</h2>
            {number}
            {series.length > 0 && <Results values={series.slice(-1200)} />}
            {series.length > 1200 && (
              <small>Показаны последние 1 200 исходов</small>
            )}
          </>
        );
      case "marathon":
        if (index === 1)
          return (
            <>
              <h2>Оно того стоило?</h2>
              {art(value)}
              <strong className="name">{value}</strong>
            </>
          );
        return (
          <>
            <h2>{title}</h2>
            <Ticket time={value} />
          </>
        );
      case "draft":
        return (
          <>
            <h2>{title}</h2>
            <Pack
              item={item}
              flipped={back}
              turn={() => (item ? flip(!back) : deal())}
            />
          </>
        );
      case "nightmare":
        return (
          <>
            <h2>{title}</h2>
            <small>{card.context}</small>
            <Split names={(item?.opponent ?? card.value).split(" + ")} />
            {number}
          </>
        );
      case "pairs":
        return (
          <>
            <h2>{title}</h2>
            <p>{value} · победы из известных исходов</p>
            <div
              className="pairTable"
              tabIndex={0}
              role="region"
              aria-label="Линия и матч"
            >
              {choices.map((o) => (
                <div key={o.label}>
                  <b>{o.label}</b>
                  <span>Линия {o.laneScore}</span>
                  <span>Матч {o.matchScore}</span>
                </div>
              ))}
            </div>
          </>
        );
      case "swap":
        return (
          <>
            <h2>{title}</h2>
            <Split names={card.value.split(" → ")} />
          </>
        );
      case "badge":
        return (
          <>
            <h2>{title}</h2>
            <Crystal />
            <strong className="name">{value}</strong>
          </>
        );
      case "role": {
        const role = item ?? choices[0];
        return (
          <>
            <h2>
              {role.label} · {value}
            </h2>
            {role.hero ? (
              <>
                {art(role.hero)}
                <strong className="name">{role.hero}</strong>
              </>
            ) : (
              <Crystal />
            )}
          </>
        );
      }
      case "modes":
        if (compare)
          return (
            <>
              <h2>Куда ушло время?</h2>
              <div className="modeList">
                {timedModes.map((o) => (
                  <div key={o.label}>
                    <b>{o.label}</b>
                    {o.average}
                  </div>
                ))}
              </div>
            </>
          );
        return (
          <>
            <h2>{title}</h2>
            <Crystal />
            <strong key={value} className="name">
              {item ? item.label + " · " : ""}
              {value}
            </strong>
          </>
        );
      case "social":
        return (
          <>
            <h2>{title}</h2>
            <strong className="friendName">{value}</strong>
          </>
        );
      case "friend":
        return (
          <>
            <h2>{index > 0 ? "Твой напарник" : title}</h2>
            <strong className="friendName">{value}</strong>
            <strong className="friendCount">
              {item?.eligible ?? card.eligible}
            </strong>
            <small>матчей вместе</small>
            {item?.peak && (
              <p>Пик · {item.peak.replace(/\d{4}-\d{2}-\d{2}/g, day)}</p>
            )}
            {item?.combo && (
              <p>
                {item.combo} · ×{item.paired}
              </p>
            )}
          </>
        );
      case "combo":
        return (
          <>
            <h2>{title}</h2>
            <Split names={value.split(" + ")} />
          </>
        );
      case "ally":
      case "party":
        return (
          <>
            <h2>{title}</h2>
            <div className="partyMarks" aria-hidden>
              {kind === "party" ? "◆ ◆ ◆" : "◆ ◆"}
            </div>
            {number}
          </>
        );
      default:
        return (
          <>
            <h2>{title}</h2>
            {number}
          </>
        );
    }
  }
  return (
    <div className="face">
      <div className="composition" key={item?.matchId ?? kind}>
        {body()}
        {!compare && kind !== "opening" && kind !== "time" && (
          <p key={detail}>
            {kind === "records" && item ? item.label + " · " : ""}
            {caption}
            {item?.matchId && (
              <small className="matchNumber">Матч №{item.matchId}</small>
            )}
          </p>
        )}
      </div>
      {comparison && (
        <div className="options">
          <button onClick={() => setCompare(!compare)}>
            {compare ? "Назад к матчам" : comparison}
          </button>
        </div>
      )}
      {kind === "timeline" && item && (
        <div className="options">
          <button onClick={() => select(-1)}>Все игры дня</button>
        </div>
      )}
      {compactChoices && choices.length > 1 && (
        <select
          className="crew"
          aria-label={
            kind === "friend" ? "Выбрать напарника" : "Выбрать сравнение"
          }
          value={index}
          onChange={(e) => select(Number(e.target.value))}
        >
          {choices.map((o, i) => (
            <option key={i} value={i}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      {!compare &&
        !compactChoices &&
        kind !== "timeline" &&
        kind !== "pairs" &&
        choices.length > 0 && (
          <div className="options">
            {card.pack ? (
              <>
                {item && (
                  <button onClick={() => flip(!back)}>
                    {back ? "Лицевая сторона" : "Перевернуть"}
                  </button>
                )}
                <button onClick={deal}>
                  {item
                    ? index === choices.length - 1
                      ? "Закрыть набор"
                      : "Следующий герой"
                    : "Открыть набор"}
                </button>
              </>
            ) : (
              choices.map((o, i) => (
                <button
                  key={o.label}
                  aria-pressed={i === index}
                  onClick={() => {
                    if (card.question) {
                      answer(o.label);
                      next();
                    } else select(i);
                  }}
                >
                  {o.label}
                </button>
              ))
            )}
          </div>
        )}
      <small>
        {card.scope} · {item?.eligible ?? card.eligible} из {card.total}
      </small>
    </div>
  );
}

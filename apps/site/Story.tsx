import { Soundtrack } from "./Soundtrack";
import { renderPoster } from "./posters";
import { Scene } from "./Scene";
import { cover } from "./visuals";
import { useEffect, useRef, useState } from "react";
import type { Card } from "../../packages/core/report";
import type { Poster } from "../../packages/core/deck";

function Print({
  poster,
  year,
  demo,
  profile,
}: {
  poster: Poster;
  year: number;
  demo: boolean;
  profile?: {
    name: string;
    avatar?: File;
    rename: (v: string) => void;
    choose: (f?: File) => void;
  };
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState("");
  const name = profile?.name,
    avatar = profile?.avatar;
  const [error, warn] = useState("");
  useEffect(() => {
    let active = true,
      link = "";
    const canvas = ref.current!;
    async function draw() {
      setUrl("");
      warn("");
      await document.fonts.ready;
      if (!active) return;
      const offscreen = document.createElement("canvas");
      offscreen.width = 1080;
      offscreen.height = 1920;
      const warning = await renderPoster(
        offscreen,
        poster,
        year,
        demo,
        name,
        avatar,
      );
      if (!active) return;
      warn(warning);
      canvas.getContext("2d")!.drawImage(offscreen, 0, 0);
      canvas.toBlob((blob) => {
        if (active && !blob) warn("Не удалось создать PNG. Повтори попытку.");
        if (active && blob) {
          link = URL.createObjectURL(blob);
          setUrl(link);
        }
      });
    }
    void draw();
    return () => {
      active = false;
      if (link) URL.revokeObjectURL(link);
    };
  }, [poster, year, demo, name, avatar]);
  return (
    <div className="poster">
      <canvas
        width="1080"
        height="1920"
        ref={ref}
        aria-label="Обзор года для скачивания"
      />
      <div>
        <h2>{poster.name}</h2>
        {profile && (
          <details>
            <summary>Добавить ник и фото</summary>
            <label>
              Ник
              <input
                value={name}
                maxLength={32}
                onChange={(e) => profile.rename(e.target.value)}
              />
            </label>
            <label className="file">
              Выбрать фото
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (
                    file &&
                    (!["image/png", "image/jpeg", "image/webp"].includes(
                      file.type,
                    ) ||
                      file.size > 5242880)
                  ) {
                    warn("Нужен PNG, WebP или JPEG до 5 МиБ.");
                    return;
                  }
                  profile.choose(file);
                }}
              />
            </label>
            <button
              onClick={() => {
                profile.rename("");
                profile.choose(undefined);
              }}
            >
              Убрать личные данные
            </button>
          </details>
        )}
        {error && <p role="alert">{error}</p>}
        {poster.items.map((c) => (
          <p key={c.title}>
            {c.title} · <strong>{c.value}</strong>
            <br />
            {c.detail} ({c.eligible} из {c.total})
          </p>
        ))}
        {url && (
          <a
            className="primary"
            href={url}
            download={"dota-wrapped-" + year + "-" + poster.name + ".png"}
          >
            Скачать PNG ↓
          </a>
        )}
      </div>
    </div>
  );
}

export function Story({
  cards,
  posters,
  year,
  demo,
  close,
  summary,
  startAt,
}: {
  cards: Card[];
  posters: Poster[];
  year: number;
  demo: boolean;
  close: () => void;
  summary: boolean;
  startAt: number;
}) {
  const [guess, answer] = useState("");
  const [step, set] = useState(summary ? cards.length : Math.max(0, startAt));
  const [print, pick] = useState(0);
  const [name, rename] = useState("");
  const [avatar, choose] = useState<File>();
  const [pause, toggle] = useState(
    startAt > 0 || matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const touch = useRef<number | null>(null);
  const card = cards[step];
  const interactive = card?.pack || card?.question;
  function go(n: number) {
    if (n === 0) answer("");
    set(Math.max(0, Math.min(cards.length, n)));
  }
  useEffect(() => {
    const path = () =>
      history.replaceState(
        null,
        "",
        "#" + (card ? "story-" + (step + 1) : "overview"),
      );
    path();
    const move = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;

      if (e.key === "ArrowRight") set((s) => Math.min(cards.length, s + 1));
      if (e.key === "ArrowLeft") set((s) => Math.max(0, s - 1));
      if (e.key === "Escape") close();
    };
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      if (
        !pause &&
        card &&
        !interactive &&
        !document.hidden &&
        document.hasFocus()
      )
        timer = window.setTimeout(() => set((s) => s + 1), 4000);
    }
    schedule();
    window.addEventListener("keydown", move);
    window.addEventListener("blur", schedule);
    window.addEventListener("focus", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      history.replaceState(null, "", location.pathname);
      window.clearTimeout(timer);
      window.removeEventListener("keydown", move);
      window.removeEventListener("blur", schedule);
      window.removeEventListener("focus", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [step, pause, card, cards, close, interactive]);
  return (
    <section className={card ? "story player" : "story gallery"}>
      {card && (
        <div
          className="backdrop"
          style={{ backgroundImage: 'url("' + cover + '")' }}
        />
      )}
      <div className="actions">
        <button onClick={close}>← К данным</button>
        {card && (
          <select
            className="jump"
            aria-label="Перейти к главе"
            value={step}
            onFocus={() => toggle(true)}
            onChange={(e) => go(Number(e.target.value))}
          >
            {cards.map((entry, i) => (
              <option key={i} value={i}>
                {i + 1} · {entry.title}
                {entry.kind === "nightmare"
                  ? " · " +
                    (entry.scope.includes("OpenDota") ? "матч" : "линия")
                  : ""}
              </option>
            ))}
          </select>
        )}
        {location.protocol !== "file:" && <Soundtrack kind={card?.kind} />}
        {card && <button onClick={() => go(cards.length)}>К постерам ↗</button>}
      </div>
      {card ? (
        <article
          key={step}
          data-scene={card.kind}
          className={interactive ? "interactive" : pause ? "held" : ""}
          aria-live="polite"
          onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
          onTouchCancel={() => (touch.current = null)}
          onTouchEnd={(e) => {
            if (touch.current === null) return;
            const dx = e.changedTouches[0].clientX - touch.current;
            if (Math.abs(dx) > 50) {
              go(step + (dx < 0 ? 1 : -1));
            }
            touch.current = null;
          }}
          onFocus={(e) => {
            if (e.target instanceof HTMLSelectElement) toggle(true);
          }}
          onClick={(e) => {
            if (
              e.target instanceof Element &&
              e.target.closest("button,select") &&
              !interactive
            )
              toggle(true);
          }}
        >
          <div className="track" aria-label="Прогресс">
            {cards.map((_, i) => (
              <i
                key={i}
                className={i < step ? "done" : i === step ? "now" : ""}
              />
            ))}
          </div>
          <small>
            {demo ? "ДЕМО · " : ""}
            {year} / {step + 1} ИЗ {cards.length}
          </small>
          <Scene
            card={card}
            next={() => go(step + 1)}
            guess={guess}
            answer={answer}
          />
        </article>
      ) : (
        <>
          <div className="choices">
            {posters.map((p, i) => (
              <button
                key={p.name}
                aria-pressed={i === print}
                onClick={() => pick(i)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <Print
            key={print}
            poster={posters[print]}
            year={year}
            demo={demo}
            profile={print === 0 ? { name, rename, avatar, choose } : undefined}
          />
          <details>
            <summary>Все главы текстом</summary>
            {cards
              .filter((c) => !c.question)
              .map((c, i) => (
                <p key={i}>
                  <b>{c.title}</b> · {c.value} · {c.detail} ({c.eligible} из{" "}
                  {c.total})
                  {c.choices?.map((o, i) => (
                    <small key={i}>
                      {o.label} · {o.opponent && o.opponent + " · "}
                      {o.value} · {o.detail}
                    </small>
                  ))}
                </p>
              ))}
          </details>
        </>
      )}
      <nav>
        <button disabled={!step} onClick={() => go(step - 1)}>
          Назад
        </button>
        {card && !interactive && (
          <button onClick={() => toggle(!pause)}>
            {pause ? "Продолжить" : "Пауза"}
          </button>
        )}
        <button
          className="primary"
          onClick={() => {
            if (card?.question) answer("");
            go(card ? step + 1 : 0);
          }}
        >
          {card
            ? card.question
              ? "Показать ответ"
              : step === cards.length - 1
                ? "Итоги"
                : step === 0
                  ? "Начать →"
                  : "Далее →"
            : "Повторить"}
        </button>
      </nav>
    </section>
  );
}

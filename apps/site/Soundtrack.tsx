import { useLayoutEffect, useRef, useState } from "react";
import type { Card } from "../../packages/core/report";

import { tracks, themes, type Song } from "./songs";

export function Soundtrack({ kind }: { kind?: Card["kind"] }) {
  const [open, show] = useState(false);
  const [manual, choose] = useState<Song>();
  const [muted, mute] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [volume, change] = useState(0.28);
  const [retry, again] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const song = manual ?? themes[kind ?? "last"];
  const track = tracks[song];
  const artist = song === "strong" ? "Серёга Пират, Barikader" : "Серёга Пират";
  const artwork = import.meta.env.BASE_URL + "music/" + song + ".jpg";
  const credit = (
    <span className="trackCredit">
      <img src={artwork} alt="" width="56" height="56" />
      <span>
        <strong>{track.title}</strong>
        <span className="artist">{artist}</span>
      </span>
    </span>
  );
  useLayoutEffect(() => {
    const el = audio.current!;
    el.volume = volume;
  }, [volume]);
  useLayoutEffect(() => {
    const el = audio.current!;
    let active = true;
    const update = () => {
      if (muted || document.hidden) {
        el.pause();
        return;
      }
      el.play()
        .then(() => {
          if (active) setBlocked(false);
        })
        .catch(() => {
          if (active && !document.hidden) setBlocked(true);
        });
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", update);
      el.pause();
    };
  }, [song, muted, retry]);
  return (
    <div className="soundtrack">
      <audio
        ref={audio}
        loop
        preload="none"
        src={import.meta.env.BASE_URL + "music/" + song + ".mp3"}
      />
      <button
        type="button"
        className="soundToggle"
        data-active={!muted && !blocked}
        aria-label="Музыка"
        title={track.title + " · " + artist}
        aria-describedby="now-playing"
        aria-expanded={open}
        aria-controls="sound-panel"
        onClick={() => show(!open)}
      >
        <span id="now-playing">{credit}</span>
        <span aria-hidden="true" className="soundBars">
          {muted || blocked ? (
            "♫"
          ) : (
            <>
              <i />
              <i />
              <i />
              <i />
            </>
          )}
        </span>
      </button>
      <div id="sound-panel" hidden={!open}>
        <a
          href={"https://www.youtube.com/watch?v=" + track.video}
          target="_blank"
          rel="noopener noreferrer"
        >
          {credit}
          <span className="listen">Слушать на YouTube ↗</span>
        </a>
        <small>{track.credit}</small>
        {blocked && !muted && (
          <small>
            Не удалось запустить звук. Нажми «Включить» или выбери другой трек.
          </small>
        )}
        <div className="songList">
          <button
            type="button"
            aria-pressed={!manual}
            onClick={() => choose(undefined)}
          >
            По главам
          </button>
          {Object.entries(tracks).map(([id, t]) => (
            <button
              type="button"
              key={id}
              aria-pressed={id === manual}
              aria-current={id === song ? "true" : undefined}
              onClick={() => {
                choose(id as Song);
                mute(false);
                again((i) => i + 1);
              }}
            >
              {t.title}
            </button>
          ))}
        </div>
        <label>
          Громкость
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={(e) => change(e.target.valueAsNumber)}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            mute(!muted && !blocked);
            again((i) => i + 1);
          }}
        >
          {muted || blocked ? "Включить" : "Выключить"}
        </button>
        <button type="button" onClick={() => show(false)}>
          Свернуть
        </button>
      </div>
    </div>
  );
}

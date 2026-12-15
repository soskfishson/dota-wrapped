import { useState } from "react";

const tracks = [
  { title: "Почему ты еще не фанат?", id: "2tXrCbOeJvVHvUvLFzxYh1" },
  { title: "Тп на аме", id: "17GclZIXFjTq7q59nasGMP" },
  { title: "Качалка", id: "0Ptyf1USMG5jzupH7Jihku" },
  { title: "прости я не знаю", id: "4hcyGb2pj8a21jVkbz4y3o" },
];

export function Soundtrack() {
  const [open, show] = useState(false);
  const [track, choose] = useState<(typeof tracks)[number]>();
  return (
    <div className="soundtrack">
      <button
        type="button"
        className="soundToggle"
        aria-label="Музыка"
        aria-expanded={open}
        aria-controls="sound-panel"
        onClick={() => show(!open)}
      >
        ♫
      </button>
      <div id="sound-panel" hidden={!open}>
        <strong>Серёга Пират</strong>
        <small>
          Выбери трек и нажми Play в Spotify. Доступность полной версии зависит
          от аккаунта и региона.
        </small>
        <div className="songList">
          {tracks.map((song) => (
            <button
              type="button"
              key={song.id}
              aria-pressed={song === track}
              onClick={() => choose(song)}
            >
              {song.title}
            </button>
          ))}
        </div>
        {track && (
          <>
            <iframe
              key={track.id}
              title={"Spotify · " + track.title}
              src={
                "https://open.spotify.com/embed/track/" + track.id + "?theme=0"
              }
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              referrerPolicy="no-referrer"
            />
            <a
              href={"https://open.spotify.com/track/" + track.id}
              target="_blank"
              rel="noopener noreferrer"
            >
              Открыть в Spotify ↗
            </a>
            <button type="button" onClick={() => choose(undefined)}>
              Выключить
            </button>
          </>
        )}
        <button type="button" onClick={() => show(false)}>
          Свернуть
        </button>
      </div>
    </div>
  );
}

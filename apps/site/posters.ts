import type { Poster } from "../../packages/core/deck";

const ink = "#101010",
  white = "#fff7e2",
  lime = "#e7ff28",
  cyan = "#75ecff",
  orange = "#ff6534",
  violet = "#ba9bff";
export async function renderPoster(
  canvas: HTMLCanvasElement,
  poster: Poster,
  year: number,
  demo: boolean,
  name?: string,
  avatar?: File,
) {
  const c = canvas.getContext("2d")!;
  const [lead] = poster.items;
  const kind = lead.kind;
  const colors = {
    opening: lime,
    month: cyan,
    pick: violet,
    badge: orange,
    marathon: cyan,
    favorite: lime,
  };
  const accent =
    Object.entries(colors).find(([key]) => key === kind)?.[1] ?? lime;
  function rect(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function label(
    text: string,
    y: number,
    size: number,
    color = white,
    x = 58,
    max = 964,
  ) {
    c.fillStyle = color;
    c.font = "750 " + size + 'px "Manrope Variable", sans-serif';
    c.fillText(text, x, y, max);
  }
  function display(
    text: string,
    y: number,
    size: number,
    color = white,
    x = 58,
    max = 964,
  ) {
    c.fillStyle = color;
    c.font = "700 " + size + 'px "Oswald Variable", sans-serif';
    c.fillText(text.toUpperCase(), x, y, max);
  }
  function icon(hero: string, x: number, y: number, width: number) {
    const letters = hero
      .split(/[- ]/)
      .map((s) => s[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    c.save();
    c.translate(x, y);
    rect(0, 0, width, width, ink);
    c.beginPath();
    c.rect(0, 0, width, width);
    c.clip();
    c.strokeStyle = accent;
    c.lineWidth = width * 0.008;
    for (let i = 0; i < 16; i++) {
      c.beginPath();
      c.arc(
        width * 0.5,
        width * 0.5,
        width * (0.38 + i * 0.025),
        0,
        Math.PI * 2,
      );
      c.stroke();
    }
    c.textAlign = "center";
    display(
      letters,
      width * 0.69,
      width * 0.51,
      accent,
      width / 2,
      width * 0.7,
    );
    c.restore();
  }
  function band(title: string, y: number, color: string, angle: number) {
    c.save();
    c.translate(540, y);
    c.rotate(angle);
    rect(-650, -92, 1300, 184, color);
    display(title, 54, 132, ink, -473, 946);
    c.restore();
  }
  function rays(x: number, y: number) {
    c.save();
    c.translate(x, y);
    c.globalAlpha = 0.16;
    c.fillStyle = accent;
    for (let i = 0; i < 36; i++) {
      c.rotate(Math.PI / 18);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(2200, 0);
      c.lineTo(2200, 119);
      c.fill();
    }
    c.restore();
  }
  const sample = (i: number) =>
    poster.items[i].eligible + " / " + poster.items[i].total;
  let warning = "";
  rect(0, 0, 1080, 1920, ink);
  if (kind === "opening") {
    rays(825, 166);
    display(String(year), 447, 412, orange, 40, 1000);
    const shadow = c.createLinearGradient(0, 160, 0, 645);
    shadow.addColorStop(0, "#10101000");
    shadow.addColorStop(1, ink);
    c.fillStyle = shadow;
    c.fillRect(0, 0, 1080, 664);
    if (avatar) {
      try {
        const photo = await createImageBitmap(avatar);
        const side = Math.min(photo.width, photo.height);
        c.save();
        c.beginPath();
        c.arc(907, 443, 110, 0, Math.PI * 2);
        c.clip();
        c.drawImage(
          photo,
          (photo.width - side) / 2,
          (photo.height - side) / 2,
          side,
          side,
          797,
          333,
          220,
          220,
        );
        c.restore();
        photo.close();
      } catch {
        warning = "Аватар недоступен. Постер сохранится без фото.";
      }
    }
    display(name || "Мой год в Dota", 552, 126, lime, 55, avatar ? 704 : 963);
    const height = Math.min(340, 1180 / Math.ceil(poster.items.length / 2));
    poster.items.forEach((card, i) => {
      const full =
        poster.items.length % 2 === 1 && i === poster.items.length - 1;
      const x = 58 + (i % 2) * 498,
        y = 620 + Math.floor(i / 2) * height,
        w = full ? 964 : 466;
      rect(x, y, w, 2, "#65635b");
      label(
        (i ? card.title : "Матчи") + "   ·   " + sample(i),
        y + 46,
        32,
        white,
        x,
        w,
      );
      display(
        card.value,
        y + height * 0.63,
        Math.min(126, height * 0.42),
        i % 3 === 0 ? lime : i % 3 === 1 ? cyan : orange,
        x,
        w,
      );
      label(card.detail, y + height - 29, 29, white, x, w);
    });
  } else if (kind === "pick") {
    rays(925, 320);
    display("Мой драфт", 315, 167, accent);
    const h = 1400 / poster.items.length;
    poster.items.forEach((card, i) => {
      const y = 380 + i * h,
        w = Math.min(h - 22, 310);
      icon(card.value, 58, y, w);
      const x = 92 + w;
      label(card.title + "   /   " + sample(i), y + 44, 32, accent, x);
      display(
        card.value,
        y + w * 0.65,
        Math.min(113, w * 0.49),
        white,
        x,
        1020 - x,
      );
      label(card.detail, y + w - 20, 31, white, x, 1020 - x);
    });
  } else if (kind === "month") {
    rays(520, 510);
    display(String(year), 775, 398, accent, 58, 964);
    const chart = lead.series ?? [];
    const peak = Math.max(1, ...chart);
    rect(0, 970, 1080, 950, cyan);
    display(lead.value, 1110, 174, ink);
    label(lead.detail, 1180, 46, ink);
    chart.forEach((v, i) => {
      const height = (300 * v) / peak;
      rect(
        58 + 81 * i,
        1540 - height,
        64,
        Math.max(3, height),
        v === peak ? orange : ink,
      );
      label("ЯФМАМИИАСОНД"[i], 1588, 32, ink, 76 + 81 * i);
    });
    poster.items
      .slice(1)
      .forEach((item, i) =>
        label(
          item.title + "   /   " + item.value + "   ·   " + sample(i + 1),
          1670 + i * 70,
          46,
          ink,
        ),
      );
  } else {
    rays(540, 729);
    const mark = kind === "marathon" ? "GG" : lead.value;
    c.save();
    c.translate(540, 722);
    c.rotate(-0.08);
    rect(-432, -432, 864, 864, accent);
    icon(mark, -418, -418, 836);
    c.restore();
    band(lead.value, 1220, accent, 0.052);
    display(poster.name, 1520, 146, white);
    label(lead.detail, 1616, 49, white);
    label("Выборка   /   " + sample(0) + " матчей", 1712, 46, accent);
  }
  rect(0, 0, 1080, 139, ink);
  display("✦ DOTA WRAPPED" + (demo ? "  /  ДЕМО" : ""), 98, 62, white, 58, 715);
  display(String(year), 98, 77, accent, 840, 180);
  rect(0, 1810, 1080, 110, ink);
  label(lead.scope + "   /   " + sample(0), 1879, 32, white,58,324);
  c.textAlign="right";
  label("soskfishson.github.io/dota-wrapped/",1879,37,accent,1022,604);
  c.textAlign="left";
  return warning;
}

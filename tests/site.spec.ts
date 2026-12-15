import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const valve =
  "https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/";
test.beforeEach(async ({ page }) => {
  await page.route("**/season?*", (route) =>
    route.fulfill({
      status: 503,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.route(
    /^https:\/\/cdn\.(cloudflare\.)?steamstatic\.com\/apps\/dota2\/images\/dota_react\//,
    (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="navy"/></svg>',
      }),
  );
});
test("local match import, keyboard playback and anonymous export", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (
      req.url().startsWith("https:") &&
      ![
        valve + "home/radiant_dire5.jpg",
        valve + "home/heroes_full.jpg",
      ].includes(req.url())
    )
      errors.push(req.url());
  });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00Z"));
  await page.goto("./");
  await page.getByText("Твой год", { exact: false }).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath("desktop.png") });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: info.outputPath("phone.png") });
  const footer = page.getByRole("contentinfo");
  for (const [name, href] of [
    ["GitHub", "https://github.com/soskfishson"],
    ["Telegram", "https://t.me/soskfishson"],
  ]) {
    const link = footer.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  await footer.screenshot({ path: info.outputPath("footer.png") });
  await page.context().setOffline(true);
  await page.locator("input[type=file]").setInputFiles("fixtures/v1.json");
  await expect(page.getByText("Смотреть →")).toBeVisible({ timeout: 3000 });
  await page.getByText("Смотреть →").click();
  await expect(footer).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("article")).toContainText("35 мин");
  await page.keyboard.press("Escape");
  await page.getByText("Итоги и PNG").click();
  const download = page.waitForEvent("download");
  await page.getByText("Скачать PNG").click();
  const path = info.outputPath("poster.png");
  await (await download).saveAs(path);
  const png = await readFile(path);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  await page.getByText("Очистить данные").click();
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("public scan preserves a partial page and clears it on account switch", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("https://api.opendota.com/**", async (route) => {
    const url = new URL(route.request().url());
    requests.push(url.searchParams.get("offset")!);
    expect(url.pathname).toBe("/api/players/123456789/matches");
    expect(url.searchParams.get("significant")).toBe("0");
    const headers = { "access-control-allow-origin": "*" };
    if (requests.length === 1)
      return route.fulfill({
        headers,
        json: [
          {
            match_id: 1,
            game_mode: 22,
            start_time: 1780000000,
            player_slot: 128,
            radiant_win: false,
          },
        ],
      });
    return route.fulfill({ headers, status: 429 });
  });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00Z"));
  await page.goto("./");
  const field = page.getByPlaceholder("123456789 или https://…");
  await field.fill("https://evil.example/players/1");
  await page.getByText("Найти матчи").click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(requests).toEqual([]);
  await field.fill("76561198083722517");
  await page.getByText("Найти матчи").click();
  await expect(page.getByRole("status")).toContainText("Лимит");
  expect(requests).toEqual(["0", "1"]);
  await expect(page.getByText("Смотреть →")).toBeVisible();
  await field.fill("99");
  await expect(page.getByText("Смотреть →")).toHaveCount(0);
});
for (const [status, body] of [
  [503, "unavailable"],
  [200, "{"],
  [200, "<html>"],
] as const) {
  test("invalid response " + status + " " + body, async ({ page }) => {
    await page.route("https://api.opendota.com/**", (route) =>
      route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        status,
        body,
      }),
    );
    await page.clock.setFixedTime(new Date("2026-12-14T12:00:00Z"));
    await page.goto("./");
    await page.getByPlaceholder("123456789 или https://…").fill("123");
    await page.getByText("Найти матчи").click();
    await expect(page.getByRole("status")).toContainText("не завершён");
    await expect(page.getByText("Смотреть →")).toHaveCount(0);
  });
}
test("demo stays separate from player data", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00Z"));
  await page.goto("./");
  await page.getByText(/Посмотреть демо/).click();
  await expect(page.getByRole("heading", { name: "72 матча" })).toBeVisible();
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await page.getByText("Смотреть →").click();
  await expect(page.getByRole("article")).toContainText("1 ИЗ 24");
  await page.getByText("Очистить данные").click();
  await expect(page.getByPlaceholder("123456789 или https://…")).toHaveValue(
    "",
  );
});
test("animated cover, monthly bars and interactive quiz", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00Z"));
  await page.goto("./");
  await page.getByText(/Посмотреть демо/).click();
  await page.getByText("Смотреть →").click();
  const scene = page.getByRole("article");
  const animationNames = () =>
    scene.evaluate((el) =>
      el
        .getAnimations({ subtree: true })
        .filter((a): a is CSSAnimation => a instanceof CSSAnimation)
        .map((a) => a.animationName),
    );
  expect(await animationNames()).toContain("punch");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(scene.locator(".histogram i")).toHaveCount(12);
  expect(await animationNames()).toContain("bar");
  await page.keyboard.press("ArrowRight");
  await scene.getByRole("button", { name: "Invoker" }).click();
  await expect(scene).toHaveAttribute("data-scene", "first");
  await expect(scene).toContainText(/Invoker/i);
});
test("full season, six posters, private identity and mobile layout", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00Z"));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./");
  await page.getByText(/Посмотреть демо/).click();
  await page.getByText("Смотреть →").click();
  for (let n = 1; n <= 24; n++) {
    const scene = page.getByRole("article");
    await expect(scene).toContainText(n + " ИЗ 24");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    if (n === 3 || n === 13)
      await page.screenshot({
        path: info.outputPath("chapter" + n + ".png"),
        fullPage: true,
      });
    if (n === 8) {
      await expect(scene.locator(".dayList button")).toHaveCount(6);
      const games = scene.locator(".dayList button");
      const ids = await games.evaluateAll((nodes) =>
        nodes.map((el) => el.getAttribute("data-match")),
      );
      expect(new Set(ids).size).toBe(6);
      for (let j = 0; j < 5; j++) {
        await games.first().click();
        await expect(scene.locator(".matchNumber")).toHaveText(
          "Матч №" + ids[0],
        );
        await expect(scene.locator(".portrait")).toHaveCount(1);
        await scene.getByText("Все игры дня").click();
        expect(
          await games.evaluateAll((nodes) =>
            nodes.map((el) => el.getAttribute("data-match")),
          ),
        ).toEqual(ids);
      }
    }
    if (n === 10 || n === 11) {
      await scene
        .getByText(n === 10 ? "Сравнить время" : "Сравнить винрейты")
        .click();
      await expect(scene).toContainText(
        n === 10 ? "Куда ушло время?" : "Победы по позициям",
      );
      await scene.getByText("Назад к матчам").click();
    }
    if (n === 15) {
      await scene.getByRole("button", { name: "Оно того стоило?" }).click();
      await expect(scene).toContainText("Pudge");
      await scene.getByText("К таймеру").click();
      await expect(scene.locator(".ticket")).toContainText("00:56:15");
    }
    if (n === 13) {
      await expect(scene.getByRole("heading")).toHaveText("Твой ночной кошмар");
      await expect(scene).toContainText("Juggernaut");
      await scene.getByText("По исходу матча").click();
      await expect(scene).toContainText("Kunkka");
      await scene.getByText("По исходу линии").click();
      await expect(scene).toContainText("4 Н");
    }
    if (n === 14) {
      await expect(scene.getByRole("heading")).toHaveText("А потом?");
      const pair = scene
        .locator(".pairTable div")
        .filter({ hasText: "Juggernaut" });
      await expect(pair).toContainText("Линия 0/24");
      await expect(pair).toContainText("Матч 24/24");
    }
    if (n === 17) {
      const first = scene.locator(".options button").first();
      const before = await scene.locator(".matchNumber").innerText();
      for (let j = 0; j < 5; j++) await first.click();
      await expect(scene.locator(".matchNumber")).toHaveText(before);
      await expect(scene.locator(".portrait")).toHaveCount(1);
    }
    if (n === 21) {
      await page.getByText("Открыть набор").click();
      await page.getByText("Перевернуть").click();
      await expect(scene.locator(".paper")).toHaveClass(/turned/);
      await expect(scene).toContainText("пик активности");
    }
    await page.keyboard.press("ArrowRight");
  }
  await expect(page.locator(".choices button")).toHaveCount(6);
  await page.getByText("Добавить ник и фото").click();
  await page.getByRole("textbox").fill("Локальный ник");
  for (const button of await page.locator(".choices button").all()) {
    await button.click();
    await expect(page.getByText("Скачать PNG")).toBeVisible({ timeout: 15000 });
    const download = page.waitForEvent("download");
    await page.getByText("Скачать PNG").click();
    const name = await button.innerText();
    const path = info.outputPath(name + ".png");
    await (await download).saveAs(path);
    const png = await readFile(path);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  }
});
test("Steam import strips active HTML and avoids requests from imported content", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (
      req.url().startsWith("https:") &&
      ![
        valve + "home/radiant_dire5.jpg",
        valve + "home/heroes_full.jpg",
      ].includes(req.url())
    )
      requests.push(req.url());
  });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00Z"));
  await page.goto("./");
  await page.getByPlaceholder("123456789 или https://…").fill("123");
  await page.context().setOffline(true);
  const html =
    '<script>document.body.innerText="lost"</script><img src="https://invalid.example/1"><table><tr>' +
    [
      "MatchID",
      "StartTime",
      "Duration",
      "Kills",
      "Deaths",
      "Assists",
      "MatchOutcome",
      "PlayerSlot",
      "Hero",
      "GameMode",
    ]
      .map((h) => "<th>" + h + "</th>")
      .join("") +
    "</tr><tr>" +
    [
      "88",
      "2026-05-01 10:00:00 GMT",
      "1:12:34",
      "1",
      "2",
      "3",
      "3",
      "-124",
      "-118",
      "23",
    ]
      .map((v) => "<td>" + v + "</td>")
      .join("") +
    "</tr></table>";
  await page.locator("input[type=file]").setInputFiles({
    name: "История.html",
    mimeType: "text/html",
    buffer: Buffer.from(html),
  });
  await page.getByText("Подтвердить ID 123").click();
  await page.getByText("Итоги и PNG").click();
  await expect(page.locator(".poster")).toContainText("Muerta");
  await expect(page.locator(".poster")).toContainText("100%");
  expect(requests).toEqual([]);
});
test("Pages build loads at its subpath and imports in the browser", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 200));
  });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00Z"));
  await page.goto("./");
  await expect(page).toHaveURL(/\/dota-wrapped\/$/);
  await expect(page.locator('script[type="module"]')).toHaveAttribute(
    "src",
    /^\/dota-wrapped\/assets\//,
  );
  expect(errors).toEqual([]);
  await page
    .locator("input[type=file]")
    .setInputFiles("fixtures/v1.json", { timeout: 4000 });
  await page.getByText("Смотреть →").click({ timeout: 4000 });
  await expect(page.getByRole("article")).toContainText("1 ИЗ 5");
  await expect
    .poll(() =>
      page
        .locator("article .cover")
        .evaluate(
          (el) => el instanceof HTMLImageElement && el.naturalWidth > 0,
        ),
    )
    .toBe(true);
  await page.getByText("К постерам").click();
  await expect(page.getByText("Скачать PNG")).toBeVisible({ timeout: 15000 });
  await page.getByText("Очистить данные").click();
  expect(errors).toEqual([]);
});
test("private transfer roundtrip, repeated file and rejected foreign owner", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00Z"));
  await page.goto("./");
  const file = page.locator("input[type=file]");
  await file.setInputFiles("fixtures/v1.json");
  await page.getByText("Источники и пропуски").click();
  const download = page.waitForEvent("download");
  await page.getByText("Скачать личный JSON").click();
  const path = await (await download).path();
  const data = JSON.parse(await readFile(path, "utf8"));
  expect(data.observations).toHaveLength(2);
  expect(data.accountId).toBe("123456789");
  await page.getByText("Очистить данные").click();
  const payload = {
    name: "сезон.dwr.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  };
  await file.setInputFiles(payload);
  await expect(page.getByRole("heading", { name: "1 матч" })).toBeVisible();
  await file.setInputFiles(payload);
  await expect(page.getByRole("alert")).toContainText("уже добавлен");
  await file.setInputFiles({
    ...payload,
    buffer: Buffer.from(JSON.stringify({ ...data, accountId: "88" })),
  });
  await expect(page.getByRole("alert")).toContainText("другого игрока");
  await expect(page.getByRole("heading", { name: "1 матч" })).toBeVisible();
});
test("clearing an unsubmitted Steam table removes its contents", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByText("Как добавить закрытую историю Steam?").click();
  const pasted = page.getByLabel("Таблица Steam");
  await pasted.fill("Unsubmitted private data");
  await page.getByText("Очистить данные").click();
  await expect(pasted).toHaveValue("");
});
test("poster identity is local to Overview and survives switching", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00Z"));
  await page.goto("./");
  await page.getByText(/Посмотреть демо/).click();
  await page.getByText("Итоги и PNG").click();
  await page.getByText("Добавить ник и фото").click();
  await page.getByRole("textbox").fill("Локальный ник");
  await page.getByRole("button", { name: "Герой года" }).click();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Обзор года" }).click();
  await page.getByText("Добавить ник и фото").click();
  await expect(page.getByRole("textbox")).toHaveValue("Локальный ник");
  await page.getByText("Убрать личные данные").click();
  await expect(page.getByRole("textbox")).toHaveValue("");
});
test("default Valve portraits fall back to initials, external portraits can be disabled", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00Z"));
  const hits: string[] = [];
  await page.route(valve + "heroes/**", (route) => {
    hits.push(route.request().url());
    return route.abort();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?demo=lanes#demo-nightmare");
  const scene = page.locator("article");
  await expect(scene).toHaveAttribute("data-scene", "nightmare");
  await expect(scene).toContainText("ДЕМО");
  await expect(scene.locator("img.heroStill")).toHaveCount(2);
  await expect.poll(() => hits.length).toBe(2);
  expect(hits.some((url) => url.endsWith("/witch_doctor.png"))).toBe(true);
  await expect(scene.locator(".heroStill").first()).toBeHidden();
  // Valve redirects some portraits to the second host. The site CSP must allow it.
  await page.evaluate(async () => {
    const image = new Image();
    image.src =
      "https://cdn.steamstatic.com/apps/dota2/images/dota_react/heroes/hoodwink.png";
    await image.decode();
  });
  hits.length = 0;
  await page.getByText("К данным").click();
  await page.getByLabel("Портреты героев Dota 2").uncheck();
  await page.getByText("Смотреть →").click();
  for (let n = 1; n < 5; n++) await page.keyboard.press("ArrowRight");
  await expect(scene.locator("img.heroStill")).toHaveCount(0);
  expect(hits).toEqual([]);
  await expect(scene.locator("img.heroStill")).toBeHidden();
  await expect(scene.locator(".sprite")).toBeVisible();
  await expect(scene).toContainText("Invoker");
});
test("OpenDota squads, filtered games and private STRATZ chapters stay separate", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00Z"));
  const heroes = Object.fromEntries(
    [0, 1, 2, 3, 4, 128, 129, 130, 131, 132].map((slot, i) => [
      slot,
      { hero_id: i + 1, account_id: i === 0 ? 123 : i === 1 ? 555 : null },
    ]),
  );
  await page.route("https://api.opendota.com/**", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith("/peers"))
      return route.fulfill({
        json: [{ account_id: 555, personaname: "Ally Test" }],
      });
    expect(u.searchParams.getAll("project")).toContain("heroes");
    expect(u.searchParams.getAll("project")).toContain("lane");
    return route.fulfill({
      json:
        u.searchParams.get("offset") === "0"
          ? [22, 1, 4, 23, 23, 19, 18].map((game_mode, i) => ({
              match_id: i + 1,
              game_mode,
              start_time: 1780000000 + 3600 * i,
              hero_id: 1,
              player_slot: 0,
              heroes,
              lane: 1,
              radiant_win: true,
            }))
          : [],
    });
  });
  await page.goto("./");
  await page.getByPlaceholder("123456789 или https://…").fill("123");
  await page.getByText("Найти матчи").click();
  await page.getByText("Смотреть →").click();
  const jump = page.getByLabel("Перейти к главе");
  const go = async (title: string) =>
    jump.selectOption(
      (await jump
        .locator("option")
        .filter({ hasText: title })
        .first()
        .getAttribute("value"))!,
    );
  const scene = page.locator("article");
  await go("Твой тиммейт года");
  await expect(scene).toContainText("Ally Test");
  await expect(scene.locator(".friendCount")).toHaveText("5");
  await go("Где ты стоял чаще");
  await expect(scene).toContainText("Лёгкая");
  await go("Любимая связка");
  await expect(scene).toContainText("Anti-Mage");
  await go("Твой ночной кошмар");
  await expect(scene).toContainText("вся команда противника");
  await page.getByText("К данным").click();
  await page.getByText("Источники и пропуски").click();
  const saved = page.waitForEvent("download");
  await page.getByText("Скачать личный JSON").click();
  const body = await readFile(await (await saved).path(), "utf8");
  expect(body).not.toContain("Ally Test");
  expect(body).not.toContain('"heroes"');
  const raw =
    "<title>Свои · 2026</title><p>STRATZ · UTC · Матчей 5×5 в анализе — 6 из 7</p><article><label>01 / На одной волне</label><h2>Friend X</h2></article><table><tr><td>Friend X</td><td>6</td><td>5</td><td>4/6</td><td>2/3</td></tr></table>";
  await page.getByLabel("Часовой пояс").selectOption("UTC");
  await page.locator("input[type=file]").setInputFiles({
    name: "team.html",
    mimeType: "text/html",
    buffer: Buffer.from(raw),
  });
  await expect(page.locator(".sourcePack")).toContainText("Команда");
  await page.getByText("Смотреть →").click();
  await go("Твой тиммейт года");
  await expect(scene).toContainText("Friend X");
  await expect(scene.locator(".friendCount")).toHaveText("6");
  await page.getByText("К данным").click();
  await page.getByLabel("Выборка").selectOption("turbo");
  await expect(page.locator(".panel h2")).toHaveText("2 матча");
  await expect(page.locator(".sourcePack")).toContainText("Выбери");
  await expect(page.getByText(/Пропущено игр в других/)).toHaveCount(1);
  await page.getByLabel("Выборка").selectOption("all");
  await page.getByPlaceholder("123456789 или https://…").fill("999");
  await expect(page.locator(".sourcePack")).toHaveCount(0);
  await expect(page.getByText("Смотреть →")).toHaveCount(0);
});
test("profile URL automatically loads STRATZ team, combo and lanes without OpenDota or uploads", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00Z"));
  await page.route("https://api.opendota.com/**", (r) =>
    r.fulfill({ json: [] }),
  );
  await enableTeamApi(page);
  let hits = 0;
  await page.route("**/season?*", (route) => {
    hits++;
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("id")).toBe("123");
    const observations = Array.from({ length: 10 }, (_, i) => ({
      matchId: String(i + 1),
      source: "stratz",
      start: new Date(1780000000000 + i * 3600000).toISOString(),
      end: null,
      heroId: 1,
      team: "radiant",
      won: true,
      mode: 22,
      lobby: null,
      duration: 1600,
      kills: 2,
      deaths: 3,
      assists: 1,
      position: 1,
      lane: "bottom",
      counted: null,
      role: null,
      laneResult: i < 5 ? "loss" : "win",
      opponents: i < 5 ? "6,7" : "8,9",
      partner: 2,
    }));
    const season = {
      accountId: "123",
      version: 2,
      format: "dota-wrapped",
      createdAt: new Date().toISOString(),
      sources: [
        {
          id: "stratz",
          kind: "stratz",
          parser: "stratz-1",
          identity: "matched",
          scope: "visible-pages",
          upstream: null,
          skipped: 0,
        },
      ],
      observations,
      social: {
        year: 2026,
        zone: query.get("zone"),
        total: 10,
        eligible: 10,
        party: 10,
        together: 10,
        days: 1,
        trio: 0,
        switches: 0,
        recovered: 0,
        lost: 0,
      },
    };
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        season,
        names: [[1, "Test Buddy"]],
        games: observations.map((g) => ({
          matchId: g.matchId,
          allies: [
            { hero: 2, id: 1, party: true },
            { hero: 3 },
            { hero: 4 },
            { hero: 5 },
          ],
          enemies: [6, 7, 8, 9, 10],
        })),
      },
    });
  });
  await page.goto("./");
  await page
    .getByPlaceholder("123456789 или https://…")
    .fill("https://stratz.com/players/123");
  await page.getByText("Найти матчи").click();
  await page.getByText("Смотреть →").click();
  expect(hits).toBe(1);
  const jump = page.getByLabel("Перейти к главе");
  for (const [chapter, text] of [
    ["Твой тиммейт года", "Test Buddy"],
    ["Ваша любимая связка", "Anti-Mage"],
    ["Твой ночной кошмар", "Побед на линии"],
  ]) {
    await jump.selectOption(
      (await jump
        .locator("option")
        .filter({ hasText: chapter })
        .first()
        .getAttribute("value"))!,
    );
    await expect(page.locator("article")).toContainText(text);
  }
});

async function enableTeamApi(page: import("@playwright/test").Page) {
  await page.route("**/dota-wrapped/", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({
      response,
      body: body.includes('name="season-api"')
        ? body
        : body.replace(
            "<head>",
            '<head><meta name="season-api" content="http://localhost:4173">',
          ),
    });
  });
}
test("provider limits show a retry time, allow switching and suppress repeat requests", async ({
  page,
}, info) => {
  await enableTeamApi(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00Z"));
  const headers = {
    "access-control-allow-origin": "*",
    "Access-Control-Expose-Headers": "Retry-After",
    "Retry-After": "90",
  };
  let od = 0,
    team = 0;
  await page.route("**/season?*", (r) => {
    team++;
    return r.fulfill({ status: 429, headers });
  });
  await page.route("https://api.opendota.com/**", (r) => {
    od++;
    return r.fulfill({
      headers,
      json:
        od === 1
          ? [
              {
                match_id: 1,
                game_mode: 22,
                start_time: 1780000000,
                player_slot: 0,
              },
            ]
          : [],
    });
  });
  await page.goto("./");
  await page.getByPlaceholder("123456789 или https://…").fill("123");
  const provider = page.getByLabel("Источник данных");
  await provider.selectOption("STRATZ");
  await page.getByText("Найти матчи").click();
  const status = page.getByRole("status");
  await expect(status).toContainText("Лимит запросов STRATZ");
  await expect(status).toContainText("Выбери OpenDota");
  await expect(status).toContainText(":01:30");
  await status.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("quota.png"), fullPage: true });
  await page.getByText("Повторить поиск").click();
  expect(team).toBe(1);
  expect(od).toBe(0);
  await provider.selectOption("auto");
  await page.getByText("Повторить поиск").click();
  await expect(page.getByText("Смотреть →")).toBeVisible();
  await expect(status).toContainText("Доступны матчи OpenDota");
  expect(team).toBe(1);
  expect(od).toBe(2);
  await page.clock.setFixedTime(new Date("2026-12-14T12:02Z"));
  await provider.selectOption("STRATZ");
  await page.getByText("Повторить поиск").click();
  await expect.poll(() => team).toBe(2);
  expect(od).toBe(2);
});
test("story music follows chapters, respects mute and releases the player", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 736 });
  await page.goto("./");
  await page.getByText(/Посмотреть демо/).click();
  await expect(page.locator("audio")).toHaveCount(0);
  await page.getByText("Смотреть →").click();
  const audio = page.locator("audio");
  const playing = () =>
    audio.evaluate(
      (el) =>
        el instanceof HTMLAudioElement && !el.paused && el.currentTime > 0,
    );
  await expect(audio).toHaveAttribute("src", /music\/fan.mp3/);
  const credit = page.locator("#now-playing");
  await expect(credit.locator("strong")).toHaveText("Почему ты еще не фанат?");
  await expect(credit.locator(".artist")).toBeVisible();
  await expect(credit.locator(".artist")).toHaveText("Серёга Пират");
  await credit.locator("img").evaluate((img: HTMLImageElement) => img.decode());
  await expect.poll(playing).toBe(true);
  await page.getByRole("button", { name: "Музыка" }).click();
  await expect(page.locator("#sound-panel a")).toHaveAttribute(
    "href",
    /2unj_28yW8M/,
  );
  await page.screenshot({ path: info.outputPath("music.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.getByText("Выключить").click();
  await page.getByText("Свернуть").click();
  const jump = page.getByLabel("Перейти к главе");
  const sequence: string[] = [];
  const count = await jump.locator("option").count();
  for (let index = 0; index < count; index++) {
    await jump.selectOption(String(index));
    const src = await audio.getAttribute("src");
    if (!src) throw new Error("Missing chapter music");
    await expect(credit.locator("img")).toHaveAttribute(
      "src",
      src.replace(".mp3", ".jpg"),
    );
    if (src !== sequence.at(-1)) sequence.push(src);
  }
  expect(sequence.length).toBeGreaterThanOrEqual(10);
  expect(new Set(sequence).size).toBe(sequence.length);
  await jump.selectOption("12");
  await expect(audio).toHaveAttribute("src", /music\/sorry.mp3/);
  expect(await playing()).toBe(false);
  await page.getByRole("button", { name: "Музыка" }).click();
  await page.getByText("Включить", { exact: true }).click();
  await expect.poll(playing).toBe(true);
  await page.getByText("Свернуть").click();
  await jump.selectOption("14");
  await expect(audio).toHaveAttribute("src", /music\/gym.mp3/);
  await expect.poll(playing).toBe(true);
  await page.getByRole("button", { name: "Музыка" }).click();
  await page.getByRole("button", { name: "Как же он силен" }).click();
  await expect(credit.locator(".artist")).toHaveText("Серёга Пират, Barikader");
  await expect(page.locator("#sound-panel a")).toHaveAttribute(
    "href",
    /kTEwuw9vgu8/,
  );
  await page.getByRole("button", { name: "Тп на аме" }).click();
  await page.getByText("Свернуть").click();
  await jump.selectOption("1");
  await expect(audio).toHaveAttribute("src", /music\/tp.mp3/);
  await expect.poll(playing).toBe(true);
  await page.getByText("К данным").click();
  await expect(audio).toHaveCount(0);
});

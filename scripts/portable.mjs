import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
const root = "apps/site/dist/";
const asset = (name) => readFileSync(root + "assets/" + name);
const digest = (source) => createHash("sha256").update(source).digest("base64");
let html = readFileSync(root + "index.html", "utf8");
const script = asset(html.match(/src="\/dota-wrapped\/assets\/([^"]+\.js)"/)[1])
  .toString()
  .replace(
    /\/dota-wrapped\/assets\/([\w-]+\.webp)/g,
    (_, name) => "data:image/webp;base64," + asset(name).toString("base64"),
  )
  .replace(/<\/script/gi, "<\\/script");
const css = asset(html.match(/href="\/dota-wrapped\/assets\/([^"]+\.css)"/)[1])
  .toString()
  .replace(
    /url\(\/dota-wrapped\/assets\/([^)]+\.woff2)\)/g,
    (_, name) =>
      "url(data:font/woff2;base64," + asset(name).toString("base64") + ")",
  );
html = html
  .replace(
    /<script type="module".*?<\/script>/,
    () => '<script type="module">' + script + "</script>",
  )
  .replace(/<link rel="stylesheet".*?>/, () => "<style>" + css + "</style>")
  .replace(
    "default-src 'self';",
    "default-src 'none'; script-src 'sha256-" + digest(script) + "';",
  );
if (html.includes('src="/dota-wrapped/assets/'))
  throw Error("Missing local asset");
const notices = readFileSync(root + "licenses.txt", "utf8").replaceAll(
  "--",
  "—",
);
mkdirSync("releases", { recursive: true });
writeFileSync("releases/DotaWrapped.html", html + "\n<!--" + notices + "-->");

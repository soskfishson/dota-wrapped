import { defineConfig } from "vite";
const api = process.env.VITE_SEASON_API || "";
if (
  api &&
  (new URL(api).origin !== api ||
    !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(api))
)
  throw Error("VITE_SEASON_API must be an HTTPS origin or local test endpoint");
export default defineConfig({
  base: "/dota-wrapped/",
  plugins: [
    {
      name: "season-api-csp",
      transformIndexHtml(html) {
        return api
          ? html
              .replace(
                "<head>",
                '<head><meta name="season-api" content="' + api + '">',
              )
              .replace("connect-src 'self'", "connect-src 'self' " + api)
          : html;
      },
    },
  ],
  server: {
    fs: {
      allow: [".", "../../packages", "../../fixtures", "../../node_modules"],
    },
  },
});

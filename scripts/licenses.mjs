import { readFileSync, writeFileSync } from "node:fs";
const deps = [
  "react",
  "react-dom",
  "scheduler",
  "zod",
  "dotaconstants",
  "htmlparser2",
  "domelementtype",
  "domhandler",
  "domutils",
  "dom-serializer",
  "entities",
  "snappyjs",
  "@fontsource-variable/oswald",
  "@fontsource-variable/manrope",
  "@fontsource-variable/unbounded",
];
writeFileSync(
  "apps/site/public/licenses.txt",
  deps
    .map(
      (pkg) =>
        pkg + "\n" + readFileSync("node_modules/" + pkg + "/LICENSE", "utf8"),
    )
    .join("\n\n"),
);

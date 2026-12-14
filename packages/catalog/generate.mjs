import { heroes } from "dotaconstants";
import { writeFileSync } from "node:fs";
writeFileSync(
  new URL("./heroes.json", import.meta.url),
  JSON.stringify(
    Object.fromEntries(
      Object.values(heroes).map((h) => [h.id, h.localized_name]),
    ),
    null,
    2,
  ) + "\n",
);
writeFileSync(
  new URL("./aliases.json", import.meta.url),
  JSON.stringify(
    Object.fromEntries(Object.values(heroes).map((h) => [h.name, h.id])),
    null,
    2,
  ) + "\n",
);

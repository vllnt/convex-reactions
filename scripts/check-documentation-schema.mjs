import console from "node:console";
import { readFileSync } from "node:fs";
import process from "node:process";

// Fail when AGENTS.md, docs/API.md, README.md or llms.txt name a backticked
// `by_*` index the component schema does not define, or when AGENTS.md or
// docs/API.md leave a defined table or index out. Unknown table names are not
// detected. The schema file is the single source; this keeps the docs from
// describing an old one.
const schemaPath = "src/component/schema.ts";
const mentionDocuments = ["AGENTS.md", "docs/API.md"];
const scanDocuments = [...mentionDocuments, "README.md", "llms.txt"];

const schema = readFileSync(schemaPath, "utf8");
const tables = [...schema.matchAll(/^\s*(\w+):\s*defineTable\(/gm)].map(
  ([, name]) => String(name),
);
const indexes = new Set(
  [...schema.matchAll(/\.index\(\s*"(\w+)"/g)].map(([, name]) => String(name)),
);
const errors = [
  ...(tables.length === 0 || indexes.size === 0
    ? [`${schemaPath}: found no tables or indexes to check against`]
    : []),
  ...scanDocuments.flatMap((document) =>
    [...readFileSync(document, "utf8").matchAll(/`(by_\w+)`/g)]
      .map(([, name]) => String(name))
      .filter((name) => !indexes.has(name))
      .map(
        (name) =>
          `${document}: names index \`${name}\`, not defined in ${schemaPath}`,
      ),
  ),
  ...mentionDocuments.flatMap((document) => {
    const text = readFileSync(document, "utf8");
    return [...tables, ...indexes]
      .filter((name) => !text.includes(`\`${name}\``))
      .map(
        (name) =>
          `${document}: does not mention \`${name}\` from ${schemaPath}`,
      );
  }),
];
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.info(
    `Docs match the schema (${tables.length} tables, ${indexes.size} indexes)`,
  );
}

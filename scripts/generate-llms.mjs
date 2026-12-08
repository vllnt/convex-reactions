import console from "node:console";
import { existsSync, readFileSync } from "node:fs";

// Keep the legacy command as a read-only check of the maintained discovery index.
const index = readFileSync("llms.txt", "utf8");
if (!index.startsWith("# @vllnt/convex-reactions\n")) {
  throw new Error("llms.txt must start with the package heading");
}
const missing = [...index.matchAll(/\]\(([^)]+)\)/g)]
  .map(([, target]) => String(target))
  .find(
    (target) =>
      !/^(?:https?:|#)/.test(target) &&
      !existsSync(String(target.split("#")[0])),
  );
if (missing !== undefined) {
  throw new Error(`Missing llms.txt link target: ${missing}`);
}
console.info("Validated maintained llms.txt (no files generated)");

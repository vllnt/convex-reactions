import { execFileSync } from "node:child_process";
import console from "node:console";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import process from "node:process";

// Fail when a doc coding agents read from node_modules/@vllnt/convex-reactions/ is
// missing from the npm tarball, when a contributor file, internal doc or test ships
// (even if package.json `files` is widened), or when llms.txt links to a file that
// does not ship.
const required = new Set([
  "package.json",
  "README.md",
  "LICENSE",
  "CHANGELOG.md",
  "llms.txt",
  "docs/API.md",
]);
// docs/ ships only the files listed above.
const forbidden =
  /^(?:AGENTS\.md|CLAUDE\.md|CONTRIBUTING\.md|\.claude\/|\.github\/|example\/|scripts\/)|\.(?:test|spec)\.[cm]?[jt]sx?$/;

/** @type {[{ files: { path: string }[] }]} */
const [pack] = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    encoding: "utf8",
  }),
);
const packed = new Set(pack.files.map((file) => file.path));
const errors = [
  ...[...required]
    .filter((path) => !packed.has(path))
    .map((path) => `missing from the npm tarball: ${path}`),
  ...[...packed]
    .filter(
      (path) =>
        forbidden.test(path) ||
        (path.startsWith("docs/") && !required.has(path)),
    )
    .map((path) => `must not ship in the npm tarball: ${path}`),
  ...[...readFileSync("llms.txt", "utf8").matchAll(/\]\(([^)]+)\)/g)]
    .map(([, target]) => String(target))
    .filter(
      (target) =>
        !/^(?:https?:|#)/.test(target) &&
        !packed.has(posix.normalize(String(target.split("#")[0]))),
    )
    .map((target) => `llms.txt links to a file outside the tarball: ${target}`),
];
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.info(
    `Package files OK (${packed.size} files, ${required.size} required present)`,
  );
}

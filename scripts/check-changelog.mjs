import console from "node:console";
import { readFileSync } from "node:fs";
import process from "node:process";

// Fail unless CHANGELOG.md has one section for package.json `version`, no more
// (the `## [X.Y.Z]` heading the release job greps for), and at most one
// unreleased (undated) section, placed first. Released sections carry a date:
// `## [X.Y.Z] - YYYY-MM-DD`.
/** @type {{ version: string }} */
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
// CRLF is normalised, trailing whitespace on a heading is ignored, and `## `
// lines inside fenced code blocks are not headings. A fence closes only on a
// line of fence characters (at least as long as the opener), so an inner
// "```js" line does not close it.
/** @type {{ fence: string | undefined; headings: string[] }} */
const initial = { fence: undefined, headings: [] };
const { headings } = readFileSync("CHANGELOG.md", "utf8")
  .split(/\r?\n/)
  .reduce((state, raw) => {
    const line = raw.trimEnd();
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    const closing = /^\s{0,3}(`{3,}|~{3,})$/.exec(line)?.[1];
    if (state.fence === undefined && marker !== undefined) {
      return { ...state, fence: marker };
    }
    if (
      state.fence !== undefined &&
      closing !== undefined &&
      closing.startsWith(state.fence.charAt(0)) &&
      closing.length >= state.fence.length
    ) {
      return { ...state, fence: undefined };
    }
    if (state.fence === undefined && line.startsWith("## ")) {
      return { ...state, headings: [...state.headings, line] };
    }
    return state;
  }, initial);
const dated = /^## \[\d+\.\d+\.\d+\] - \d{4}-\d{2}-\d{2}$/;
const errors = [];

const versionHeadings = headings.filter((line) =>
  line.startsWith(`## [${version}]`),
);
if (versionHeadings.length !== 1) {
  errors.push(
    `expected one "## [${version}]" section, found ${versionHeadings.length}`,
  );
}
const undated = headings.filter((line) => !dated.test(line));
if (undated.length > 1) {
  errors.push(`more than one unreleased section: ${undated.join(" | ")}`);
}
const [firstUndated] = undated;
if (
  firstUndated !== undefined &&
  undated.length === 1 &&
  firstUndated !== headings[0]
) {
  errors.push(`the unreleased section must come first: ${firstUndated}`);
}
if (errors.length > 0) {
  console.error(errors.map((error) => `CHANGELOG.md: ${error}`).join("\n"));
  process.exitCode = 1;
} else {
  console.info(`CHANGELOG OK (${version}, ${headings.length} sections)`);
}

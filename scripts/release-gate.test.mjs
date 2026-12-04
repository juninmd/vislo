// The build job's `if:` must skip only the bot's own version commit. A person's commit that merely
// starts with `chore(release):` still counts toward the next release (see release-lib.test.mjs).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../.github/workflows/release.yml"), "utf8").replace(/\r\n/g, "\n");
const buildIf = workflow.match(/^  build:\n(?:.*\n)*?    if: \$\{\{ (.+) \}\}$/m)?.[1];

// Evaluates the gate's GitHub expression against a head commit; only the operators the gate uses.
function buildRuns({ message, author }) {
  const js = buildIf
    .replace(/github\.event\.head_commit\.author\.name/g, "ctx.author")
    .replace(/github\.event\.head_commit\.message/g, "ctx.message")
    .replace(/startsWith\(([^,]+),\s*('[^']*')\)/g, "($1).startsWith($2)")
    .replace(/==/g, "===");
  return new Function("ctx", `return ${js};`)({ message, author });
}

describe("release build gate", () => {
  it("is present on the build job", () => {
    expect(buildIf).toBeTruthy();
  });

  it("skips the bot's own version commit", () => {
    expect(buildRuns({ message: "chore(release): v0.13.21 [skip ci]", author: "github-actions[bot]" })).toBe(false);
  });

  it("builds a person's commit whose title starts with chore(release):", () => {
    expect(buildRuns({ message: "chore(release): prepare notes\n\nfeat!: drop x", author: "juninmd" })).toBe(true);
  });

  it("builds an ordinary feature commit", () => {
    expect(buildRuns({ message: "feat(zoom): add fit-to-window", author: "juninmd" })).toBe(true);
  });
});

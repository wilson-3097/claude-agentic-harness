// npm test: every preset renders cleanly, models land where configured, no stray model names leak.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { AGENTS, loadConfig, render } from "./install";

const root = path.join(__dirname, "..");
const presets = Object.keys((JSON.parse(fs.readFileSync(path.join(root, "models.json"), "utf8")) as { presets: object }).presets);
for (const p of presets) {
  const cfg = loadConfig({ preset: p });
  for (const a of AGENTS) {
    const t = render(a, cfg, "~/.claude");
    assert.match(t, new RegExp(`^model: ${cfg.models[a].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"), `${p}/${a} model line`);
    assert.ok(!t.includes("{{"), `${p}/${a} unrendered`);
    assert.match(t, /^---\nname: [\w-]+\n/, `${p}/${a} frontmatter`);
  }
  // model names must not leak into the reviewer body outside configured values
  const body = render("code-reviewer", cfg, "~/.claude").split("---\n").slice(2).join("");
  for (const word of ["Mythos", "Fable", "Sonnet", "Opus"]) assert.ok(!body.includes(word), `${p}: "${word}" hardcoded in body`);
}
// --set and --passes override
const o = loadConfig({ preset: "standard", sets: ["scout=sonnet"], passes: 2 });
assert.equal(o.models.scout, "sonnet"); assert.equal(o.passes, 2);
assert.throws(() => loadConfig({ preset: "nope" }));
// installer: refuses clashes without --force, backs up with it, uninterrupted idempotent re-run
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harness-"));
const run = (...x: string[]): string => execFileSync("node", [path.join(__dirname, "install.js"), "--target", dir, ...x], { encoding: "utf8" });
run("--preset", "budget");
fs.writeFileSync(path.join(dir, "agents", "scout.md"), "mine");
assert.throws(() => run("--preset", "budget"), /Command failed/);
run("--preset", "budget", "--force");
assert.ok(fs.readdirSync(path.join(dir, "backups")).length === 1);
assert.match(run("--preset", "budget"), /installed 0 agent/);
assert.ok(fs.existsSync(path.join(dir, "commands", "review-loop.md")));
// CLAUDE.md routing: appended once between markers, rest of file untouched, idempotent
const md = path.join(dir, "CLAUDE.md");
fs.writeFileSync(md, "# mine\nkeep me\n");
run("--preset", "budget", "--claude-md");
run("--preset", "budget", "--claude-md");
const mdText = fs.readFileSync(md, "utf8");
assert.ok(mdText.startsWith("# mine\nkeep me\n"));
assert.equal(mdText.split("claude-agentic-review-harness:start").length - 1, 1);
// retro.cjs on a fixture
const f = path.join(dir, "rep", "pass-1"); fs.mkdirSync(f, { recursive: true });
fs.writeFileSync(path.join(f, "verdicts.json"), JSON.stringify([{ id: "R1-1", source: "verified", verdict: "REFUTED", summary: "Guard exists upstream" }]));
assert.match(execFileSync("node", [path.join(dir, "review-reports", "retro.cjs"), path.join(dir, "rep")], { encoding: "utf8" }), /\[false-positive\] Guard exists upstream/);
console.log("smoke ok");

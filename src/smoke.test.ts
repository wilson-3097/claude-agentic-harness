// npm test: every preset renders cleanly, models land where configured, no stray model names leak.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { AGENTS, loadConfig, render } from "./install";
import { plan, size, type BudgetFile } from "./budget";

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
// token governor: sizing from the PR, steps, floors, hard stop
const sz = { base: 100000, perCritical: 45000, perImportant: 20000, perRoutine: 2000, maxLimit: 1500000, steps: 4, loopFactor: 0.6, complexity: { low: 0.8, normal: 1, high: 1.3 } };
const bf0: BudgetFile = { sizing: sz, stepEvery: 0, hardLimit: 0, order: ["judge", "lens", "securityLens", "verifier"],
  floors: { judge: "sonnet", lens: "haiku", securityLens: "sonnet", verifier: "sonnet" },
  models: { judge: "claude-mythos-5-2", lens: "sonnet", securityLens: "opus", verifier: "opus" } };
const big = size({ critical: 6, important: 14, routine: 25 }, bf0); // a 45-file PR, mostly routine
const critOnly = size({ critical: 3, important: 0, routine: 0 }, bf0); // 3 files, all auth/money/schema
const hugeRoutine = size({ critical: 0, important: 0, routine: 200 }, bf0); // a 200-file rename
assert.equal(big.hardLimit, 700000); // 100k + 6x45k + 14x20k + 25x2k
assert.equal(big.stepEvery, 175000);
assert.equal(critOnly.hardLimit, 235000);
assert.ok(critOnly.hardLimit > size({ critical: 0, important: 0, routine: 40 }, bf0).hardLimit); // 3 critical files outrank 40 routine ones
assert.equal(hugeRoutine.hardLimit, 500000); // many files, little importance: modest budget
assert.ok(size({ critical: 6, important: 14, routine: 25, complexity: "high" }, bf0).hardLimit > big.hardLimit);
assert.ok(size({ critical: 6, important: 14, routine: 25, complexity: "low" }, bf0).hardLimit < big.hardLimit);
assert.ok(size({ critical: 6, important: 14, routine: 25, passes: 3 }, bf0).hardLimit > big.hardLimit); // loop adds budget
assert.equal(size({ critical: 90, important: 90, routine: 90 }, bf0).hardLimit, 1500000); // ceiling holds
assert.equal(size({ critical: 0, important: 0, routine: 0 }, bf0).hardLimit, 100000); // never below base
const bf = { ...big };
assert.equal(plan(bf.stepEvery - 1, bf).state, "ok");
assert.deepEqual(plan(bf.stepEvery, bf).downgrades, ["judge: claude-mythos-5-2 -> opus"]);
assert.equal(plan(bf.stepEvery * 2, bf).models.lens, "haiku");
assert.equal(plan(bf.hardLimit - 1, bf).downgrades.length, 3); // three steps before the stop; the verifier is protected longest
const deep = plan(1_000_000, { ...bf, hardLimit: 0 }); // far past every step: everything at its floor, nothing below it
assert.deepEqual([deep.models.judge, deep.models.lens, deep.models.securityLens, deep.models.verifier], ["sonnet", "haiku", "sonnet", "sonnet"]);
assert.equal(plan(bf.hardLimit, bf).state, "stopped");
assert.equal(plan(5000, { ...bf, stepEvery: 0, hardLimit: 0 }).state, "ok"); // 0 = off
assert.equal(plan(500000, { ...bf, models: { judge: "inherit", lens: "inherit", securityLens: "inherit", verifier: "inherit" } }).downgrades.length, 0); // unknown stays put
// installer writes the governor; the CLI sizes and then tracks
const rrDir = path.join(dir, "review-reports");
assert.ok(fs.existsSync(path.join(rrDir, "budget.cjs")) && fs.existsSync(path.join(rrDir, "budget.json")));
const runFile = path.join(dir, "run.json");
const sized = JSON.parse(execFileSync("node", [path.join(rrDir, "budget.cjs"), "size", "--critical", "6", "--important", "14", "--routine", "25", "--complexity", "normal", "--out", runFile], { encoding: "utf8" })) as { hardLimit: number };
assert.equal(sized.hardLimit, 60000 + 6 * 28000 + 14 * 12000 + 25 * 1200); // budget preset: 426k, under its 600k ceiling
const live = JSON.parse(execFileSync("node", [path.join(rrDir, "budget.cjs"), "250000", runFile], { encoding: "utf8" })) as { state: string; models: Record<string, string> };
assert.equal(live.state, "degraded");
assert.equal(live.models.judge, "sonnet"); // floor holds
assert.throws(() => execFileSync("node", [path.join(rrDir, "budget.cjs"), "size", "--critical", "x"], { stdio: "pipe" }));
// retro.cjs on a fixture
const f = path.join(dir, "rep", "pass-1"); fs.mkdirSync(f, { recursive: true });
fs.writeFileSync(path.join(f, "verdicts.json"), JSON.stringify([{ id: "R1-1", source: "verified", verdict: "REFUTED", summary: "Guard exists upstream" }]));
assert.match(execFileSync("node", [path.join(dir, "review-reports", "retro.cjs"), path.join(dir, "rep")], { encoding: "utf8" }), /\[false-positive\] Guard exists upstream/);
console.log("smoke ok");

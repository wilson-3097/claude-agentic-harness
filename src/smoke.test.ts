// npm test: every preset renders cleanly, models land where configured, no stray model names leak.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { AGENTS, loadConfig, render } from "./install";
import { clampPasses, plan, size, type BudgetFile } from "./budget";
import { score } from "./eval";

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
assert.equal(mdText.split("claude-agentic-harness:start").length - 1, 1);
// token governor: sizing from the PR, ladder, floors, hard stop, input validation
const sz = { base: 100000, perCritical: 45000, perImportant: 20000, perRoutine: 2000, maxLimit: 1500000, steps: 4, loopFactor: 0.6, complexity: { low: 0.8, normal: 1, high: 1.3 } };
const bf0: BudgetFile = { sizing: sz, stepEvery: 0, hardLimit: 0, order: ["lensImportant", "lens", "securityLens"],
  floors: { judge: "sonnet", lensImportant: "haiku", lens: "sonnet", securityLens: "sonnet", verifier: "sonnet" },
  models: { judge: "claude-mythos-5-2", lensImportant: "sonnet", lens: "sonnet", securityLens: "opus", verifier: "opus" } };
const big = size({ critical: 6, important: 14, routine: 25 }, bf0); // a 45-file PR, mostly routine
assert.equal(big.hardLimit, 700000); // 100k + 6x45k + 14x20k + 25x2k
assert.equal(big.stepEvery, 175000);
assert.equal(size({ critical: 3, important: 0, routine: 0 }, bf0).hardLimit, 235000);
assert.equal(size({ critical: 0, important: 0, routine: 200 }, bf0).hardLimit, 500000); // many files, little importance
assert.ok(size({ critical: 6, important: 14, routine: 25, complexity: "high" }, bf0).hardLimit > big.hardLimit);
assert.ok(size({ critical: 6, important: 14, routine: 25, passes: 3 }, bf0).hardLimit > big.hardLimit); // loop adds budget
assert.equal(size({ critical: 0, important: 0, routine: 0 }, bf0).hardLimit, 100000); // never below base
// the loop runs at most 3 passes; unusable input counts as 1, never NaN
assert.equal(size({ critical: 3, important: 0, routine: 0, passes: 9 }, bf0).hardLimit, size({ critical: 3, important: 0, routine: 0, passes: 3 }, bf0).hardLimit);
assert.equal(size({ critical: 3, important: 0, routine: 0, passes: Number.NaN }, bf0).hardLimit, 235000);
assert.equal(clampPasses("x"), 1); assert.equal(clampPasses(7), 3); assert.equal(clampPasses(0), 1);
const multi = size({ critical: 6, important: 14, routine: 25, passes: 2 }, bf0);
assert.deepEqual(plan(multi.stepEvery, multi).downgrades, ["lensImportant: sonnet -> haiku"]); // breadth goes first
assert.deepEqual(plan(multi.stepEvery * 2, multi).downgrades, ["lensImportant: sonnet -> haiku", "securityLens: opus -> sonnet"]);
const far = plan(5_000_000, { ...multi, hardLimit: 0 }); // far past every step: breadth at its floor; judge and verifier untouched
assert.deepEqual([far.models.judge, far.models.lensImportant, far.models.lens, far.models.securityLens, far.models.verifier], ["claude-mythos-5-2", "haiku", "sonnet", "sonnet", "opus"]);
// a loop's ceiling grows with its passes
const capped1 = size({ critical: 90, important: 90, routine: 90, passes: 1 }, bf0).hardLimit;
assert.equal(capped1, 1500000);
assert.equal(size({ critical: 90, important: 90, routine: 90, passes: 3 }, bf0).hardLimit, 3300000); // 1.5M x (1 + 0.6 x 2)
assert.equal(plan(multi.hardLimit, multi).state, "stopped");
assert.equal(plan(5000, { ...multi, stepEvery: 0, hardLimit: 0 }).state, "ok"); // 0 = off
assert.equal(plan(500000, { ...multi, models: { judge: "inherit", lensImportant: "inherit", lens: "inherit", securityLens: "inherit", verifier: "inherit" } }).downgrades.length, 0); // unknown stays put
// installer: governor files, pass cap, reports location, tool allowlists
const rrDir = path.join(dir, "review-reports");
assert.ok(fs.existsSync(path.join(rrDir, "budget.cjs")) && fs.existsSync(path.join(rrDir, "budget.json")));
const runFile = path.join(dir, "run.json");
const sized = JSON.parse(execFileSync("node", [path.join(rrDir, "budget.cjs"), "size", "--critical", "6", "--important", "14", "--routine", "25", "--complexity", "normal", "--out", runFile], { encoding: "utf8" })) as { hardLimit: number };
assert.equal(sized.hardLimit, 60000 + 6 * 28000 + 14 * 12000 + 25 * 1200); // budget preset: 426k, under its 600k ceiling
const live = JSON.parse(execFileSync("node", [path.join(rrDir, "budget.cjs"), "250000", runFile], { encoding: "utf8" })) as { state: string; models: Record<string, string> };
assert.equal(live.state, "degraded");
assert.equal(live.models.lens, "sonnet"); // critical-file lenses hold their floor
assert.equal(live.models.verifier, "sonnet"); // the budget preset configures sonnet; the ladder never lowers it further
assert.throws(() => execFileSync("node", [path.join(rrDir, "budget.cjs"), "size", "--critical", "x"], { stdio: "pipe" }));
assert.throws(() => loadConfig({ preset: "standard", passes: 4 }), /at most 3/);
assert.equal(loadConfig({ preset: "standard", passes: "3" }).passes, 3);
for (const a of AGENTS) assert.match(render(a, loadConfig(), "~/.claude"), a === "code-reviewer" ? /^tools: Agent, Bash/m : /^tools: Read/m, `${a} has a tool allowlist`);
assert.ok(!render("code-reviewer", loadConfig(), "~/.claude").includes("{{"));
const proj = fs.mkdtempSync(path.join(os.tmpdir(), "harness-proj-"));
const home = fs.mkdtempSync(path.join(os.tmpdir(), "harness-home-"));
execFileSync("node", [path.join(__dirname, "install.js"), "--project", "--preset", "budget"], { cwd: proj, env: { ...process.env, HOME: home }, encoding: "utf8" });
assert.ok(fs.existsSync(path.join(proj, ".claude", "agents", "scout.md")));
assert.ok(!fs.existsSync(path.join(proj, ".claude", "review-reports"))); // reports never land inside the repo
assert.ok(fs.existsSync(path.join(home, ".claude", "review-reports", "budget.cjs")));
// feedback block: counts only, nothing identifying
const fb = path.join(dir, "fbrun", "pass-1"); fs.mkdirSync(fb, { recursive: true });
fs.writeFileSync(path.join(fb, "summary.json"), JSON.stringify({ pass: 1, verdict: "changes needed", filesTotal: 45, status: { "needs-human": 2 }, reported: 3, dropped: 1,
  findings: [{ id: "R1-1", path: "secret/auth.py", title: "customer-specific finding title" }], judge: { judged: 4, confirmedBug: 2, refuted: 1, unsure: 1 }, fixed: 2,
  agentsUsed: { scouts: 2, lenses: 4 }, tokens: { limit: 700000, used: 512345, state: "degraded", downgrades: ["lensImportant: sonnet -> haiku"], tiers: { critical: 6, important: 14, routine: 25 } } }));
const fbOut = execFileSync("node", [path.join(rrDir, "feedback.cjs"), path.join(dir, "fbrun")], { encoding: "utf8" });
assert.match(fbOut, /Files changed: 31-60/); assert.match(fbOut, /512345 of limit 700000/); assert.match(fbOut, /\| 1 \| 3 \| 1 \| 4 \| 2 \| 1 \| 1 \| 2 \|/);
assert.ok(!/auth\.py|secret|customer/.test(fbOut), "feedback must not leak paths or titles");
assert.ok(fs.readFileSync(path.join(dir, "commands", "review-feedback.md"), "utf8").includes(rrDir.replace(/\\/g, "/")) || fs.readFileSync(path.join(dir, "commands", "review-feedback.md"), "utf8").includes("review-reports/feedback.cjs"));
// eval scoring
const sc = score([{ id: "B1", path: "auth.py", line: 6 }, { id: "B2", path: "x/api.py", line: 5 }, { id: "B3", path: "billing.py" }], [{ path: "auth.py:7" }, { path: "billing.py:2" }, { path: "other.py:1" }]);
assert.deepEqual([sc.matched, sc.missed], [["B1", "B3"], ["B2"]]);
assert.equal(sc.recall, 2 / 3); assert.equal(sc.precision, 2 / 3);
// retro.cjs on a fixture
const f = path.join(dir, "rep", "pass-1"); fs.mkdirSync(f, { recursive: true });
fs.writeFileSync(path.join(f, "verdicts.json"), JSON.stringify([{ id: "R1-1", source: "verified", verdict: "REFUTED", summary: "Guard exists upstream" }]));
assert.match(execFileSync("node", [path.join(dir, "review-reports", "retro.cjs"), path.join(dir, "rep")], { encoding: "utf8" }), /\[false-positive\] Guard exists upstream/);
console.log("smoke ok");

// lessons cap: per preset, overridable, validated, rendered into the reviewer
assert.equal(loadConfig({ preset: "budget" }).lessonsCap, 20);
assert.equal(loadConfig({ preset: "max" }).lessonsCap, 100);
assert.equal(loadConfig({ preset: "standard", lessonsCap: "45" }).lessonsCap, 45);
assert.throws(() => loadConfig({ lessonsCap: "2" }));
assert.match(render("code-reviewer", loadConfig({ preset: "standard" }), "/x"), /at most 60 lines each/);
console.log("lessons cap ok");

// regression-and-simplicity lens, second-opinion input, effort rule, routing workflows
const rv = render("code-reviewer", loadConfig({ preset: "standard" }), "/x");
assert.match(rv, /regression and simplicity/);
assert.match(rv, /second-opinion: <path>/);
assert.match(rv, /Set `effort` on every spawn/);
assert.match(fs.readFileSync(path.join(__dirname, "..", "snippets", "CLAUDE-routing.md"), "utf8"), /Workflows by task type/);
console.log("quality lens and routing ok");

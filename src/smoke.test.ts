// npm test: every preset renders cleanly, models land where configured, no stray model names leak.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { AGENTS, SKILLS, loadConfig, render, renderSkill } from "./install";
import { breadthLimitOf, clampPasses, plan, readTokens, size, type BudgetFile } from "./budget";
import { score, harvest, escape } from "./eval";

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
assert.ok(fs.existsSync(path.join(dir, "skills", "review-loop", "SKILL.md")));
assert.ok(!fs.existsSync(path.join(dir, "commands", "review-loop.md"))); // migrated to a skill
const skillText = fs.readFileSync(path.join(dir, "skills", "review-loop", "SKILL.md"), "utf8");
assert.match(skillText, /^name: review-loop$/m); assert.match(skillText, /^disable-model-invocation: true$/m);
assert.ok(!skillText.includes("{{"), "skill placeholders rendered");
fs.writeFileSync(path.join(dir, "skills", "review-loop", "SKILL.md"), "mine");
run("--preset", "budget"); // a differing skill is kept without --force
assert.equal(fs.readFileSync(path.join(dir, "skills", "review-loop", "SKILL.md"), "utf8"), "mine");
run("--preset", "budget", "--force");
assert.equal(fs.readFileSync(path.join(dir, "skills", "review-loop", "SKILL.md"), "utf8"), skillText);
assert.ok(fs.readdirSync(path.join(dir, "backups")).some((b) => b.startsWith("skills-")));
assert.ok(fs.existsSync(path.join(dir, "skills", "verify-checklist", "SKILL.md")));
const checklistText = fs.readFileSync(path.join(dir, "skills", "verify-checklist", "SKILL.md"), "utf8");
assert.match(checklistText, /^name: verify-checklist$/m); assert.ok(!checklistText.includes("disable-model-invocation"), "the model can invoke it");
assert.ok(!checklistText.includes("{{"), "skill placeholders rendered");
// routing: the installer owns rules/routing.md whole, never touches CLAUDE.md
const routingSrc = fs.readFileSync(path.join(root, "snippets", "routing.md"), "utf8");
assert.equal(fs.readFileSync(path.join(dir, "rules", "routing.md"), "utf8"), routingSrc);
assert.ok(!fs.existsSync(path.join(dir, "CLAUDE.md")));
fs.writeFileSync(path.join(dir, "rules", "routing.md"), "mine"); fs.writeFileSync(path.join(dir, "CLAUDE.md"), "<!-- claude-agentic-harness:start -->");
assert.match(run("--preset", "budget"), /warning: .*old claude-agentic-harness/); // marker warned about, file untouched
assert.equal(fs.readFileSync(path.join(dir, "CLAUDE.md"), "utf8"), "<!-- claude-agentic-harness:start -->");
assert.equal(fs.readFileSync(path.join(dir, "rules", "routing.md"), "utf8"), routingSrc);
assert.ok(fs.readdirSync(path.join(dir, "backups")).some((b) => b.startsWith("rules-") && fs.readFileSync(path.join(dir, "backups", b, "routing.md"), "utf8") === "mine"));
fs.rmSync(path.join(dir, "CLAUDE.md"));
// token governor: sizing from the PR, ladder, floors, hard stop, input validation
const sz = { base: 100000, perCritical: 45000, perImportant: 20000, perRoutine: 2000, maxLimit: 1500000, steps: 4, loopFactor: 0.6, complexity: { low: 0.8, normal: 1, high: 1.3 } };
const bf0: BudgetFile = { sizing: sz, stepEvery: 0, hardLimit: 0, order: ["lensImportant", "lens", "securityLens"],
  floors: { lensImportant: "haiku", lens: "sonnet", securityLens: "sonnet" },
  models: { lensImportant: "sonnet", lens: "sonnet", securityLens: "opus" } };
const big = size({ critical: 6, important: 14, routine: 25 }, bf0); // a 45-file PR, mostly routine
assert.equal(big.hardLimit, 700000); // 100k + 6x45k + 14x20k + 25x2k
assert.equal(big.stepEvery, 87500); // the second half of the budget, in 4 steps
assert.equal(size({ critical: 3, important: 0, routine: 0 }, bf0).hardLimit, 235000);
assert.equal(size({ critical: 0, important: 0, routine: 200 }, bf0).hardLimit, 500000); // many files, little importance
assert.ok(size({ critical: 6, important: 14, routine: 25, complexity: "high" }, bf0).hardLimit > big.hardLimit);
assert.ok(size({ critical: 6, important: 14, routine: 25, passes: 3 }, bf0).hardLimit > big.hardLimit); // loop adds budget
assert.equal(size({ critical: 0, important: 0, routine: 0 }, bf0).hardLimit, 100000); // never below base
// the budget counts up to 3 passes; unusable input counts as 1, never NaN
assert.equal(size({ critical: 3, important: 0, routine: 0, passes: 9 }, bf0).hardLimit, size({ critical: 3, important: 0, routine: 0, passes: 3 }, bf0).hardLimit);
assert.equal(size({ critical: 3, important: 0, routine: 0, passes: Number.NaN }, bf0).hardLimit, 235000);
assert.equal(clampPasses("x"), 1); assert.equal(clampPasses(7), 3); assert.equal(clampPasses(0), 1);
const multi = size({ critical: 6, important: 14, routine: 25, passes: 2 }, bf0);
const half = multi.hardLimit / 2; // the first half of the budget is spent at full strength
assert.equal(plan(half, multi).downgrades.length, 0);
assert.deepEqual(plan(half + multi.stepEvery, multi).downgrades, ["lensImportant: sonnet -> haiku"]); // breadth goes first
assert.deepEqual(plan(half + multi.stepEvery * 2, multi).downgrades, ["lensImportant: sonnet -> haiku", "securityLens: opus -> sonnet"]);
const far = plan(5_000_000, { ...multi, hardLimit: 0, stepEvery: 1000 }); // far past every step: every lens at its floor
assert.deepEqual([far.models.lensImportant, far.models.lens, far.models.securityLens], ["haiku", "sonnet", "sonnet"]);
// a loop's ceiling grows with its passes
const capped1 = size({ critical: 90, important: 90, routine: 90, passes: 1 }, bf0).hardLimit;
assert.equal(capped1, 1500000);
assert.equal(size({ critical: 90, important: 90, routine: 90, passes: 3 }, bf0).hardLimit, 3300000); // 1.5M x (1 + 0.6 x 2)
assert.equal(plan(multi.hardLimit, multi).state, "stopped");
// a share of every pass is kept for verify, judge and fix: breadth (scouts, first-read lenses) stops at the rest
const b1 = breadthLimitOf(multi, 1), b2 = breadthLimitOf(multi, 2); // multi is a 2-pass loop
assert.equal(b2, Math.round(multi.hardLimit * 0.55)); // 45% kept back in a loop
assert.equal(b1, Math.round((multi.hardLimit * 0.55) / 1.6)); // pass 1 has its own share of the loop budget
assert.equal(breadthLimitOf(multi), b2); assert.equal(breadthLimitOf(multi, 9), b2); // default and overshoot: the last pass
assert.deepEqual([plan(b1 - 1, multi, { breadthUsed: b1 - 1, pass: 1 }).breadth, plan(b1, multi, { breadthUsed: b1, pass: 1 }).breadth], ["ok", "stopped"]);
assert.equal(plan(b1, multi, { breadthUsed: b1, pass: 1 }).state !== "stopped", true); // gate agents still run
assert.equal(plan(b1 + 400000, multi, { breadthUsed: b1 - 50000, pass: 1 }).breadthLeft, 50000); // gate tokens never count as breadth
assert.equal(plan(b1 + 400000, multi, { breadthUsed: b1, pass: 2 }).breadthLeft, b2 - b1); // the next pass brings its own share
assert.deepEqual([plan(multi.hardLimit, multi, { breadthUsed: 0, pass: 2 }).breadth, plan(multi.hardLimit, multi, { breadthUsed: 0, pass: 2 }).breadthLeft], ["stopped", 0]);
assert.equal(plan(5_000_000, { ...multi, hardLimit: 0 }).breadthLeft, -1); // no limit, nothing to stop
assert.equal(breadthLimitOf(big), Math.round(big.hardLimit * 0.7)); // a single review keeps 30%: its gate is the verifier alone
assert.equal(breadthLimitOf({ ...big, sizing: { ...sz, gateShareSingle: 0 } }), big.hardLimit); // 0 = keep nothing back
assert.equal(breadthLimitOf({ hardLimit: 700000 }), 490000); // an older file with no sizing or pass count
for (const bad of [1, -0.1, Number.NaN, "0.4"]) assert.throws(() => size({ critical: 1, important: 1, routine: 1 }, { ...bf0, sizing: { ...sz, gateShare: bad as number } }), /gateShare must be/);
assert.deepEqual(readTokens("p1 scout A\tbreadth\t1000\np1 verifier\tgate\t500\n\n"), { used: 1500, breadthUsed: 1000 });
assert.throws(() => readTokens("p1 lens\t1000\t1000\n"), /tokens row 1/); // the old three-column form is refused, not misread
assert.deepEqual(readTokens("label\trole\ttokens\np1 lens\tbreadth\t7\n"), { used: 7, breadthUsed: 7 }); // a header row is skipped
assert.throws(() => readTokens("p1 lens\tbreadth\t7\nlabel\trole\ttokens\n"), /tokens row 2/); // only on the first line
assert.throws(() => readTokens("p1 scout\t355102\n"), /tokens row 1/); // a first row with a number is never taken for a header
assert.deepEqual([plan(multi.hardLimit, multi).gateLeft, plan(Math.round(multi.hardLimit * 1.25), multi).gateLeft, plan(1, { ...multi, hardLimit: 0 }).gateLeft], [Math.round(multi.hardLimit * 0.25), 0, -1]); // the gate may finish up to a quarter past the limit
assert.equal(plan(5000, { ...multi, stepEvery: 0, hardLimit: 0 }).state, "ok"); // 0 = off
assert.equal(plan(500000, { ...multi, models: { lensImportant: "inherit", lens: "inherit", securityLens: "inherit" } }).downgrades.length, 0); // unknown stays put
// installer: governor files, pass cap, reports location, tool allowlists
const rrDir = path.join(dir, "review-reports");
assert.ok(fs.existsSync(path.join(rrDir, "budget.cjs")) && fs.existsSync(path.join(rrDir, "budget.json")));
assert.equal((JSON.parse(fs.readFileSync(path.join(rrDir, "budget.json"), "utf8")) as { lessonsCap?: number }).lessonsCap, 20); // J5-2: retro.cjs --prune with no cap reads it
const runFile = path.join(dir, "run.json");
const sized = JSON.parse(execFileSync("node", [path.join(rrDir, "budget.cjs"), "size", "--critical", "6", "--important", "14", "--routine", "25", "--complexity", "normal", "--out", runFile], { encoding: "utf8" })) as { hardLimit: number };
assert.equal(sized.hardLimit, 60000 + 6 * 28000 + 14 * 12000 + 25 * 1200); // budget preset: 426k, under its 600k ceiling
assert.throws(() => execFileSync("node", [path.join(rrDir, "budget.cjs"), "size", "--critical", "1", "--important", "1", "--routine", "1", "--out", "--passes", "2"], { stdio: "pipe" }), /--out needs a value/); // J4-9: a flag needs a value
const live = JSON.parse(execFileSync("node", [path.join(rrDir, "budget.cjs"), "300000", runFile], { encoding: "utf8" })) as { state: string; breadth: string; models: Record<string, string> };
assert.equal(live.state, "degraded");
assert.equal(live.breadth, "stopped"); // one total: all 300k count as breadth, past 70% of 426k
const tsvFile = path.join(dir, "tokens.tsv");
fs.writeFileSync(tsvFile, "p1 scouts\tbreadth\t100000\np1 lens A\tbreadth\t100000\np1 verifier\tgate\t100000\n");
const chk = JSON.parse(execFileSync("node", [path.join(rrDir, "budget.cjs"), "check", tsvFile, runFile, "--pass", "1"], { encoding: "utf8" })) as { state: string; breadth: string; breadthLeft: number; used: number };
assert.deepEqual([chk.used, chk.breadth, chk.breadthLeft], [300000, "ok", Math.round(426000 * 0.7) - 200000]); // the same 300k with the split: breadth goes on
assert.equal((JSON.parse(execFileSync("node", [path.join(rrDir, "budget.cjs"), "check", path.join(dir, "none.tsv"), runFile], { encoding: "utf8" })) as { used: number }).used, 0); // no rows yet
assert.throws(() => execFileSync("node", [path.join(rrDir, "budget.cjs"), "check"], { stdio: "pipe" }), /Command failed/);
assert.equal(live.models.lens, "sonnet"); // critical-file lenses hold their floor
assert.equal(live.models.lensImportant, "haiku"); // important-file lenses go first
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
assert.match(rv, /^effort: high$/m); // default effort lives in each agent's frontmatter; only the security lens and large critical files get a per-spawn effort: high
assert.match(fs.readFileSync(path.join(__dirname, "..", "snippets", "routing.md"), "utf8"), /Critique or improve a system/);
console.log("quality lens and routing ok");

// hardening from the expert critique round
assert.equal(loadConfig({ preset: "standard" }).passes, 2); // the loop is on for every plan
assert.equal(loadConfig({ preset: "budget" }).passes, 2);
assert.equal(loadConfig({ preset: "max" }).passes, 3);
assert.throws(() => execFileSync("node", [path.join(__dirname, "install.js"), "--target", dir, "--passes"], { stdio: "pipe" }), /Command failed/); // a bare flag is refused
const cplx = path.join(dir, "cplx.json");
fs.writeFileSync(cplx, JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(root, "models.json"), "utf8")).presets.standard, tokenBudget: { complexity: { high: 1.5 } } }));
assert.equal(loadConfig({ configFile: cplx }).tokenBudget?.complexity.normal, 1); // a partial complexity keeps the defaults
assert.throws(() => size({ critical: 1, important: 0, routine: 0 }, { ...bf0, sizing: { ...sz, loopFactor: Number.NaN } }), /non-numeric/);
assert.equal(size({ critical: 1, important: 0, routine: 0 }, { ...bf0, sizing: { ...sz, maxLimit: 50000 } }).hardLimit, 50000); // --token-limit is a real ceiling
assert.match(render("code-reviewer", loadConfig({ preset: "standard", tokenLimit: "800000" }), "/x"), /1280000 tokens/); // the ceiling shown covers all passes
const jt = render("review-judge", loadConfig(), "/x");
assert.ok(!/WebFetch|WebSearch/.test(jt), "the judge has no web tools");
assert.match(jt, /^tools: Read, Grep, Glob, Bash, Write$/m);
assert.match(render("code-reviewer", loadConfig({ passes: "1" }), "/x"), /Default is a single review pass \(no judge or fix\); ask for/);
// a project install never overwrites the shared user-level budget; damaged CLAUDE.md markers are refused
const budgetFile0 = path.join(home, ".claude", "review-reports", "budget.json");
const before = fs.readFileSync(budgetFile0, "utf8");
execFileSync("node", [path.join(__dirname, "install.js"), "--project", "--preset", "max", "--force"], { cwd: proj, env: { ...process.env, HOME: home }, encoding: "utf8" });
assert.equal(fs.readFileSync(budgetFile0, "utf8"), before);
// scorer needs the full path and a line; retro prunes duplicates once and reads both verdict shapes
assert.deepEqual(score([{ id: "B3", path: "src/billing.py", line: 2 }, { id: "B4", path: "src/billing.py", line: 5 }], [{ path: "src/billing.py" }, { path: "other/billing.py:2" }]).matched, []);
assert.equal(score([{ id: "B1", path: "src/auth.py", line: 6 }], [{ path: "/repo/src/auth.py:7" }], 9000).tokensPerMatch, 9000);
const les = path.join(dir, "lessons.md");
const L = (n: number, hits: number) => `- [false-positive] rule ${n} | area=any | hits=${hits} | last=2026-12-01 | ref=x`;
fs.writeFileSync(les, [L(1, 1), L(1, 1), L(2, 2), L(3, 3), L(4, 4), L(5, 5), L(6, 6)].join("\n"));
execFileSync("node", [path.join(rrDir, "retro.cjs"), "--prune", les, "5"], { encoding: "utf8" });
assert.equal(fs.readFileSync(les, "utf8").split("\n").filter(Boolean).length, 5); // the duplicate is dropped and the cap holds
fs.writeFileSync(les, Array.from({ length: 25 }, (_, n) => L(n, 1)).join("\n"));
execFileSync("node", [path.join(rrDir, "retro.cjs"), "--prune", les], { encoding: "utf8" });
assert.equal(fs.readFileSync(les, "utf8").split("\n").filter(Boolean).length, 20); // no cap given: the lessonsCap the installer wrote to budget.json applies
const vf = path.join(dir, "rep2", "pass-1"); fs.mkdirSync(vf, { recursive: true });
fs.writeFileSync(path.join(vf, "verdicts.json"), JSON.stringify({ verdicts: [{ id: "a", source: "verified", verdict: "REFUTED", summary: "Guard exists upstream" }] }));
assert.match(execFileSync("node", [path.join(rrDir, "retro.cjs"), path.join(dir, "rep2")], { encoding: "utf8" }), /false-positive/);
console.log("critique-round hardening ok");

// eval set: harvest from a judged pass, false-alarm tracking, gate, and routing on by default
const hv = path.join(dir, "hv", "pass-1"); fs.mkdirSync(hv, { recursive: true });
fs.writeFileSync(path.join(hv, "verdicts.json"), JSON.stringify([
  { id: "A1", path: "src/a.ts:10", verdict: "CONFIRMED-BUG", summary: "x" },
  { id: "A2", path: "src/b.ts:20", verdict: "REFUTED", summary: "guard at src/b.ts:20 covers it" },
  { id: "A4", verdict: "REFUTED", summary: "guard at src/d.ts:3 covers it" },
  { id: "A3", path: "src/c.ts:5", verdict: "UNSURE", summary: "y" }]));
const hc = harvest(hv);
assert.deepEqual(hc.expected.map((e) => [e.id, e.path, e.line]), [["A1", "src/a.ts", 10]]);
assert.deepEqual(hc.notBugs.map((e) => [e.id, e.path, e.line]), [["A2", "src/b.ts", 20]]);
const hs = score(hc.expected, [{ path: "src/a.ts:11" }, { path: "src/b.ts:21" }], undefined, hc.notBugs);
assert.deepEqual([hs.recall, hs.falseAlarms], [1, ["A2"]]);
const hcFile = path.join(dir, "hv", "case.json"), hsFile = path.join(dir, "hv", "summary.json");
execFileSync("node", [path.join(rrDir, "eval.cjs"), "harvest", hv, hcFile]);
fs.writeFileSync(hsFile, JSON.stringify({ findings: [{ path: "src/a.ts:10" }, { path: "src/b.ts:20" }] }));
assert.throws(() => execFileSync("node", [path.join(rrDir, "eval.cjs"), hcFile, hsFile, "--max-false-alarms", "0"], { stdio: "pipe" }));
execFileSync("node", [path.join(rrDir, "eval.cjs"), hcFile, hsFile, "--min-recall", "1"], { stdio: "pipe" });
const rt = fs.mkdtempSync(path.join(os.tmpdir(), "rt-"));
execFileSync("node", [path.join(__dirname, "install.js"), "--target", rt], { stdio: "pipe" });
assert.ok(fs.existsSync(path.join(rt, "rules", "routing.md")), "routing is installed by default");
assert.ok(!fs.existsSync(path.join(rt, "CLAUDE.md")), "CLAUDE.md is never created");
const rt2 = fs.mkdtempSync(path.join(os.tmpdir(), "rt-"));
execFileSync("node", [path.join(__dirname, "install.js"), "--target", rt2, "--no-routing"], { stdio: "pipe" });
assert.ok(!fs.existsSync(path.join(rt2, "rules")), "--no-routing opts out");
// J5: a gate flag without a number fails
assert.throws(() => execFileSync("node", [path.join(rrDir, "eval.cjs"), hcFile, hsFile, "--min-recall"], { stdio: "pipe" }), /Command failed/);
// a missed bug becomes a case and a lesson, and is found by title or by a release gate, not by line
const er = fs.mkdtempSync(path.join(os.tmpdir(), "er-"));
const ef = escape(er, "feat/x", "Check that a shown count is not made from page rows", { match: "count.*rows", path: "src/list.js:9", area: "api" });
execFileSync("node", [path.join(rrDir, "eval.cjs"), "escape", er, "feat/x", "Check that the needed setting is on", "--match", "setting"], { stdio: "pipe" });
const ec = JSON.parse(fs.readFileSync(ef, "utf8"));
assert.equal(path.basename(ef), "feat-x-escapes.json");
assert.deepEqual(ec.expected, [{ id: "E1", match: "count.*rows", path: "src/list.js", line: 9 }, { id: "E2", match: "setting" }]);
assert.equal(fs.readFileSync(path.join(er, "lessons.md"), "utf8").match(/^- \[miss\] .* \| area=(api|any) \| hits=1 \| last=\d{4}-\d\d-\d\d \| ref=feat-x$/gm)?.length, 2);
const es = score(ec.expected, [{ path: "src/list.js:80", title: "Count is made from rows" }], undefined, [], [{ fact: "The bulk edit setting is on" }]);
assert.deepEqual([es.recall, es.precision, es.missed], [1, 1, []]);
assert.deepEqual(score(ec.expected, [{ path: "src/other.js:9", title: "Count is made from rows" }]).missed, ["E1", "E2"]);
assert.throws(() => escape(er, "x", "y", { match: "(" }));
assert.throws(() => execFileSync("node", [path.join(rrDir, "eval.cjs"), "escape", er, "feat/x", "no pattern"], { stdio: "pipe" }), /Command failed/);
console.log("eval set ok");

// frontmatter: new fields survive the model rewrite; read-only roles cannot write; plugin payload and manifests match
const fm = (a: (typeof AGENTS)[number], preset = "standard"): string => render(a, loadConfig({ preset }), "/x").split("---\n")[1] as string;
for (const a of AGENTS) assert.match(fm(a), /^maxTurns: \d+$/m, `${a} has maxTurns`);
for (const a of ["review-scout", "review-lens"] as const) assert.match(fm(a), /^omitClaudeMd: true$/m, `${a} skips CLAUDE.md`);
for (const a of ["review-scout", "review-lens", "review-verifier"] as const) assert.match(fm(a), /^disallowedTools: Write, Edit$/m, `${a} is read-only`);
assert.match(fm("review-judge"), /^disallowedTools: Edit$/m); // the judge keeps Write for its report
for (const p of presets) assert.match(fm("review-lens", p), /^omitClaudeMd: true\ndisallowedTools: Write, Edit$/m, `${p}: fields kept after render`);
const pj = JSON.parse(fs.readFileSync(path.join(root, "plugin", ".claude-plugin", "plugin.json"), "utf8")) as { name: string; version: string };
assert.equal(pj.version, (JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version: string }).version);
const mk = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin", "marketplace.json"), "utf8")) as { plugins: { name: string; source: string }[] };
assert.deepEqual([mk.plugins[0]?.name, mk.plugins[0]?.source], [pj.name, "./plugin"]);
const inh = loadConfig({ preset: "inherit" });
for (const a of AGENTS) assert.equal(fs.readFileSync(path.join(root, "plugin", "agents", `${a}.md`), "utf8"), render(a, inh, "~/.claude"), `plugin/${a} current`);
for (const s of SKILLS) assert.equal(fs.readFileSync(path.join(root, "plugin", "skills", s, "SKILL.md"), "utf8"), renderSkill(s, inh, "~/.claude"));
assert.match(fs.readFileSync(path.join(root, "plugin", "agents", "scout.md"), "utf8"), /^model: inherit$/m);
console.log("frontmatter, skill and plugin ok");

// --check, local.json, one pass cap, summary validator, labels
const localCfg = path.join(root, "local.json");
const ck = fs.mkdtempSync(path.join(os.tmpdir(), "ck-"));
const inst = (...x: string[]): string => execFileSync("node", [path.join(__dirname, "install.js"), "--target", ck, "--config", localCfg, ...x], { encoding: "utf8" });
inst();
assert.match(inst("--check"), /clean/); // exit 0
fs.appendFileSync(path.join(ck, "agents", "scout.md"), "drift");
fs.rmSync(path.join(ck, "rules", "routing.md"));
let drift = "";
try { inst("--check"); } catch (e) { drift = String((e as { stdout: unknown }).stdout); }
assert.match(drift, /differs: .*scout\.md/); assert.match(drift, /missing: .*routing\.md/);
const lc = loadConfig({ configFile: localCfg });
assert.deepEqual([lc.models["review-judge"], lc.passes, lc.tokenBudget?.maxLimit], ["opus", 2, 1500000]);
assert.ok(!/\b(3 passes|4th|or 4)\b/.test(render("code-reviewer", lc, "/x").split("---\n").slice(2).join("")), "no hardcoded pass cap");
assert.match(render("code-reviewer", loadConfig({ preset: "max" }), "/x"), /At most 3 passes/); // from the placeholder
assert.match(render("code-reviewer", lc, "/x"), /^description: .*pass count up to 3\./m);
for (const a of ["scout", "deep-thinker", "security-auditor"] as const) assert.match(fm(a), /^omitClaudeMd: true$/m);
for (const a of ["deep-thinker", "security-auditor"] as const) assert.match(fm(a), /^effort: high$/m);
assert.ok(!/bulk renames/.test(fm("scout")), "scout cannot edit, so no renames");
import { validate } from "./validate-summary";
const goodSum = { pass: 1, verdict: "approve", filesTotal: 3, reported: 0, dropped: 0, findings: [], judge: null, fixed: [], tokens: { limit: 10, used: 5, tiers: { critical: 1 }, byRole: { lenses: 2 } } };
assert.deepEqual(validate(goodSum), []);
const badErrs = validate({ ...goodSum, verdict: "LGTM", fixed: 2, tokens: { limit: "10", used: 5 } });
assert.equal(badErrs.length, 3);
const vs = path.join(ck, "bad-summary.json");
fs.writeFileSync(vs, JSON.stringify({ ...goodSum, fixed: 2 }));
assert.throws(() => execFileSync("node", [path.join(ck, "review-reports", "validate-summary.cjs"), vs], { stdio: "pipe" }), /Command failed/);
// labels: saved locally with an opaque run id, then summarised by review-precision
const rr2 = path.join(ck, "review-reports"), runDir = path.join(rr2, "somerepo", "feat-x");
fs.mkdirSync(path.join(runDir, "pass-1"), { recursive: true });
fs.writeFileSync(path.join(runDir, "pass-1", "summary.json"), JSON.stringify({ ...goodSum, findings: [{ id: "R1-1", title: "t" }, { id: "R1-2", title: "u" }, { id: "R1-3", title: "v" }] }));
fs.writeFileSync(path.join(runDir, "pass-1", "verdicts.json"), JSON.stringify([{ id: "R1-1", source: "verified", verdict: "CONFIRMED-BUG" }, { id: "R1-2", source: "verified", verdict: "REFUTED" }, { id: "R1-3", source: "verified", verdict: "CONFIRMED-BUG" }]));
const fbc = (...x: string[]): string => execFileSync("node", [path.join(rr2, "feedback.cjs"), ...x], { encoding: "utf8" });
fbc("label", "R1-1", "real"); fbc("label", "R1-2", "false-alarm"); fbc("label", "R1-3", "false-alarm"); fbc("label", "M1", "missed");
assert.throws(() => fbc("label", "R9", "real"), /Command failed/);
const labelsText = fs.readFileSync(path.join(rr2, "labels.jsonl"), "utf8");
assert.ok(!/somerepo|feat-x/.test(labelsText), "labels name no repo or branch");
assert.equal(labelsText.trim().split("\n").length, 4);
fbc("label", "R1-1", "false-alarm"); fbc("label", "R1-1", "real"); // relabelling counts once
assert.equal(execFileSync("node", [path.join(rr2, "review-precision.cjs")], { encoding: "utf8" }), "Verifier precision: 33% (1 of 3)\nJudge precision: 50% (1 of 2)\nMissed bugs: 1\n");
assert.equal(validate({ ...goodSum, findings: [{ title: "x" }] }).length, 1);
assert.deepEqual(validate({ ...goodSum, riskTier: "high" }), []);
assert.equal(validate({ ...goodSum, riskTier: "huge" }).length, 1);
const gate = { id: "G1", fact: "The setting is on", ifFalse: "refused", check: "Settings screen" };
assert.match(validate({ ...goodSum, gates: [gate] }).join(), /cannot be approve/);
assert.deepEqual(validate({ ...goodSum, verdict: "needs human review", gates: [gate] }), []);
assert.equal(validate({ ...goodSum, gates: [{ id: "G1" }] }).length, 1);
console.log("check, validator and labels ok");

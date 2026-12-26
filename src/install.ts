#!/usr/bin/env node
// Renders agents/*.md with the chosen models and copies them into a Claude Code config dir.
// No runtime dependencies. See README.md.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BudgetFile, Sizing } from "./budget";

const root = path.join(__dirname, ".."); // dist/ -> repo root
export const MAX_PASSES = 3;
export const AGENTS = ["code-reviewer", "review-scout", "review-lens", "review-verifier", "review-judge", "researcher", "implementer", "scout", "deep-thinker", "security-auditor"] as const;
export type AgentName = (typeof AGENTS)[number];

export interface Config {
  models: Record<AgentName, string>;
  securityLensModel: string;
  securityEscalationAgent: string;
  passes: number;
  lessonsCap?: number;
  tokenBudget?: Sizing;
}

export interface LoadOptions {
  preset?: string;
  configFile?: string;
  sets?: string[];
  passes?: string | number;
  lessonsCap?: string;
  tokenLimit?: string;
  tokenScale?: string;
}

export function loadConfig({ preset = "standard", configFile, sets = [], passes, lessonsCap, tokenLimit, tokenScale }: LoadOptions = {}): Config {
  const all = (JSON.parse(fs.readFileSync(path.join(root, "models.json"), "utf8")) as { presets: Record<string, Config> }).presets;
  let cfg: Config | undefined = configFile ? (JSON.parse(fs.readFileSync(configFile, "utf8")) as Config) : all[preset];
  if (!cfg) throw new Error(`unknown preset "${preset}" (have: ${Object.keys(all).join(", ")})`);
  cfg = structuredClone(cfg);
  for (const kv of sets) {
    const [a, m] = kv.split("=") as [AgentName, string | undefined];
    if (!AGENTS.includes(a) || !m) throw new Error(`--set wants <agent>=<model>, agent one of: ${AGENTS.join(", ")}`);
    cfg.models[a] = m;
  }
  if (passes) cfg.passes = Number(passes);
  if (lessonsCap !== undefined) cfg.lessonsCap = Number(lessonsCap);
  cfg.lessonsCap ??= 30;
  if (!Number.isInteger(cfg.lessonsCap) || cfg.lessonsCap < 5 || cfg.lessonsCap > 500) throw new Error("--lessons-cap must be a whole number from 5 to 500");
  const tb: Sizing = { base: 100000, perCritical: 45000, perImportant: 20000, perRoutine: 2000, maxLimit: 1500000, steps: 4, loopFactor: 0.6, gateShare: 0.45, gateShareSingle: 0.3, complexity: { low: 0.8, normal: 1, high: 1.3 }, ...cfg.tokenBudget };
  tb.complexity = { low: 0.8, normal: 1, high: 1.3, ...cfg.tokenBudget?.complexity };
  const k = tokenScale === undefined ? 1 : Number(tokenScale);
  if (tokenLimit !== undefined) tb.maxLimit = Number(tokenLimit);
  if (!Number.isFinite(k) || k <= 0 || !Number.isFinite(tb.maxLimit) || tb.maxLimit < 0) throw new Error("--token-scale must be > 0 and --token-limit >= 0");
  for (const f of ["base", "perCritical", "perImportant", "perRoutine"] as const) tb[f] = Math.round(tb[f] * k);
  for (const f of ["gateShare", "gateShareSingle"] as const) { const v = tb[f] as unknown; if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v >= 1) throw new Error(`tokenBudget.${f} must be a number from 0 to below 1`); }
  cfg.tokenBudget = tb;
  if (!Number.isInteger(cfg.passes) || cfg.passes < 1 || cfg.passes > MAX_PASSES) throw new Error(`passes must be a whole number from 1 to ${MAX_PASSES}: the loop runs at most ${MAX_PASSES} passes`);
  const old = cfg as unknown as { judgeAgent?: string }; // a base-shape config names its judge by judgeAgent
  if (cfg.models && !cfg.models["review-judge"]) { const m = cfg.models[(old.judgeAgent ?? "") as AgentName] ?? cfg.models.researcher; if (m) cfg.models["review-judge"] = m; }
  for (const a of AGENTS) if (!cfg.models?.[a]) throw new Error(`config has no model for ${a}`);
  return cfg;
}

export const SKILLS = ["review-loop", "verify-checklist"] as const;

export const SCRIPTS = ["retro", "budget", "feedback", "eval", "validate-summary", "review-precision"] as const;

export interface Managed { dst: string; data: Buffer; mode: "agent" | "keep" | "own" }
interface Layout { target: string; reportsBase: string; display: string; project: boolean; routing: boolean }

/** Every file the installer owns, rendered. Install writes this list and --check diffs it against disk. */
export function managedFiles(cfg: Config, l: Layout): Managed[] {
  const out: Managed[] = [];
  const add = (dst: string, data: string | Buffer, mode: Managed["mode"]): number => out.push({ dst, data: Buffer.from(data), mode });
  for (const n of AGENTS) add(path.join(l.target, "agents", `${n}.md`), render(n, cfg, l.display), "agent");
  for (const f of fs.readdirSync(path.join(root, "commands"))) add(path.join(l.target, "commands", f), renderFile(`commands/${f}`, cfg, l.display), "keep");
  for (const s of SKILLS) add(path.join(l.target, "skills", s, "SKILL.md"), renderSkill(s, cfg, l.display), "keep");
  if (l.routing) add(path.join(l.target, "rules", "routing.md"), fs.readFileSync(path.join(root, "snippets", "routing.md")), "own");
  const rr = path.join(l.reportsBase, "review-reports");
  for (const s of SCRIPTS) add(path.join(rr, `${s}.cjs`), fs.readFileSync(path.join(__dirname, `${s}.js`)), "own"); // scripts are version-neutral
  const budgetFile: BudgetFile = {
    sizing: cfg.tokenBudget,
    lessonsCap: cfg.lessonsCap,
    stepEvery: 0, // replaced per review by `budget.cjs size`
    hardLimit: cfg.tokenBudget?.maxLimit ?? 0,
    order: ["lensImportant", "lens", "securityLens"], // lenses only; the verifier and judge keep their models
    floors: { lensImportant: "haiku", lens: "sonnet", securityLens: "sonnet" },
    models: { lensImportant: cfg.models["review-lens"], lens: cfg.models["review-lens"], securityLens: cfg.securityLensModel },
  };
  const budgetPath = path.join(rr, "budget.json");
  if (!(l.project && fs.existsSync(budgetPath))) add(budgetPath, JSON.stringify(budgetFile, null, 2) + "\n", "own"); // a project install shares the user-level file
  return out;
}

export function render(name: AgentName, cfg: Config, reportsDir: string): string {
  return renderFile(`agents/${name}.md`, cfg, reportsDir);
}

export function renderSkill(name: (typeof SKILLS)[number], cfg: Config, reportsDir: string): string {
  return renderFile(`skills/${name}/SKILL.md`, cfg, reportsDir);
}

export function renderFile(rel: string, cfg: Config, reportsDir: string): string {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  const vars: Record<string, string> = {
    PASSES: String(cfg.passes),
    PASSES_MAX: String(MAX_PASSES),
    PASSES_WORDS: cfg.passes === 1 ? "a single review pass (no judge or fix)" : `a loop of up to ${cfg.passes} passes (each pass runs review, verify, judge, fix, re-review)`,
    SECURITY_LENS_MODEL: cfg.securityLensModel,
    SECURITY_ESCALATION_AGENT: cfg.securityEscalationAgent,
    REPORTS_DIR: `${reportsDir}/review-reports`,
    LESSONS_CAP: String(cfg.lessonsCap ?? 30),
    TOKEN_CEILING: String(Math.round((cfg.tokenBudget?.maxLimit ?? 0) * (1 + (cfg.tokenBudget?.loopFactor ?? 0) * (cfg.passes - 1)))),
  };
  const out = src
    .replace(/\{\{MODEL:([\w-]+)\}\}/g, (_m, a: AgentName) => cfg.models[a])
    .replace(/\{\{([A-Z_]+)\}\}/g, (m, k: string) => { const v = vars[k]; if (v === undefined) throw new Error(`unknown placeholder ${m} in ${rel}`); return v; });
  if (out.includes("{{")) throw new Error(`unrendered placeholder in ${rel}`);
  return out;
}

function main(): void {
  const a = process.argv.slice(2);
  const opt: LoadOptions & { sets: string[] } = { sets: [] };
  let target = path.join(os.homedir(), ".claude"), project = false, dry = false, force = false, check = false, routing: boolean | undefined;
  const val = (flag: string, i: number): string => {
    const v = a[i + 1];
    if (!v || v.startsWith("--")) throw new Error(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < a.length; i++) {
    const k = a[i] as string;
    if (k === "--preset") opt.preset = val(k, i++);
    else if (k === "--config") opt.configFile = val(k, i++);
    else if (k === "--set") opt.sets.push(val(k, i++));
    else if (k === "--passes") opt.passes = val(k, i++);
    else if (k === "--lessons-cap") opt.lessonsCap = val(k, i++);
    else if (k === "--token-scale") opt.tokenScale = val(k, i++);
    else if (k === "--token-limit") opt.tokenLimit = val(k, i++);
    else if (k === "--target") target = path.resolve(val(k, i++));
    else if (k === "--project") project = true;
    else if (k === "--dry-run") dry = true;
    else if (k === "--force") force = true;
    else if (k === "--check") check = true;
    else if (k === "--routing") routing = true;
    else if (k === "--no-routing") routing = false;
    else if (k === "--claude-md" || k === "--no-claude-md") { console.log(`${k} was renamed to ${k.replace("claude-md", "routing")}`); process.exit(1); }
    else { console.log(`usage: node dist/install.js [--preset standard|max|budget|inherit] [--config file.json] [--set agent=model]... [--passes N] [--lessons-cap N] [--token-limit N] [--token-scale X] [--project | --target DIR] [--routing | --no-routing] [--check | --dry-run] [--force]`); process.exit(k === "-h" || k === "--help" ? 0 : 1); }
  }
  if (project) target = path.join(process.cwd(), ".claude");
  const cfg = loadConfig(opt);
  // Reports never go inside a repository: a project install still keeps them under the user-level config.
  const reportsBase = project ? path.join(os.homedir(), ".claude") : target;
  const sharedBudget = path.join(reportsBase, "review-reports", "budget.json");
  if (project && fs.existsSync(sharedBudget)) { try { const s = (JSON.parse(fs.readFileSync(sharedBudget, "utf8")) as BudgetFile).sizing; if (s && Number.isFinite(s.maxLimit) && s.maxLimit >= 0 && Number.isFinite(s.loopFactor)) cfg.tokenBudget = s; } catch { /* unreadable: render with this install's own sizing */ } } // the kept shared file is what enforces the limit
  const display = reportsBase === path.join(os.homedir(), ".claude") ? "~/.claude" : reportsBase;
  const files = managedFiles(cfg, { target, reportsBase, display, project, routing: routing ?? !project });
  const differs = (f: Managed): boolean => !fs.existsSync(f.dst) || !fs.readFileSync(f.dst).equals(f.data);
  const oldMarker = ((): boolean => { try { return /claude-agentic-harness:(start|end)/.test(fs.readFileSync(path.join(target, "CLAUDE.md"), "utf8")); } catch { return false; } })();
  const markerWarn = `warning: ${path.join(target, "CLAUDE.md")} still has an old claude-agentic-harness:start/end block. Routing now lives in rules/routing.md; remove that block by hand (the installer never edits CLAUDE.md).`;
  if (check) {
    if (oldMarker) console.log(markerWarn);
    const drift = files.filter(differs);
    for (const f of drift) console.log(`${fs.existsSync(f.dst) ? "differs" : "missing"}: ${f.dst}`);
    console.log(drift.length ? `drift: ${drift.length} of ${files.length} managed file(s) differ from the config` : `clean: ${files.length} managed file(s) match the config`);
    process.exit(drift.length ? 1 : 0);
  }
  const agentsDir = path.join(target, "agents");
  const changes = files.filter((f) => f.mode === "agent" && differs(f));
  const clashes = changes.filter((f) => fs.existsSync(f.dst));
  console.log(`preset=${opt.configFile ?? opt.preset ?? "standard"} passes=${cfg.passes} target=${agentsDir}`);
  for (const n of AGENTS) console.log(`  ${n.padEnd(17)} ${cfg.models[n]}`);
  if (clashes.length && !force && !dry) {
    console.log(`\nThese agents already exist and differ: ${clashes.map((f) => path.basename(f.dst, ".md")).join(", ")}.\nRe-run with --force to back them up and replace them (or --dry-run to preview).`);
    process.exit(2);
  }
  if (dry) { console.log(`\ndry run: would write ${changes.length} agent file(s), nothing changed.`); return; }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  if (clashes.length) {
    const b = path.join(target, "backups", `agents-${stamp}`);
    fs.mkdirSync(b, { recursive: true });
    for (const f of clashes) fs.copyFileSync(f.dst, path.join(b, path.basename(f.dst)));
    console.log(`\nbacked up ${clashes.length} existing file(s) to ${b}`);
  }
  if (oldMarker) console.log(markerWarn);
  for (const f of changes) { fs.mkdirSync(path.dirname(f.dst), { recursive: true }); fs.writeFileSync(f.dst, f.data); }
  for (const f of files.filter((x) => x.mode !== "agent" && differs(x))) {
    const exists = fs.existsSync(f.dst);
    if (f.mode === "own" && exists && path.basename(f.dst) === "routing.md") { // user-editable: back up before the overwrite
      const bak = path.join(target, "backups", `rules-${stamp}`, "routing.md");
      fs.mkdirSync(path.dirname(bak), { recursive: true });
      fs.copyFileSync(f.dst, bak);
      console.log(`backed up your routing.md to ${bak}`);
    }
    if (f.mode === "keep" && exists) {
      if (!force) { console.log(`kept your existing ${path.relative(target, f.dst)} (use --force to replace it; it is backed up first)`); continue; }
      const keep = path.join(target, "backups", `${path.relative(target, f.dst).split(path.sep)[0]}-${stamp}`, path.relative(target, f.dst));
      fs.mkdirSync(path.dirname(keep), { recursive: true });
      fs.copyFileSync(f.dst, keep);
    }
    fs.mkdirSync(path.dirname(f.dst), { recursive: true });
    fs.writeFileSync(f.dst, f.data);
  }
  for (const s of ["review-loop"]) if (fs.existsSync(path.join(target, "commands", `${s}.md`))) console.log(`note: an older commands/${s}.md is still there; the ${s} skill replaces it, so you can delete the file.`); // only review-loop was once a command
  if (project && fs.existsSync(sharedBudget)) console.log(`note: a project install shares ${sharedBudget}; its token settings were left as they are.`);
  console.log(`installed ${changes.length} agent file(s), the ${SKILLS.map((s) => `/${s}`).join(" and ")} skills and the review-reports scripts.\nRestart Claude Code (or open /agents) to load them.`);
}

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error("error:", e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

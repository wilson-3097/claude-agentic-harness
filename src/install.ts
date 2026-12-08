#!/usr/bin/env node
// Renders agents/*.md with the chosen models and copies them into a Claude Code config dir.
// No runtime dependencies. See README.md.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BudgetFile, Sizing } from "./budget";

const root = path.join(__dirname, ".."); // dist/ -> repo root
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
  const tb: Sizing = { base: 100000, perCritical: 45000, perImportant: 20000, perRoutine: 2000, maxLimit: 1500000, steps: 4, loopFactor: 0.6, complexity: { low: 0.8, normal: 1, high: 1.3 }, ...cfg.tokenBudget };
  tb.complexity = { low: 0.8, normal: 1, high: 1.3, ...cfg.tokenBudget?.complexity };
  const k = tokenScale === undefined ? 1 : Number(tokenScale);
  if (tokenLimit !== undefined) tb.maxLimit = Number(tokenLimit);
  if (!Number.isFinite(k) || k <= 0 || !Number.isFinite(tb.maxLimit) || tb.maxLimit < 0) throw new Error("--token-scale must be > 0 and --token-limit >= 0");
  for (const f of ["base", "perCritical", "perImportant", "perRoutine"] as const) tb[f] = Math.round(tb[f] * k);
  cfg.tokenBudget = tb;
  if (!Number.isInteger(cfg.passes) || cfg.passes < 1 || cfg.passes > 3) throw new Error("passes must be 1, 2 or 3: the loop runs at most 3 passes");
  const old = cfg as unknown as { judgeAgent?: string }; // a base-shape config names its judge by judgeAgent
  if (cfg.models && !cfg.models["review-judge"]) { const m = cfg.models[(old.judgeAgent ?? "") as AgentName] ?? cfg.models.researcher; if (m) cfg.models["review-judge"] = m; }
  for (const a of AGENTS) if (!cfg.models?.[a]) throw new Error(`config has no model for ${a}`);
  return cfg;
}

export const SKILLS = ["review-loop"] as const;

export function render(name: AgentName, cfg: Config, reportsDir: string): string {
  return renderFile(`agents/${name}.md`, cfg, reportsDir);
}

export function renderSkill(name: (typeof SKILLS)[number], cfg: Config, reportsDir: string): string {
  return renderFile(`skills/${name}/SKILL.md`, cfg, reportsDir);
}

function renderFile(rel: string, cfg: Config, reportsDir: string): string {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  const vars: Record<string, string> = {
    PASSES: String(cfg.passes),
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

const START = "<!-- claude-agentic-harness:start -->";
const END = "<!-- claude-agentic-harness:end -->";

/** Adds or refreshes the routing block in a CLAUDE.md, between markers; never touches the rest of the file. */
export function addRouting(file: string): string {
  const block = `${START}\n${fs.readFileSync(path.join(root, "snippets", "CLAUDE-routing.md"), "utf8").trim()}\n${END}`;
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (old && !Buffer.from(old).equals(fs.readFileSync(file))) return `${file}: not valid UTF-8, routing block not added`;
  const i = old.indexOf(START);
  const j = old.indexOf(END);
  if ((i >= 0) !== (j >= 0) || (i >= 0 && j < i) || (i >= 0 && (old.indexOf(START, i + 1) >= 0 || old.indexOf(END, j + 1) >= 0))) throw new Error(`${file}: the claude-agentic-harness markers are damaged (one is missing, duplicated or out of order). Fix or remove them by hand, then re-run.`);
  if (i < 0 && /^[ \t]*#+[ \t]*Agent routing/im.test(old.replace(/^[ \t]*(```|~~~)[^`\n]*\n[\s\S]*?^[ \t]*\1/gm, ""))) return `${file}: has its own "Agent routing" section, left as is (remove or rename that section and re-run to get the managed block)`;
  const next = i >= 0 && j > i ? old.slice(0, i) + block + old.slice(j + END.length) : old + (old && !old.endsWith("\n") ? "\n" : "") + (old ? "\n" : "") + block + "\n";
  if (next === old) return `${file}: routing block already current`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next);
  return `${file}: routing block ${i >= 0 ? "updated" : "added"}`;
}

function main(): void {
  const a = process.argv.slice(2);
  const opt: LoadOptions & { sets: string[] } = { sets: [] };
  let target = path.join(os.homedir(), ".claude"), project = false, dry = false, force = false, claudeMd: boolean | undefined;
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
    else if (k === "--claude-md") claudeMd = true;
    else if (k === "--no-claude-md") claudeMd = false;
    else { console.log(`usage: node dist/install.js [--preset standard|max|budget|inherit] [--config file.json] [--set agent=model]... [--passes N] [--lessons-cap N] [--token-limit N] [--token-scale X] [--project | --target DIR] [--claude-md | --no-claude-md] [--dry-run] [--force]`); process.exit(k === "-h" || k === "--help" ? 0 : 1); }
  }
  if (project) target = path.join(process.cwd(), ".claude");
  const cfg = loadConfig(opt);
  // Reports never go inside a repository: a project install still keeps them under the user-level config.
  const reportsBase = project ? path.join(os.homedir(), ".claude") : target;
  const sharedBudget = path.join(reportsBase, "review-reports", "budget.json");
  if (project && fs.existsSync(sharedBudget)) { try { const s = (JSON.parse(fs.readFileSync(sharedBudget, "utf8")) as BudgetFile).sizing; if (s && Number.isFinite(s.maxLimit) && s.maxLimit >= 0 && Number.isFinite(s.loopFactor)) cfg.tokenBudget = s; } catch { /* unreadable: render with this install's own sizing */ } } // the kept shared file is what enforces the limit
  const display = reportsBase === path.join(os.homedir(), ".claude") ? "~/.claude" : reportsBase;
  const agentsDir = path.join(target, "agents");
  const rendered = AGENTS.map((n): [AgentName, string] => [n, render(n, cfg, display)]);
  const changes = rendered.filter(([n, text]) => {
    const f = path.join(agentsDir, `${n}.md`);
    return !fs.existsSync(f) || fs.readFileSync(f, "utf8") !== text;
  });
  const clashes = changes.filter(([n]) => fs.existsSync(path.join(agentsDir, `${n}.md`)));
  console.log(`preset=${opt.configFile ?? opt.preset ?? "standard"} passes=${cfg.passes} target=${agentsDir}`);
  for (const n of AGENTS) console.log(`  ${n.padEnd(17)} ${cfg.models[n]}`);
  if (clashes.length && !force && !dry) {
    console.log(`\nThese agents already exist and differ: ${clashes.map(([n]) => n).join(", ")}.\nRe-run with --force to back them up and replace them (or --dry-run to preview).`);
    process.exit(2);
  }
  if (dry) { console.log(`\ndry run: would write ${changes.length} agent file(s), nothing changed.`); return; }
  if (clashes.length) {
    const b = path.join(target, "backups", `agents-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    fs.mkdirSync(b, { recursive: true });
    for (const [n] of clashes) fs.copyFileSync(path.join(agentsDir, `${n}.md`), path.join(b, `${n}.md`));
    console.log(`\nbacked up ${clashes.length} existing file(s) to ${b}`);
  }
  fs.mkdirSync(agentsDir, { recursive: true });
  for (const [n, text] of changes) fs.writeFileSync(path.join(agentsDir, `${n}.md`), text);
  const cmdDir = path.join(target, "commands");
  fs.mkdirSync(cmdDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  // Writes a command or skill file: keeps a differing file unless --force, which backs it up first.
  const put = (dst: string, text: string, what: string, backup: string): void => {
    if (fs.existsSync(dst) && fs.readFileSync(dst, "utf8") === text) return;
    if (fs.existsSync(dst) && !force) { console.log(`kept your existing ${what} (use --force to replace it; it is backed up first)`); return; }
    if (fs.existsSync(dst)) {
      const keep = path.join(target, "backups", `${backup}-${stamp}`, path.relative(target, dst));
      fs.mkdirSync(path.dirname(keep), { recursive: true });
      fs.copyFileSync(dst, keep);
    }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, text);
  };
  for (const f of fs.readdirSync(path.join(root, "commands"))) {
    const text = fs.readFileSync(path.join(root, "commands", f), "utf8").replace(/\{\{REPORTS_DIR\}\}/g, `${display}/review-reports`).replace(/\{\{PASSES\}\}/g, String(cfg.passes));
    put(path.join(cmdDir, f), text, `command ${f}`, "commands");
  }
  for (const s of SKILLS) {
    put(path.join(target, "skills", s, "SKILL.md"), renderSkill(s, cfg, display), `skill ${s}`, "skills");
    if (fs.existsSync(path.join(cmdDir, `${s}.md`))) console.log(`note: an older commands/${s}.md is still there; the ${s} skill replaces it, so you can delete the file.`);
  }
  const rr = path.join(reportsBase, "review-reports");
  fs.mkdirSync(rr, { recursive: true });
  for (const s of ["retro", "budget", "feedback", "eval"]) fs.copyFileSync(path.join(__dirname, `${s}.js`), path.join(rr, `${s}.cjs`)); // scripts are version-neutral, safe to refresh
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
  if (project && fs.existsSync(budgetPath)) console.log(`note: a project install shares ${budgetPath}; its token settings were left as they are.`);
  else fs.writeFileSync(budgetPath, JSON.stringify(budgetFile, null, 2) + "\n");
  // Routing is on by default for a user-level install (it only edits a marked block); a project install touches the repo's CLAUDE.md only when asked. Last, so a damaged-marker error leaves everything else installed.
  if (claudeMd ?? !project) console.log(addRouting(project ? path.join(process.cwd(), "CLAUDE.md") : path.join(target, "CLAUDE.md")));
  console.log(`installed ${changes.length} agent file(s), the /review-loop skill and review-reports/retro.cjs.\nRestart Claude Code (or open /agents) to load them.`);
}

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error("error:", e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

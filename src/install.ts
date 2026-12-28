#!/usr/bin/env node
// Renders agents/*.md with the chosen models and copies them into a Claude Code config dir.
// No runtime dependencies. See README.md.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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
}

export interface LoadOptions {
  preset?: string;
  configFile?: string;
  sets?: string[];
  passes?: string | number;
  lessonsCap?: string;
}

export function loadConfig({ preset = "standard", configFile, sets = [], passes, lessonsCap }: LoadOptions = {}): Config {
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
  if (!Number.isInteger(cfg.passes) || cfg.passes < 1 || cfg.passes > MAX_PASSES) throw new Error(`passes must be a whole number from 1 to ${MAX_PASSES}: the loop runs at most ${MAX_PASSES} passes`);
  const old = cfg as unknown as { judgeAgent?: string }; // a base-shape config names its judge by judgeAgent
  if (cfg.models && !cfg.models["review-judge"]) { const m = cfg.models[(old.judgeAgent ?? "") as AgentName] ?? cfg.models.researcher; if (m) cfg.models["review-judge"] = m; }
  for (const a of AGENTS) if (!cfg.models?.[a]) throw new Error(`config has no model for ${a}`);
  return cfg;
}

export const SKILLS = ["review-loop", "verify-checklist"] as const;

export const SCRIPTS = ["retro", "feedback", "eval", "validate-summary", "review-precision"] as const;
/** Files older versions installed and nothing uses now. A user-level install moves them to the backups folder. */
export const RETIRED = ["budget.cjs", "budget.json"] as const;

export interface Managed { dst: string; data: Buffer; mode: "agent" | "keep" | "own" }
interface Layout { target: string; reportsBase: string; display: string; routing: boolean }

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
    else if (k === "--target") target = path.resolve(val(k, i++));
    else if (k === "--project") project = true;
    else if (k === "--dry-run") dry = true;
    else if (k === "--force") force = true;
    else if (k === "--check") check = true;
    else if (k === "--routing") routing = true;
    else if (k === "--no-routing") routing = false;
    else if (k === "--token-limit" || k === "--token-scale") { console.log(`${k} was removed: reviews no longer have a token budget`); process.exit(1); }
    else if (k === "--claude-md" || k === "--no-claude-md") { console.log(`${k} was renamed to ${k.replace("claude-md", "routing")}`); process.exit(1); }
    else { console.log(`usage: node dist/install.js [--preset standard|max|budget|inherit] [--config file.json] [--set agent=model]... [--passes N] [--lessons-cap N] [--project | --target DIR] [--routing | --no-routing] [--check | --dry-run] [--force]`); process.exit(k === "-h" || k === "--help" ? 0 : 1); }
  }
  if (project) target = path.join(process.cwd(), ".claude");
  const cfg = loadConfig(opt);
  // Reports never go inside a repository: a project install still keeps them under the user-level config.
  const reportsBase = project ? path.join(os.homedir(), ".claude") : target;
  const display = reportsBase === path.join(os.homedir(), ".claude") ? "~/.claude" : reportsBase;
  const files = managedFiles(cfg, { target, reportsBase, display, routing: routing ?? !project });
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
  const retired = project ? [] : RETIRED.map((n) => path.join(reportsBase, "review-reports", n)).filter((p) => fs.existsSync(p)); // a project install shares the user-level folder, which an older user-level install may still use
  if (dry) { console.log(`\ndry run: would write ${changes.length} agent file(s)${retired.length ? ` and retire ${retired.map((p) => path.basename(p)).join(", ")} (backed up first)` : ""}, nothing changed.`); return; }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const saved = new Set<string>();
  /** Copies a file this run is about to replace to backups/<top folder>-<stamp>/, so no local edit is ever lost. */
  const backUp = (dst: string): void => {
    const base = dst.startsWith(path.join(reportsBase, "review-reports") + path.sep) ? reportsBase : target;
    const [top = "", ...rest] = path.relative(base, dst).split(path.sep);
    const dir = path.join(base, "backups", `${top}-${stamp}`), bak = path.join(dir, ...rest);
    fs.mkdirSync(path.dirname(bak), { recursive: true });
    fs.copyFileSync(dst, bak);
    saved.add(dir);
  };
  if (oldMarker) console.log(markerWarn);
  for (const f of files.filter(differs)) {
    if (fs.existsSync(f.dst)) {
      if (f.mode === "keep" && !force) { console.log(`kept your existing ${path.relative(target, f.dst)} (use --force to replace it; it is backed up first)`); continue; }
      backUp(f.dst);
    }
    fs.mkdirSync(path.dirname(f.dst), { recursive: true });
    fs.writeFileSync(f.dst, f.data);
  }
  for (const old of retired) { backUp(old); fs.rmSync(old); console.log(`retired ${path.basename(old)}: reviews have no token budget now. Reinstall any older --project install, which still calls it.`); }
  for (const dir of saved) console.log(`backed up the files this replaced to ${dir}`);
  for (const s of ["review-loop"]) if (fs.existsSync(path.join(target, "commands", `${s}.md`))) console.log(`note: an older commands/${s}.md is still there; the ${s} skill replaces it, so you can delete the file.`); // only review-loop was once a command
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

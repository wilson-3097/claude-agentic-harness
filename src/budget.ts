// Token governor for the code-reviewer agent. No model calls.
//   (passes are clamped to 1..3)
//   node budget.cjs size --critical C --important I --routine R [--complexity low|normal|high] [--passes P] [--out run.json] [--config budget.json]
//       sizes this review's budget from the PR (after the cheap scouts have read it) and writes the per-run budget file
//   node budget.cjs <tokens-used-so-far> [run.json]
//       prints one JSON line: the state, how many downgrade steps apply, and the model to use per role
// The whole review has one budget. The first half is spent at full strength; the second half is split into `steps` steps,
// and each step used takes one more downgrade (one lens role drops one tier). Only the lenses can be downgraded: the verifier
// and judge are a small share of tokens and the accuracy gate, so they never are. At the hard limit it says "stopped".
import fs from "node:fs";
import path from "node:path";

export type Role = "lensImportant" | "lens" | "securityLens";
export interface Sizing {
  base: number; // tokens every review needs
  perCritical: number; // per critical file: auth, money, schema, tenancy, secrets, public contracts, concurrency (deep review + dependents + security lens)
  perImportant: number; // per other risky file: shared code, non-trivial logic, CI or deploy, weakened tests
  perRoutine: number; // per scanned-only file: docs, config, mechanical edits (the cheap scan already read it)
  maxLimit: number; // absolute ceiling for one review, 0 = none
  steps: number; // downgrade steps between zero and the hard limit
  loopFactor: number; // extra budget per additional pass, as a fraction
  complexity: { low: number; normal: number; high: number };
}
export interface BudgetFile {
  sizing?: Sizing;
  lessonsCap?: number; // for `retro.cjs --prune` calls that give no cap (agents rendered before the cap was passed on the command line)
  stepEvery: number; // 0 = never downgrade
  hardLimit: number; // 0 = no hard stop
  order: Role[]; // least damaging first
  floors: Record<Role, string>; // never go below this
  models: Record<Role, string>; // starting model per role
}
export interface Plan {
  state: "ok" | "degraded" | "stopped";
  used: number;
  level: number;
  models: Record<Role, string>;
  downgrades: string[];
  note: string;
}

const RANK: Array<[RegExp, number]> = [[/fable|mythos/i, 4], [/opus/i, 3], [/sonnet/i, 2], [/haiku/i, 1]];
const NAME = ["", "haiku", "sonnet", "opus"];
export const rankOf = (m: string): number | null => RANK.find(([re]) => re.test(m))?.[1] ?? null; // "inherit" and unknown IDs stay put
const below = (m: string): string | null => {
  const r = rankOf(m);
  return r && r > 1 ? NAME[Math.min(r - 1, 3)] ?? null : null;
};

/** The loop runs 3 passes, 4 for a very large change; more only with the user's confirmation. Anything unusable counts as 1. */
export const clampPasses = (p: unknown): number => {
  const n = Math.round(Number(p));
  return Number.isFinite(n) ? Math.min(4, Math.max(1, n)) : 1;
};

export interface SizeInput { critical: number; important: number; routine: number; complexity?: "low" | "normal" | "high"; passes?: number }

/** Turns the PR's size into this review's budget file: same shape as the config, with stepEvery and hardLimit filled in. */
export function size(input: SizeInput, cfg: BudgetFile): BudgetFile & { sizedFrom: SizeInput & { estimate: number } } {
  const s = cfg.sizing;
  if (!s) throw new Error("budget.json has no sizing section");
  const cx = s.complexity[input.complexity ?? "normal"];
  const nums = [s.base, s.perCritical, s.perImportant, s.perRoutine, s.maxLimit, s.steps, s.loopFactor, cx];
  if (nums.some((n) => !Number.isFinite(n)) || s.steps < 1) throw new Error("budget.json sizing has a missing or non-numeric value");
  const passes = clampPasses(input.passes);
  const raw = (s.base + s.perCritical * input.critical + s.perImportant * input.important + s.perRoutine * input.routine) * cx * (1 + s.loopFactor * (passes - 1));
  const loopCeiling = s.maxLimit * (1 + s.loopFactor * (passes - 1)); // a loop is allowed a proportionally higher ceiling
  const hardLimit = Math.round((s.maxLimit > 0 ? Math.min(Math.max(s.base, raw), loopCeiling) : Math.max(s.base, raw)) / 1000) * 1000;
  return { ...cfg, hardLimit, stepEvery: Math.max(500, Math.round(hardLimit / 2 / s.steps / 500) * 500), sizedFrom: { ...input, passes, estimate: Math.round(raw) } };
}

export function plan(used: number, cfg: BudgetFile): Plan {
  const models = { ...cfg.models };
  const downgrades: string[] = [];
  const level = cfg.stepEvery > 0 ? Math.floor(Math.max(0, used - cfg.hardLimit / 2) / cfg.stepEvery) : 0; // first half of the budget is free
  let steps = 0;
  for (let round = 0; steps < level && round < 6; round++) {
    let moved = false;
    for (const role of cfg.order) {
      if (steps >= level) break;
      const next = below(models[role]);
      const floor = rankOf(cfg.floors[role]) ?? 1;
      if (next && (rankOf(next) ?? 0) >= floor) {
        downgrades.push(`${role}: ${models[role]} -> ${next}`);
        models[role] = next;
        steps++;
        moved = true;
      }
    }
    if (!moved) break; // everything is at its floor
  }
  const stopped = cfg.hardLimit > 0 && used >= cfg.hardLimit;
  const state = stopped ? "stopped" : downgrades.length ? "degraded" : "ok";
  const note = stopped
    ? "Hard token limit reached: spawn nothing more; mark unread risky files needs-human and write the report."
    : downgrades.length
      ? `Use the models below for new spawns. ${downgrades.length} downgrade(s) applied.`
      : "Under budget: use the configured models.";
  return { state, used, level, models, downgrades, note };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const flag = (n: string): string | undefined => { const i = args.indexOf(`--${n}`); if (i < 0) return undefined; const v = args[i + 1]; if (!v || v.startsWith("--")) throw new Error(`--${n} needs a value`); return v; };
  try {
    if (args[0] === "size") {
      const cfg = JSON.parse(fs.readFileSync(flag("config") ?? path.join(__dirname, "budget.json"), "utf8")) as BudgetFile;
      const cx = flag("complexity") ?? "normal";
      if (!["low", "normal", "high"].includes(cx)) throw new Error("--complexity must be low, normal or high");
      const [critical, important, routine] = ["critical", "important", "routine"].map((n) => Number(flag(n)));
      if ([critical, important, routine].some((v) => v === undefined || !Number.isFinite(v) || (v as number) < 0)) throw new Error("--critical, --important and --routine are required numbers");
      const out = size({ critical: critical as number, important: important as number, routine: routine as number, complexity: cx as SizeInput["complexity"], passes: clampPasses(flag("passes")) }, cfg);
      const outFile = flag("out");
      if (outFile) fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
      console.log(JSON.stringify({ hardLimit: out.hardLimit, stepEvery: out.stepEvery, sizedFrom: out.sizedFrom, wrote: outFile ?? null }));
    } else {
      const used = Number(args[0]);
      if (!Number.isFinite(used) || used < 0) throw new Error("usage: budget.cjs <tokens-used-so-far> [run.json] | budget.cjs size --critical C --important I --routine R ...");
      const file = args[1] ?? path.join(__dirname, "budget.json");
      console.log(JSON.stringify(plan(used, JSON.parse(fs.readFileSync(file, "utf8")) as BudgetFile)));
    }
  } catch (e) {
    console.error("error:", e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

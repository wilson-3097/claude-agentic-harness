// Token governor for the code-reviewer agent. No model calls.
//   node budget.cjs <tokens-used-so-far> [path/to/budget.json]
// Prints one JSON line: the state, how many downgrade steps apply, and the model to use per role.
// Every `stepEvery` tokens used takes one more step: one role drops one tier. At `hardLimit` it says "stopped".
import fs from "node:fs";
import path from "node:path";

export type Role = "judge" | "lens" | "securityLens" | "verifier";
export interface BudgetFile {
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

export function plan(used: number, cfg: BudgetFile): Plan {
  const models = { ...cfg.models };
  const downgrades: string[] = [];
  const level = cfg.stepEvery > 0 ? Math.floor(used / cfg.stepEvery) : 0;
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
  const used = Number(process.argv[2]);
  const file = process.argv[3] ?? path.join(__dirname, "budget.json");
  if (!Number.isFinite(used) || used < 0) {
    console.error("usage: budget.cjs <tokens-used-so-far> [budget.json]");
    process.exit(1);
  }
  console.log(JSON.stringify(plan(used, JSON.parse(fs.readFileSync(file, "utf8")) as BudgetFile)));
}

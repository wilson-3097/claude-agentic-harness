// Prints verifier precision, judge precision and the missed count from your saved labels. Local only, no model calls.
//   node review-precision.cjs      reads labels.jsonl and the pass-*/verdicts.json files next to this script
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { Label } from "./feedback";

// Installed scripts are standalone files, so these two are copied from feedback.ts (the smoke test checks they agree).
const runId = (root: string, folder: string): string => createHash("sha256").update(path.relative(root, folder)).digest("hex").slice(0, 10);
const allRuns = (root: string): string[] => fs.readdirSync(root).map((r) => path.join(root, r)).filter((rd) => fs.statSync(rd).isDirectory()).flatMap((rd) => fs.readdirSync(rd).map((r) => path.join(rd, r)).filter((r) => fs.existsSync(path.join(r, "pass-1", "summary.json"))));

const readJson = (f: string): unknown => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return []; } };
const confirmed = (folder: string): Set<string> => {
  const ids = new Set<string>();
  for (const d of fs.readdirSync(folder).filter((x) => /^pass-\d+$/.test(x))) {
    const v = readJson(path.join(folder, d, "verdicts.json"));
    for (const e of (Array.isArray(v) ? v : (v as { verdicts?: unknown[] }).verdicts ?? []) as { id?: string; verdict?: string }[]) if (e.verdict?.startsWith("CONFIRMED") && e.id) ids.add(e.id);
  }
  return ids;
};

export function precision(labels: Label[], root: string): string {
  const byRun = new Map(allRuns(root).map((r) => [runId(root, r), r]));
  const ok = new Map<string, Set<string>>();
  const pct = (real: number, n: number): string => (n ? `${Math.round((100 * real) / n)}% (${real} of ${n})` : "n/a (no labels)");
  const stat = { verifier: [0, 0], judge: [0, 0] } as Record<"verifier" | "judge", [number, number]>;
  let missed = 0;
  for (const l of labels) {
    if (l.label === "missed") { missed++; continue; }
    if (l.source === "none") continue;
    const folder = byRun.get(l.run);
    if (l.source === "judge" && (!folder || !(ok.get(l.run) ?? ok.set(l.run, confirmed(folder)).get(l.run))?.has(l.finding))) continue; // the verdict is gone or no longer confirms it
    for (const st of l.source === "judge" ? (["verifier", "judge"] as const) : (["verifier"] as const)) { stat[st][1]++; if (l.label === "real") stat[st][0]++; } // the judge only sees what the verifier passed
  }
  return [`Verifier precision: ${pct(...stat.verifier)}`, `Judge precision: ${pct(...stat.judge)}`, `Missed bugs: ${missed}`].join("\n");
}

if (require.main === module) {
  const file = path.join(__dirname, "labels.jsonl");
  const labels = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Label) : [];
  console.log(precision(labels, __dirname));
}

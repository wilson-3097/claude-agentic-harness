// Prints verifier precision, judge precision and the missed count from your saved labels. Local only, no model calls.
//   node review-precision.cjs      reads labels.jsonl next to this script
import fs from "node:fs";
import path from "node:path";
import type { Label } from "./feedback";

export function precision(labels: Label[]): string {
  const last = new Map<string, Label>(); // a relabelled finding counts once: the last label wins
  for (const l of labels) last.set(`${l.run}/${l.finding}`, l);
  const pct = (real: number, n: number): string => (n ? `${Math.round((100 * real) / n)}% (${real} of ${n})` : "n/a (no labels)");
  const stat = { verifier: [0, 0], judge: [0, 0] } as Record<"verifier" | "judge", [number, number]>;
  let missed = 0;
  for (const l of last.values()) {
    if (l.label === "missed") { missed++; continue; }
    if (l.source === "none") continue;
    for (const st of l.source === "judge" ? (["verifier", "judge"] as const) : (["verifier"] as const)) { stat[st][1]++; if (l.label === "real") stat[st][0]++; } // the judge only sees what the verifier passed
  }
  return [`Verifier precision: ${pct(...stat.verifier)}`, `Judge precision: ${pct(...stat.judge)}`, `Missed bugs: ${missed}`].join("\n");
}

if (require.main === module) {
  const file = path.join(__dirname, "labels.jsonl");
  const labels = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Label) : [];
  console.log(precision(labels));
}

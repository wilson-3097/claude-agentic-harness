// Retro helper for the code-reviewer agent. No model calls.
//   node retro.cjs <report-folder>            print candidate lessons from pass-*/verdicts.json
//   node retro.cjs --prune <lessons.md> [cap]  enforce the line cap in place (no cap = the lessonsCap in budget.json next to this script, else no eviction and only duplicates go; else evicts lowest hits, then oldest)
// (fix-regression lessons are written by hand: the judge's verdicts alone cannot tell a regression from a new bug)
// A lesson line: - [type] rule | area=<x> | hits=N | last=YYYY-MM-DD | ref=<folder>
import fs from "node:fs";
import path from "node:path";

interface Verdict {
  id: string;
  source: "verified" | "dropped" | "question";
  verdict: string;
  summary?: string;
}

const MAXLEN = 160;
const clip = (s: unknown): string => String(s ?? "").replace(/\s+/g, " ").replace(/[`<>|]/g, "").trim().slice(0, MAXLEN);
const today = new Date().toISOString().slice(0, 10);

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback; // a pass without a judge has no verdicts.json
  }
}
const asList = (v: unknown): Verdict[] => (Array.isArray(v) ? v : Array.isArray((v as { verdicts?: unknown })?.verdicts) ? (v as { verdicts: Verdict[] }).verdicts : []);

export function candidates(folder: string): string[] {
  const out: string[] = [];
  const passes = fs.readdirSync(folder).filter((d) => /^pass-\d+$/.test(d)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));
  for (const d of passes) {
    const verdicts = asList(readJson<unknown>(path.join(folder, d, "verdicts.json"), []));
    for (const v of verdicts) {
      const ref = `${d}/${v.id}`;
      if (v.verdict === "REFUTED" && (v.source === "verified" || v.source === "question")) {
        out.push(`- [false-positive] ${clip(v.summary)} | area=any | hits=1 | last=${today} | ref=${ref}`);
      } else if (v.verdict === "CONFIRMED-BUG" && (v.source === "dropped" || v.source === "question")) {
        out.push(`- [miss] ${clip(v.summary)} | area=any | hits=1 | last=${today} | ref=${ref}`);
      }
    }
  }
  return out;
}

export function prune(file: string, cap: number): void {
  const lines = fs.readFileSync(file, "utf8").split("\n");
  const isLesson = (l: string) => /^- \[(false-positive|miss|fix-regression|repo-fact)\]/.test(l);
  const first = new Set<string>(); // identical lines count once
  const idx: number[] = [];
  const drop = new Set<number>();
  lines.forEach((l, i) => { if (!isLesson(l)) return; if (first.has(l)) drop.add(i); else { first.add(l); idx.push(i); } });
  const key = (l: string): [number, string] => [parseInt(l.match(/hits=(\d+)/)?.[1] ?? "1"), l.match(/last=(\d{4}-\d{2}-\d{2})/)?.[1] ?? "0000"];
  const sorted = [...idx].sort((a, b) => {
    const [ha, la] = key(lines[a] as string);
    const [hb, lb] = key(lines[b] as string);
    return ha - hb || la.localeCompare(lb);
  });
  sorted.slice(0, Math.max(0, idx.length - cap)).forEach((i) => drop.add(i));
  if (!drop.size) return console.log(`ok: ${idx.length} lessons (cap ${cap})`);
  fs.writeFileSync(file, lines.filter((_, i) => !drop.has(i)).join("\n"));
  console.log(`pruned ${drop.size} line(s):`);
  drop.forEach((i) => console.log("  " + lines[i]));
}

if (require.main === module) {
  const [a, b, c] = process.argv.slice(2);
  if (a === "--prune" && b) prune(b, parseInt(c ?? "") || Number(readJson<{ lessonsCap?: number }>(path.join(__dirname, "budget.json"), {}).lessonsCap) || Infinity);
  else if (a) {
    const found = candidates(a);
    console.log(found.length ? found.join("\n") : "no candidate lessons");
  } else console.log("usage: retro.cjs <report-folder> | retro.cjs --prune <lessons.md> [cap]");
}

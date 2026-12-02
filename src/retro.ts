// Retro helper for the code-reviewer agent. No model calls.
//   node retro.cjs <report-folder>            print candidate lessons from pass-*/verdicts.json
//   node retro.cjs --prune <lessons.md> [30]  enforce the line cap in place (evicts lowest hits, then oldest)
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

export function candidates(folder: string): string[] {
  const out: string[] = [];
  const passes = fs.readdirSync(folder).filter((d) => /^pass-\d+$/.test(d)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));
  let prevFixed = 0;
  for (const d of passes) {
    const n = parseInt(d.slice(5));
    const verdicts = readJson<Verdict[]>(path.join(folder, d, "verdicts.json"), []);
    for (const v of verdicts) {
      const ref = `${d}/${v.id}`;
      if (v.verdict === "REFUTED" && (v.source === "verified" || v.source === "question")) {
        out.push(`- [false-positive] ${clip(v.summary)} | area=any | hits=1 | last=${today} | ref=${ref}`);
      } else if (v.verdict === "CONFIRMED-BUG" && (v.source === "dropped" || v.source === "question")) {
        out.push(`- [miss] ${clip(v.summary)} | area=any | hits=1 | last=${today} | ref=${ref}`);
      } else if (v.verdict === "CONFIRMED-BUG" && v.source === "verified" && n > 1 && prevFixed > 0) {
        out.push(`- [fix-regression] check: ${clip(v.summary)} | area=any | hits=1 | last=${today} | ref=${ref}`);
      }
    }
    prevFixed = readJson<{ fixed?: number }>(path.join(folder, d, "summary.json"), {}).fixed ?? 0;
  }
  return out;
}

export function prune(file: string, cap: number): void {
  const lines = fs.readFileSync(file, "utf8").split("\n");
  const isLesson = (l: string) => /^- \[(false-positive|miss|fix-regression|repo-fact)\]/.test(l);
  const lessons = lines.filter(isLesson);
  if (lessons.length <= cap) {
    console.log(`ok: ${lessons.length} lessons (cap ${cap})`);
    return;
  }
  const key = (l: string): [number, string] => [parseInt(l.match(/hits=(\d+)/)?.[1] ?? "1"), l.match(/last=(\d{4}-\d{2}-\d{2})/)?.[1] ?? "0000"];
  const sorted = [...lessons].sort((a, b) => {
    const [ha, la] = key(a);
    const [hb, lb] = key(b);
    return ha - hb || la.localeCompare(lb);
  });
  const evict = new Set(sorted.slice(0, lessons.length - cap));
  fs.writeFileSync(file, lines.filter((l) => !evict.has(l)).join("\n"));
  console.log(`pruned ${evict.size} lessons:`);
  evict.forEach((l) => console.log("  " + l));
}

if (require.main === module) {
  const [a, b, c] = process.argv.slice(2);
  if (a === "--prune" && b) prune(b, parseInt(c ?? "") || 30);
  else if (a) {
    const found = candidates(a);
    console.log(found.length ? found.join("\n") : "no candidate lessons");
  } else console.log("usage: retro.cjs <report-folder> | retro.cjs --prune <lessons.md> [cap]");
}

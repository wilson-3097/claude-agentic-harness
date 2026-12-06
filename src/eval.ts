// Scores a review against known bugs. No model calls.
//   node eval.js <expected.json> <summary.json>
// expected.json: [{"id": "B1", "path": "src/auth.py", "line": 6}]   (a finding must be in the same file, matched by full path, and within 3 lines when a line is given)
// summary.json: the code-reviewer's pass summary (uses findings[].path, which must end in ":line"; tokens.used is reported as tokens per match)
import fs from "node:fs";

export interface Expected { id: string; path: string; line?: number }
export interface Found { id?: string; path: string; severity?: string }
export interface Score { recall: number; precision: number; matched: string[]; missed: string[]; extra: string[]; tokensPerMatch?: number }

const split = (p: string): [string, number | undefined] => {
  const m = /^(.*?)(?::(\d+))?(?:-\d+)?$/.exec(p.trim());
  return [(m?.[1] ?? p).replace(/^\.\//, ""), m?.[2] ? Number(m[2]) : undefined];
};
const samePath = (found: string, expected: string): boolean => found === expected || found.endsWith("/" + expected);

export function score(expected: Expected[], found: Found[], tokens?: number): Score {
  const used = new Set<number>();
  const matched: string[] = [], missed: string[] = [];
  for (const e of expected) {
    const i = found.findIndex((f, k) => {
      if (used.has(k)) return false;
      const [file, line] = split(f.path);
      return samePath(file, e.path) && (e.line === undefined || (line !== undefined && Math.abs(line - e.line) <= 3));
    });
    if (i >= 0) { used.add(i); matched.push(e.id); } else missed.push(e.id);
  }
  const extra = found.map((f, k) => (used.has(k) ? "" : (f.id ?? f.path))).filter(Boolean);
  return { recall: expected.length ? matched.length / expected.length : 1, precision: found.length ? used.size / found.length : 1, matched, missed, extra, ...(tokens && matched.length ? { tokensPerMatch: Math.round(tokens / matched.length) } : {}) };
}

if (require.main === module) {
  const [exp, sum] = process.argv.slice(2);
  if (!exp || !sum) { console.error("usage: eval.js <expected.json> <summary.json>"); process.exit(1); }
  const s = JSON.parse(fs.readFileSync(sum, "utf8")) as { findings?: Found[]; tokens?: { used?: number } };
  console.log(JSON.stringify(score(JSON.parse(fs.readFileSync(exp, "utf8")) as Expected[], s.findings ?? [], s.tokens?.used), null, 2));
}

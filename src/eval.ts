// Scores a review against known bugs and known false alarms. No model calls.
//   node eval.js <case.json> <summary.json> [--min-recall R] [--max-false-alarms N]   score one review; exits 1 when a gate fails
//   node eval.js harvest <pass-folder> <out.json>                                    turn a judged pass into a case
// case.json: {"expected":[{"id","path","line"}],"notBugs":[{"id","path","line"}]}  (a bare array means expected only)
// A finding matches by full path and within 3 lines when a line is given. summary.json: the code-reviewer's pass summary (findings[].path ends in ":line").
import fs from "node:fs";
import path from "node:path";

export interface Expected { id: string; path: string; line?: number }
export interface Found { id?: string; path: string; severity?: string }
export interface Case { expected: Expected[]; notBugs: Expected[] }
export interface Score { recall: number; precision: number; matched: string[]; missed: string[]; extra: string[]; falseAlarms: string[]; tokensPerMatch?: number }

const split = (p: string): [string, number | undefined] => {
  const m = /^(.*?)(?::(\d+))?(?:-\d+)?$/.exec(p.trim());
  return [(m?.[1] ?? p).replace(/^\.\//, ""), m?.[2] ? Number(m[2]) : undefined];
};
const samePath = (found: string, expected: string): boolean => found === expected || found.endsWith("/" + expected);

const hits = (f: Found, e: Expected): boolean => {
  const [file, line] = split(f.path);
  return samePath(file, e.path) && (e.line === undefined || (line !== undefined && Math.abs(line - e.line) <= 3));
};

export function score(expected: Expected[], found: Found[], tokens?: number, notBugs: Expected[] = []): Score {
  const used = new Set<number>();
  const matched: string[] = [], missed: string[] = [];
  for (const e of expected) {
    const i = found.findIndex((f, k) => !used.has(k) && hits(f, e));
    if (i >= 0) { used.add(i); matched.push(e.id); } else missed.push(e.id);
  }
  const falseAlarms = notBugs.filter((n) => found.some((f, k) => !used.has(k) && hits(f, n))).map((n) => n.id);
  const extra = found.map((f, k) => (used.has(k) ? "" : (f.id ?? f.path))).filter(Boolean);
  return { recall: expected.length ? matched.length / expected.length : 1, precision: found.length ? used.size / found.length : 1, matched, missed, extra, falseAlarms, ...(tokens && matched.length ? { tokensPerMatch: Math.round(tokens / matched.length) } : {}) };
}

const asCase = (v: unknown): Case => (Array.isArray(v) ? { expected: v as Expected[], notBugs: [] } : { expected: (v as Case).expected ?? [], notBugs: (v as Case).notBugs ?? [] });
const where = (v: { path?: string; summary?: string; verdict?: string }): Expected | undefined => {
  const m = /([\w./@-]+\.[a-z]{1,5}):(\d+)/i.exec(v.path ?? "") ?? (v.verdict === "CONFIRMED-BUG" ? /([\w./@-]+\.(?:js|ts|tsx|jsx|py|sql|go|java|rb|rs|php|cs)):(\d+)/.exec(v.summary ?? "") : null);
  return m ? { id: "", path: m[1]!, line: Number(m[2]) } : undefined;
};

// A judged pass becomes a case: judge-confirmed bugs are expected, judge-refuted claims are notBugs (the reviewer should not raise them again).
// The truth here is the judge's, not a human's, so treat it as a regression check, not as proof.
export function harvest(passFolder: string): Case {
  const raw = JSON.parse(fs.readFileSync(path.join(passFolder, "verdicts.json"), "utf8")) as unknown;
  const list = (Array.isArray(raw) ? raw : (raw as { verdicts?: unknown[] }).verdicts ?? []) as { id: string; verdict: string; path?: string; summary?: string }[];
  const out: Case = { expected: [], notBugs: [] };
  for (const v of list) {
    const w = where(v);
    if (!w) continue;
    if (v.verdict === "CONFIRMED-BUG") out.expected.push({ ...w, id: v.id });
    else if (v.verdict === "REFUTED") out.notBugs.push({ ...w, id: v.id });
  }
  return out;
}

if (require.main === module) {
  const [a, b, ...rest] = process.argv.slice(2);
  if (a === "harvest") {
    if (!b || !rest[0]) { console.error("usage: eval.js harvest <pass-folder> <out.json>"); process.exit(1); }
    const c = harvest(b);
    fs.mkdirSync(path.dirname(path.resolve(rest[0])), { recursive: true });
    fs.writeFileSync(rest[0], JSON.stringify(c, null, 2));
    console.log(`case saved: ${c.expected.length} expected bug(s), ${c.notBugs.length} known false alarm(s) -> ${rest[0]}`);
  } else {
    if (!a || !b) { console.error("usage: eval.js <case.json> <summary.json> [--min-recall R] [--max-false-alarms N]"); process.exit(1); }
    const flag = (n: string): number | undefined => {
      const i = rest.indexOf(n);
      if (i < 0) return undefined;
      const v = rest[i + 1], x = v === undefined || v.trim() === "" ? Number.NaN : Number(v);
      if (!Number.isFinite(x)) { console.error(`${n} needs a number`); process.exit(1); }
      return x;
    };
    const c = asCase(JSON.parse(fs.readFileSync(a, "utf8")));
    const s = JSON.parse(fs.readFileSync(b, "utf8")) as { findings?: Found[]; tokens?: { used?: number } };
    const r = score(c.expected, s.findings ?? [], s.tokens?.used, c.notBugs);
    console.log(JSON.stringify(r, null, 2));
    const minRecall = flag("--min-recall"), maxFa = flag("--max-false-alarms");
    if ((minRecall !== undefined && r.recall < minRecall) || (maxFa !== undefined && r.falseAlarms.length > maxFa)) { console.error("eval gate failed"); process.exit(1); }
  }
}

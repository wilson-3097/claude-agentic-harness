// Scores a review against known bugs and known false alarms. No model calls.
//   node eval.js <case.json> <summary.json> [--min-recall R] [--max-false-alarms N]   score one review; exits 1 when a gate fails
//   node eval.js harvest <pass-folder> <out.json>                                    turn a judged pass into a case
//   node eval.js escape <repo-report-folder> <branch-or-PR> "<lesson>" --match "<regex>" [--path file[:line]] [--area A]
//                                                                                    record a bug the review missed: a case plus a `miss` lesson
// case.json: {"expected":[{"id","path","line"}],"notBugs":[{"id","path","line"}]}  (a bare array means expected only)
// A finding matches by full path and within 3 lines of a line or range it names, when the case gives a line. With "match" (a regex) it matches by its title instead, in the given file if there is one;
// a release gate that names the problem counts too, because some bugs only show in the running system. summary.json: the code-reviewer's pass summary (findings[].path ends in ":line").
import fs from "node:fs";
import path from "node:path";

export interface Expected { id: string; path?: string; line?: number; match?: string }
export interface Found { id?: string; path: string; severity?: string; title?: string }
export interface Gate { fact: string }
export interface Case { expected: Expected[]; notBugs: Expected[] }
export interface Score { recall: number; precision: number; matched: string[]; missed: string[]; extra: string[]; falseAlarms: string[]; tokensPerMatch?: number }

interface Place { file: string; lines: [number, number][] }
/** Every place a finding names. Reviewers write `a.ts:10`, but also `a.ts:10-20, 45`, `a.ts:~7` and `a.ts:3; b.ts:9`. */
export function places(p: string): Place[] {
  const out: Place[] = [];
  for (const m of p.matchAll(/([^\s:;,`+]+\.[A-Za-z]\w*)(?::(~?\d+(?:-\d+)?(?:\s*,\s*~?\d+(?:-\d+)?(?![\w.\/-]))*))?/g)) {
    const file = (m[1] as string).replace(/^\((?!.*\))/, "").replace(/^\.\//, "");
    const lines = [...(m[2] ?? "").matchAll(/(\d+)(?:-(\d+))?/g)].map((r): [number, number] => [Number(r[1]), Number(r[2] ?? r[1])]);
    out.push({ file, lines });
  }
  if (out.length) return out;
  const [file, line] = split(p); // a name with no extension, such as Dockerfile:3
  return [{ file, lines: line === undefined ? [] : [[line, line]] }];
}
const NEAR = 3; // a finding may point this many lines away from the known bug

const split = (p: string): [string, number | undefined] => {
  const m = /^(.*?)(?::(\d+))?(?:-\d+)?$/.exec(p.trim());
  return [(m?.[1] ?? p).replace(/^\.\//, ""), m?.[2] ? Number(m[2]) : undefined];
};
const samePath = (found: string, expected: string): boolean => found === expected || found.endsWith("/" + expected);

const hits = (f: Found, e: Expected): boolean => {
  const at = e.path === undefined ? [] : places(f.path).filter((p) => samePath(p.file, e.path as string));
  if (e.match !== undefined) return new RegExp(e.match, "i").test(f.title ?? "") && (e.path === undefined || at.length > 0);
  const line = e.line;
  return at.some((p) => line === undefined || p.lines.some(([from, to]) => line >= from - NEAR && line <= to + NEAR));
};

export function score(expected: Expected[], found: Found[], tokens?: number, notBugs: Expected[] = [], gates: Gate[] = []): Score {
  const used = new Set<number>();
  const matched: string[] = [], missed: string[] = [];
  for (const e of expected) {
    const i = found.findIndex((f, k) => !used.has(k) && hits(f, e));
    if (i >= 0) { used.add(i); matched.push(e.id); }
    else if (e.match !== undefined && gates.some((g) => new RegExp(e.match as string, "i").test(g.fact))) matched.push(e.id);
    else missed.push(e.id);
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

const AREAS = ["auth", "sql", "cache", "api", "tests", "any"];
export function escape(repoFolder: string, ref: string, lesson: string, opts: { match: string; path?: string; area?: string }): string {
  new RegExp(opts.match); // an invalid pattern fails here, not in a later scoring run
  const area = opts.area ?? "any";
  if (!AREAS.includes(area)) throw new Error(`area must be one of: ${AREAS.join(", ")}`);
  const rule = lesson.replace(/\s+/g, " ").replace(/[`<>|]/g, "").trim();
  if (!rule || rule.length > 160) throw new Error("the lesson must be 1 to 160 characters");
  const name = ref.replace(/[^\w.-]+/g, "-");
  const file = path.join(repoFolder, "evals", `${name}-escapes.json`);
  const c: Case = fs.existsSync(file) ? asCase(JSON.parse(fs.readFileSync(file, "utf8"))) : { expected: [], notBugs: [] };
  const [p, line] = opts.path ? split(opts.path) : [undefined, undefined];
  c.expected.push({ id: `E${c.expected.length + 1}`, match: opts.match, ...(p ? { path: p } : {}), ...(line ? { line } : {}) });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(c, null, 2));
  const lessons = path.join(repoFolder, "lessons.md");
  const old = fs.existsSync(lessons) ? fs.readFileSync(lessons, "utf8").replace(/\n*$/, "\n") : "";
  fs.writeFileSync(lessons, `${old}- [miss] ${rule} | area=${area} | hits=1 | last=${new Date().toISOString().slice(0, 10)} | ref=${name}\n`);
  return file;
}

if (require.main === module) {
  const [a, b, ...rest] = process.argv.slice(2);
  if (a === "harvest") {
    if (!b || !rest[0]) { console.error("usage: eval.js harvest <pass-folder> <out.json>"); process.exit(1); }
    const c = harvest(b);
    fs.mkdirSync(path.dirname(path.resolve(rest[0])), { recursive: true });
    fs.writeFileSync(rest[0], JSON.stringify(c, null, 2));
    console.log(`case saved: ${c.expected.length} expected bug(s), ${c.notBugs.length} known false alarm(s) -> ${rest[0]}`);
  } else if (a === "escape") {
    const opt = (n: string): string | undefined => { const i = rest.indexOf(n); return i < 0 ? undefined : rest[i + 1]; };
    const [ref, lesson] = rest, match = opt("--match"), at = opt("--path"), area = opt("--area");
    if (!b || !ref || !lesson || lesson.startsWith("--") || !match) { console.error('usage: eval.js escape <repo-report-folder> <branch-or-PR> "<lesson>" --match "<regex>" [--path file[:line]] [--area A]'); process.exit(1); }
    try { console.log(`missed bug saved -> ${escape(b, ref, lesson, { match, ...(at ? { path: at } : {}), ...(area ? { area } : {}) })}`); }
    catch (e) { console.error("error:", e instanceof Error ? e.message : e); process.exit(1); }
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
    const s = JSON.parse(fs.readFileSync(b, "utf8")) as { findings?: Found[]; gates?: Gate[]; tokens?: { used?: number } };
    const r = score(c.expected, s.findings ?? [], s.tokens?.used, c.notBugs, s.gates);
    console.log(JSON.stringify(r, null, 2));
    const minRecall = flag("--min-recall"), maxFa = flag("--max-false-alarms");
    if ((minRecall !== undefined && r.recall < minRecall) || (maxFa !== undefined && r.falseAlarms.length > maxFa)) { console.error("eval gate failed"); process.exit(1); }
  }
}

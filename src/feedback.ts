// Prints an anonymous metrics block from the latest review, to paste into a feedback issue. No model calls.
//   node feedback.cjs [report-folder]     (default: the newest review under the reports root)
// It reads counts only. File names, finding titles, paths and repo names are never printed.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

interface PassSummary {
  pass?: number; verdict?: string; filesTotal?: number;
  status?: Record<string, number>; reported?: number; dropped?: number; questions?: number;
  judge?: { judged?: number; confirmedBug?: number; confirmedPreexisting?: number; refuted?: number; unsure?: number } | null;
  fixed?: number | unknown[]; agentsUsed?: Record<string, number>; executed?: unknown[];
  tokens?: { used?: number; tiers?: Record<string, number>; byRole?: Record<string, number> };
}

export const bucket = (n = 0): string => (n <= 10 ? "1-10" : n <= 30 ? "11-30" : n <= 60 ? "31-60" : "60+");
const num = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? n : 0);
/** Counts under known names only: a name the agent made up could hold a file or repo name, and this block gets pasted in public. */
const known = (counts: Record<string, number>, names: readonly string[]): string => {
  const other = Object.entries(counts).filter(([k]) => !names.includes(k)).reduce((n, [, v]) => n + num(v), 0);
  return [...names.filter((k) => num(counts[k])).map((k) => `${k} ${num(counts[k])}`), ...(other ? [`other ${other}`] : [])].join(", ");
};
const VERDICTS = ["approve", "changes needed", "needs human review"]; // as in validate-summary.ts: each installed script stands alone
const ROLES = ["scouts", "lenses", "verifier", "judge", "implementer", "closingCheck", "escalation"] as const;
const fixedCount = (f: unknown): number => (Array.isArray(f) ? f.length : num(f)); // older summaries stored a count

export function allRuns(root: string): string[] {
  const runs: string[] = [];
  for (const repo of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    const rd = path.join(root, repo);
    if (!fs.statSync(rd).isDirectory()) continue;
    for (const run of fs.readdirSync(rd)) if (fs.existsSync(path.join(rd, run, "pass-1", "summary.json"))) runs.push(path.join(rd, run));
  }
  return runs;
}

export function newestReview(root: string): string | undefined {
  return allRuns(root).map((r): [number, string] => [fs.statSync(path.join(r, "pass-1", "summary.json")).mtimeMs, r]).sort((a, b) => b[0] - a[0])[0]?.[1];
}

// Labels are stored with an opaque run id (a hash of the folder path), so the file holds no repo or branch name.
export const runId = (root: string, folder: string): string => createHash("sha256").update(path.relative(root, folder)).digest("hex").slice(0, 10);
export const LABELS = ["real", "false-alarm", "missed"] as const;
export interface Label { run: string; finding: string; source: "verifier" | "judge" | "none"; label: (typeof LABELS)[number]; date: string }

const passFiles = (folder: string, name: string): string[] => fs.readdirSync(folder).filter((d) => /^pass-\d+$/.test(d)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5))).map((d) => path.join(folder, d, name)).filter((f) => fs.existsSync(f));

/** Findings of a review with the stage that last vouched for each: the judge when it confirmed the finding, else the verifier. */
export function findings(folder: string): Array<{ id: string; source: "verifier" | "judge"; title: string }> {
  const confirmed = new Set<string>();
  for (const f of passFiles(folder, "verdicts.json")) {
    const v = JSON.parse(fs.readFileSync(f, "utf8")) as unknown;
    for (const e of (Array.isArray(v) ? v : (v as { verdicts?: unknown[] }).verdicts ?? []) as { id?: string; verdict?: string }[]) if (e.verdict?.startsWith("CONFIRMED") && e.id) confirmed.add(e.id);
  }
  return passFiles(folder, "summary.json").flatMap((f) => ((JSON.parse(fs.readFileSync(f, "utf8")) as { findings?: { id: string; title?: string }[] }).findings ?? []).map((x) => ({ id: x.id, source: confirmed.has(x.id) ? ("judge" as const) : ("verifier" as const), title: x.title ?? "" })));
}

export function addLabel(root: string, folder: string, finding: string, label: string, date = new Date().toISOString().slice(0, 10)): Label {
  if (!(LABELS as readonly string[]).includes(label)) throw new Error(`label must be one of: ${LABELS.join(", ")}`);
  if (!/^[\w.-]{1,40}$/.test(finding)) throw new Error("finding id must be a short id such as R1-2");
  const known = findings(folder).find((f) => f.id === finding);
  if (!known && label !== "missed") throw new Error(`no finding ${finding} in this review`);
  const entry: Label = { run: runId(root, folder), finding, source: label === "missed" ? "none" : (known as { source: "verifier" | "judge" }).source, label: label as Label["label"], date };
  fs.appendFileSync(path.join(root, "labels.jsonl"), JSON.stringify(entry) + "\n");
  return entry;
}

export function metrics(folder: string): string {
  const passes = fs.readdirSync(folder).filter((d) => /^pass-\d+$/.test(d)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));
  const sums = passes.filter((d) => fs.existsSync(path.join(folder, d, "summary.json"))).map((d) => JSON.parse(fs.readFileSync(path.join(folder, d, "summary.json"), "utf8")) as PassSummary);
  if (!sums.length) throw new Error("no pass-*/summary.json found");
  const last = sums[sums.length - 1] as PassSummary;
  const confirmed = sums.reduce((n, s) => n + num(s.judge?.confirmedBug), 0);
  const agents: Record<string, number> = {};
  for (const s of sums) for (const [k, v] of Object.entries(s.agentsUsed ?? {})) agents[k] = (agents[k] ?? 0) + num(v);
  const lines = [
    "### Review metrics (anonymous: counts only)",
    `- Passes run: ${sums.length}`,
    `- Files changed: ${bucket(sums[0]?.filesTotal)}`,
    `- Final verdict: ${VERDICTS.includes(last.verdict ?? "") ? last.verdict : "unknown"}`,
    `- Tiers (critical / important / routine): ${["critical", "important", "routine"].map((t) => num(last.tokens?.tiers?.[t])).join(" / ")}`,
    `- Tokens counted by the harness (subagents): ${num(last.tokens?.used)}`,
    `- Tokens by role: ${known(last.tokens?.byRole ?? {}, ROLES) || "not recorded"}`,
    `- Tokens per judge-confirmed bug: ${confirmed ? Math.round(num(last.tokens?.used) / confirmed) : "n/a (none confirmed)"}`,
    `- Agents spawned: ${known(agents, ROLES) || "none"}`,
    `- Files left needs-human at the end: ${num(last.status?.["needs-human"])}`,
    `- Repo checks run: ${(last.executed ?? []).length}`,
    "",
    "| Pass | Reported | Dropped | Judged | Confirmed | Refuted | Unsure | Fixed |",
    "|---|---|---|---|---|---|---|---|",
    ...sums.map((s, i) => `| ${i + 1} | ${num(s.reported)} | ${num(s.dropped)} | ${num(s.judge?.judged)} | ${num(s.judge?.confirmedBug)} | ${num(s.judge?.refuted)} | ${num(s.judge?.unsure)} | ${fixedCount(s.fixed)} |`),
    "",
    "### Your judgement (please fill in)",
    "- Reported findings that were real bugs: _ of _",
    "- False alarms the tool reported: _",
    "- Real bugs it missed (found later by a person or another reviewer): _",
    "- Was the token cost acceptable for the PR size? yes / no",
  ];
  return lines.join("\n");
}

if (require.main === module) {
  try {
    const [cmd, ...rest] = process.argv.slice(2);
    const root = __dirname;
    if (cmd === "findings") { // for you at the terminal: ids and titles, never part of the anonymous block
      const folder = rest[0] ?? newestReview(root);
      if (!folder) throw new Error("no review found under " + root);
      console.log(`run ${runId(root, folder)}`);
      for (const f of findings(folder)) console.log(`${f.id}\t${f.source}\t${f.title}`);
    } else if (cmd === "label") {
      const [finding, label, dir] = rest;
      const folder = dir ?? newestReview(root);
      if (!finding || !label || !folder) throw new Error("usage: feedback.cjs label <finding-id> <real|false-alarm|missed> [report-folder]");
      const e = addLabel(root, folder, finding, label);
      console.log(`saved ${e.finding} (${e.source}) as ${e.label}`);
    } else {
      const folder = cmd ?? newestReview(root);
      if (!folder) throw new Error("no review found under " + root);
      console.log(metrics(folder));
    }
  } catch (e) {
    console.error("error:", e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

// Prints an anonymous metrics block from the latest review, to paste into a feedback issue. No model calls.
//   node feedback.cjs [report-folder]     (default: the newest review under the reports root)
// It reads counts only. File names, finding titles, paths and repo names are never printed.
import fs from "node:fs";
import path from "node:path";

interface PassSummary {
  pass?: number; verdict?: string; filesTotal?: number;
  status?: Record<string, number>; reported?: number; dropped?: number; questions?: number;
  judge?: { judged?: number; confirmedBug?: number; confirmedPreexisting?: number; refuted?: number; unsure?: number } | null;
  fixed?: number; agentsUsed?: Record<string, number>; executed?: unknown[];
  tokens?: { limit?: number; used?: number; state?: string; downgrades?: string[]; tiers?: Record<string, number>; byRole?: Record<string, number> };
}

export const bucket = (n = 0): string => (n <= 10 ? "1-10" : n <= 30 ? "11-30" : n <= 60 ? "31-60" : "60+");
const num = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? n : 0);

export function newestReview(root: string): string | undefined {
  const found: Array<[number, string]> = [];
  for (const repo of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    const rd = path.join(root, repo);
    if (!fs.statSync(rd).isDirectory()) continue;
    for (const run of fs.readdirSync(rd)) {
      const p1 = path.join(rd, run, "pass-1", "summary.json");
      if (fs.existsSync(p1)) found.push([fs.statSync(p1).mtimeMs, path.join(rd, run)]);
    }
  }
  return found.sort((a, b) => b[0] - a[0])[0]?.[1];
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
    `- Final verdict: ${last.verdict ?? "unknown"}`,
    `- Tiers (critical / important / routine): ${["critical", "important", "routine"].map((t) => num(last.tokens?.tiers?.[t])).join(" / ")}`,
    `- Tokens counted by the harness (subagents): ${num(last.tokens?.used)} of limit ${num(last.tokens?.limit)} (${last.tokens?.state ?? "unknown"})`,
    `- Model downgrades applied: ${(last.tokens?.downgrades ?? []).length}`,
    `- Tokens by role: ${Object.entries(last.tokens?.byRole ?? {}).filter(([k]) => ["scouts", "lenses", "verifier", "judge", "implementer"].includes(k)).map(([k, v]) => `${k} ${num(v)}`).join(", ") || "not recorded"}`,
    `- Tokens per judge-confirmed bug: ${confirmed ? Math.round(num(last.tokens?.used) / confirmed) : "n/a (none confirmed)"}`,
    `- Agents spawned: ${Object.entries(agents).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`,
    `- Files left needs-human at the end: ${num(last.status?.["needs-human"])}`,
    `- Repo checks run: ${(last.executed ?? []).length}`,
    "",
    "| Pass | Reported | Dropped | Judged | Confirmed | Refuted | Unsure | Fixed |",
    "|---|---|---|---|---|---|---|---|",
    ...sums.map((s, i) => `| ${i + 1} | ${num(s.reported)} | ${num(s.dropped)} | ${num(s.judge?.judged)} | ${num(s.judge?.confirmedBug)} | ${num(s.judge?.refuted)} | ${num(s.judge?.unsure)} | ${num(s.fixed)} |`),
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
    const folder = process.argv[2] ?? newestReview(path.join(__dirname));
    if (!folder) throw new Error("no review found under " + __dirname);
    console.log(metrics(folder));
  } catch (e) {
    console.error("error:", e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

// Checks a pass's summary.json before the code-reviewer reports it. No model calls.
//   node validate-summary.cjs <summary.json>     exit 0 when well-formed, 1 with one error per line otherwise
import fs from "node:fs";

export const VERDICTS = ["approve", "changes needed", "needs human review"];
export const RISK_TIERS = ["low", "medium", "high"];
const isNum = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function validate(s: unknown): string[] {
  if (!isObj(s)) return ["summary.json is not a JSON object"];
  const errs: string[] = [];
  if (!VERDICTS.includes(s.verdict as string)) errs.push(`verdict must be one of: ${VERDICTS.join(", ")}`);
  if (s.riskTier !== undefined && !RISK_TIERS.includes(s.riskTier as string)) errs.push(`riskTier must be one of: ${RISK_TIERS.join(", ")}`);
  if (!Array.isArray(s.fixed) || !s.fixed.every((x) => typeof x === "string")) errs.push("fixed must be a list of finding ids");
  if (!Array.isArray(s.findings)) errs.push("findings must be a list");
  else if (!s.findings.every((f) => isObj(f) && typeof f.id === "string" && f.id !== "")) errs.push("every finding needs a non-empty string id");
  if (s.gates !== undefined) {
    if (!Array.isArray(s.gates) || !s.gates.every((g) => isObj(g) && ["id", "fact", "check"].every((k) => typeof g[k] === "string" && g[k] !== ""))) errs.push("every gate needs an id, a fact and a check");
    else if (s.gates.length && s.verdict === "approve") errs.push("verdict cannot be approve while release gates are open");
  }
  for (const k of ["pass", "filesTotal", "reported", "dropped"]) if (!isNum(s[k])) errs.push(`${k} must be a number`);
  if (s.judge != null) {
    if (!isObj(s.judge)) errs.push("judge must be an object or null");
    else for (const k of ["judged", "confirmedBug", "confirmedPreexisting", "refuted", "unsure"]) if (!isNum(s.judge[k])) errs.push(`judge.${k} must be a number`);
  }
  const t = s.tokens;
  if (!isObj(t)) errs.push("tokens must be an object");
  else {
    for (const k of ["limit", "used"]) if (!isNum(t[k])) errs.push(`tokens.${k} must be a number`);
    for (const g of ["tiers", "byRole"]) {
      const m = t[g];
      if (m !== undefined && (!isObj(m) || !Object.values(m).every(isNum))) errs.push(`tokens.${g} must map names to numbers`);
    }
  }
  return errs;
}

if (require.main === module) {
  try {
    const errs = validate(JSON.parse(fs.readFileSync(process.argv[2] ?? "", "utf8")));
    for (const e of errs) console.error(e);
    process.exit(errs.length ? 1 : 0);
  } catch (e) {
    console.error("error:", e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

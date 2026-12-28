#!/usr/bin/env node
// Builds a throwaway git repo from an eval case, ready to review: `main` holds base/, the branch `feature` adds change/. No model calls.
//   node dist/fixture.js <case> <new-folder>      cases: the folders in evals/ that have a base/ and a change/
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const evals = path.join(__dirname, "..", "evals");
export const cases = (): string[] => fs.readdirSync(evals).filter((c) => fs.existsSync(path.join(evals, c, "base")) && fs.existsSync(path.join(evals, c, "change"))).sort();

export function build(name: string, dir: string): void {
  if (!cases().includes(name)) throw new Error(`unknown case "${name}" (have: ${cases().join(", ")})`);
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`${dir} is not empty`);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))); // an exported GIT_DIR would send these commits into another repo
  const git = (...a: string[]): void => { execFileSync("git", ["-c", "user.name=Eval", "-c", "user.email=eval@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { cwd: dir, env, stdio: "pipe" }); };
  const commit = (from: string, message: string): void => { fs.cpSync(path.join(evals, name, from), dir, { recursive: true }); git("add", "-A"); git("commit", "-qm", message); };
  const message = fs.readFileSync(path.join(evals, name, "change.txt"), "utf8").trim(); // read first: a case without it must fail before a repo exists
  fs.mkdirSync(dir, { recursive: true });
  git("init", "-q", "-b", "main");
  commit("base", "Start");
  git("switch", "-qc", "feature");
  commit("change", message);
}

if (require.main === module) {
  try {
    const [name, dir] = process.argv.slice(2);
    if (!name || !dir) throw new Error(`usage: node dist/fixture.js <${cases().join("|")}> <new-folder>`);
    build(name, path.resolve(dir));
    console.log(`built ${name} in ${path.resolve(dir)}: review the branch "feature" against "main"`);
  } catch (e) {
    console.error("error:", e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

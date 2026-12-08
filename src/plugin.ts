#!/usr/bin/env node
// Renders the plugin payload (plugin/agents, plugin/skills) from the templates with the "inherit" preset,
// so a plugin install runs every agent on the session's model. Runs as part of `npm run build`.
import fs from "node:fs";
import path from "node:path";
import { AGENTS, SKILLS, loadConfig, render, renderSkill } from "./install";

const out = path.join(__dirname, "..", "plugin");
const cfg = loadConfig({ preset: "inherit" });
const reports = "~/.claude";
for (const a of AGENTS) {
  fs.mkdirSync(path.join(out, "agents"), { recursive: true });
  fs.writeFileSync(path.join(out, "agents", `${a}.md`), render(a, cfg, reports));
}
for (const s of SKILLS) {
  fs.mkdirSync(path.join(out, "skills", s), { recursive: true });
  fs.writeFileSync(path.join(out, "skills", s, "SKILL.md"), renderSkill(s, cfg, reports));
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

interface WorkMemoryEntry {
  id: string;
  title: string;
  content: string;
  scope: "global" | "project" | string;
  projectPath?: string;
  enabled: boolean;
}

interface WorkMemoriesPayload {
  autoInject?: boolean;
  entries?: WorkMemoryEntry[];
}

function resolveAgentDir(): string {
  const override = process.env.PI_CODING_AGENT_DIR?.trim();
  if (override) return override;
  return path.join(os.homedir(), ".pi", "agent");
}

function normalizePath(raw?: string): string {
  return (raw || "").replace(/[\\/]+$/, "").toLowerCase();
}

function loadActiveMemories(cwd: string): WorkMemoryEntry[] {
  try {
    const file = path.join(resolveAgentDir(), "picode-memory.json");
    if (!fs.existsSync(file)) return [];
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as WorkMemoriesPayload;
    if (parsed.autoInject === false || !Array.isArray(parsed.entries)) {
      return [];
    }
    const target = normalizePath(cwd);
    return parsed.entries.filter((entry) => {
      if (!entry?.enabled || !entry.title || !entry.content) return false;
      if (entry.scope === "global") return true;
      return Boolean(target) && normalizePath(entry.projectPath) === target;
    });
  } catch {
    return [];
  }
}

export default function (pi: ExtensionAPI) {
  pi.on("before_agent_start", async (_event, ctx) => {
    const memories = loadActiveMemories(ctx.cwd);
    if (!memories.length) return;
    const lines = memories.map((entry) => `- [${entry.title}] ${entry.content}`);
    return {
      message: {
        customType: "picode-memory-context",
        content: `[工作记忆参考]\n${lines.join("\n")}`,
        display: false,
      },
    };
  });
}

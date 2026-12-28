/**
 * PiCode MCP Runtime Bridge Extension
 *
 * Reads `~/.pi/agent/mcp.json` and trusted `<cwd>/.pi/mcp.json`, connects to enabled
 * stdio / SSE / Streamable HTTP MCP servers asynchronously with a 10s per-server
 * timeout, registers each tool into Pi as `mcp__<server>__<tool>`, and reports live
 * status updates via `picode-mcp-event`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const MCP_STATUS_KEY = "picode-mcp-event";
const CONNECT_TIMEOUT_MS = 10_000;

interface McpFileEntry {
  transport?: string;
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  headers?: Record<string, string>;
  description?: string;
  enabled?: boolean;
}

interface McpRuntimeToolInfo {
  name: string;
  registeredName: string;
  description?: string;
}

interface McpRuntimeServerStatus {
  name: string;
  status: "connected" | "connecting" | "error" | "disabled";
  toolCount: number;
  tools: McpRuntimeToolInfo[];
  error?: string;
}

interface ActiveMcpClient {
  name: string;
  client: Client;
}

function resolveAgentDir(): string {
  const override = process.env.PI_CODING_AGENT_DIR?.trim();
  if (override) return override;
  return path.join(os.homedir(), ".pi", "agent");
}

function sanitizeSegment(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || "item";
}

function isProjectTrusted(agentDir: string, cwd: string): boolean {
  try {
    const trustFile = path.join(agentDir, "trust.json");
    if (!fs.existsSync(trustFile)) return false;
    const data = JSON.parse(fs.readFileSync(trustFile, "utf8")) as Record<string, unknown>;
    return data[cwd] === true;
  } catch {
    return false;
  }
}

function readMcpJsonFile(filePath: string): Array<[string, McpFileEntry]> {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
      mcpServers?: Record<string, McpFileEntry>;
    };
    if (!parsed.mcpServers || typeof parsed.mcpServers !== "object") return [];
    return Object.entries(parsed.mcpServers);
  } catch {
    return [];
  }
}

function loadMergedMcpServers(cwd: string): Map<string, McpFileEntry> {
  const agentDir = resolveAgentDir();
  const merged = new Map<string, McpFileEntry>();
  for (const [name, entry] of readMcpJsonFile(path.join(agentDir, "mcp.json"))) {
    if (name.trim()) merged.set(name, entry);
  }
  if (cwd && isProjectTrusted(agentDir, cwd)) {
    for (const [name, entry] of readMcpJsonFile(path.join(cwd, ".pi", "mcp.json"))) {
      if (name.trim()) merged.set(name, entry);
    }
  }
  return merged;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function normalizeJsonSchema(inputSchema: unknown): Record<string, unknown> {
  if (!inputSchema || typeof inputSchema !== "object") {
    return { type: "object", properties: {} };
  }
  const copy = { ...(inputSchema as Record<string, unknown>) };
  if (!copy.type) copy.type = "object";
  if (copy.type === "object" && !copy.properties) copy.properties = {};
  return copy;
}

function formatToolResultContent(result: unknown): string {
  if (!result || typeof result !== "object") return String(result ?? "");
  const record = result as {
    content?: Array<{ type?: string; text?: string; data?: string; mimeType?: string }>;
    structuredContent?: unknown;
  };
  if (Array.isArray(record.content) && record.content.length > 0) {
    const parts = record.content.map((block) => {
      if (block.type === "text" && typeof block.text === "string") {
        return block.text;
      }
      return JSON.stringify(block);
    });
    return parts.join("\n");
  }
  if (record.structuredContent !== undefined) {
    return JSON.stringify(record.structuredContent, null, 2);
  }
  return JSON.stringify(result, null, 2);
}

export default function (pi: ExtensionAPI) {
  let activeClients: ActiveMcpClient[] = [];
  let latestStatuses: McpRuntimeServerStatus[] = [];
  let syncGeneration = 0;

  function emitStatuses(ctx: ExtensionContext, statuses: McpRuntimeServerStatus[]): void {
    latestStatuses = statuses;
    ctx.ui.setStatus(
      MCP_STATUS_KEY,
      JSON.stringify({ type: "mcp_status", ts: Date.now(), servers: statuses }),
    );
  }

  async function closeActiveClients(): Promise<void> {
    const clients = activeClients;
    activeClients = [];
    await Promise.allSettled(
      clients.map(async ({ client }) => {
        try {
          await client.close();
        } catch {
          // Ignore close failures during cleanup.
        }
      }),
    );
  }

  async function connectServer(
    name: string,
    config: McpFileEntry,
    cwd: string,
  ): Promise<{ client: Client; tools: McpRuntimeToolInfo[] }> {
    const client = new Client(
      { name: "picode-mcp-bridge", version: "1.0.0" },
      { capabilities: {} },
    );

    const transportType =
      config.transport || (config.command ? "stdio" : "http");

    if (transportType === "stdio") {
      if (!config.command?.trim()) {
        throw new Error("stdio MCP server missing command");
      }
      const envEntries: Record<string, string> = {};
      for (const [key, val] of Object.entries(process.env)) {
        if (typeof val === "string") envEntries[key] = val;
      }
      if (config.env) {
        Object.assign(envEntries, config.env);
      }
      const transport = new StdioClientTransport({
        command: config.command,
        args: Array.isArray(config.args) ? config.args : [],
        env: envEntries,
        cwd: cwd || undefined,
      });
      await withTimeout(client.connect(transport), CONNECT_TIMEOUT_MS, `MCP ${name} connect`);
    } else if (transportType === "sse") {
      if (!config.url?.trim()) {
        throw new Error("SSE MCP server missing url");
      }
      const transport = new SSEClientTransport(new URL(config.url), {
        requestInit: config.headers ? { headers: config.headers } : undefined,
      });
      await withTimeout(client.connect(transport), CONNECT_TIMEOUT_MS, `MCP ${name} SSE connect`);
    } else {
      if (!config.url?.trim()) {
        throw new Error("HTTP MCP server missing url");
      }
      const transport = new StreamableHTTPClientTransport(new URL(config.url), {
        requestInit: config.headers ? { headers: config.headers } : undefined,
      });
      await withTimeout(client.connect(transport), CONNECT_TIMEOUT_MS, `MCP ${name} HTTP connect`);
    }

    const listed = await withTimeout(
      client.listTools(),
      CONNECT_TIMEOUT_MS,
      `MCP ${name} listTools`,
    );
    const registeredTools: McpRuntimeToolInfo[] = [];
    const safeServer = sanitizeSegment(name);

    for (const tool of listed.tools ?? []) {
      const fullName = `mcp__${safeServer}__${sanitizeSegment(tool.name)}`;
      registeredTools.push({
        name: tool.name,
        registeredName: fullName,
        description: tool.description,
      });
      pi.registerTool({
        name: fullName,
        label: `[MCP:${name}] ${tool.name}`,
        description: tool.description || `Call ${tool.name} on MCP server ${name}`,
        parameters: normalizeJsonSchema(tool.inputSchema) as never,
        async execute(_toolCallId, params) {
          const response = await client.callTool({
            name: tool.name,
            arguments: (params as Record<string, unknown>) || {},
          });
          const text = formatToolResultContent(response);
          return {
            content: [{ type: "text", text }],
            details: { server: name, tool: tool.name, isError: Boolean(response.isError) },
          };
        },
      });
    }

    return { client, tools: registeredTools };
  }

  async function syncMcpServers(ctx: ExtensionContext): Promise<void> {
    const generation = ++syncGeneration;
    await closeActiveClients();
    if (generation !== syncGeneration) return;

    const configured = loadMergedMcpServers(ctx.cwd);
    if (configured.size === 0) {
      emitStatuses(ctx, []);
      return;
    }

    const statuses: McpRuntimeServerStatus[] = [];
    for (const [name, config] of configured.entries()) {
      statuses.push({
        name,
        status: config.enabled === false ? "disabled" : "connecting",
        toolCount: 0,
        tools: [],
      });
    }
    emitStatuses(ctx, [...statuses]);

    await Promise.allSettled(
      Array.from(configured.entries()).map(async ([name, config], index) => {
        if (config.enabled === false) return;
        try {
          const connected = await connectServer(name, config, ctx.cwd);
          if (generation !== syncGeneration) {
            await connected.client.close().catch(() => {});
            return;
          }
          activeClients.push({ name, client: connected.client });
          statuses[index] = {
            name,
            status: "connected",
            toolCount: connected.tools.length,
            tools: connected.tools,
          };
        } catch (error) {
          statuses[index] = {
            name,
            status: "error",
            toolCount: 0,
            tools: [],
            error: error instanceof Error ? error.message : String(error),
          };
        }
        if (generation === syncGeneration) {
          emitStatuses(ctx, [...statuses]);
        }
      }),
    );
  }

  pi.registerCommand("pi-mcp", {
    description: "Manage PiCode MCP bridge connections (reload | status)",
    handler: async (rawArgs, ctx) => {
      const subcommand = (rawArgs || "status").trim().toLowerCase();
      if (subcommand === "reload") {
        void syncMcpServers(ctx);
        return;
      }
      emitStatuses(ctx, latestStatuses);
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    void syncMcpServers(ctx);
  });

  pi.on("session_shutdown", async () => {
    syncGeneration++;
    await closeActiveClients();
  });
}

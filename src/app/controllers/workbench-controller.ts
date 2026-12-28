import type { McpRuntimeServerStatus } from '../../lib/types';
import { appStore } from '../store';

export interface WorkbenchControllerHost {
  hasActiveRuntime(): boolean;
  sendPiExtensionCommand(command: string): Promise<boolean>;
  loadSlashCommands(): Promise<void>;
}

export class WorkbenchController {
  constructor(private readonly host: WorkbenchControllerHost) {}

  handleMcpStatusEvent(rawStatus?: string): void {
    if (!rawStatus) return;
    try {
      const payload = JSON.parse(rawStatus) as {
        type?: string;
        servers?: McpRuntimeServerStatus[];
      };
      if (Array.isArray(payload.servers)) {
        appStore.update({ mcpRuntimeStatus: payload.servers });
      }
    } catch {
      // Ignore malformed MCP status payloads.
    }
  }

  async reloadMcpRuntime(): Promise<void> {
    if (!this.host.hasActiveRuntime()) return;
    await this.host.sendPiExtensionCommand('/pi-mcp reload');
  }

  async refreshMcpStatus(): Promise<void> {
    if (!this.host.hasActiveRuntime()) return;
    await this.host.sendPiExtensionCommand('/pi-mcp status');
  }

  async refreshSkillsCommands(): Promise<void> {
    await this.host.loadSlashCommands();
  }
}

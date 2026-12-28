/**
 * PiCode OAuth, auth.json, and single-shot completion bridge for Pi RPC.
 *
 * Keeps all credential storage and OAuth token refresh inside Pi's native
 * AuthStorage & ModelRegistry (~/.pi/agent/auth.json with file locking), while
 * projecting structured status updates and interactive prompts to the desktop
 * UI via extension_ui_request.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const AUTH_STATUS_KEY = "picode-auth-event";
const COMPLETE_STATUS_KEY = "picode-complete-event";
const BUILTIN_OAUTH_IDS = new Set(["github-copilot", "openai-codex", "anthropic"]);

interface AuthProviderMetadata {
  id: string;
  name: string;
  authType: "oauth" | "api_key";
  isBuiltInOAuth?: boolean;
  isCustomOAuth?: boolean;
  usesCallbackServer?: boolean;
  configured: boolean;
  credentialType?: string;
  source?: string;
  sourceLabel?: string;
  expiresAt?: number;
  expired?: boolean;
  enterpriseUrl?: string;
  modelCount: number;
}

function emitAuthEvent(ctx: ExtensionContext, payload: Record<string, unknown>): void {
  ctx.ui.setStatus(
    AUTH_STATUS_KEY,
    JSON.stringify({ ts: Date.now(), ...payload }),
  );
}

function emitCompleteEvent(ctx: ExtensionContext, payload: Record<string, unknown>): void {
  ctx.ui.setStatus(
    COMPLETE_STATUS_KEY,
    JSON.stringify({ ts: Date.now(), ...payload }),
  );
}

function decodeBase64Url(encoded: string): string {
  const padded = encoded
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(encoded.length / 4) * 4, "=");
  return Buffer.from(padded, "base64").toString("utf8");
}

function collectProviders(ctx: ExtensionContext): AuthProviderMetadata[] {
  const authStorage = ctx.modelRegistry.authStorage;
  const oauthProviders = authStorage.getOAuthProviders();
  const oauthIds = new Set(oauthProviders.map((provider) => provider.id));
  const allModels = ctx.modelRegistry.getAll();

  const modelCounts = new Map<string, number>();
  const modelProviderOrder: string[] = [];
  for (const model of allModels) {
    if (!model.provider) continue;
    if (!modelCounts.has(model.provider)) {
      modelProviderOrder.push(model.provider);
    }
    modelCounts.set(model.provider, (modelCounts.get(model.provider) ?? 0) + 1);
  }

  const result: AuthProviderMetadata[] = [];
  for (const provider of oauthProviders) {
    const cred = authStorage.get(provider.id);
    const status = ctx.modelRegistry.getProviderAuthStatus(provider.id);
    const expiresAt =
      cred?.type === "oauth" && typeof cred.expires === "number"
        ? cred.expires
        : undefined;
    const enterpriseUrl =
      cred?.type === "oauth" &&
      typeof (cred as Record<string, unknown>).enterpriseUrl === "string"
        ? String((cred as Record<string, unknown>).enterpriseUrl)
        : undefined;

    result.push({
      id: provider.id,
      name: provider.name,
      authType: "oauth",
      isBuiltInOAuth: BUILTIN_OAUTH_IDS.has(provider.id),
      isCustomOAuth: !BUILTIN_OAUTH_IDS.has(provider.id),
      usesCallbackServer: Boolean(provider.usesCallbackServer),
      configured: Boolean(cred) || Boolean(status.configured),
      credentialType: cred?.type,
      source: status.source,
      sourceLabel: status.label,
      expiresAt,
      expired: typeof expiresAt === "number" ? Date.now() >= expiresAt : false,
      enterpriseUrl,
      modelCount: modelCounts.get(provider.id) ?? 0,
    });
  }

  for (const providerId of modelProviderOrder) {
    if (oauthIds.has(providerId)) continue;
    const cred = authStorage.get(providerId);
    const status = ctx.modelRegistry.getProviderAuthStatus(providerId);
    result.push({
      id: providerId,
      name: ctx.modelRegistry.getProviderDisplayName(providerId),
      authType: "api_key",
      configured: Boolean(status.configured) || Boolean(cred),
      credentialType: cred?.type,
      source: status.source,
      sourceLabel: status.label,
      modelCount: modelCounts.get(providerId) ?? 0,
    });
  }

  return result;
}

export default function authBridge(pi: ExtensionAPI): void {
  let activeLoginAbort: AbortController | null = null;
  let activeProviderId: string | null = null;
  let manualCodeResolver: ((value: string) => void) | null = null;
  let manualCodeRejecter: ((err: Error) => void) | null = null;

  const clearManualHandlers = () => {
    manualCodeResolver = null;
    manualCodeRejecter = null;
  };

  const cancelActiveLogin = (ctx?: ExtensionContext) => {
    if (activeLoginAbort) {
      activeLoginAbort.abort();
    }
    if (manualCodeRejecter) {
      manualCodeRejecter(new Error("Login cancelled"));
    }
    clearManualHandlers();
    if (ctx && activeProviderId) {
      emitAuthEvent(ctx, { type: "login_cancelled", providerId: activeProviderId });
    }
    activeLoginAbort = null;
    activeProviderId = null;
  };

  const runOAuthLogin = async (ctx: ExtensionContext, providerId: string) => {
    cancelActiveLogin();

    ctx.modelRegistry.authStorage.reload();
    const provider = ctx.modelRegistry.authStorage
      .getOAuthProviders()
      .find((item) => item.id === providerId);
    if (!provider) {
      emitAuthEvent(ctx, {
        type: "login_error",
        providerId,
        error: `未找到 OAuth 登录提供商：${providerId}`,
      });
      return;
    }

    const abort = new AbortController();
    activeLoginAbort = abort;
    activeProviderId = providerId;

    emitAuthEvent(ctx, {
      type: "login_started",
      providerId,
      providerName: provider.name,
      usesCallbackServer: Boolean(provider.usesCallbackServer),
    });

    try {
      await ctx.modelRegistry.authStorage.login(providerId, {
        onAuth: (info) => {
          emitAuthEvent(ctx, {
            type: "auth_url",
            providerId,
            providerName: provider.name,
            url: info.url,
            instructions: info.instructions,
            usesCallbackServer: Boolean(provider.usesCallbackServer),
          });
        },
        onDeviceCode: (info) => {
          emitAuthEvent(ctx, {
            type: "device_code",
            providerId,
            providerName: provider.name,
            userCode: info.userCode,
            verificationUri: info.verificationUri,
            intervalSeconds: info.intervalSeconds,
            expiresInSeconds: info.expiresInSeconds,
          });
        },
        onProgress: (message) => {
          emitAuthEvent(ctx, {
            type: "progress",
            providerId,
            providerName: provider.name,
            message,
          });
        },
        onSelect: async (prompt) => {
          emitAuthEvent(ctx, {
            type: "select_prompt",
            providerId,
            providerName: provider.name,
            message: prompt.message,
            options: prompt.options,
          });
          const labels = prompt.options.map((opt) => opt.label);
          const selectedLabel = await ctx.ui.select(
            `[picode-auth:select]${prompt.message}`,
            labels,
            { signal: abort.signal },
          );
          if (!selectedLabel) return undefined;
          const match = prompt.options.find(
            (opt) => opt.label === selectedLabel || opt.id === selectedLabel,
          );
          return match?.id ?? selectedLabel;
        },
        onPrompt: async (prompt) => {
          emitAuthEvent(ctx, {
            type: "text_prompt",
            providerId,
            providerName: provider.name,
            message: prompt.message,
            placeholder: prompt.placeholder,
            allowEmpty: Boolean(prompt.allowEmpty),
          });
          const answer = await ctx.ui.input(
            `[picode-auth:input]${prompt.message}`,
            prompt.placeholder ?? "",
            { signal: abort.signal },
          );
          if (answer === undefined) {
            throw new Error("Login cancelled");
          }
          if (!answer.trim() && !prompt.allowEmpty) {
            throw new Error("Input required");
          }
          return answer;
        },
        onManualCodeInput: provider.usesCallbackServer
          ? () =>
              new Promise<string>((resolve, reject) => {
                manualCodeResolver = resolve;
                manualCodeRejecter = reject;
                abort.signal.addEventListener(
                  "abort",
                  () => reject(new Error("Login cancelled")),
                  { once: true },
                );
              })
          : undefined,
        signal: abort.signal,
      });

      ctx.modelRegistry.authStorage.reload();
      await ctx.modelRegistry.refresh();
      const available = await ctx.modelRegistry.getAvailable();
      emitAuthEvent(ctx, {
        type: "login_success",
        providerId,
        providerName: provider.name,
        availableCount: available.length,
        providers: collectProviders(ctx),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (abort.signal.aborted || /cancel/i.test(message)) {
        emitAuthEvent(ctx, {
          type: "login_cancelled",
          providerId,
          providerName: provider.name,
        });
      } else {
        emitAuthEvent(ctx, {
          type: "login_error",
          providerId,
          providerName: provider.name,
          error: message,
        });
      }
    } finally {
      if (activeLoginAbort === abort) {
        activeLoginAbort = null;
        activeProviderId = null;
      }
      clearManualHandlers();
    }
  };

  pi.registerCommand("pi-auth", {
    description: "PiCode internal authentication bridge",
    handler: async (args, ctx) => {
      const trimmed = args.trim();
      const spaceIndex = trimmed.indexOf(" ");
      const subcommand =
        spaceIndex === -1 ? trimmed : trimmed.slice(0, spaceIndex);
      const rest = spaceIndex === -1 ? "" : trimmed.slice(spaceIndex + 1).trim();

      if (subcommand === "list") {
        ctx.modelRegistry.authStorage.reload();
        emitAuthEvent(ctx, {
          type: "providers_snapshot",
          providers: collectProviders(ctx),
        });
        return;
      }

      if (subcommand === "reload") {
        ctx.modelRegistry.authStorage.reload();
        await ctx.modelRegistry.refresh();
        emitAuthEvent(ctx, {
          type: "providers_snapshot",
          providers: collectProviders(ctx),
        });
        return;
      }

      if (subcommand === "cancel") {
        cancelActiveLogin(ctx);
        return;
      }

      if (subcommand === "manual-code") {
        if (!rest) return;
        try {
          const decoded = decodeBase64Url(rest);
          manualCodeResolver?.(decoded);
          clearManualHandlers();
        } catch (error) {
          manualCodeRejecter?.(
            error instanceof Error ? error : new Error(String(error)),
          );
          clearManualHandlers();
        }
        return;
      }

      if (subcommand === "logout") {
        if (!rest) return;
        ctx.modelRegistry.authStorage.logout(rest);
        await ctx.modelRegistry.refresh();
        emitAuthEvent(ctx, {
          type: "logout_success",
          providerId: rest,
          providers: collectProviders(ctx),
        });
        return;
      }

      if (subcommand === "login") {
        if (!rest) return;
        // Run async without awaiting in the slash-command handler so the RPC
        // `prompt` response returns immediately (avoiding 30s RPC timeouts)
        // while login events and /pi-auth cancel / manual-code remain responsive.
        void runOAuthLogin(ctx, rest);
      }
    },
  });

  pi.registerCommand("pi-complete", {
    description: "PiCode internal single-shot completion using Pi ModelRegistry",
    handler: async (args, ctx) => {
      let requestId = "";
      try {
        const parsed = JSON.parse(decodeBase64Url(args.trim())) as {
          requestId?: string;
          provider?: string;
          modelId?: string;
          prompt?: string;
          thinkingLevel?: string;
        };
        requestId = String(parsed.requestId || "");
        const provider = String(parsed.provider || "").trim();
        const modelId = String(parsed.modelId || "").trim();
        const prompt = String(parsed.prompt || "");
        const thinkingLevel = String(parsed.thinkingLevel || "off");

        if (!requestId || !provider || !modelId) {
          if (requestId) {
            emitCompleteEvent(ctx, {
              requestId,
              error: "缺少模型或请求参数。",
            });
          }
          return;
        }

        const model = ctx.modelRegistry.find(provider, modelId);
        if (!model) {
          emitCompleteEvent(ctx, {
            requestId,
            error: `当前会话未找到模型 ${provider}/${modelId}。`,
          });
          return;
        }

        const auth = await ctx.modelRegistry.getApiKeyAndHeaders(model);
        if (!auth.ok) {
          emitCompleteEvent(ctx, {
            requestId,
            error: auth.error || `模型 ${provider} 缺少有效凭据。`,
          });
          return;
        }

        const piAi = await import("@earendil-works/pi-ai/compat");
        const apiProvider = piAi.getApiProvider(model.api);
        if (!apiProvider) {
          emitCompleteEvent(ctx, {
            requestId,
            error: `不支持的 API 类型：${String(model.api)}`,
          });
          return;
        }

        const stream = apiProvider.streamSimple(
          model,
          {
            messages: [
              {
                role: "user",
                content: prompt,
                timestamp: Date.now(),
              },
            ],
          },
          {
            apiKey: auth.apiKey,
            headers: auth.headers,
            maxTokens: 2048,
            reasoning:
              thinkingLevel && thinkingLevel !== "off"
                ? (thinkingLevel as never)
                : undefined,
          },
        );

        const message = await stream.result();
        if (message.stopReason === "error" || message.errorMessage) {
          emitCompleteEvent(ctx, {
            requestId,
            error: message.errorMessage || "模型调用失败。",
          });
          return;
        }

        const output = (message.content || [])
          .filter(
            (block): block is { type: "text"; text: string } =>
              Boolean(block) &&
              typeof block === "object" &&
              block.type === "text" &&
              typeof block.text === "string",
          )
          .map((block) => block.text)
          .join("\n")
          .trim();

        if (!output) {
          emitCompleteEvent(ctx, {
            requestId,
            error: "模型已响应，但未返回可显示的文本。",
          });
          return;
        }

        emitCompleteEvent(ctx, { requestId, output });
      } catch (error) {
        if (requestId) {
          emitCompleteEvent(ctx, {
            requestId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    try {
      ctx.modelRegistry.authStorage.reload();
      emitAuthEvent(ctx, {
        type: "providers_snapshot",
        providers: collectProviders(ctx),
      });
    } catch {
      // Best-effort warmup; UI can query /pi-auth list explicitly.
    }
  });

  pi.on("session_shutdown", async () => {
    cancelActiveLogin();
  });
}

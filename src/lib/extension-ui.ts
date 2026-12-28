import type { ExtensionUiRequest } from './types';

const permissionRequestTitle = 'Pi 请求权限';
const authRequestPrefixes = ['[picode-auth:select]', '[picode-auth:input]'];
const interactiveMethods = new Set(['select', 'confirm', 'input', 'editor']);

export function isAuthExtensionRequest(
  request: ExtensionUiRequest | null | undefined,
): boolean {
  const title = String(request?.title || '');
  return authRequestPrefixes.some((prefix) => title.startsWith(prefix));
}

export function stripAuthRequestPrefix(title?: string): string {
  const raw = String(title || '');
  for (const prefix of authRequestPrefixes) {
    if (raw.startsWith(prefix)) return raw.slice(prefix.length).trim();
  }
  return raw.trim();
}

/** Only these RPC extension methods require a blocking user response. */
export function isInteractiveExtensionRequest(
  request: ExtensionUiRequest | null | undefined,
): boolean {
  return Boolean(request && interactiveMethods.has(request.method));
}

export function isPermissionRequest(
  request: ExtensionUiRequest | null | undefined,
): boolean {
  return Boolean(
    request?.method === 'select' &&
      String(request.title || '').trimStart().startsWith(permissionRequestTitle),
  );
}

export function permissionRequestDetails(request: ExtensionUiRequest): {
  action: string;
  detail: string;
} {
  const title = String(request.title || '').replace(/\r\n/g, '\n');
  const body = title.slice(title.indexOf(permissionRequestTitle) + permissionRequestTitle.length).trim();
  const lines = body.split('\n');
  const summary = lines.shift()?.trim() || '';
  const separator = summary.indexOf(' · ');

  if (separator >= 0) {
    return {
      action: summary.slice(0, separator).trim() || '执行受保护操作',
      detail: [summary.slice(separator + 3), ...lines].join('\n').trim(),
    };
  }

  return {
    action: summary || '执行受保护操作',
    detail: lines.join('\n').trim() || String(request.message || '').trim(),
  };
}

export type PermissionModeId = 'ask' | 'read-only' | 'full-access';

export interface PermissionRiskAssessment {
  level: 'normal' | 'high';
  reasons: string[];
}

const HIGH_RISK_BASH_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\brm\s+(?:-[^\s]*[rf][^\s]*\s+|[^\n]*--(?:recursive|force))/i,
    reason: '包含递归或强制删除命令',
  },
  {
    pattern: /\b(?:Remove-Item|ri|del|erase)\b[^\n]*(?:-Recurse|-Force|\/s|\/q)/i,
    reason: '包含递归或强制删除命令',
  },
  {
    pattern: /\b(?:sudo|doas|su\s+-|runas)\b/i,
    reason: '包含提权执行命令',
  },
  {
    pattern: /\bgit\s+(?:push\b[^\n]*(?:--force(?:-with-lease)?|\s-f\b)|reset\s+--hard|clean\s+-[^\s]*f)/i,
    reason: '包含不可逆的 Git 覆盖或清理操作',
  },
  {
    pattern: /\b(?:curl|wget)\b[^\n]*\|\s*(?:sh|bash|zsh|fish|pwsh|powershell|python|node)\b/i,
    reason: '直接通过管道执行远程脚本',
  },
  {
    pattern: /\b(?:chmod\s+(?:-R\s+)?(?:777|a\+[rwx]+)|chown\s+-R)\b/i,
    reason: '大范围修改文件权限或所有者',
  },
  {
    pattern: /\b(?:mkfs(?:\.[a-z0-9]+)?|dd\s+if=|diskutil\s+erase|shutdown|reboot|halt|killall\s+-9)\b/i,
    reason: '包含系统级破坏性命令',
  },
  {
    pattern: /\r|\n|&&|\|\||;|\||(?:^|\s)[12]?>>?|\$\(|`/u,
    reason: '包含多条命令串联、管道或重定向',
  },
];

const SENSITIVE_PATH_PATTERN =
  /(?:^|[\\/])(?:\.env(?:\.(?!example\b|sample\b|template\b)[\w.-]+)?|\.ssh(?:[\\/]|$)|id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$|\.aws[\\/]credentials$|\.npmrc$|\.pypirc$|\.netrc$|\.git[\\/](?:config|hooks(?:[\\/]|$))|(?:settings|models)\.json$|secrets?\.[\w.-]+$|credentials\.[\w.-]+$)/i;

/**
 * Classifies a permission prompt into normal vs high risk so the UI can warn
 * clearly before approving destructive shell commands or sensitive file edits.
 */
export function assessPermissionRisk(action: string, detail: string): PermissionRiskAssessment {
  const reasons: string[] = [];
  const text = `${detail || ''}`.trim();
  if (!text) return { level: 'normal', reasons };

  const isCommand = /命令|bash|exec|shell|terminal/i.test(action);
  if (isCommand) {
    for (const rule of HIGH_RISK_BASH_PATTERNS) {
      if (rule.pattern.test(text) && !reasons.includes(rule.reason)) {
        reasons.push(rule.reason);
      }
    }
  }

  if (SENSITIVE_PATH_PATTERN.test(text) && !reasons.includes('涉及敏感配置或凭证文件')) {
    reasons.push('涉及敏感配置或凭证文件');
  }

  return {
    level: reasons.length > 0 ? 'high' : 'normal',
    reasons,
  };
}

export function normalizePermissionMode(mode?: string | null): PermissionModeId {
  if (mode === 'read-only' || mode === 'full-access' || mode === 'ask') return mode;
  return 'ask';
}

export const PERMISSION_MODES: ReadonlyArray<{
  id: PermissionModeId;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'ask',
    label: '请求确认',
    shortLabel: '请求确认',
    description: '读取和搜索自动允许；修改文件或执行命令前询问。',
  },
  {
    id: 'read-only',
    label: '只读模式',
    shortLabel: '只读',
    description: '仅允许读取、搜索和列出文件；阻止修改及命令执行。',
  },
  {
    id: 'full-access',
    label: '完全访问',
    shortLabel: '完全访问',
    description: '不显示确认，直接执行 Pi 的全部工具操作。',
  },
];

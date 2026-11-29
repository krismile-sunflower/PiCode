import type { PermissionMode } from './types';

export interface WorkflowPreset {
  id: 'build' | 'architect' | 'review' | 'fast';
  label: string;
  description: string;
  mode: 'build' | 'plan';
  thinkingLevel: string;
  permissionMode: PermissionMode;
}

export const WORKFLOW_PRESETS: readonly WorkflowPreset[] = [
  {
    id: 'build',
    label: '日常开发',
    description: '构建模式 + 中等思考 + 修改前请求确认',
    mode: 'build',
    thinkingLevel: 'medium',
    permissionMode: 'ask',
  },
  {
    id: 'architect',
    label: '深度架构',
    description: '只读计划模式 + 高强度推理，先出完整方案',
    mode: 'plan',
    thinkingLevel: 'high',
    permissionMode: 'read-only',
  },
  {
    id: 'review',
    label: '只读审查',
    description: '只读权限 + 中等思考，安全审阅代码与文档',
    mode: 'plan',
    thinkingLevel: 'medium',
    permissionMode: 'read-only',
  },
  {
    id: 'fast',
    label: '快速问答',
    description: '构建模式 + 关闭思考，低延迟即时响应',
    mode: 'build',
    thinkingLevel: 'off',
    permissionMode: 'ask',
  },
];

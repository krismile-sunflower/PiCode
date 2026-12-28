import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CommandCenterView } from './CommandCenterView';
import { appStore } from '../../app/store';
import { controller } from '../../app/controller';

describe('CommandCenterView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    appStore.update({
      view: 'command-center',
      hasActivePiSession: true,
      liveInstances: [{ pid: 101, projectPath: 'd:/work/demo' }],
      workspace: { path: 'd:/work/demo', noFolder: false },
      extensionUiRequest: null,
      plan: {
        phase: 'build',
        goal: '',
        steps: [],
        updatedAt: '',
      },
      mcpRuntimeStatus: [
        {
          name: 'github',
          status: 'connected',
          toolCount: 4,
          tools: [],
        },
      ],
      automations: [
        {
          id: 'auto-1',
          name: '每日总结',
          prompt: '总结进展',
          projectPath: 'd:/work/demo',
          kind: 'daily',
          minutes: 60,
          time: '09:00',
          enabled: true,
          lastRunAt: 0,
          lastStatus: '',
        },
      ],
      authProviders: [{ id: 'github-copilot', name: 'GitHub Copilot', authType: 'oauth', configured: true }],
    });
  });

  it('renders live KPI metrics from snapshot', () => {
    render(<CommandCenterView snapshot={appStore.getSnapshot()} />);
    expect(screen.getByText('任务指挥台')).toBeInTheDocument();
    expect(screen.getByText('MCP 已接入工具')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('每日总结')).toBeInTheDocument();
  });

  it('surfaces extensionUiRequest in Action Needed card', () => {
    const returnSpy = vi.spyOn(controller, 'returnToChat').mockImplementation(() => {});
    appStore.update({
      extensionUiRequest: {
        id: 'req-1',
        method: 'confirm',
        title: '确认执行脚本',
        message: '将执行构建检查脚本',
      },
    });

    render(<CommandCenterView snapshot={appStore.getSnapshot()} />);
    expect(screen.getByText('确认执行脚本')).toBeInTheDocument();

    fireEvent.click(screen.getByText('前往处理'));
    expect(returnSpy).toHaveBeenCalled();
  });

  it('triggers quick launch actions', () => {
    const chatSpy = vi.spyOn(controller, 'launchChat').mockResolvedValue();
    render(<CommandCenterView snapshot={appStore.getSnapshot()} />);

    fireEvent.click(screen.getByText('通用无文件夹模式'));
    expect(chatSpy).toHaveBeenCalled();
  });
});

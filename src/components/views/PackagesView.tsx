import { useMemo, useState } from 'react';
import { Download, RotateCw, Search } from 'lucide-react';
import { controller } from '../../app/controller';
import type { AppSnapshot, PiPackageInfo } from '../../lib/types';
import { confirmDialog } from '../ConfirmDialog';

function packageKey(value: string): string {
  const bare = value.trim().replace(/^npm:/i, '');
  const version = bare.lastIndexOf('@');
  return (version > 0 ? bare.slice(0, version) : bare).toLowerCase();
}

interface PackageEntry {
  key: string;
  name: string;
  source: string;
  description?: string;
  packageType?: string;
  downloads?: string;
  version?: string;
  installed: boolean;
  enabled: boolean;
}

function PackageRow({
  item,
  installing,
  busy,
  removing,
  onInstall,
}: {
  item: PackageEntry;
  installing: boolean;
  busy: boolean;
  removing: boolean;
  onInstall(): void;
}) {
  const meta = [
    item.packageType,
    item.downloads ? `${item.downloads} 次下载` : '',
    item.installed ? item.source : '',
  ].filter(Boolean);
  return (
    <div className={`catalog-row${item.installed ? ' installed' : ''}`}>
      <div className="catalog-main">
        <div className="catalog-title-row">
          <div className="catalog-name font-mono text-[12px]" title={item.source}>
            {item.name}
          </div>
          {item.installed ? (
            <span className="catalog-tag ok">已安装{item.version ? ` v${item.version}` : ''}</span>
          ) : null}
          {item.installed && !item.enabled ? <span className="catalog-tag warn">已禁用</span> : null}
        </div>
        <div className="catalog-description">{item.description || '该软件包没有提供简介。'}</div>
        {meta.length ? (
          <div className="catalog-meta">
            {meta.map((value) => (
              <span className="catalog-meta-item" key={value}>
                {value}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {item.installed ? (
        <button
          className="catalog-action danger"
          type="button"
          disabled={removing}
          onClick={() => {
            void confirmDialog({ title: `移除 Pi 软件包“${item.source}”？`, confirmLabel: '移除' }).then(
              (ok) => {
                if (ok) void controller.removePackage(item.source);
              },
            );
          }}
        >
          {removing ? '正在移除…' : '移除'}
        </button>
      ) : (
        <button className="catalog-action" type="button" disabled={busy} onClick={onInstall}>
          {installing ? (
            <span>正在安装…</span>
          ) : (
            <>
              <Download size={14} />
              <span>安装</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}

export function PackagesView({ snapshot }: { snapshot: AppSnapshot }) {
  const [packageSource, setPackageSource] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [pendingSource, setPendingSource] = useState('');

  const installed = useMemo(() => snapshot.packages?.packages || [], [snapshot.packages]);
  const results = snapshot.packageSearchResults;

  const entries = useMemo<PackageEntry[]>(() => {
    const installedByKey = new Map<string, PiPackageInfo>();
    for (const item of installed) {
      installedByKey.set(packageKey(item.source), item);
      if (item.name) installedByKey.set(packageKey(item.name), item);
    }
    const catalogKeys = new Set<string>();
    const fromCatalog = results.map((item) => {
      const key = packageKey(item.name);
      catalogKeys.add(key);
      const match = installedByKey.get(key);
      return {
        key,
        name: item.name,
        source: match?.source || `npm:${item.name}`,
        description: item.description || match?.description,
        packageType: item.packageType,
        downloads: item.downloads,
        version: match?.version,
        installed: Boolean(match),
        enabled: match ? match.enabled : true,
      };
    });
    const extras = installed
      .filter(
        (item) =>
          !catalogKeys.has(packageKey(item.source)) &&
          !(item.name && catalogKeys.has(packageKey(item.name))),
      )
      .map((item) => ({
        key: packageKey(item.source),
        name: item.name || item.source,
        source: item.source,
        description: item.description,
        version: item.version,
        installed: true,
        enabled: item.enabled,
      }));
    return [...extras, ...fromCatalog];
  }, [installed, results]);

  const types = [
    'All',
    'Installed',
    ...new Set(entries.map((item) => item.packageType).filter((value): value is string => Boolean(value))),
  ];
  const visible = entries.filter(
    (item) =>
      filter === 'All' || (filter === 'Installed' ? item.installed : item.packageType === filter),
  );
  const installedCount = entries.filter((item) => item.installed).length;

  const status =
    snapshot.packageSearchError ||
    snapshot.packageError ||
    (snapshot.packageSearchLoading || snapshot.packagesLoading
      ? '正在读取软件包…'
      : `显示 ${visible.length} / ${entries.length} 个软件包 · 已安装 ${installedCount} 个`);

  const install = (source: string) => {
    setPendingSource(source);
    void controller.installPackage(source).finally(() => setPendingSource(''));
  };

  return (
    <>
      <section className="pane-section flush">
        <div className="catalog-toolbar">
          <form
            className="catalog-search-wrap"
            onSubmit={(event) => {
              event.preventDefault();
              void controller.searchPackages(query);
            }}
          >
            <Search size={14} />
            <input
              type="search"
              className="catalog-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索官方 Pi 软件包，回车确认"
              aria-label="搜索 Pi 软件包"
            />
          </form>
          <button
            className="catalog-icon-btn"
            type="button"
            title="刷新软件包"
            aria-label="刷新软件包"
            disabled={snapshot.packagesLoading || snapshot.packageSearchLoading}
            onClick={() => {
              void controller.loadPackages(true);
              void controller.searchPackages(query);
            }}
          >
            <RotateCw size={14} />
          </button>
        </div>
        <div className="catalog-filters">
          {types.map((value) => (
            <button
              className={`catalog-filter${filter === value ? ' active' : ''}`}
              type="button"
              key={value}
              onClick={() => setFilter(value)}
            >
              {({ All: '全部', Installed: `已安装${installedCount ? ` ${installedCount}` : ''}` } as Record<
                string,
                string
              >)[value] || value}
            </button>
          ))}
        </div>
        <div
          className={`catalog-status${
            snapshot.packageSearchError || snapshot.packageError
              ? ' border-[color-mix(in_srgb,var(--error)_28%,var(--border))]! text-error! whitespace-normal!'
              : ''
          }`}
        >
          {status}
        </div>
        <div className="catalog-list">
          {visible.map((item) => (
            <PackageRow
              item={item}
              key={item.key || item.source}
              installing={snapshot.packageInstalling && pendingSource === item.source}
              busy={snapshot.packageInstalling}
              removing={snapshot.packageRemovingSource === item.source}
              onInstall={() => install(item.source)}
            />
          ))}
          {!snapshot.packagesLoading && !snapshot.packageSearchLoading && visible.length === 0 ? (
            <div className="catalog-empty">
              {filter === 'Installed' ? '尚未安装全局 Pi 软件包。' : '没有符合当前筛选条件的软件包。'}
            </div>
          ) : null}
        </div>
      </section>

      <section className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">手动添加</div>
            <p className="pane-section-note">目录里没有的来源：npm 包名、Git 仓库或本地路径。</p>
          </div>
        </div>
        <form
          className="flex gap-2 max-compact:flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            const source = packageSource.trim();
            if (!source) return;
            install(source);
            setPackageSource('');
          }}
        >
          <input
            className="settings-text-input min-w-0 flex-1"
            value={packageSource}
            onChange={(event) => setPackageSource(event.target.value)}
            placeholder="npm:包名、git:github.com/用户/仓库或本地路径"
            aria-label="Pi 软件包来源"
          />
          <button
            className="settings-action-btn primary"
            type="submit"
            disabled={!packageSource.trim() || snapshot.packageInstalling}
          >
            {snapshot.packageInstalling ? '正在安装…' : '安装软件包'}
          </button>
        </form>
        <p className="mt-2.5 mb-0 text-[12px] leading-[1.55] text-warning">
          第三方软件包可执行扩展代码。请仅安装你信任的来源。
        </p>
      </section>
    </>
  );
}

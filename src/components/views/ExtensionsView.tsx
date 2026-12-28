import { useState } from 'react';
import { Check, Download, LayoutGrid, RotateCw, Search } from 'lucide-react';
import { controller } from '../../app/controller';
import type { AppSnapshot, PiExtensionInfo } from '../../lib/types';
import { shortenPath } from './shared';

function ExtensionRow({ item, installing }: { item: PiExtensionInfo; installing: boolean }) {
  return (
    <div className={`catalog-row${item.installed ? ' installed' : ''}`}>
      <div className="catalog-main">
        <div className="catalog-title-row">
          <div className="catalog-name">{item.name}</div>
          {item.installed ? <span className="catalog-tag ok">已安装</span> : null}
          {item.requiresDependencies ? <span className="catalog-tag">需要 npm 依赖</span> : null}
        </div>
        <div className="catalog-description">{item.description || 'Pi 扩展'}</div>
        <div className="catalog-meta">
          <span className="catalog-meta-item">{item.category}</span>
          <span className="catalog-meta-item">{item.source}</span>
          {item.installedPath ? (
            <span className="catalog-meta-item" title={item.installedPath}>
              {shortenPath(item.installedPath)}
            </span>
          ) : null}
        </div>
      </div>
      <button
        className={`catalog-action${
          item.installed
            ? ' border-[color-mix(in_srgb,var(--success)_26%,var(--border))]! text-success! cursor-default! opacity-100!'
            : ''
        }`}
        type="button"
        disabled={item.installed || installing}
        onClick={() => void controller.installExtension(item.id)}
      >
        {item.installed ? (
          <>
            <Check size={14} />
            <span>已安装</span>
          </>
        ) : installing ? (
          <span>正在安装…</span>
        ) : (
          <>
            <Download size={14} />
            <span>安装</span>
          </>
        )}
      </button>
    </div>
  );
}

export function ExtensionsView({ snapshot }: { snapshot: AppSnapshot }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const extensions = snapshot.extensions?.extensions || [];
  const categories = [
    'All',
    'Installed',
    ...new Set(extensions.map((item) => item.category).filter((value) => value && value !== 'Installed')),
  ];
  const filtered = extensions.filter((item) => {
    const categoryMatch =
      category === 'All' ||
      (category === 'Installed' && item.installed) ||
      item.category === category;
    const textMatch = `${item.name} ${item.id} ${item.description} ${item.category} ${item.source}`
      .toLowerCase()
      .includes(query.toLowerCase());
    return categoryMatch && textMatch;
  });
  const status =
    snapshot.extensionError ||
    (snapshot.extensionsLoading
      ? '正在加载扩展…'
      : extensions.length
        ? `显示 ${filtered.length} / ${extensions.length} 个扩展 · 安装目录：${
            snapshot.extensions?.installDir || ''
          }`
        : '未找到 Pi 扩展目录，请重新运行 vendor 脚本或在本机安装 Pi。');

  return (
    <div className="pane-section flush">
      <div className="catalog-toolbar">
        <label className="catalog-search-wrap">
          <Search size={14} />
          <input
            type="search"
            className="catalog-search"
            placeholder="搜索扩展"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button
          className="catalog-icon-btn"
          type="button"
          title="刷新扩展"
          aria-label="刷新扩展"
          onClick={() => void controller.loadExtensions(true)}
        >
          <RotateCw size={14} />
        </button>
      </div>
      <div className="catalog-filters">
        {categories.map((value) => (
          <button
            className={`catalog-filter${category === value ? ' active' : ''}`}
            type="button"
            key={value}
            onClick={() => setCategory(value)}
          >
            {({ All: '全部', Installed: '已安装' } as Record<string, string>)[value] || value}
          </button>
        ))}
      </div>
      <div
        className={`catalog-status${
          snapshot.extensionError
            ? ' border-[color-mix(in_srgb,var(--error)_28%,var(--border))]! text-error! whitespace-normal!'
            : ''
        }`}
      >
        {status}
      </div>
      <div className="catalog-list">
        {filtered.map((item) => (
          <ExtensionRow
            item={item}
            installing={snapshot.extensionInstallingId === item.id}
            key={item.id}
          />
        ))}
        {!snapshot.extensionsLoading && filtered.length === 0 ? (
          <div className="catalog-empty">
            <span className="catalog-empty-icon">
              <LayoutGrid size={15} />
            </span>
            <span>没有符合当前筛选条件的扩展。</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

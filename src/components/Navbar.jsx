import React from 'react';
import { FolderOpen, Hammer, RefreshCw, ExternalLink, Bug } from 'lucide-react';
import PackForgeLogo from './PackForgeLogo';

export default function Navbar({
  currentFolder,
  onSelectFolder,
  onRefresh,
  onOpenFolder,
  onOpenBakeModal,
  totalPacks,
  enabledPacksCount,
  loading
}) {
  return (
    <header className="h-14 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-5 flex items-center justify-between z-20 select-none">
      {/* Left: Branding & Folder path */}
      <div className="flex items-center space-x-3 min-w-0">
        <PackForgeLogo className="w-9 h-9 shrink-0 drop-shadow-sm" />
        <div className="min-w-0">
          <div className="flex items-center space-x-2">
            <h1 className="font-bold text-[var(--text-primary)] text-sm tracking-wide truncate">
              PackForge
            </h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
              Minecraft packs
            </span>
          </div>
          <div className="text-xs text-[var(--text-secondary)] flex items-center space-x-1.5 mt-0.5 truncate">
            <span className="shrink-0 text-[11px] text-[var(--text-muted)]">Thư mục:</span>
            <span className="text-[var(--text-primary)] font-mono text-[11px] truncate max-w-[340px]" title={currentFolder}>
              {currentFolder || 'Chưa chọn thư mục'}
            </span>
          </div>
        </div>
      </div>

      {/* Right: Unified Controls */}
      <div className="flex items-center space-x-2 shrink-0">
        <button
          onClick={onSelectFolder}
          disabled={loading}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-medium transition cursor-pointer"
          title="Chọn thư mục khác"
        >
          <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
          <span>Đổi thư mục</span>
        </button>

        <button
          onClick={onRefresh}
          disabled={loading}
          className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition disabled:opacity-50 cursor-pointer"
          title="Tải lại dữ liệu"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-500' : ''}`} />
        </button>

        {currentFolder && onOpenFolder && (
          <button
            onClick={() => onOpenFolder(currentFolder)}
            className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-medium transition cursor-pointer"
            title="Mở thư mục"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            <span>Mở folder</span>
          </button>
        )}

        <button
          onClick={() => window.electronAPI?.openExternalUrl?.('https://github.com/QNA231/Minecraft-Resource-Pack/issues')}
          className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-amber-400 transition cursor-pointer"
          title="Báo lỗi hoặc góp ý trên GitHub"
        >
          <Bug className="w-3.5 h-3.5" />
        </button>

        <div className="h-5 w-px bg-[var(--border-subtle)]" />
        <button
          onClick={onOpenBakeModal}
          disabled={loading || enabledPacksCount === 0}
          className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <Hammer className="w-3.5 h-3.5" />
          <span>Gộp pack ({enabledPacksCount}/{totalPacks})</span>
        </button>
      </div>
    </header>
  );
}

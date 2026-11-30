import React from 'react';
import { Layers, FolderOpen, Hammer, Sparkles, RefreshCw, Package, ExternalLink } from 'lucide-react';

export default function Navbar({ 
  activeStudioMode = 'packs',
  onChangeStudioMode,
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
    <header className="relative h-16 bg-[#16181d] border-b border-[#2a2d36] px-5 flex items-center justify-between z-20 select-none">
      {/* Left: Branding & Folder path */}
      <div className="flex items-center space-x-3 min-w-[280px]">
        <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-inner shrink-0">
          {activeStudioMode === 'packs' ? (
            <Layers className="w-5 h-5" />
          ) : (
            <Package className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center space-x-2">
            <h1 className="font-bold text-gray-100 text-sm tracking-wide truncate">
              {activeStudioMode === 'packs' ? 'Minecraft Resource Pack Studio' : 'Minecraft Mod Studio'}
            </h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
              Fabric & NeoForge
            </span>
          </div>
          <div className="text-xs text-gray-400 flex items-center space-x-1.5 mt-0.5 truncate">
            <span className="shrink-0 text-[11px] text-gray-400">Thư mục:</span>
            <span className="text-gray-300 font-mono text-[11px] truncate max-w-[240px]" title={currentFolder}>
              {currentFolder || 'Chưa chọn thư mục'}
            </span>
          </div>
        </div>
      </div>

      {/* Center: Absolute Pinned Mode Switcher (Never jumps!) */}
      <div className="absolute left-1/2 -translate-x-1/2 flex items-center space-x-1 bg-[#121317] p-1 rounded-xl border border-white/5 shadow-sm">
        <button
          onClick={() => onChangeStudioMode && onChangeStudioMode('packs')}
          className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
            activeStudioMode === 'packs'
              ? 'bg-[#22252e] text-emerald-400 border border-[#333744] shadow-sm'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Resource pack</span>
        </button>

        <button
          onClick={() => onChangeStudioMode && onChangeStudioMode('mods')}
          className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
            activeStudioMode === 'mods'
              ? 'bg-[#22252e] text-emerald-400 border border-[#333744] shadow-sm'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>Modpack</span>
        </button>
      </div>

      {/* Right: Unified Controls (Stable position on both tabs) */}
      <div className="flex items-center space-x-2 shrink-0">
        <button
          onClick={onSelectFolder}
          disabled={loading}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#22252d] hover:bg-[#2c303a] border border-[#373b47] text-gray-300 hover:text-white text-xs font-medium transition cursor-pointer"
          title="Chọn thư mục khác"
        >
          <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
          <span>Đổi thư mục</span>
        </button>

        <button
          onClick={onRefresh}
          disabled={loading}
          className="p-1.5 rounded-lg bg-[#22252d] hover:bg-[#2c303a] border border-[#373b47] text-gray-300 hover:text-white transition disabled:opacity-50 cursor-pointer"
          title="Tải lại dữ liệu"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
        </button>

        {currentFolder && onOpenFolder && (
          <button
            onClick={() => onOpenFolder(currentFolder)}
            className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-[#22252d] hover:bg-[#2c303a] border border-[#373b47] text-gray-300 hover:text-white text-xs font-medium transition cursor-pointer"
            title="Mở thư mục trong Explorer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-gray-400" />
            <span>Mở folder</span>
          </button>
        )}

        {activeStudioMode === 'packs' && (
          <>
            <div className="h-5 w-px bg-[#2f333e]" />
            <button
              onClick={onOpenBakeModal}
              disabled={loading || enabledPacksCount === 0}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-semibold shadow-lg shadow-emerald-950/40 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Hammer className="w-3.5 h-3.5" />
              <span>Bake pack ({enabledPacksCount}/{totalPacks})</span>
            </button>
          </>
        )}
      </div>
    </header>
  );
}

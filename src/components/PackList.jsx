import React, { useState, useRef, useMemo, useEffect } from 'react';
import { animate, stagger } from 'animejs';
import {
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  ChevronsDown,
  CheckSquare,
  Square,
  FileArchive,
  AlertTriangle,
  Search,
  GripVertical,
  Download,
  X,
  Bookmark,
  Plus,
  Trash2,
  ChevronDown,
  Upload
} from 'lucide-react';
import { computePackShadowStats } from '../utils/packAssetUtils';

const PRESET_STORAGE_KEY = 'mc_pack_presets';

export default function PackList({
  packs,
  currentFolder,
  onReorder,
  onToggleEnable,
  onSelectAll,
  onDeselectAll,
  onOpenExport,
  onApplyPreset,
  onImportPackFiles
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [dropPosition, setDropPosition] = useState('below');
  const [editingRankId, setEditingRankId] = useState(null);
  const [rankInputVal, setRankInputVal] = useState('');

  // External file drop state
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);

  // Presets state
  const [presets, setPresets] = useState(() => {
    try {
      const raw = localStorage.getItem(PRESET_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  });
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');

  const containerRef = useRef(null);

  // Subtle Anime.js stagger when pack count changes or preset is applied
  const triggerListAnimation = () => {
    if (!containerRef.current) return;
    const cards = containerRef.current.querySelectorAll('[data-pack-card]');
    if (!cards.length) return;
    animate(cards, {
      opacity: [0.5, 1],
      translateY: [6, 0],
      duration: 180,
      delay: stagger(14, { from: 'first' }),
      ease: 'outQuad'
    });
  };

  useEffect(() => {
    if (packs.length > 0 && packs.length <= 40) {
      triggerListAnimation();
    }
  }, [packs.length]);

  const savePresetsToStorage = (next) => {
    setPresets(next);
    try {
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    } catch (e) {}
  };

  const handleSavePreset = () => {
    const cleanName = newPresetName.trim();
    if (!cleanName || packs.length === 0) return;
    const entry = {
      id: Date.now().toString(),
      name: cleanName,
      items: packs.map(p => ({ fileName: p.fileName, enabled: p.enabled }))
    };
    const next = [entry, ...presets.filter(p => p.name.toLowerCase() !== cleanName.toLowerCase())];
    savePresetsToStorage(next);
    setNewPresetName('');
    setSavingPreset(false);
    setPresetMenuOpen(false);
  };

  const handleDeletePreset = (id, e) => {
    e.stopPropagation();
    savePresetsToStorage(presets.filter(p => p.id !== id));
  };

  // Detect Fresh Animations stacking issue
  const baseFaIndex = packs.findIndex(p => p.enabled && p.name.toLowerCase().includes('freshanimations_'));
  const extensionsBelowBase = packs.filter((p, idx) => {
    if (!p.enabled) return false;
    const lower = p.name.toLowerCase();
    const isExtension = lower.startsWith('fa+') || lower.includes('assorted allays x fa') || lower.includes('revamped+fa');
    return isExtension && baseFaIndex !== -1 && idx > baseFaIndex;
  });

  // Detect packs 100% shadowed by higher-priority packs
  const shadowStats = useMemo(() => computePackShadowStats(packs), [packs]);

  const filteredPacks = packs.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const moveItem = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= packs.length || fromIdx === toIdx) return;
    const updated = [...packs];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    onReorder(updated);
  };

  const handleRankJumpSubmit = (fromIdx) => {
    const targetRank = parseInt(rankInputVal, 10);
    if (!isNaN(targetRank) && targetRank >= 1 && targetRank <= packs.length) {
      moveItem(fromIdx, targetRank - 1);
    }
    setEditingRankId(null);
    setRankInputVal('');
  };

  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    setDragOverIndex(index);
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(index));
    } catch (err) {}
  };

  // Global dragend/drop cleanup so cards can never get stuck in faded dragged state
  useEffect(() => {
    if (draggedIndex === null) return;
    const clearDrag = () => {
      setDraggedIndex(null);
      setDragOverIndex(null);
      setIsExternalDragOver(false);
    };
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
    };
  }, [draggedIndex]);

  const commitReorderDrop = (fromIdx, targetIdx, pos) => {
    if (fromIdx === null || targetIdx === null) return;
    const insertGap = pos === 'above' ? targetIdx : targetIdx + 1;
    const finalTarget = fromIdx < insertGap ? insertGap - 1 : insertGap;
    if (finalTarget !== fromIdx) {
      moveItem(fromIdx, finalTarget);
    }
  };

  const handleContainerDragOver = (e) => {
    e.preventDefault();
    if (e.dataTransfer?.types?.includes('Files') && draggedIndex === null) {
      setIsExternalDragOver(true);
      return;
    }
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const topDist = e.clientY - rect.top;
    const botDist = rect.bottom - e.clientY;
    if (topDist < 60) {
      containerRef.current.scrollTop -= Math.max(3, (60 - topDist) / 2);
    } else if (botDist < 60) {
      containerRef.current.scrollTop += Math.max(3, (60 - botDist) / 2);
    }
  };

  const handleContainerDrop = async (e) => {
    e.preventDefault();
    if (draggedIndex !== null) {
      if (dragOverIndex !== null) {
        commitReorderDrop(draggedIndex, dragOverIndex, dropPosition);
      }
      setDraggedIndex(null);
      setDragOverIndex(null);
      return;
    }
    if (e.dataTransfer?.files?.length > 0) {
      setIsExternalDragOver(false);
      const filePaths = Array.from(e.dataTransfer.files)
        .map(f => f.path)
        .filter(p => p && p.toLowerCase().endsWith('.zip'));
      if (filePaths.length > 0 && onImportPackFiles) {
        await onImportPackFiles(filePaths);
      }
    }
  };

  const handleItemDragOver = (e, index) => {
    e.preventDefault();
    if (draggedIndex === null) return;
    e.dataTransfer.dropEffect = 'move';
    const targetRect = e.currentTarget.getBoundingClientRect();
    const relY = e.clientY - targetRect.top;
    setDragOverIndex(index);
    setDropPosition(relY < targetRect.height / 2 ? 'above' : 'below');
  };

  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    e.stopPropagation();
    if (draggedIndex === null) return;
    commitReorderDrop(draggedIndex, targetIndex, dropPosition);
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
    setIsExternalDragOver(false);
  };

  return (
    <div
      className="relative flex flex-col h-full bg-[var(--bg-surface)] select-none overflow-hidden transition-colors"
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsExternalDragOver(false);
      }}
    >
      {/* External zip drop overlay */}
      {isExternalDragOver && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleContainerDrop}
          onDragLeave={() => setIsExternalDragOver(false)}
          className="absolute inset-0 z-30 bg-emerald-500/15 backdrop-blur-[2px] border-2 border-dashed border-emerald-500 flex flex-col items-center justify-center p-4 text-center"
        >
          <Upload className="w-8 h-8 text-emerald-500 mb-2" />
          <div className="text-xs font-bold text-[var(--text-primary)]">Thả tệp .zip để thêm vào thư mục</div>
          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate max-w-full">{currentFolder}</div>
        </div>
      )}

      {/* Header & Controls */}
      <div className="p-3 border-b border-[var(--border-subtle)] space-y-2 bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between flex-wrap gap-1">
          <div className="flex items-center space-x-1.5 min-w-0">
            <span className="font-bold text-[var(--text-primary)] text-xs tracking-wide truncate">
              Thứ tự ưu tiên
            </span>
            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[var(--bg-muted)] text-[var(--text-secondary)]">
              {packs.length}
            </span>
          </div>

          <div className="flex items-center space-x-1.5 text-[11px] text-[var(--text-secondary)]">
            {/* Presets dropdown */}
            <div className="relative">
              <button
                onClick={() => setPresetMenuOpen(!presetMenuOpen)}
                className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-strong)] font-medium transition cursor-pointer"
                title="Lưu hoặc chuyển nhanh hồ sơ thứ tự pack"
              >
                <Bookmark className="w-2.5 h-2.5 text-blue-500" />
                <span>Preset</span>
                <ChevronDown className="w-2.5 h-2.5" />
              </button>

              {presetMenuOpen && (
                <div className="absolute left-0 mt-1 w-56 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-2xl z-40 p-2 space-y-2">
                  {savingPreset ? (
                    <div className="flex items-center space-x-1">
                      <input
                        type="text"
                        autoFocus
                        placeholder="Tên preset..."
                        value={newPresetName}
                        onChange={(e) => setNewPresetName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSavePreset();
                          if (e.key === 'Escape') setSavingPreset(false);
                        }}
                        className="flex-1 px-2 py-1 rounded bg-[var(--bg-app)] border border-[var(--border-strong)] text-[11px] text-[var(--text-primary)] outline-none"
                      />
                      <button
                        onClick={handleSavePreset}
                        className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium cursor-pointer"
                      >
                        Lưu
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setSavingPreset(true)}
                      disabled={packs.length === 0}
                      className="w-full flex items-center space-x-1.5 px-2 py-1.5 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-[11px] font-semibold transition cursor-pointer disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Lưu bộ hiện tại làm preset</span>
                    </button>
                  )}

                  {presets.length === 0 ? (
                    <div className="text-[11px] text-[var(--text-muted)] text-center py-2">
                      Chưa có preset nào
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {presets.map(pr => (
                        <div
                          key={pr.id}
                          onClick={() => {
                            if (onApplyPreset) onApplyPreset(pr);
                            setPresetMenuOpen(false);
                            setTimeout(triggerListAnimation, 30);
                          }}
                          className="flex items-center justify-between px-2 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer"
                        >
                          <span className="truncate pr-2">{pr.name}</span>
                          <button
                            onClick={(e) => handleDeletePreset(pr.id, e)}
                            className="p-0.5 text-[var(--text-muted)] hover:text-red-500 transition"
                            title="Xóa preset"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {onOpenExport && (
              <button
                onClick={onOpenExport}
                className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-emerald-400 border border-emerald-500/25 font-medium transition cursor-pointer"
                title="Xuất danh sách thứ tự"
              >
                <Download className="w-2.5 h-2.5" />
                <span>Xuất</span>
              </button>
            )}
            <button
              onClick={onSelectAll}
              className="hover:text-emerald-500 transition cursor-pointer"
              title="Kích hoạt tất cả pack"
            >
              Chọn hết
            </button>
            <span>•</span>
            <button
              onClick={onDeselectAll}
              className="hover:text-red-500 transition cursor-pointer"
              title="Bỏ chọn tất cả pack"
            >
              Bỏ
            </button>
          </div>
        </div>

        {/* Search with quick clear button */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Tìm pack..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-7 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-emerald-500/60"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2 top-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer"
              title="Xóa tìm kiếm"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Fresh Animations stacking warning */}
        {extensionsBelowBase.length > 0 && (
          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start space-x-2 text-[11px] text-amber-300 leading-snug">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Lưu ý Fresh Animations:</span> {extensionsBelowBase.length} pack mở rộng đang nằm dưới bản gốc.
            </div>
          </div>
        )}
      </div>

      {/* List */}
      <div
        ref={containerRef}
        onDragOver={handleContainerDragOver}
        onDrop={handleContainerDrop}
        className="flex-1 overflow-y-auto p-2 space-y-1.5 scroll-smooth"
      >
        {filteredPacks.length === 0 ? (
          <div className="text-center py-12 text-[var(--text-muted)] text-xs space-y-1">
            <div>Không tìm thấy resource pack nào</div>
            <div className="text-[11px] opacity-75">Kéo thả tệp .zip vào đây để thêm nhanh</div>
          </div>
        ) : (
          filteredPacks.map((pack) => {
            const actualIndex = packs.findIndex(p => p.id === pack.id);
            const isTop = actualIndex === 0;
            const isBottom = actualIndex === packs.length - 1;
            const isEditingRank = editingRankId === pack.id;
            const isHoverTarget = dragOverIndex === actualIndex;
            const shadowInfo = shadowStats.get(pack.id);

            return (
              <div
                key={pack.id}
                data-pack-card
                draggable
                onDragStart={(e) => handleDragStart(e, actualIndex)}
                onDragOver={(e) => handleItemDragOver(e, actualIndex)}
                onDrop={(e) => handleDrop(e, actualIndex)}
                onDragEnd={handleDragEnd}
                className={`group relative flex items-center p-2 rounded-lg border transition-all ${
                  pack.enabled
                    ? 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border-[var(--border-subtle)] text-[var(--text-primary)] shadow-sm'
                    : 'bg-[var(--bg-app)] opacity-60 border-[var(--border-subtle)] text-[var(--text-muted)]'
                } ${draggedIndex === actualIndex ? 'opacity-30 border-emerald-500' : ''} ${
                  isHoverTarget && dropPosition === 'above' ? 'border-t-2 border-t-emerald-500' : ''
                } ${
                  isHoverTarget && dropPosition === 'below' ? 'border-b-2 border-b-emerald-500' : ''
                }`}
              >
                {/* Drag handle */}
                <div
                  className="cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-primary)] mr-1 shrink-0"
                  title="Kéo thả để đổi thứ tự"
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </div>

                {/* Priority Rank badge / Quick Rank Input */}
                {isEditingRank ? (
                  <input
                    type="number"
                    min="1"
                    max={packs.length}
                    autoFocus
                    value={rankInputVal}
                    onChange={(e) => setRankInputVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRankJumpSubmit(actualIndex);
                      if (e.key === 'Escape') setEditingRankId(null);
                    }}
                    onBlur={() => handleRankJumpSubmit(actualIndex)}
                    className="w-7 h-6 rounded text-center text-[10px] font-bold bg-[var(--bg-app)] text-emerald-400 border border-emerald-500 mr-1.5 shrink-0 outline-none shadow-sm"
                  />
                ) : (
                  <button
                    onClick={() => {
                      setEditingRankId(pack.id);
                      setRankInputVal(String(actualIndex + 1));
                    }}
                    title="Nhập số thứ tự nhảy nhanh"
                    className={`w-6 h-6 rounded flex items-center justify-center text-[10px] font-bold mr-1.5 shrink-0 transition cursor-pointer hover:ring-1 hover:ring-emerald-500/60 ${
                      actualIndex === 0
                        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                        : actualIndex < 3
                        ? 'bg-blue-500/15 text-blue-400 border border-blue-500/25'
                        : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    #{actualIndex + 1}
                  </button>
                )}

                {/* Pack Icon */}
                <div className="w-8 h-8 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] overflow-hidden shrink-0 mr-2 flex items-center justify-center">
                  {pack.icon ? (
                    <img src={pack.icon} alt="" className="w-full h-full object-cover pixelated" />
                  ) : (
                    <FileArchive className="w-4 h-4 text-[var(--text-muted)]" />
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0 pr-1">
                  <div
                    className="text-xs font-semibold truncate text-[var(--text-primary)]"
                    title={pack.name.replace(/§[0-9a-fk-or]/gi, '').trim() || pack.name}
                  >
                    {pack.name.replace(/§[0-9a-fk-or]/gi, '').trim() || pack.name}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)] mt-0.5 whitespace-nowrap truncate font-medium flex items-center space-x-1">
                    <span className="font-mono">{pack.fileCount.toLocaleString()}</span>
                    <span>tệp</span>
                    <span className="opacity-50">•</span>
                    <span className="font-mono">{(pack.size / (1024 * 1024)).toFixed(1)}</span>
                    <span>mb</span>
                    {pack.enabled && shadowInfo?.isFullyShadowed && (
                      <span
                        className="ml-1 px-1 py-0.2 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[9px] font-semibold"
                        title="Toàn bộ tài nguyên của pack này đang bị các pack phía trên đè 100%, bạn có thể tắt bớt để game nạp nhanh hơn"
                      >
                        Bị đè 100%
                      </span>
                    )}
                  </div>
                </div>

                {/* Controls: Enable/Disable + 2x2 Navigation Grid */}
                <div className="flex items-center space-x-1 shrink-0">
                  <button
                    onClick={() => onToggleEnable(pack.id)}
                    className="p-1 text-[var(--text-muted)] hover:text-emerald-500 transition cursor-pointer"
                    title={pack.enabled ? 'Tắt pack này' : 'Bật pack này'}
                  >
                    {pack.enabled ? (
                      <CheckSquare className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-0.5 bg-[var(--bg-app)] p-0.5 rounded border border-[var(--border-subtle)]">
                    <button
                      onClick={() => moveItem(actualIndex, 0)}
                      disabled={isTop}
                      className="w-5 h-5 flex items-center justify-center text-[var(--text-secondary)] hover:text-emerald-500 disabled:opacity-20 hover:bg-[var(--bg-hover)] rounded transition cursor-pointer disabled:cursor-not-allowed"
                      title="Lên đầu danh sách (#1)"
                    >
                      <ChevronsUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => moveItem(actualIndex, e.shiftKey ? Math.max(0, actualIndex - 5) : actualIndex - 1)}
                      disabled={isTop}
                      className="w-5 h-5 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-20 hover:bg-[var(--bg-hover)] rounded transition cursor-pointer disabled:cursor-not-allowed"
                      title="Lên 1 nấc (Shift: 5 nấc)"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => moveItem(actualIndex, packs.length - 1)}
                      disabled={isBottom}
                      className="w-5 h-5 flex items-center justify-center text-[var(--text-secondary)] hover:text-amber-500 disabled:opacity-20 hover:bg-[var(--bg-hover)] rounded transition cursor-pointer disabled:cursor-not-allowed"
                      title="Xuống cuối danh sách"
                    >
                      <ChevronsDown className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => moveItem(actualIndex, e.shiftKey ? Math.min(packs.length - 1, actualIndex + 5) : actualIndex + 1)}
                      disabled={isBottom}
                      className="w-5 h-5 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-20 hover:bg-[var(--bg-hover)] rounded transition cursor-pointer disabled:cursor-not-allowed"
                      title="Xuống 1 nấc (Shift: 5 nấc)"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

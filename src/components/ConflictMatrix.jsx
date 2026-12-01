import React, { useState, useMemo, useEffect } from 'react';
import {
  HelpCircle,
  Search,
  CheckCircle2,
  Eye,
  Box,
  Sword,
  Palette,
  Volume2,
  Ghost,
  ChevronDown,
  ChevronUp,
  X,
  ArrowUpRight,
  Columns2
} from 'lucide-react';
import { isJunkOrNonPreviewable, classifyAssetCategory } from '../utils/packAssetUtils';

export default function ConflictMatrix({
  packs,
  activeAsset,
  onSelectAssetForPreview,
  onFetchAsset,
  onPromotePackAbove
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showExplanation, setShowExplanation] = useState(false);
  const [displayLimit, setDisplayLimit] = useState(100);

  // Side-by-side comparison state
  const [compareItem, setCompareItem] = useState(null);
  const [selectedLoserIdx, setSelectedLoserIdx] = useState(0);
  const [compareImages, setCompareImages] = useState({ winner: null, loser: null, loading: false });

  // Compute conflicts ONLY between different enabled packs
  const { conflicts } = useMemo(() => {
    const fileMap = new Map();
    const enabledPacks = packs.filter(p => p.enabled);

    enabledPacks.forEach((pack, priorityIndex) => {
      const uniqueFiles = new Set((pack.files || []).map(f => f.replace(/\\/g, '/')));

      uniqueFiles.forEach(filePath => {
        if (isJunkOrNonPreviewable(filePath)) return;
        const lower = filePath.toLowerCase();
        if (lower === 'pack.mcmeta' || lower === 'pack.png') return;

        if (!fileMap.has(lower)) {
          fileMap.set(lower, {
            originalPath: filePath,
            occurrences: []
          });
        }

        const occs = fileMap.get(lower).occurrences;
        if (!occs.some(o => o.packId === pack.id)) {
          occs.push({
            packName: pack.name,
            packId: pack.id,
            priorityIndex
          });
        }
      });
    });

    const conflictList = [];
    fileMap.forEach((val, lowerPath) => {
      if (val.occurrences.length > 1) {
        val.occurrences.sort((a, b) => a.priorityIndex - b.priorityIndex);
        const winner = val.occurrences[0];
        const losers = val.occurrences.slice(1);
        const category = classifyAssetCategory(lowerPath);

        conflictList.push({
          path: val.originalPath,
          lowerPath,
          winner,
          losers,
          totalOccurrences: val.occurrences.length,
          category
        });
      }
    });

    return { conflicts: conflictList };
  }, [packs]);

  const filteredConflicts = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return conflicts.filter((item) => {
      const matchSearch = !q || item.lowerPath.includes(q);
      const matchCategory = categoryFilter === 'all' || item.category === categoryFilter;
      return matchSearch && matchCategory;
    });
  }, [conflicts, searchTerm, categoryFilter]);

  // Fetch side-by-side preview textures when compareItem or selectedLoserIdx changes
  useEffect(() => {
    if (!compareItem || !onFetchAsset || !compareItem.lowerPath.endsWith('.png')) {
      setCompareImages({ winner: null, loser: null, loading: false });
      return;
    }

    const loser = compareItem.losers[selectedLoserIdx] || compareItem.losers[0];
    if (!loser) return;

    let cancelled = false;
    setCompareImages({ winner: null, loser: null, loading: true });

    Promise.all([
      onFetchAsset(compareItem.winner.packId, compareItem.path),
      onFetchAsset(loser.packId, compareItem.path)
    ])
      .then(([wRes, lRes]) => {
        if (cancelled) return;
        setCompareImages({
          winner: wRes?.data || null,
          loser: lRes?.data || null,
          loading: false
        });
      })
      .catch(() => {
        if (!cancelled) setCompareImages({ winner: null, loser: null, loading: false });
      });

    return () => {
      cancelled = true;
    };
  }, [compareItem, selectedLoserIdx]);

  const handleOpenCompare = (item) => {
    if (compareItem && compareItem.lowerPath === item.lowerPath) {
      setCompareItem(null);
      return;
    }
    setSelectedLoserIdx(0);
    setCompareItem(item);
    onSelectAssetForPreview(item.path, item.winner.packId);
  };

  return (
    <div className="flex flex-col h-full bg-[var(--bg-app)] select-none transition-colors">
      {/* Header controls & Quick filters */}
      <div className="p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-[var(--text-primary)] text-xs tracking-wide">
              Bảng phân tích xung đột
            </span>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {conflicts.length.toLocaleString()} tài nguyên trùng
            </span>
          </div>

          <button
            onClick={() => setShowExplanation(!showExplanation)}
            className="flex items-center space-x-1 text-[11px] text-[var(--text-secondary)] hover:text-emerald-500 transition cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Giải thích cơ chế</span>
            {showExplanation ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {showExplanation && (
          <div className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] space-y-1.5 leading-relaxed">
            <div className="font-semibold text-emerald-400">
              Cơ chế xử lý tệp trùng giữa các pack:
            </div>
            <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
              <li>
                <strong className="text-emerald-300">Pack thắng thế:</strong> Pack có số thứ tự nhỏ hơn nằm ở trên sẽ hiển thị trong game.
              </li>
              <li>
                <strong className="text-red-300">Pack bị ghi đè:</strong> Tệp của pack dưới bị che khuất và sẽ tự động được dọn bỏ khi gộp pack.
              </li>
              <li>
                <strong className="text-blue-300">So sánh nhanh:</strong> Bấm nút so sánh trên bất kỳ dòng nào để xem hai bản song song và đẩy pack bạn thích lên trên chỉ với 1 bấm.
              </li>
            </ul>
          </div>
        )}

        {/* Search & Categories */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Tìm tệp trùng..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setDisplayLimit(100);
              }}
              className="w-full pl-8 pr-8 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-emerald-500/60"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer"
                title="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center space-x-1 bg-[var(--bg-elevated)] p-1 rounded-md border border-[var(--border-subtle)] shrink-0 overflow-x-auto">
            {[
              { id: 'all', label: 'Tất cả' },
              { id: 'block', icon: Box, label: 'Khối' },
              { id: 'item', icon: Sword, label: 'Vật phẩm' },
              { id: 'entity', icon: Ghost, label: 'Thực thể' },
              { id: 'gui', icon: Palette, label: 'Giao diện' },
              { id: 'sound', icon: Volume2, label: 'Âm thanh' }
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setCategoryFilter(tab.id);
                    setDisplayLimit(100);
                  }}
                  className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-medium transition shrink-0 cursor-pointer ${
                    categoryFilter === tab.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {Icon && <Icon className="w-3 h-3" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Side-by-Side Visual Comparator Drawer */}
      {compareItem && (
        <div className="mx-3 mt-3 p-3 rounded-xl bg-[var(--bg-elevated)] border border-emerald-500/40 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-1.5 min-w-0">
              <Columns2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="text-xs font-semibold font-mono truncate text-[var(--text-primary)]">
                {compareItem.path}
              </span>
            </div>
            <button
              onClick={() => setCompareItem(null)}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Đóng so sánh"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {compareItem.losers.length > 1 && (
            <div className="flex items-center space-x-1 flex-wrap gap-1 text-[10px]">
              <span className="text-[var(--text-secondary)]">So sánh với pack bị đè:</span>
              {compareItem.losers.map((l, idx) => (
                <button
                  key={l.packId}
                  onClick={() => setSelectedLoserIdx(idx)}
                  className={`px-2 py-0.5 rounded border transition cursor-pointer ${
                    selectedLoserIdx === idx
                      ? 'bg-blue-500/20 border-blue-500/40 text-blue-300 font-semibold'
                      : 'bg-[var(--bg-app)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  #{l.priorityIndex + 1} {l.packName}
                </button>
              ))}
            </div>
          )}

          {compareItem.lowerPath.endsWith('.png') ? (
            <div className="grid grid-cols-2 gap-3">
              {/* Winner side */}
              <div className="p-2.5 rounded-lg bg-[var(--bg-app)] border border-emerald-500/30 flex flex-col items-center space-y-1.5">
                <span className="text-[10px] font-semibold text-emerald-400 truncate max-w-full">
                  Đang thắng (#{compareItem.winner.priorityIndex + 1} {compareItem.winner.packName})
                </span>
                <div className="w-16 h-16 rounded bg-[var(--bg-muted)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden">
                  {compareImages.loading ? (
                    <span className="text-[10px] text-[var(--text-muted)]">...</span>
                  ) : compareImages.winner ? (
                    <img src={compareImages.winner} alt="" className="w-14 h-14 object-contain pixelated" />
                  ) : (
                    <span className="text-[10px] text-[var(--text-muted)]">Trống</span>
                  )}
                </div>
              </div>

              {/* Loser side */}
              {(() => {
                const loser = compareItem.losers[selectedLoserIdx] || compareItem.losers[0];
                return (
                  <div className="p-2.5 rounded-lg bg-[var(--bg-app)] border border-red-500/25 flex flex-col items-center space-y-1.5">
                    <span className="text-[10px] font-semibold text-red-400 truncate max-w-full">
                      Bị ghi đè (#{loser.priorityIndex + 1} {loser.packName})
                    </span>
                    <div className="w-16 h-16 rounded bg-[var(--bg-muted)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden">
                      {compareImages.loading ? (
                        <span className="text-[10px] text-[var(--text-muted)]">...</span>
                      ) : compareImages.loser ? (
                        <img src={compareImages.loser} alt="" className="w-14 h-14 object-contain pixelated" />
                      ) : (
                        <span className="text-[10px] text-[var(--text-muted)]">Trống</span>
                      )}
                    </div>
                    {onPromotePackAbove && (
                      <button
                        onClick={() => {
                          onPromotePackAbove(loser.packId, compareItem.winner.packId);
                          setCompareItem(null);
                        }}
                        className="flex items-center space-x-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold transition cursor-pointer"
                      >
                        <ArrowUpRight className="w-3 h-3" />
                        <span>Đưa lên ưu tiên trên pack thắng</span>
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Tệp không phải ảnh `.png` — bạn có thể đưa pack bị đè lên ưu tiên nếu muốn:</span>
              {onPromotePackAbove && compareItem.losers[0] && (
                <button
                  onClick={() => {
                    const loser = compareItem.losers[selectedLoserIdx] || compareItem.losers[0];
                    onPromotePackAbove(loser.packId, compareItem.winner.packId);
                    setCompareItem(null);
                  }}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold cursor-pointer"
                >
                  Đưa #{(compareItem.losers[selectedLoserIdx] || compareItem.losers[0]).priorityIndex + 1} lên trên
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Conflict List Table */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {filteredConflicts.length === 0 ? (
          <div className="text-center py-16 text-[var(--text-muted)] text-xs">
            {conflicts.length === 0
              ? 'Không có xung đột nào giữa các pack đang chọn.'
              : 'Không có tài nguyên trùng lặp nào khớp với bộ lọc.'}
          </div>
        ) : (
          <>
            {filteredConflicts.slice(0, displayLimit).map((item) => {
              const isCurrentlySelected = activeAsset && activeAsset.path.toLowerCase() === item.lowerPath;
              const isComparing = compareItem && compareItem.lowerPath === item.lowerPath;

              return (
                <div
                  key={item.path}
                  className={`p-3 rounded-lg border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isCurrentlySelected
                      ? 'border-2 border-emerald-500 bg-[var(--bg-elevated)] shadow-sm'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {/* File info */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center space-x-2">
                      <span
                        onClick={() => onSelectAssetForPreview(item.path, item.winner.packId)}
                        className="font-mono text-xs font-semibold text-[var(--text-primary)] hover:text-emerald-500 truncate select-text cursor-pointer"
                      >
                        {item.path}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-[var(--bg-muted)] text-[var(--text-secondary)] border border-[var(--border-subtle)] capitalize shrink-0">
                        {item.category}
                      </span>
                    </div>

                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <div className="flex items-center space-x-1 text-[11px]">
                        <span className="text-[var(--text-muted)]">Thắng:</span>
                        <span className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          <span className="truncate max-w-[180px]">
                            #{item.winner.priorityIndex + 1} {item.winner.packName}
                          </span>
                        </span>
                      </div>

                      {item.losers.length > 0 && (
                        <div className="flex items-center space-x-1 text-[11px]">
                          <span className="text-[var(--text-muted)]">Bị đè:</span>
                          <div className="flex items-center space-x-1 flex-wrap gap-1">
                            {item.losers.slice(0, 3).map((l) => (
                              <span
                                key={l.packId}
                                className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20 text-[10px] truncate max-w-[130px]"
                              >
                                #{l.priorityIndex + 1} {l.packName}
                              </span>
                            ))}
                            {item.losers.length > 3 && (
                              <span className="text-[10px] text-[var(--text-muted)]">
                                +{item.losers.length - 3}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Single action button per row (preview/compare) */}
                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      onClick={() => handleOpenCompare(item)}
                      className={`flex items-center space-x-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                        isComparing
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[var(--bg-muted)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                      }`}
                      title="So sánh ảnh giữa pack thắng và pack bị đè"
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      <span>So sánh</span>
                    </button>
                    <button
                      onClick={() => onSelectAssetForPreview(item.path, item.winner.packId)}
                      className={`p-1.5 rounded-md transition cursor-pointer ${
                        isCurrentlySelected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[var(--bg-muted)] hover:bg-emerald-600 hover:text-white text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                      }`}
                      title="Xem trước 3d"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredConflicts.length > displayLimit && (
              <div className="text-center pt-2">
                <button
                  onClick={() => setDisplayLimit(prev => prev + 100)}
                  className="px-4 py-1.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] font-medium transition cursor-pointer"
                >
                  Xem thêm ({filteredConflicts.length - displayLimit} mục còn lại)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

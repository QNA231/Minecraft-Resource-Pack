import React, { useState, useRef } from 'react';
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
  Sparkles,
  GripVertical,
  Lock,
  Download,
  Hash
} from 'lucide-react';

export default function PackList({
  packs,
  onReorder,
  onToggleEnable,
  onSelectAll,
  onDeselectAll,
  onOpenExport
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [dropPosition, setDropPosition] = useState('below'); // 'above' | 'below'
  const [editingRankId, setEditingRankId] = useState(null);
  const [rankInputVal, setRankInputVal] = useState('');

  const containerRef = useRef(null);

  // Check Fresh Animations stacking rule
  const baseFaIndex = packs.findIndex(p => p.enabled && p.name.toLowerCase().includes('freshanimations_'));
  const extensionsBelowBase = packs.filter((p, idx) => {
    if (!p.enabled) return false;
    const lower = p.name.toLowerCase();
    const isExtension = lower.startsWith('fa+') || lower.includes('assorted allays x fa') || lower.includes('revamped+fa');
    return isExtension && baseFaIndex !== -1 && idx > baseFaIndex;
  });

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
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleContainerDragOver = (e) => {
    e.preventDefault();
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

  const handleItemDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const targetRect = e.currentTarget.getBoundingClientRect();
    const relY = e.clientY - targetRect.top;
    const isAbove = relY < targetRect.height / 2;
    setDragOverIndex(index);
    setDropPosition(isAbove ? 'above' : 'below');
  };

  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    if (draggedIndex === null) return;
    let finalTarget = targetIndex;
    if (dropPosition === 'below' && draggedIndex < targetIndex) {
      finalTarget = targetIndex;
    } else if (dropPosition === 'above' && draggedIndex > targetIndex) {
      finalTarget = targetIndex;
    } else if (dropPosition === 'below') {
      finalTarget = Math.min(packs.length - 1, targetIndex);
    }
    moveItem(draggedIndex, finalTarget);
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  return (
    <div className="flex flex-col h-full bg-[#16181d] border-r border-[#2a2d36] select-none overflow-hidden">
      {/* Header & Controls */}
      <div className="p-3 border-b border-[#2a2d36] space-y-2 bg-[#14161a]">
        <div className="flex items-center justify-between flex-wrap gap-1">
          <div className="flex items-center space-x-1.5 min-w-0">
            <span className="font-bold text-gray-200 text-xs tracking-wide truncate">
              Thứ tự ưu tiên
            </span>
            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[#262a33] text-gray-300">
              {packs.length}
            </span>
          </div>

          <div className="flex items-center space-x-1.5 text-[11px] text-gray-400">
            {onOpenExport && (
              <button
                onClick={onOpenExport}
                className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#20232b] hover:bg-[#282d38] text-emerald-400 border border-emerald-500/20 font-medium transition cursor-pointer"
                title="Xuất danh sách thứ tự để lưu trữ hoặc đối chiếu"
              >
                <Download className="w-2.5 h-2.5" />
                <span>Xuất</span>
              </button>
            )}
            <button 
              onClick={onSelectAll} 
              className="hover:text-emerald-400 transition"
              title="Kích hoạt tất cả pack"
            >
              Chọn hết
            </button>
            <span>•</span>
            <button 
              onClick={onDeselectAll} 
              className="hover:text-red-400 transition"
              title="Bỏ chọn tất cả pack"
            >
              Bỏ
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
          <input
            type="text"
            placeholder="Tìm tên gói pack..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#1f2229] border border-[#323642] text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>

        {/* FA warning banner */}
        {extensionsBelowBase.length > 0 && (
          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start space-x-2 text-[11px] text-amber-300 leading-snug">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Lưu ý Fresh Animations:</span> {extensionsBelowBase.length} pack FA+ đang nằm dưới bản gốc.
            </div>
          </div>
        )}
      </div>

      {/* List */}
      <div 
        ref={containerRef}
        onDragOver={handleContainerDragOver}
        className="flex-1 overflow-y-auto p-2 space-y-1.5 scroll-smooth"
      >
        {filteredPacks.length === 0 ? (
          <div className="text-center py-12 text-gray-500 text-xs">
            Không tìm thấy resource pack nào
          </div>
        ) : (
          filteredPacks.map((pack) => {
            const actualIndex = packs.findIndex(p => p.id === pack.id);
            const isTop = actualIndex === 0;
            const isBottom = actualIndex === packs.length - 1;
            const isEditingRank = editingRankId === pack.id;
            const isHoverTarget = dragOverIndex === actualIndex;

            return (
              <div
                key={pack.id}
                draggable
                onDragStart={(e) => handleDragStart(e, actualIndex)}
                onDragOver={(e) => handleItemDragOver(e, actualIndex)}
                onDrop={(e) => handleDrop(e, actualIndex)}
                onDragEnd={handleDragEnd}
                className={`group relative flex items-center p-2 rounded-lg border transition-all ${
                  pack.enabled 
                    ? 'bg-[#1e2128] hover:bg-[#252932] border-[#2e323d] text-gray-200' 
                    : 'bg-[#181a1f] opacity-55 border-[#23262d] text-gray-400'
                } ${draggedIndex === actualIndex ? 'opacity-30 border-emerald-500' : ''} ${
                  isHoverTarget && dropPosition === 'above' ? 'border-t-2 border-t-emerald-400' : ''
                } ${
                  isHoverTarget && dropPosition === 'below' ? 'border-b-2 border-b-emerald-400' : ''
                }`}
              >
                {/* Drag handle */}
                <div 
                  className="cursor-grab active:cursor-grabbing text-gray-500 hover:text-gray-300 mr-1 shrink-0"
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
                    className="w-7 h-6 rounded text-center text-[10px] font-bold bg-[#14161b] text-emerald-400 border border-emerald-400 mr-1.5 shrink-0 outline-none shadow-sm"
                  />
                ) : (
                  <button
                    onClick={() => {
                      setEditingRankId(pack.id);
                      setRankInputVal(String(actualIndex + 1));
                    }}
                    title="Bấm để nhập số thứ tự trực tiếp (nhảy nhanh)"
                    className={`w-6 h-6 rounded flex items-center justify-center text-[10px] font-bold mr-1.5 shrink-0 transition cursor-pointer hover:ring-1 hover:ring-emerald-400/60 ${
                      actualIndex === 0 
                        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' 
                        : actualIndex < 3 
                          ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' 
                          : 'bg-[#292d37] text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    #{actualIndex + 1}
                  </button>
                )}

                {/* Pack Icon */}
                <div className="w-8 h-8 rounded bg-[#131417] border border-[#303440] overflow-hidden shrink-0 mr-2 flex items-center justify-center">
                  {pack.icon ? (
                    <img 
                      src={pack.icon} 
                      alt="" 
                      className="w-full h-full object-cover pixelated" 
                    />
                  ) : (
                    <FileArchive className="w-4 h-4 text-gray-500" />
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0 pr-1">
                  <div 
                    className="text-xs font-semibold truncate text-gray-100" 
                    title={pack.name.replace(/§[0-9a-fk-or]/gi, '').trim() || pack.name}
                  >
                    {pack.name.replace(/§[0-9a-fk-or]/gi, '').trim() || pack.name}
                  </div>
                  <div className="text-[10px] text-gray-400 mt-0.5 whitespace-nowrap truncate font-medium flex items-center space-x-1">
                    <span className="font-mono text-gray-300">{pack.fileCount.toLocaleString()}</span>
                    <span>tệp</span>
                    <span className="text-gray-600">•</span>
                    <span className="font-mono text-gray-300">{(pack.size / (1024 * 1024)).toFixed(1)}</span>
                    <span>MB</span>
                  </div>
                </div>

                {/* Controls: Enable/Disable + 2x2 Navigation Grid */}
                <div className="flex items-center space-x-1 shrink-0">
                  <button
                    onClick={() => onToggleEnable(pack.id)}
                    className="p-1 text-gray-400 hover:text-emerald-400 transition cursor-pointer"
                    title={pack.enabled ? 'Tắt pack này' : 'Bật pack này'}
                  >
                    {pack.enabled ? (
                      <CheckSquare className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>

                  {/* 2x2 arrow grid */}
                  <div className="grid grid-cols-2 gap-0.5 bg-[#14161b] p-0.5 rounded border border-[#2b2f3a]">
                    <button
                      onClick={() => moveItem(actualIndex, 0)}
                      disabled={isTop}
                      className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-emerald-400 disabled:opacity-20 hover:bg-[#222530] rounded transition cursor-pointer disabled:cursor-not-allowed"
                      title="Lên đầu danh sách (#1 - ưu tiên cao nhất)"
                    >
                      <ChevronsUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => moveItem(actualIndex, e.shiftKey ? Math.max(0, actualIndex - 5) : actualIndex - 1)}
                      disabled={isTop}
                      className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-white disabled:opacity-20 hover:bg-[#222530] rounded transition cursor-pointer disabled:cursor-not-allowed"
                      title="Lên trên 1 nấc (Shift + click: 5 nấc)"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => moveItem(actualIndex, packs.length - 1)}
                      disabled={isBottom}
                      className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-amber-400 disabled:opacity-20 hover:bg-[#222530] rounded transition cursor-pointer disabled:cursor-not-allowed"
                      title="Xuống cuối danh sách (#cuối - ưu tiên thấp nhất)"
                    >
                      <ChevronsDown className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => moveItem(actualIndex, e.shiftKey ? Math.min(packs.length - 1, actualIndex + 5) : actualIndex + 1)}
                      disabled={isBottom}
                      className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-white disabled:opacity-20 hover:bg-[#222530] rounded transition cursor-pointer disabled:cursor-not-allowed"
                      title="Xuống dưới 1 nấc (Shift + click: 5 nấc)"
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

import React, { useState, useMemo } from 'react';
import { 
  AlertCircle, 
  HelpCircle, 
  Search, 
  CheckCircle2, 
  Eye, 
  Filter, 
  Box, 
  Sword, 
  Palette, 
  Volume2, 
  Ghost,
  ChevronDown,
  ChevronUp,
  X
} from 'lucide-react';

export default function ConflictMatrix({ 
  packs, 
  activeAsset,
  onSelectAssetForPreview 
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  // Default CLOSED as requested by user
  const [showExplanation, setShowExplanation] = useState(false);

  // Filter out non-previewable, junk and metadata files
  const isJunkOrNonPreviewable = (p) => {
    const l = p.toLowerCase();
    if (l.includes('__macosx') || l.includes('.ds_store') || l.includes('/._') || l.startsWith('._')) return true;
    if (l.endsWith('.lang') || l.endsWith('.txt') || l.endsWith('.md') || l.includes('readme')) return true;
    if (l.endsWith('.fsh') || l.endsWith('.vsh') || l.endsWith('.glsl') || l.endsWith('.properties') || l.endsWith('.rpo')) return true;
    if (l.endsWith('.mcmeta') || l.endsWith('.bbmodel') || l.endsWith('.schematic') || l.endsWith('.nbt') || l.endsWith('.dat')) return true;
    if (l.endsWith('.jem') || l.endsWith('.jpm') || l.endsWith('.json') || l.endsWith('.ini')) return true;
    return false;
  };

  // Compute conflicts ONLY between different packs
  const { conflicts, totalOverwrittenFiles } = useMemo(() => {
    const fileMap = new Map();
    const enabledPacks = packs.filter(p => p.enabled);

    enabledPacks.forEach((pack, priorityIndex) => {
      // Deduplicate file list inside the same pack
      const uniqueFiles = new Set(pack.files.map(f => f.replace(/\\/g, '/')));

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

        // Avoid adding the same pack multiple times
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
    let overwrittenCount = 0;

    fileMap.forEach((val, lowerPath) => {
      // ONLY A CONFLICT IF 2 OR MORE DIFFERENT PACKS HAVE THIS FILE!
      if (val.occurrences.length > 1) {
        val.occurrences.sort((a, b) => a.priorityIndex - b.priorityIndex);
        const winner = val.occurrences[0];
        const losers = val.occurrences.slice(1);
        overwrittenCount += losers.length;

        let category = 'other';
        if (lowerPath.includes('/textures/block/') || lowerPath.includes('/models/block/')) category = 'block';
        else if (lowerPath.includes('/textures/item/') || lowerPath.includes('/models/item/')) category = 'item';
        else if (lowerPath.includes('/textures/entity/') || lowerPath.includes('/optifine/cem/') || lowerPath.includes('/entity_model_features/')) category = 'entity';
        else if (lowerPath.includes('/textures/gui/')) category = 'gui';
        else if (lowerPath.includes('/sounds/') || lowerPath.endsWith('.ogg')) category = 'sound';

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

    return {
      conflicts: conflictList,
      totalOverwrittenFiles: overwrittenCount
    };
  }, [packs]);

  // Filter conflicts based on search and category
  const filteredConflicts = useMemo(() => {
    return conflicts.filter((item) => {
      const matchSearch = item.path.toLowerCase().includes(searchTerm.toLowerCase());
      const matchCategory = categoryFilter === 'all' || item.category === categoryFilter;
      return matchSearch && matchCategory;
    });
  }, [conflicts, searchTerm, categoryFilter]);

  return (
    <div className="flex flex-col h-full bg-[#121316] select-none">
      {/* Header controls & Quick filters */}
      <div className="p-3 border-b border-[#2a2d36] bg-[#16181d] space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-gray-200 text-xs tracking-wide">
              Bảng phân tích xung đột (Conflicts)
            </span>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {conflicts.length.toLocaleString()} tài nguyên trùng
            </span>
          </div>

          <button
            onClick={() => setShowExplanation(!showExplanation)}
            className="flex items-center space-x-1 text-[11px] text-gray-400 hover:text-emerald-400 transition"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Giải thích cơ chế</span>
            {showExplanation ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Friendly explanation guide box (Default closed) */}
        {showExplanation && (
          <div className="p-3 rounded-lg bg-[#1a1d24] border border-[#2f3340] text-xs text-gray-300 space-y-1.5 leading-relaxed">
            <div className="font-semibold text-emerald-400 flex items-center space-x-1.5">
              <span>💡 Cơ chế hoạt động của Minecraft và ứng dụng khi có file trùng:</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-gray-400 text-[11px] pl-1">
              <li>
                <strong className="text-emerald-300">Pack ở trên (Được chọn / Thắng thế):</strong> Là pack có số thứ tự nhỏ hơn (ưu tiên cao hơn). Texture/model của pack này sẽ được hiển thị trong game.
              </li>
              <li>
                <strong className="text-red-300">Pack ở dưới (Bị ghi đè / Bỏ qua):</strong> Texture của các pack này bị pack trên che khuất, không xuất hiện trong game.
              </li>
              <li>
                <strong className="text-amber-300">Khi gộp (Bake) pack:</strong> Ứng dụng chỉ lấy file của pack thắng thế và bỏ qua file trùng của các pack dưới. Nhờ đó pack sau khi gộp sẽ rất nhẹ, không bị lỗi và nạp game trong tích tắc!
              </li>
              <li>
                <strong className="text-blue-300">Lưu ý:</strong> Bảng này chỉ liệt kê các file bị trùng giữa 2 pack trở lên. Để xem <em>toàn bộ mọi vật phẩm khác trong game</em> (táo, thức ăn, thuốc, sách phép, khiên, giáp...), hãy bấm sang tab <strong>"Kho tài nguyên hợp nhất"</strong>!
              </li>
            </ul>
          </div>
        )}

        {/* Search & Categories */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
            <input
              type="text"
              placeholder="Tìm file tài nguyên trùng (torch, sword, creeper)..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-8 py-1.5 rounded-md bg-[#1f2229] border border-[#323642] text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-emerald-500/50"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-200 p-0.5"
                title="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center space-x-1 bg-[#1f2229] p-1 rounded-md border border-[#323642] shrink-0 overflow-x-auto">
            {[
              { id: 'all', label: 'Tất cả' },
              { id: 'block', icon: Box, label: 'Khối' },
              { id: 'item', icon: Sword, label: 'Vật phẩm' },
              { id: 'entity', icon: Ghost, label: 'Thực thể' },
              { id: 'gui', icon: Palette, label: 'GUI' },
              { id: 'sound', icon: Volume2, label: 'Âm thanh' }
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-medium transition shrink-0 ${
                    categoryFilter === tab.id
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-gray-400 hover:text-gray-200'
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

      {/* Conflict List Table */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {filteredConflicts.length === 0 ? (
          <div className="text-center py-16 text-gray-500 text-xs">
            {conflicts.length === 0 
              ? 'Không có xung đột nào giữa các pack đang chọn.' 
              : 'Không có tài nguyên trùng lặp nào khớp với bộ lọc tìm kiếm.'}
          </div>
        ) : (
          filteredConflicts.slice(0, 150).map((item) => {
            const isCurrentlySelected = activeAsset && activeAsset.path.toLowerCase() === item.path.toLowerCase();

            return (
              <div
                key={item.path}
                className={`p-3 rounded-lg border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isCurrentlySelected
                    ? 'border-2 border-emerald-500 bg-[#1e222a] shadow-lg shadow-emerald-950/30 ring-1 ring-emerald-500/50'
                    : 'border-[#282b36] bg-[#1a1c22] hover:border-[#383d4c] hover:bg-[#1e2028]'
                }`}
              >
                {/* File info */}
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-xs font-semibold text-gray-200 truncate select-text">
                      {item.path}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#252833] text-gray-400 border border-[#333745] capitalize shrink-0">
                      {item.category}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                    {/* Winner Pack */}
                    <div className="flex items-center space-x-1 text-[11px]">
                      <span className="text-gray-400">Được chọn:</span>
                      <span className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                        <CheckCircle2 className="w-3 h-3" />
                        <span className="truncate max-w-[200px]">
                          #{item.winner.priorityIndex + 1} {item.winner.packName}
                        </span>
                      </span>
                    </div>

                    {/* Loser Packs */}
                    {item.losers.length > 0 && (
                      <div className="flex items-center space-x-1 text-[11px]">
                        <span className="text-gray-500">Bị ghi đè:</span>
                        <div className="flex items-center space-x-1 flex-wrap gap-1">
                          {item.losers.slice(0, 3).map((l) => (
                            <span 
                              key={l.packId} 
                              className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20 text-[10px] truncate max-w-[140px]"
                            >
                              #{l.priorityIndex + 1} {l.packName}
                            </span>
                          ))}
                          {item.losers.length > 3 && (
                            <span className="text-[10px] text-gray-500">
                              +{item.losers.length - 3} pack nữa
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Preview Trigger Button */}
                <button
                  onClick={() => onSelectAssetForPreview(item.path, item.winner.packId)}
                  className={`flex items-center space-x-1 px-3 py-1.5 rounded-md text-xs font-medium transition shrink-0 ${
                    isCurrentlySelected
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/40'
                      : 'bg-[#252833] hover:bg-emerald-600/80 text-gray-300 hover:text-white border border-[#383d4c]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Xem Preview</span>
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

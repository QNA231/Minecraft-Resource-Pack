import React, { useState, useMemo } from 'react';
import { 
  Search, 
  Image as ImageIcon, 
  Volume2, 
  Play, 
  Square, 
  Eye, 
  Box, 
  Info,
  Filter,
  Sword,
  Palette,
  Ghost,
  ChevronDown,
  X
} from 'lucide-react';

export default function TextureBrowser({ 
  packs, 
  activeAsset,
  onSelectAssetForPreview, 
  onFetchAsset 
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [displayLimit, setDisplayLimit] = useState(120);
  const [audioPlaying, setAudioPlaying] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);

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

  // Collect all unique previewable assets from enabled packs with winning pack
  const assetCatalog = useMemo(() => {
    const map = new Map();
    const enabledPacks = packs.filter(p => p.enabled);

    enabledPacks.forEach((pack, priorityIndex) => {
      pack.files.forEach(filePath => {
        if (isJunkOrNonPreviewable(filePath)) return;
        const lower = filePath.toLowerCase();
        if (lower === 'pack.mcmeta' || lower === 'pack.png') return;

        // Higher priority pack wins
        if (!map.has(lower)) {
          let type = 'other';
          let category = 'other';

          if (lower.endsWith('.png')) type = 'image';
          else if (lower.endsWith('.ogg')) type = 'audio';
          else if (lower.endsWith('.json') || lower.endsWith('.jem')) type = 'model';

          if (lower.includes('/textures/block/') || lower.includes('/models/block/')) category = 'block';
          else if (lower.includes('/textures/item/') || lower.includes('/models/item/')) category = 'item';
          else if (lower.includes('/textures/entity/') || lower.includes('/optifine/cem/') || lower.includes('/entity_model_features/')) category = 'entity';
          else if (lower.includes('/textures/gui/') || lower.includes('/hud/') || lower.includes('/font/')) category = 'gui';
          else if (lower.includes('/sounds/') || lower.endsWith('.ogg')) category = 'sound';

          map.set(lower, {
            path: filePath,
            name: filePath.split('/').pop(),
            type,
            category,
            packName: pack.name,
            packId: pack.id,
            priorityIndex
          });
        }
      });
    });

    return Array.from(map.values());
  }, [packs]);

  // Filter catalog
  const filteredCatalog = useMemo(() => {
    return assetCatalog.filter((item) => {
      const matchSearch = item.path.toLowerCase().includes(searchTerm.toLowerCase());
      const matchCategory = categoryFilter === 'all' || item.category === categoryFilter;
      return matchSearch && matchCategory;
    });
  }, [assetCatalog, searchTerm, categoryFilter]);

  const handlePlayAudio = async (item) => {
    if (audioPlaying === item.path) {
      setAudioPlaying(null);
      setAudioUrl(null);
      return;
    }

    const res = await onFetchAsset(item.packId, item.path);
    if (res && res.data) {
      setAudioUrl(res.data);
      setAudioPlaying(item.path);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#121316] select-none">
      {/* Header controls & Categories */}
      <div className="p-3 border-b border-[#2a2d36] bg-[#16181d] space-y-2.5">
        <div className="p-2.5 rounded-lg bg-[#1a1d24] border border-[#2f3340] text-xs text-gray-300 flex items-start space-x-2">
          <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <div>
            <strong>Kho Tài Nguyên Hợp Nhất (Catalog):</strong> Đây là toàn bộ danh mục tài nguyên (ảnh, mô hình 3D, âm thanh) có mặt trong gói custom cuối cùng sau khi gộp. Các file text rác (`.lang`, `readme`) đã được lọc bỏ.
          </div>
        </div>

        {/* Search & Categories */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
            <input
              type="text"
              placeholder="Tìm kiếm tài nguyên (sword, torch, creeper, sounds)..."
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
                  onClick={() => { setCategoryFilter(tab.id); setDisplayLimit(120); }}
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

      {/* Grid */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
          {filteredCatalog.slice(0, displayLimit).map((item) => {
            const isCurrentlySelected = activeAsset && activeAsset.path.toLowerCase() === item.path.toLowerCase();

            return (
              <div
                key={item.path}
                className={`p-2.5 rounded-lg border transition-all flex items-center justify-between gap-2 ${
                  isCurrentlySelected
                    ? 'border-2 border-emerald-500 bg-[#1e222a] shadow-lg shadow-emerald-950/30 ring-1 ring-emerald-500/50'
                    : 'border-[#282b36] bg-[#1a1c22] hover:border-[#383d4c] hover:bg-[#1e2028]'
                }`}
              >
                <div className="flex items-center space-x-2 min-w-0 flex-1">
                  <div className="p-1.5 rounded bg-[#252833] text-gray-400 shrink-0">
                    {item.type === 'image' && <ImageIcon className="w-3.5 h-3.5 text-blue-400" />}
                    {item.type === 'audio' && <Volume2 className="w-3.5 h-3.5 text-amber-400" />}
                    {item.type === 'model' && <Box className="w-3.5 h-3.5 text-emerald-400" />}
                    {item.type === 'other' && <Box className="w-3.5 h-3.5 text-gray-400" />}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs text-gray-200 truncate" title={item.path}>
                      {item.name}
                    </div>
                    <div className="text-[10px] text-gray-400 truncate">
                      #{item.priorityIndex + 1} {item.packName}
                    </div>
                  </div>
                </div>

                {/* Action button */}
                <div className="flex items-center space-x-1 shrink-0">
                  {item.type === 'audio' ? (
                    <button
                      onClick={() => handlePlayAudio(item)}
                      className="p-1.5 rounded bg-[#252833] hover:bg-emerald-600/80 text-gray-300 hover:text-white border border-[#383d4c] transition"
                      title={audioPlaying === item.path ? 'Dừng phát' : 'Nghe âm thanh'}
                    >
                      {audioPlaying === item.path ? (
                        <Square className="w-3.5 h-3.5 text-red-400" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                    </button>
                  ) : (
                    <button
                      onClick={() => onSelectAssetForPreview(item.path, item.packId)}
                      className={`p-1.5 rounded transition ${
                        isCurrentlySelected
                          ? 'bg-emerald-600 text-white shadow'
                          : 'bg-[#252833] hover:bg-emerald-600/80 text-gray-300 hover:text-white border border-[#383d4c]'
                      }`}
                      title="Xem trước 3D/2D"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Load more button */}
        {filteredCatalog.length > displayLimit && (
          <div className="pt-2 pb-6 flex justify-center">
            <button
              onClick={() => setDisplayLimit(prev => prev + 120)}
              className="px-4 py-2 rounded-lg bg-[#1f2229] hover:bg-[#282c35] text-xs font-semibold text-gray-200 border border-[#323642] shadow transition flex items-center space-x-1.5"
            >
              <span>Tải thêm tài nguyên ({displayLimit} / {filteredCatalog.length.toLocaleString()})</span>
            </button>
          </div>
        )}
      </div>

      {/* Hidden audio player */}
      {audioUrl && (
        <audio 
          src={audioUrl} 
          autoPlay 
          onEnded={() => { setAudioPlaying(null); setAudioUrl(null); }} 
          className="hidden" 
        />
      )}
    </div>
  );
}

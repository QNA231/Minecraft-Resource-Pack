import React, { useState, useMemo } from 'react';
import {
  Search,
  Image as ImageIcon,
  Volume2,
  Play,
  Square,
  Eye,
  Box,
  HelpCircle,
  Sword,
  Palette,
  Ghost,
  X,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { isJunkOrNonPreviewable, classifyAssetCategory } from '../utils/packAssetUtils';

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
  const [showInfo, setShowInfo] = useState(false);

  const assetCatalog = useMemo(() => {
    const map = new Map();
    const enabledPacks = packs.filter(p => p.enabled);

    enabledPacks.forEach((pack, priorityIndex) => {
      (pack.files || []).forEach(filePath => {
        if (isJunkOrNonPreviewable(filePath)) return;
        const lower = filePath.toLowerCase();
        if (lower === 'pack.mcmeta' || lower === 'pack.png') return;

        if (!map.has(lower)) {
          let type = 'other';
          if (lower.endsWith('.png')) type = 'image';
          else if (lower.endsWith('.ogg')) type = 'audio';
          else if (lower.endsWith('.json') || lower.endsWith('.jem')) type = 'model';

          const category = classifyAssetCategory(lower);

          map.set(lower, {
            path: filePath,
            lowerPath: lower,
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

  const filteredCatalog = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return assetCatalog.filter((item) => {
      const matchSearch = !q || item.lowerPath.includes(q);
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
    <div className="flex flex-col h-full bg-[var(--bg-app)] select-none transition-colors">
      {/* Header controls & Categories */}
      <div className="p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-[var(--text-primary)] text-xs tracking-wide">
              Danh mục tài nguyên hợp nhất
            </span>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-500/15 text-blue-300 border border-blue-500/30">
              {assetCatalog.length.toLocaleString()} tệp
            </span>
          </div>

          <button
            onClick={() => setShowInfo(!showInfo)}
            className="flex items-center space-x-1 text-[11px] text-[var(--text-secondary)] hover:text-blue-500 transition cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Thông tin</span>
            {showInfo ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {showInfo && (
          <div className="p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] leading-relaxed">
            Hiển thị toàn bộ tệp ảnh và âm thanh thắng thế sau khi xếp chồng các pack đang bật. Các tệp văn bản và cấu hình thừa đã được ẩn để duyệt nhanh hơn.
          </div>
        )}

        {/* Search & Categories */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Tìm tài nguyên..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setDisplayLimit(120);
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
                    setDisplayLimit(120);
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

      {/* Audio bar */}
      {audioPlaying && audioUrl && (
        <div className="px-3 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex items-center justify-between text-xs">
          <div className="flex items-center space-x-2 text-emerald-400 truncate">
            <Volume2 className="w-4 h-4 animate-pulse shrink-0" />
            <span className="font-mono truncate">{audioPlaying}</span>
          </div>
          <audio
            src={audioUrl}
            autoPlay
            controls
            onEnded={() => setAudioPlaying(null)}
            className="h-7 w-48"
          />
        </div>
      )}

      {/* Asset List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {filteredCatalog.length === 0 ? (
          <div className="text-center py-16 text-[var(--text-muted)] text-xs">
            Không tìm thấy tài nguyên nào khớp với bộ lọc
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {filteredCatalog.slice(0, displayLimit).map((item) => {
                const isSelected = activeAsset && activeAsset.path.toLowerCase() === item.lowerPath;
                return (
                  <div
                    key={item.path}
                    className={`p-2.5 rounded-lg border transition-all flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'border-2 border-emerald-500 bg-[var(--bg-elevated)] shadow-sm'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-8 h-8 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        {item.type === 'image' ? (
                          <ImageIcon className="w-4 h-4 text-emerald-500" />
                        ) : item.type === 'audio' ? (
                          <Volume2 className="w-4 h-4 text-blue-500" />
                        ) : (
                          <Box className="w-4 h-4 text-amber-500" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div
                          onClick={() => item.type !== 'audio' && onSelectAssetForPreview(item.path, item.packId)}
                          className={`text-xs font-semibold truncate text-[var(--text-primary)] ${
                            item.type !== 'audio' ? 'hover:text-emerald-500 cursor-pointer' : ''
                          }`}
                          title={item.path}
                        >
                          {item.name}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)] truncate font-mono">
                          #{item.priorityIndex + 1} {item.packName}
                        </div>
                      </div>
                    </div>

                    {item.type === 'audio' ? (
                      <button
                        onClick={() => handlePlayAudio(item)}
                        className="p-1.5 rounded bg-[var(--bg-muted)] hover:bg-blue-600 text-[var(--text-primary)] hover:text-white transition shrink-0 cursor-pointer"
                        title="Nghe thử âm thanh"
                      >
                        {audioPlaying === item.path ? (
                          <Square className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
                      </button>
                    ) : (
                      <button
                        onClick={() => onSelectAssetForPreview(item.path, item.packId)}
                        className={`p-1.5 rounded transition shrink-0 cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[var(--bg-muted)] hover:bg-emerald-600 hover:text-white text-[var(--text-secondary)]'
                        }`}
                        title="Xem trước"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {filteredCatalog.length > displayLimit && (
              <div className="text-center pt-3">
                <button
                  onClick={() => setDisplayLimit(prev => prev + 120)}
                  className="px-4 py-1.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] font-medium transition cursor-pointer"
                >
                  Xem thêm ({filteredCatalog.length - displayLimit} tài nguyên còn lại)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

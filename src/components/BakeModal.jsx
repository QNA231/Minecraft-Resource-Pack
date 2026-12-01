import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Hammer,
  CheckCircle2,
  AlertCircle,
  FolderOpen,
  Sparkles,
  FileArchive,
  Folder,
  Loader2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Sliders
} from 'lucide-react';

const TEXTURE_RES_OPTIONS = [
  { value: 0, label: 'Giữ nguyên độ phân giải gốc' },
  { value: 128, label: 'Tối đa 128px (Cân bằng đẹp & nhẹ)' },
  { value: 64, label: 'Tối đa 64px (Khuyên dùng để tải nhanh)' },
  { value: 32, label: 'Tối đa 32px (Siêu nhẹ cho máy yếu)' }
];

export default function BakeModal({
  isOpen,
  onClose,
  enabledPacks,
  currentFolder,
  onBake,
  onSelectSaveFile,
  onOpenFolder
}) {
  const [packName, setPackName] = useState('MergedPack');
  const [description, setDescription] = useState("PackForge Merged Pack");
  const [outputPath, setOutputPath] = useState('');
  const [outputMode, setOutputMode] = useState('zip'); // 'zip' | 'folder'

  // Optional advanced settings (collapsed by default for general users)
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [resMenuOpen, setResMenuOpen] = useState(false);
  const [filterLanguages, setFilterLanguages] = useState(true);
  const [customLanguagesText, setCustomLanguagesText] = useState('en_us, vi_vn');
  const [stripPbr, setStripPbr] = useState(false);
  const [maxTextureSize, setMaxTextureSize] = useState(0);

  // Dynamically detect PBR maps (_n.png, _s.png) from currently enabled packs
  const detectedPbrCount = useMemo(() => {
    let count = 0;
    const seen = new Set();
    for (const pack of enabledPacks || []) {
      const files = pack.files || [];
      const pngSet = new Set();
      for (const f of files) {
        const l = f.toLowerCase();
        if (l.endsWith('.png')) pngSet.add(l);
      }
      for (const f of files) {
        const l = f.toLowerCase();
        if (seen.has(l)) continue;
        if (l.includes('/textures/') && (l.endsWith('_n.png') || l.endsWith('_s.png') || l.endsWith('_n.png.mcmeta') || l.endsWith('_s.png.mcmeta'))) {
          const base = l.replace(/_(n|s)\.png(\.mcmeta)?$/, '.png');
          if (pngSet.has(base)) {
            seen.add(l);
            count++;
          }
        }
      }
    }
    return count;
  }, [enabledPacks]);

  useEffect(() => {
    if (detectedPbrCount === 0 && stripPbr) {
      setStripPbr(false);
    }
  }, [detectedPbrCount]);

  const [baking, setBaking] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, packName: '', step: 'idle' });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setResult(null);
    setError(null);
    setBaking(false);
    setShowAdvanced(false);
    setResMenuOpen(false);
    setProgress({ percent: 0, packName: '', step: 'idle' });
  }, [isOpen]);

  useEffect(() => {
    if (currentFolder) {
      const clean = currentFolder.replace(/[\\/]+$/, '');
      const isUnix = clean.includes('/') && !clean.includes('\\');
      const sep = isUnix ? '/' : '\\';
      const parts = clean.split(/[\\/]/);
      const last = parts[parts.length - 1]?.toLowerCase();
      const baseFolder = last === 'assets' ? parts.slice(0, -1).join(sep) : clean;
      const safeName = (packName || 'MergedPack').trim() || 'MergedPack';
      const targetName = outputMode === 'folder' ? safeName : `${safeName}.zip`;
      setOutputPath(`${baseFolder}${sep}${targetName}`);
    }
  }, [currentFolder, isOpen, outputMode]);

  useEffect(() => {
    if (window.electronAPI?.onBakeProgress) {
      return window.electronAPI.onBakeProgress((data) => setProgress(data));
    }
  }, []);

  if (!isOpen) return null;

  const handleClose = () => {
    setResult(null);
    setError(null);
    setBaking(false);
    onClose();
  };

  const handleBrowseLocation = async () => {
    if (outputMode === 'folder' && window.electronAPI?.selectFolder) {
      const res = await window.electronAPI.selectFolder(outputPath);
      const chosen = typeof res === 'object' ? res?.path : res;
      if (chosen) {
        const sep = chosen.includes('/') && !chosen.includes('\\') ? '/' : '\\';
        const safeName = (packName || 'MergedPack').trim() || 'MergedPack';
        setOutputPath(chosen.endsWith(safeName) ? chosen : `${chosen}${sep}${safeName}`);
      }
      return;
    }

    if (onSelectSaveFile) {
      const selected = await onSelectSaveFile({
        defaultPath: outputPath,
        defaultName: `${packName}.zip`
      });
      if (selected) setOutputPath(selected);
    }
  };

  const handleStartBake = async () => {
    setBaking(true);
    setError(null);
    setResult(null);

    const parsedLangs = filterLanguages
      ? customLanguagesText.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
      : [];

    const res = await onBake({
      packPathsInOrder: enabledPacks.map(p => p.path),
      outputPath,
      outputMode,
      packName,
      packDescription: description,
      targetVersion: 'auto',
      packFormat: 97.1,
      cleanOptimization: true,
      stripRpo: true,
      minifyJson: true,
      stripPngMeta: true,
      preservePolytoneOverlays: true,
      keepLanguages: parsedLangs,
      stripPbr,
      maxTextureSize,
      excludedNamespaces: []
    });

    setBaking(false);
    if (res.success) {
      setResult(res);
    } else {
      setError(res.error || 'Có lỗi xảy ra trong quá trình gộp pack');
    }
  };

  const activeResLabel = TEXTURE_RES_OPTIONS.find(o => o.value === maxTextureSize)?.label || 'Giữ nguyên gốc';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#1a1c23] border border-[#2e323e] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 border-b border-[#2a2d36] flex items-center justify-between bg-[#15171c]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Hammer className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-100">Gộp resource pack</h2>
              <p className="text-[11px] text-gray-400">
                Hợp nhất {enabledPacks.length} pack đang bật và tự động tối ưu tốc độ tải
              </p>
            </div>
          </div>

          {!baking && (
            <button
              onClick={handleClose}
              className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-[#252832] transition cursor-pointer"
              title="Đóng cửa sổ"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-start space-x-2.5 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {result ? (
            <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3.5 text-center">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-100">Gộp pack hoàn tất!</h3>
                <p className="text-xs text-gray-400 mt-1">
                  Đã loại bỏ các tệp trùng lặp, tệp rác và tối ưu định dạng để game nạp nhanh nhất.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 py-1 text-left">
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Tệp đầu ra</div>
                  <div className="text-sm font-bold text-emerald-400">{result.totalFiles?.toLocaleString()}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Trùng & rác đã bỏ</div>
                  <div className="text-sm font-bold text-blue-400">
                    {((result.overriddenFiles || 0) + (result.prunedFiles || 0)).toLocaleString()}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Dung lượng / Thời gian</div>
                  <div className="text-sm font-bold text-amber-400">{result.fileSize} • {result.duration}</div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-center space-x-2.5 flex-wrap gap-2">
                <button
                  onClick={() => onOpenFolder(result.outputPath)}
                  className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-[#242833] hover:bg-[#2e3341] border border-[#3c4150] text-gray-200 text-xs font-semibold transition cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 text-amber-400" />
                  <span>Mở vị trí lưu</span>
                </button>
                <button
                  onClick={() => {
                    setResult(null);
                    setError(null);
                  }}
                  className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-[#242833] hover:bg-[#2e3341] border border-[#3c4150] text-emerald-400 hover:text-emerald-300 text-xs font-semibold transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Gộp lại</span>
                </button>
                <button
                  onClick={handleClose}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition cursor-pointer"
                >
                  Hoàn tất
                </button>
              </div>
            </div>
          ) : baking ? (
            <div className="p-6 rounded-xl bg-[#14161b] border border-[#2a2d36] space-y-4 text-center">
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin mx-auto" />
              <div>
                <h4 className="text-sm font-semibold text-gray-200">Đang hợp nhất và tối ưu tài nguyên...</h4>
                <p className="text-xs text-gray-400 mt-1 truncate max-w-md mx-auto" title={progress.packName}>
                  {progress.packName || 'Đang chuẩn bị...'}
                </p>
              </div>

              <div className="w-full bg-[#20232a] rounded-full h-2.5 overflow-hidden border border-[#2c303c]">
                <div
                  className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full transition-all duration-300 rounded-full"
                  style={{ width: `${progress.percent || 0}%` }}
                />
              </div>

              <div className="text-xs text-gray-400 font-mono">{progress.percent || 0}%</div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Name */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">Tên gói pack</label>
                <input
                  type="text"
                  value={packName}
                  onChange={(e) => setPackName(e.target.value)}
                  placeholder="Nhập tên pack..."
                  className="w-full px-3 py-2 rounded-lg bg-[#14161b] border border-[#2e323e] text-xs text-gray-200 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">Mô tả gói</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mô tả ngắn..."
                  className="w-full px-3 py-2 rounded-lg bg-[#14161b] border border-[#2e323e] text-xs text-gray-200 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              {/* Output Format */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">Định dạng xuất ra</label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#14161b] border border-[#2e323e]">
                  <button
                    type="button"
                    onClick={() => setOutputMode('zip')}
                    className={`flex items-center justify-center space-x-1.5 py-2 rounded-md text-xs font-medium transition cursor-pointer ${
                      outputMode === 'zip'
                        ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30'
                        : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    <FileArchive className="w-3.5 h-3.5" />
                    <span>Tệp zip tối ưu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputMode('folder')}
                    className={`flex items-center justify-center space-x-1.5 py-2 rounded-md text-xs font-medium transition cursor-pointer ${
                      outputMode === 'folder'
                        ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30'
                        : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    <Folder className="w-3.5 h-3.5" />
                    <span>Thư mục (Nạp nhanh nhất)</span>
                  </button>
                </div>
              </div>

              {/* Output Path */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  {outputMode === 'folder' ? 'Nơi lưu thư mục' : 'Nơi lưu tệp zip'}
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={outputPath}
                    onChange={(e) => setOutputPath(e.target.value)}
                    placeholder="Đường dẫn lưu..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[#14161b] border border-[#2e323e] text-xs text-gray-300 font-mono truncate"
                  />
                  <button
                    type="button"
                    onClick={handleBrowseLocation}
                    className="px-3 py-2 rounded-lg bg-[#242833] hover:bg-[#2e3341] border border-[#3c4150] text-gray-200 text-xs font-medium transition shrink-0 cursor-pointer"
                  >
                    Chọn nơi lưu
                  </button>
                </div>
              </div>

              {/* Collapsed Advanced Options */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className="flex items-center space-x-1.5 text-[11px] text-gray-400 hover:text-gray-200 transition cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Tùy chọn nâng cao</span>
                  {showAdvanced ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>

                {showAdvanced && (
                  <div className="mt-2.5 p-3 rounded-lg bg-[#14161b] border border-[#2a2d36] space-y-3">
                    {detectedPbrCount > 0 && (
                      <label className="flex items-start space-x-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={stripPbr}
                          onChange={(e) => setStripPbr(e.target.checked)}
                          className="mt-0.5 rounded border-[#3a3e4c] bg-[#1a1c24] text-amber-500 cursor-pointer"
                        />
                        <div>
                          <div className="text-xs text-gray-200 font-medium">
                            Loại bỏ bản đồ pbr ({detectedPbrCount.toLocaleString()} tệp _n.png, _s.png)
                          </div>
                          <div className="text-[11px] text-gray-400">
                            Giảm dung lượng và thời gian tải nếu bạn không dùng shader phản chiếu pbr.
                          </div>
                        </div>
                      </label>
                    )}

                    <div className="relative">
                      <label className="block text-[11px] font-medium text-gray-300 mb-1">
                        Giới hạn độ phân giải ảnh khối/vật phẩm
                      </label>
                      <button
                        type="button"
                        onClick={() => setResMenuOpen(!resMenuOpen)}
                        className="w-full px-3 py-1.5 rounded-lg bg-[#1a1c23] border border-[#2e323e] text-xs text-gray-200 flex items-center justify-between hover:border-[#3c4150] cursor-pointer"
                      >
                        <span className="truncate">{activeResLabel}</span>
                        <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0 ml-2" />
                      </button>
                      {resMenuOpen && (
                        <div className="absolute z-20 mt-1 w-full rounded-lg bg-[#1e212a] border border-[#343846] shadow-xl py-1">
                          {TEXTURE_RES_OPTIONS.map(opt => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setMaxTextureSize(opt.value);
                                setResMenuOpen(false);
                              }}
                              className={`w-full text-left px-3 py-1.5 text-xs transition cursor-pointer ${
                                maxTextureSize === opt.value
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'text-gray-300 hover:bg-[#272b36]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-0.5">
                      <label className="flex items-center space-x-2 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={filterLanguages}
                          onChange={(e) => setFilterLanguages(e.target.checked)}
                          className="rounded border-[#3a3e4c] bg-[#1a1c24] text-emerald-500 cursor-pointer"
                        />
                        <span className="text-xs font-medium text-gray-200">Chỉ giữ ngôn ngữ:</span>
                      </label>
                      <input
                        type="text"
                        value={customLanguagesText}
                        onChange={(e) => setCustomLanguagesText(e.target.value)}
                        disabled={!filterLanguages}
                        placeholder="en_us, vi_vn"
                        className="flex-1 px-2.5 py-1 rounded bg-[#1a1c23] border border-[#2e323e] text-[11px] font-mono text-gray-200 disabled:opacity-40"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center space-x-1.5 text-[11px] text-emerald-400/90">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Tự động dọn rác, thu gọn cấu hình và tối ưu luồng đọc cho Minecraft.</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {!result && !baking && (
          <div className="p-4 border-t border-[#2a2d36] bg-[#15171c] flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-lg text-gray-400 hover:text-white text-xs font-medium transition cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleStartBake}
              disabled={enabledPacks.length === 0}
              className="flex items-center space-x-2 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-950/40 transition disabled:opacity-50 cursor-pointer"
            >
              <Hammer className="w-4 h-4" />
              <span>Bắt đầu gộp pack</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

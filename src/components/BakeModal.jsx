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
  Gauge,
  ChevronDown,
  Layers,
  Image as ImageIcon
} from 'lucide-react';

const VERSION_OPTIONS = [
  { id: 'auto', label: 'Tự động nhận diện & tối ưu (Khuyên dùng)', format: 97.1 },
  { id: 'format-97', label: 'Format 97.1 (Bản mới nhất)', format: 97.1 },
  { id: 'format-64', label: 'Format 64', format: 64 },
  { id: 'format-48', label: 'Format 48', format: 48 },
  { id: 'format-34', label: 'Format 34', format: 34 },
  { id: 'format-15', label: 'Format 15', format: 15 },
  { id: 'custom', label: 'Tùy chỉnh định dạng khác...', format: 97.1 }
];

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
  gameDir,
  onBake,
  onSelectSaveFile,
  onOpenFolder
}) {
  const [packName, setPackName] = useState('Sor3nPack');
  const [description, setDescription] = useState("Sor3n's Pack");
  const [targetVersion, setTargetVersion] = useState('auto');
  const [packFormat, setPackFormat] = useState(97.1);
  const [outputPath, setOutputPath] = useState('');
  const [outputMode, setOutputMode] = useState('zip'); // 'zip' | 'folder'

  // Custom dropdown open state (no native select per Kokonut Ui rule)
  const [versionMenuOpen, setVersionMenuOpen] = useState(false);
  const [resMenuOpen, setResMenuOpen] = useState(false);

  // Optimization toggles
  const [cleanOptimization, setCleanOptimization] = useState(true);
  const [stripRpo, setStripRpo] = useState(true);
  const [minifyJson, setMinifyJson] = useState(true);
  const [stripPngMeta, setStripPngMeta] = useState(true);
  const [preservePolytoneOverlays, setPreservePolytoneOverlays] = useState(true);
  const [filterLanguages, setFilterLanguages] = useState(true);
  const [customLanguagesText, setCustomLanguagesText] = useState('en_us, vi_vn');
  const [stripPbr, setStripPbr] = useState(false);
  const [maxTextureSize, setMaxTextureSize] = useState(0);
  const [excludedNamespaces, setExcludedNamespaces] = useState([]);

  // Pre-bake profiler state
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);

  const [baking, setBaking] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, packName: '', step: 'idle' });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Reset & trigger pack bloat analysis when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setResult(null);
    setError(null);
    setBaking(false);
    setVersionMenuOpen(false);
    setResMenuOpen(false);
    setProgress({ percent: 0, packName: '', step: 'idle' });

    if (window.electronAPI?.analyzePacksBloat && enabledPacks.length > 0) {
      setAnalyzing(true);
      window.electronAPI
        .analyzePacksBloat({
          packPathsInOrder: enabledPacks.map(p => p.path),
          gameDir,
          targetFormat: Number(packFormat) || 97.1
        })
        .then((res) => {
          if (res?.success) {
            setAnalysis(res);
            // Pre-select clearly unused third-party mod namespaces when mod context is known
            if (res.hasModsContext && Array.isArray(res.namespaces)) {
              const autoExclude = res.namespaces
                .filter(ns => !ns.isProtected && !ns.isInstalledMod && ns.namespace !== 'realms')
                .map(ns => ns.namespace);
              setExcludedNamespaces(autoExclude);
            } else {
              setExcludedNamespaces([]);
            }
          }
        })
        .catch(() => {})
        .finally(() => setAnalyzing(false));
    }
  }, [isOpen]);

  // Derive default output path whenever currentFolder, outputMode, or packName updates
  useEffect(() => {
    if (currentFolder) {
      const clean = currentFolder.replace(/[\\/]+$/, '');
      const isUnix = clean.includes('/') && !clean.includes('\\');
      const sep = isUnix ? '/' : '\\';
      const parts = clean.split(/[\\/]/);
      const last = parts[parts.length - 1]?.toLowerCase();
      const baseFolder = last === 'assets' ? parts.slice(0, -1).join(sep) : clean;
      const safeName = (packName || 'Sor3nPack').trim() || 'Sor3nPack';
      const targetName = outputMode === 'folder' ? safeName : `${safeName}.zip`;
      setOutputPath(`${baseFolder}${sep}${targetName}`);
    }
  }, [currentFolder, isOpen, outputMode]);

  useEffect(() => {
    if (window.electronAPI?.onBakeProgress) {
      return window.electronAPI.onBakeProgress((data) => setProgress(data));
    }
  }, []);

  const prunableNamespaces = useMemo(() => {
    if (!analysis?.namespaces) return [];
    return analysis.namespaces.filter(ns => !ns.isProtected);
  }, [analysis]);

  if (!isOpen) return null;

  const handleClose = () => {
    setResult(null);
    setError(null);
    setBaking(false);
    onClose();
  };

  const handleSelectVersion = (opt) => {
    setTargetVersion(opt.id);
    if (opt.id !== 'custom') {
      setPackFormat(opt.format);
    }
    setVersionMenuOpen(false);
  };

  const handleBrowseLocation = async () => {
    if (outputMode === 'folder' && window.electronAPI?.selectFolder) {
      const res = await window.electronAPI.selectFolder(outputPath);
      const chosen = typeof res === 'object' ? res?.path : res;
      if (chosen) {
        const sep = chosen.includes('/') && !chosen.includes('\\') ? '/' : '\\';
        const safeName = (packName || 'Sor3nPack').trim() || 'Sor3nPack';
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

  const toggleNamespace = (ns) => {
    setExcludedNamespaces(prev =>
      prev.includes(ns) ? prev.filter(item => item !== ns) : [...prev, ns]
    );
  };

  const handleStartBake = async () => {
    setBaking(true);
    setError(null);
    setResult(null);

    const parsedLangs = filterLanguages
      ? customLanguagesText.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
      : [];

    const packPathsInOrder = enabledPacks.map(p => p.path);
    const res = await onBake({
      packPathsInOrder,
      outputPath,
      outputMode,
      packName,
      packDescription: description,
      targetVersion,
      packFormat: Number(packFormat),
      cleanOptimization,
      stripRpo,
      minifyJson,
      stripPngMeta,
      preservePolytoneOverlays,
      keepLanguages: parsedLangs,
      stripPbr,
      maxTextureSize,
      excludedNamespaces
    });

    setBaking(false);
    if (res.success) {
      setResult(res);
    } else {
      setError(res.error || 'Có lỗi xảy ra trong quá trình gộp pack');
    }
  };

  const activeVersionLabel = VERSION_OPTIONS.find(o => o.id === targetVersion)?.label || 'Tùy chỉnh';
  const activeResLabel = TEXTURE_RES_OPTIONS.find(o => o.value === maxTextureSize)?.label || 'Giữ nguyên gốc';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#1a1c23] border border-[#2e323e] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 border-b border-[#2a2d36] flex items-center justify-between bg-[#15171c]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Hammer className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-100">Gộp & tăng tốc tải resource pack</h2>
              <p className="text-[11px] text-gray-400">
                Hợp nhất {enabledPacks.length} pack đang bật và tối ưu sâu cho tốc độ nạp game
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
                <h3 className="text-base font-bold text-gray-100">Gộp & tối ưu hoàn tất!</h3>
                <p className="text-xs text-gray-400 mt-1">
                  {result.outputMode === 'folder'
                    ? 'Đã xuất dạng thư mục giải nén giúp Minecraft nạp đa luồng nhanh tối đa.'
                    : 'Đã ghi tệp zip tối ưu (ảnh và âm thanh giữ nguyên luồng đọc không giải nén lại).'}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 py-1 text-left">
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Tệp đầu ra</div>
                  <div className="text-sm font-bold text-emerald-400">{result.totalFiles?.toLocaleString()}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Đã cắt bỏ (trùng/rác)</div>
                  <div className="text-sm font-bold text-blue-400">
                    {((result.overriddenFiles || 0) + (result.prunedFiles || 0)).toLocaleString()}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Dung lượng / Thời gian</div>
                  <div className="text-sm font-bold text-amber-400">{result.fileSize} • {result.duration}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Json / ảnh tối ưu</div>
                  <div className="text-xs font-semibold text-gray-200 mt-0.5">
                    {result.optimizedJsonCount || 0} json • {result.optimizedPngCount || 0} png
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Pbr & ngôn ngữ dọn</div>
                  <div className="text-xs font-semibold text-gray-200 mt-0.5">
                    {result.prunedPbrFiles || 0} pbr • {result.prunedLangFiles || 0} lang
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#14161b] border border-[#2b2e38]">
                  <div className="text-[10px] text-gray-400">Giảm kích thước ảnh</div>
                  <div className="text-xs font-semibold text-teal-400 mt-0.5">
                    {result.downscaledPngCount || 0} ảnh • Tiết kiệm {result.savedMB || '0 MB'}
                  </div>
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
                  <span>Tùy chỉnh lại</span>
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
            <div className="space-y-4">
              {/* Pre-bake Profiler Diagnostics */}
              <div className="p-3 rounded-xl bg-[#14161b] border border-[#2a2d36] space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 text-xs font-semibold text-gray-200">
                    <Gauge className="w-3.5 h-3.5 text-amber-400" />
                    <span>Chẩn đoán nguyên nhân tải game chậm</span>
                  </div>
                  {analyzing && (
                    <span className="flex items-center space-x-1 text-[11px] text-gray-400">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Đang quét...</span>
                    </span>
                  )}
                </div>

                {analysis && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-[#1a1c23] border border-white/5">
                      <div className="text-gray-400">Tổng sau gộp thô</div>
                      <div className="font-semibold text-gray-100 mt-0.5">
                        {analysis.totalUniqueFiles.toLocaleString()} tệp ({analysis.totalRawMB} MB)
                      </div>
                    </div>
                    <div className={`p-2 rounded-lg border ${analysis.pbrCount > 0 ? 'bg-amber-500/10 border-amber-500/20' : 'bg-[#1a1c23] border-white/5'}`}>
                      <div className="text-gray-400">Bản đồ pbr (_n/_s)</div>
                      <div className={`font-semibold mt-0.5 ${analysis.pbrCount > 0 ? 'text-amber-300' : 'text-gray-300'}`}>
                        {analysis.pbrCount} tệp ({analysis.pbrMB} MB)
                      </div>
                    </div>
                    <div className={`p-2 rounded-lg border ${(analysis.highRes256Count + analysis.highRes128Count) > 0 ? 'bg-rose-500/10 border-rose-500/20' : 'bg-[#1a1c23] border-white/5'}`}>
                      <div className="text-gray-400">Ảnh độ phân giải cao</div>
                      <div className={`font-semibold mt-0.5 ${(analysis.highRes256Count + analysis.highRes128Count) > 0 ? 'text-rose-300' : 'text-gray-300'}`}>
                        {analysis.highRes256Count} (≥256px) • {analysis.highRes128Count} (128px)
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-[#1a1c23] border border-white/5">
                      <div className="text-gray-400">Rác / Json / Lang</div>
                      <div className="font-semibold text-teal-300 mt-0.5">
                        {analysis.junkAndInactiveCount} rác • {analysis.langFilesCount} lang
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Basic metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              </div>

              {/* Output Format Mode + Target Pack Format */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1">Định dạng xuất ra</label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#14161b] border border-[#2e323e]">
                    <button
                      type="button"
                      onClick={() => setOutputMode('zip')}
                      className={`flex items-center justify-center space-x-1.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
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
                      className={`flex items-center justify-center space-x-1.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                        outputMode === 'folder'
                          ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30'
                          : 'text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <Folder className="w-3.5 h-3.5" />
                      <span>Thư mục (Nhanh nhất)</span>
                    </button>
                  </div>
                </div>

                {/* Custom Dropdown for Pack Format */}
                <div className="relative">
                  <label className="block text-xs font-medium text-gray-300 mb-1">Chế độ phiên bản Minecraft</label>
                  <button
                    type="button"
                    onClick={() => {
                      setVersionMenuOpen(!versionMenuOpen);
                      setResMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-[#14161b] border border-[#2e323e] text-xs text-gray-200 flex items-center justify-between hover:border-[#3c4150] cursor-pointer"
                  >
                    <span className="truncate">{activeVersionLabel}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0 ml-2" />
                  </button>
                  {versionMenuOpen && (
                    <div className="absolute z-20 mt-1 w-full rounded-lg bg-[#1e212a] border border-[#343846] shadow-xl py-1 max-h-48 overflow-y-auto">
                      {VERSION_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectVersion(opt)}
                          className={`w-full text-left px-3 py-1.5 text-xs transition cursor-pointer ${
                            targetVersion === opt.id
                              ? 'bg-emerald-600/20 text-emerald-400'
                              : 'text-gray-300 hover:bg-[#272b36]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {targetVersion === 'custom' && (
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1">Giá trị pack_format tùy chỉnh</label>
                  <input
                    type="number"
                    step="0.1"
                    value={packFormat}
                    onChange={(e) => setPackFormat(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#14161b] border border-[#2e323e] text-xs text-gray-200"
                  />
                </div>
              )}

              {/* Core Safe Optimizations */}
              <div className="p-3 rounded-lg bg-[#14161b] border border-[#2a2d36] space-y-2.5">
                <div className="text-xs font-semibold text-gray-200 flex items-center space-x-1.5 pb-1 border-b border-[#22252e]">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Tối ưu hóa an toàn (Không ảnh hưởng hình ảnh)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-start space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cleanOptimization}
                      onChange={(e) => setCleanOptimization(e.target.checked)}
                      className="mt-0.5 rounded border-[#3a3e4c] bg-[#1a1c24] text-emerald-500 cursor-pointer"
                    />
                    <div className="text-[11px] text-gray-300">
                      <span className="font-medium text-gray-200">Xóa rác & tệp nguồn</span> (.psd, .bbmodel, .wav, .txt, overlay cũ)
                    </div>
                  </label>

                  <label className="flex items-start space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={minifyJson}
                      onChange={(e) => setMinifyJson(e.target.checked)}
                      className="mt-0.5 rounded border-[#3a3e4c] bg-[#1a1c24] text-emerald-500 cursor-pointer"
                    />
                    <div className="text-[11px] text-gray-300">
                      <span className="font-medium text-gray-200">Nén gọn toàn bộ json</span> (models, jem, jpm, mcmeta, sounds)
                    </div>
                  </label>

                  <label className="flex items-start space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stripPngMeta}
                      onChange={(e) => setStripPngMeta(e.target.checked)}
                      className="mt-0.5 rounded border-[#3a3e4c] bg-[#1a1c24] text-emerald-500 cursor-pointer"
                    />
                    <div className="text-[11px] text-gray-300">
                      <span className="font-medium text-gray-200">Làm sạch metadata ảnh png</span> (xóa dữ liệu thừa của Photoshop)
                    </div>
                  </label>

                  <label className="flex items-start space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stripRpo}
                      onChange={(e) => setStripRpo(e.target.checked)}
                      className="mt-0.5 rounded border-[#3a3e4c] bg-[#1a1c24] text-emerald-500 cursor-pointer"
                    />
                    <div className="text-[11px] text-gray-300">
                      <span className="font-medium text-gray-200">Bỏ tệp cấu hình Respackopts (.rpo)</span> không dùng trong pack tĩnh
                    </div>
                  </label>

                  <label className="flex items-start space-x-2 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={preservePolytoneOverlays}
                      onChange={(e) => setPreservePolytoneOverlays(e.target.checked)}
                      className="mt-0.5 rounded border-[#3a3e4c] bg-[#1a1c24] text-emerald-500 cursor-pointer"
                    />
                    <div className="text-[11px] text-gray-300">
                      <span className="font-medium text-gray-200">Giữ điều kiện Polytone overlays</span>
                      {analysis?.polytoneOverlayCount > 0 ? ` (${analysis.polytoneOverlayCount} hiệu ứng)` : ''}: tránh ép game nạp toàn bộ hiệu ứng cùng lúc
                    </div>
                  </label>

                  <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center gap-2 pt-0.5">
                    <label className="flex items-center space-x-2 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={filterLanguages}
                        onChange={(e) => setFilterLanguages(e.target.checked)}
                        className="rounded border-[#3a3e4c] bg-[#1a1c24] text-emerald-500 cursor-pointer"
                      />
                      <span className="text-[11px] font-medium text-gray-200">Chỉ giữ ngôn ngữ đang dùng:</span>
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
              </div>

              {/* Heavyweight Atlas & Texture Speedup Options */}
              <div className="p-3 rounded-lg bg-[#14161b] border border-amber-500/20 space-y-2.5">
                <div className="text-xs font-semibold text-amber-300 flex items-center space-x-1.5 pb-1 border-b border-[#22252e]">
                  <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                  <span>Giảm tải ghép atlas & gpu (Giải quyết kẹt màn hình nạp lâu)</span>
                </div>

                <label className="flex items-start space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stripPbr}
                    onChange={(e) => setStripPbr(e.target.checked)}
                    className="mt-0.5 rounded border-[#3a3e4c] bg-[#1a1c24] text-amber-500 cursor-pointer"
                  />
                  <div>
                    <div className="text-xs text-gray-200 font-medium">
                      Loại bỏ bản đồ pbr (_n.png, _s.png)
                      {analysis?.pbrCount > 0 && (
                        <span className="ml-1.5 text-[10px] text-amber-300">
                          (Đang có {analysis.pbrCount} tệp • {analysis.pbrMB} MB)
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      Cắt giảm tới 3 lần số lượng texture phải tính mipmap khi không dùng shader pbr.
                    </div>
                  </div>
                </label>

                <div className="relative pt-1">
                  <label className="block text-[11px] font-medium text-gray-300 mb-1">
                    Giới hạn kích thước tối đa cho texture khối/vật phẩm
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResMenuOpen(!resMenuOpen);
                      setVersionMenuOpen(false);
                    }}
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
                  <div className="text-[10px] text-gray-500 mt-1">
                    Tự động bỏ qua giao diện (gui), font chữ, colormap và thư mục optifine/emf để không làm vỡ tỷ lệ uv.
                  </div>
                </div>
              </div>

              {/* Prune unused mod namespaces */}
              {prunableNamespaces.length > 0 && (
                <div className="p-3 rounded-lg bg-[#14161b] border border-[#2a2d36] space-y-2">
                  <div className="flex items-center justify-between pb-1 border-b border-[#22252e]">
                    <div className="flex items-center space-x-1.5 text-xs font-semibold text-gray-200">
                      <Layers className="w-3.5 h-3.5 text-blue-400" />
                      <span>Loại bỏ tài nguyên của mod không dùng ({excludedNamespaces.length} đã chọn bỏ)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const allNotInstalled = prunableNamespaces
                          .filter(n => !n.isInstalledMod)
                          .map(n => n.namespace);
                        setExcludedNamespaces(
                          excludedNamespaces.length === allNotInstalled.length ? [] : allNotInstalled
                        );
                      }}
                      className="text-[11px] text-blue-400 hover:text-blue-300 cursor-pointer"
                    >
                      {excludedNamespaces.length > 0 ? 'Bỏ chọn tất cả' : 'Chọn mod chưa cài'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-0.5">
                    {prunableNamespaces.map(ns => {
                      const excluded = excludedNamespaces.includes(ns.namespace);
                      const mb = (ns.bytes / (1024 * 1024)).toFixed(2);
                      return (
                        <button
                          key={ns.namespace}
                          type="button"
                          onClick={() => toggleNamespace(ns.namespace)}
                          className={`px-2 py-1 rounded-md text-[11px] border transition cursor-pointer flex items-center space-x-1 ${
                            excluded
                              ? 'bg-red-500/15 border-red-500/30 text-red-300 line-through'
                              : ns.isInstalledMod
                              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                              : 'bg-[#1a1c23] border-[#2e323e] text-gray-300 hover:border-gray-500'
                          }`}
                          title={ns.isInstalledMod ? 'Mod này đang có trong thư mục mods' : 'Nhấn để loại bỏ tài nguyên mod này'}
                        >
                          <span className="font-mono">{ns.namespace}</span>
                          <span className="text-[10px] opacity-75">({ns.files} • {mb} MB)</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Output Path */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  {outputMode === 'folder' ? 'Đường dẫn thư mục xuất ra' : 'Đường dẫn tệp zip xuất ra'}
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
              <span>Bắt đầu gộp & tối ưu</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

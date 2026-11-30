import React, { useState, useEffect, useMemo } from 'react';
import { 
  Package, 
  Settings, 
  Trash2, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  Search, 
  X, 
  FolderOpen, 
  RefreshCw, 
  Wrench, 
  FileCode, 
  FileText, 
  Save, 
  Layers, 
  HelpCircle, 
  RotateCcw, 
  Zap, 
  ShieldCheck, 
  ShieldAlert, 
  Sliders, 
  ChevronRight, 
  Activity,
  Play,
  CheckSquare,
  Square,
  Sparkles,
  Clipboard,
  UploadCloud,
  Check
} from 'lucide-react';

export default function ModStudio({
  gameDir,
  refreshTick,
  onSelectFolder,
  onOpenFolder
}) {
  const [mods, setMods] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [currentDirs, setCurrentDirs] = useState({ gameDir: '', modsDir: '', configDir: '' });

  // Filter & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all'); // 'all' | 'enabled' | 'disabled' | 'duplicate' | 'orphan' | 'lib' | 'config'

  // Selected mod for inspector & config
  const [selectedModId, setSelectedModId] = useState(null);

  // Active sub-view on right panel: 'details' | 'config' | 'troubleshoot' | 'crash_log' | 'orphans'
  const [rightPanelMode, setRightPanelMode] = useState('details');

  // Config editor state
  const [activeConfigFile, setActiveConfigFile] = useState(null);
  const [configContent, setConfigContent] = useState('');
  const [configSearchTerm, setConfigSearchTerm] = useState('');
  const [configSaving, setConfigSaving] = useState(false);
  const [configSaveStatus, setConfigSaveStatus] = useState(null);

  // 50/50 Troubleshooter state
  const [bisectState, setBisectState] = useState(null); // null | { step, remainingCount, testingCount, disabledCount, finished, culpritName, culpritPath }
  const [bisectLoading, setBisectLoading] = useState(false);

  // Crash log state
  const [crashReport, setCrashReport] = useState(null);
  const [crashLoading, setCrashLoading] = useState(false);
  const [availableLogs, setAvailableLogs] = useState([]);
  const [selectedLogPath, setSelectedLogPath] = useState(null);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pastedLogText, setPastedLogText] = useState('');
  const [copiedLogSnippet, setCopiedLogSnippet] = useState(false);

  // Smart dependency toggle confirmation modal
  const [chainModal, setChainModal] = useState(null); // { targetMod, type: 'enable_missing_deps' | 'disable_break_dependents', deps: [], dependents: [] }

  const loadMods = async (dir) => {
    console.log('[FRONTEND] loadMods called with dir:', dir);
    setLoading(true);
    setError(null);
    try {
      if (window.electronAPI && window.electronAPI.scanMods) {
        console.log('[FRONTEND] Invoking window.electronAPI.scanMods...');
        const res = await window.electronAPI.scanMods(dir);
        console.log('[FRONTEND] scanMods raw response:', res);
        if (res && res.success) {
          console.log('[FRONTEND] setting mods, count =', res.mods?.length);
          setMods(res.mods || []);
          setConflicts(res.conflicts || []);
          setCurrentDirs({
            gameDir: res.gameDir,
            modsDir: res.modsDir,
            configDir: res.configDir
          });
          if (res.mods && res.mods.length > 0) {
            setSelectedModId(prev => (prev && res.mods.some(m => m.id === prev)) ? prev : res.mods[0].id);
          }
        } else {
          console.error('[FRONTEND] scanMods returned error:', res?.error);
          setError(res?.error || 'Không thể quét thư mục mod');
        }
      } else {
        console.warn('[FRONTEND] window.electronAPI.scanMods is NOT available!');
      }
    } catch (err) {
      console.error('[FRONTEND] loadMods exception:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMods(gameDir);
  }, [gameDir, refreshTick]);

  // Selected mod object
  const selectedMod = useMemo(() => {
    return mods.find(m => m.id === selectedModId) || mods[0] || null;
  }, [mods, selectedModId]);

  // Auto load first config file when switching to config mode or selected mod changes
  useEffect(() => {
    if (selectedMod && selectedMod.configFiles && selectedMod.configFiles.length > 0) {
      if (!activeConfigFile || !selectedMod.configFiles.some(c => c.filePath === activeConfigFile.filePath)) {
        handleLoadConfig(selectedMod.configFiles[0]);
      }
    } else {
      setActiveConfigFile(null);
      setConfigContent('');
    }
  }, [selectedMod]);

  // Filtered mods
  const filteredMods = useMemo(() => {
    return mods.filter(mod => {
      // Search
      const matchSearch = searchTerm === '' || 
        mod.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        mod.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        mod.fileName.toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchSearch) return false;

      // Category filter
      if (categoryFilter === 'enabled') return mod.enabled;
      if (categoryFilter === 'disabled') return !mod.enabled;
      if (categoryFilter === 'duplicate') return mod.isDuplicate;
      if (categoryFilter === 'orphan') return mod.isOrphaned;
      if (categoryFilter === 'lib') return mod.isLibrary;
      if (categoryFilter === 'config') return mod.configFiles && mod.configFiles.length > 0;
      return true;
    });
  }, [mods, searchTerm, categoryFilter]);

  // Stats
  const totalCount = mods.length;
  const enabledCount = mods.filter(m => m.enabled).length;
  const disabledCount = totalCount - enabledCount;
  const orphanCount = mods.filter(m => m.isOrphaned).length;
  const duplicateCount = mods.filter(m => m.isDuplicate).length;
  const conflictCount = conflicts.length;
  const configModCount = mods.filter(m => m.configFiles && m.configFiles.length > 0).length;

  // Toggle single mod with dependency protection
  const handleRequestToggle = (mod) => {
    const willEnable = !mod.enabled;

    if (willEnable) {
      // Check if this mod needs libraries that are currently disabled
      const disabledDeps = [];
      for (const depId of Object.keys(mod.depends)) {
        const depLower = depId.toLowerCase();
        const found = mods.find(m => m.id.toLowerCase() === depLower);
        if (found && !found.enabled) {
          disabledDeps.push(found);
        }
      }

      if (disabledDeps.length > 0) {
        setChainModal({
          targetMod: mod,
          type: 'enable_missing_deps',
          deps: disabledDeps
        });
        return;
      }
    } else {
      // Check if disabling this mod will break active dependents
      if (mod.dependents && mod.dependents.length > 0) {
        const activeBroken = mods.filter(m => m.enabled && mod.dependents.includes(m.name));
        if (activeBroken.length > 0) {
          setChainModal({
            targetMod: mod,
            type: 'disable_break_dependents',
            dependents: activeBroken
          });
          return;
        }
      }
    }

    // Direct toggle
    executeToggle(mod.filePath, willEnable);
  };

  const executeToggle = async (filePath, enabled) => {
    if (window.electronAPI && window.electronAPI.toggleMod) {
      const res = await window.electronAPI.toggleMod({ filePath, enabled });
      if (res.success) {
        setMods(prev => prev.map(m => m.filePath === filePath ? { ...m, enabled, filePath: res.newPath } : m));
      }
    }
  };

  const handleBatchToggleOrphans = async (disableThem) => {
    const orphans = mods.filter(m => m.isOrphaned && m.enabled);
    if (orphans.length === 0) return;

    if (window.electronAPI && window.electronAPI.batchToggleMods) {
      const updates = orphans.map(m => ({ filePath: m.filePath, enabled: !disableThem }));
      const res = await window.electronAPI.batchToggleMods({ updates });
      if (res.success) {
        loadMods(currentDirs.gameDir);
      }
    }
  };

  // Config actions
  const handleLoadConfig = async (configFile) => {
    setActiveConfigFile(configFile);
    setConfigSaveStatus(null);
    if (window.electronAPI && window.electronAPI.readModConfig) {
      const res = await window.electronAPI.readModConfig(configFile.filePath);
      if (res.success) {
        setConfigContent(res.content);
      }
    }
  };

  const handleSaveConfig = async () => {
    if (!activeConfigFile) return;
    setConfigSaving(true);
    setConfigSaveStatus(null);
    try {
      if (window.electronAPI && window.electronAPI.saveModConfig) {
        const res = await window.electronAPI.saveModConfig({
          filePath: activeConfigFile.filePath,
          content: configContent
        });
        if (res.success) {
          setConfigSaveStatus({ success: true, text: 'Đã lưu cấu hình thành công!' });
          setTimeout(() => setConfigSaveStatus(null), 3000);
        } else {
          setConfigSaveStatus({ success: false, text: res.error || 'Lỗi khi lưu file' });
        }
      }
    } finally {
      setConfigSaving(false);
    }
  };

  const [initSampleLoading, setInitSampleLoading] = useState(false);

  const handleInitSampleConfigs = async () => {
    setInitSampleLoading(true);
    try {
      if (window.electronAPI && window.electronAPI.initSampleConfigs) {
        const res = await window.electronAPI.initSampleConfigs(currentDirs.modsDir || gameDir);
        if (res.success) {
          await loadMods(currentDirs.gameDir || gameDir);
        } else {
          alert(res.error || 'Không thể tạo thư mục cấu hình mẫu');
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setInitSampleLoading(false);
    }
  };

  const handleSelectConfigDir = async () => {
    try {
      if (window.electronAPI && window.electronAPI.selectConfigDir) {
        const chosen = await window.electronAPI.selectConfigDir();
        if (chosen) {
          await loadMods(currentDirs.gameDir || gameDir);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  // 50/50 Bisect actions
  const handleStartBisect = async () => {
    setBisectLoading(true);
    try {
      if (window.electronAPI && window.electronAPI.troubleshootBisect) {
        const res = await window.electronAPI.troubleshootBisect({
          action: 'start',
          gameDir: currentDirs.gameDir
        });
        if (res.success) {
          setBisectState(res);
          setRightPanelMode('troubleshoot');
          loadMods(currentDirs.gameDir);
        } else {
          alert(res.error || 'Không thể bắt đầu chẩn đoán');
        }
      }
    } finally {
      setBisectLoading(false);
    }
  };

  const handleBisectStep = async (verdict) => {
    setBisectLoading(true);
    try {
      if (window.electronAPI && window.electronAPI.troubleshootBisect) {
        const res = await window.electronAPI.troubleshootBisect({
          action: 'next',
          gameDir: currentDirs.gameDir,
          verdict
        });
        if (res.success) {
          setBisectState(res);
          loadMods(currentDirs.gameDir);
        }
      }
    } finally {
      setBisectLoading(false);
    }
  };

  const handleRestoreBisect = async () => {
    setBisectLoading(true);
    try {
      if (window.electronAPI && window.electronAPI.troubleshootBisect) {
        await window.electronAPI.troubleshootBisect({
          action: 'restore',
          gameDir: currentDirs.gameDir
        });
        setBisectState(null);
        loadMods(currentDirs.gameDir);
      }
    } finally {
      setBisectLoading(false);
    }
  };

  // Crash log actions
  const handleScanCrashLog = async (specificPath = null) => {
    setCrashLoading(true);
    setRightPanelMode('crash_log');
    try {
      if (window.electronAPI && window.electronAPI.analyzeCrashLog) {
        const payload = specificPath
          ? { logPath: specificPath, gameDir: currentDirs.gameDir }
          : currentDirs.gameDir;

        const res = await window.electronAPI.analyzeCrashLog(payload);
        if (res.success) {
          setCrashReport(res);
          if (res.availableLogs && res.availableLogs.length > 0) {
            setAvailableLogs(res.availableLogs);
          }
          if (res.logPath) {
            setSelectedLogPath(res.logPath);
          }
        } else {
          setCrashReport({ error: res.error });
        }
      }
    } finally {
      setCrashLoading(false);
    }
  };

  const handleSelectCrashFile = async () => {
    try {
      if (window.electronAPI && window.electronAPI.selectCrashFile) {
        const chosen = await window.electronAPI.selectCrashFile();
        if (chosen) {
          await handleScanCrashLog(chosen);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleAnalyzePastedLog = async () => {
    if (!pastedLogText.trim()) return;
    setCrashLoading(true);
    try {
      if (window.electronAPI && window.electronAPI.analyzeCrashLog) {
        const res = await window.electronAPI.analyzeCrashLog({
          rawContent: pastedLogText,
          sourceName: 'Nội dung dán trực tiếp'
        });
        if (res.success) {
          setCrashReport(res);
          setShowPasteModal(false);
        } else {
          setCrashReport({ error: res.error });
        }
      }
    } finally {
      setCrashLoading(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setPastedLogText(text);
      }
    } catch (e) {
      console.warn('Clipboard read failed:', e);
    }
  };

  const culpritMod = useMemo(() => {
    if (!crashReport || !crashReport.identifiedModId) return null;
    const target = crashReport.identifiedModId.toLowerCase();
    return mods.find(m => 
      m.id.toLowerCase() === target || 
      m.id.toLowerCase().includes(target) || 
      target.includes(m.id.toLowerCase()) ||
      m.name.toLowerCase().includes(target)
    );
  }, [crashReport, mods]);

  return (
    <div className="flex-1 flex flex-col h-full bg-[#121316] overflow-hidden select-none">
      {/* Top Bento Summary Metrics */}
      <div className="p-3 border-b border-[#2a2d36] bg-[#16181d]">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          {/* Bento Card 1: Total Mods */}
          <div className="p-2.5 rounded-xl bg-[#191b22] border border-white/5 flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-[11px] text-gray-400">Tổng số mod</div>
              <div className="text-base font-bold text-gray-100 flex items-center space-x-1.5 mt-0.5">
                <span>{totalCount}</span>
                <span className="text-[10px] font-normal text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                  {enabledCount} bật
                </span>
                {disabledCount > 0 && (
                  <span className="text-[10px] font-normal text-gray-400 bg-gray-500/10 px-1.5 py-0.5 rounded border border-gray-500/20">
                    {disabledCount} tắt
                  </span>
                )}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-600/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Package className="w-4 h-4" />
            </div>
          </div>

          {/* Bento Card 2: Orphaned Libraries */}
          <div 
            onClick={() => {
              setCategoryFilter(orphanCount > 0 ? 'orphan' : 'all');
              setRightPanelMode('orphans');
            }}
            className={`p-2.5 rounded-xl border transition cursor-pointer ${
              orphanCount > 0 
                ? 'bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/15' 
                : 'bg-[#191b22] border-white/5'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[11px] text-gray-400">Thư viện thừa</div>
                <div className={`text-base font-bold mt-0.5 ${orphanCount > 0 ? 'text-amber-400' : 'text-gray-400'}`}>
                  {orphanCount} tệp
                </div>
              </div>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                orphanCount > 0 
                  ? 'bg-amber-500/20 border border-amber-500/30 text-amber-400' 
                  : 'bg-gray-500/10 border border-gray-500/20 text-gray-500'
              }`}>
                <Trash2 className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* Bento Card 3: Conflicts */}
          <div 
            onClick={() => setRightPanelMode('details')}
            className={`p-2.5 rounded-xl border transition cursor-pointer ${
              conflictCount > 0 
                ? 'bg-red-500/10 border-red-500/30 hover:bg-red-500/15' 
                : 'bg-[#191b22] border-white/5'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[11px] text-gray-400">Xung đột & trùng lặp</div>
                <div className={`text-base font-bold mt-0.5 ${conflictCount > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                  {conflictCount > 0 ? `${conflictCount} mục` : 'An toàn'}
                </div>
              </div>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                conflictCount > 0 
                  ? 'bg-red-500/20 border border-red-500/30 text-red-400' 
                  : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
              }`}>
                {conflictCount > 0 ? <AlertTriangle className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
              </div>
            </div>
          </div>

          {/* Bento Card 4: Config Files Metric */}
          <div 
            onClick={() => {
              setCategoryFilter(configModCount > 0 ? 'config' : 'all');
              setRightPanelMode('config');
            }}
            className={`p-2.5 rounded-xl border transition cursor-pointer ${
              configModCount > 0 
                ? 'bg-blue-500/10 border-blue-500/30 hover:bg-blue-500/15' 
                : 'bg-[#191b22] border-white/5 hover:bg-[#20232c]'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[11px] text-gray-400">Tệp cấu hình</div>
                <div className={`text-base font-bold mt-0.5 ${configModCount > 0 ? 'text-blue-400' : 'text-gray-400'}`}>
                  {configModCount > 0 ? `${configModCount} mod có config` : 'Chưa liên kết'}
                </div>
              </div>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                configModCount > 0 
                  ? 'bg-blue-500/20 border border-blue-500/30 text-blue-400' 
                  : 'bg-gray-500/10 border border-gray-500/20 text-gray-500'
              }`}>
                <Sliders className="w-4 h-4" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Workspace Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Column: Mod List & Filters (340px) */}
        <div className="w-[340px] min-w-[320px] max-w-[380px] h-full flex flex-col border-r border-[#2a2d36] bg-[#14161a]">
          {/* Search with Kokonut Ui quick clear button */}
          <div className="p-3 border-b border-[#2a2d36] space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Tìm mod..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#1f2229] border border-[#323642] text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-emerald-500/50"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-2 text-gray-400 hover:text-white"
                  title="Xóa tìm kiếm"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Filter pills */}
            <div className="flex items-center space-x-1 overflow-x-auto pb-0.5 no-scrollbar text-[11px]">
              {[
                { id: 'all', label: 'Tất cả' },
                { id: 'enabled', label: 'Đang bật' },
                { id: 'disabled', label: 'Đã tắt' },
                ...(duplicateCount > 0 ? [{ id: 'duplicate', label: `Trùng (${duplicateCount})` }] : []),
                { id: 'orphan', label: 'Thư viện thừa' },
                { id: 'config', label: configModCount > 0 ? `Có config (${configModCount})` : 'Có config' }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md transition font-medium whitespace-nowrap cursor-pointer ${
                    categoryFilter === tab.id
                      ? tab.id === 'duplicate'
                        ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                        : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'bg-[#1b1d24] text-gray-400 hover:text-gray-200 border border-white/5'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {filteredMods.length === 0 ? (
              <div className="p-4 text-center space-y-3 my-6">
                <div className="w-12 h-12 rounded-2xl bg-[#1e212a] border border-white/5 flex items-center justify-center mx-auto text-gray-400">
                  <Package className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-200">Không tìm thấy mod nào</div>
                  <div className="text-[11px] text-gray-400 mt-1 max-w-[280px] mx-auto break-all">
                    Đang quét tại: <span className="font-mono text-gray-300">{currentDirs.modsDir || gameDir || 'Chưa chọn thư mục'}</span>
                  </div>
                </div>
                <div className="pt-2 flex flex-col items-center space-y-2">
                  <button
                    onClick={onSelectFolder}
                    className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition cursor-pointer shadow-md shadow-emerald-950/30"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Chọn thư mục Mod hoặc Game</span>
                  </button>
                  <button
                    onClick={() => loadMods('D:\\Downloads\\mods')}
                    className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                  >
                    Thử quét ngay: D:\Downloads\mods
                  </button>
                </div>
              </div>
            ) : (
              filteredMods.map(mod => {
                const isSelected = selectedMod && selectedMod.id === mod.id;

                return (
                  <div
                    key={mod.filePath}
                    onClick={() => {
                      setSelectedModId(mod.id);
                      if (rightPanelMode !== 'config') {
                        setRightPanelMode('details');
                      }
                    }}
                    className={`group relative flex items-center p-2 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#222530] border-emerald-500/50 shadow-sm'
                        : mod.enabled
                          ? 'bg-[#1a1c22] hover:bg-[#20232c] border-white/5 text-gray-200'
                          : 'bg-[#16171b] opacity-60 border-white/5 text-gray-400'
                    }`}
                  >
                    {/* Mod icon */}
                    <div className="w-8 h-8 rounded-lg bg-[#111215] border border-white/10 overflow-hidden shrink-0 mr-2.5 flex items-center justify-center">
                      {mod.icon ? (
                        <img src={mod.icon} alt="" className="w-full h-full object-cover pixelated" />
                      ) : (
                        <Package className="w-4 h-4 text-gray-500" />
                      )}
                    </div>

                    {/* Mod text info */}
                    <div className="flex-1 min-w-0 pr-1">
                      <div className="text-xs font-semibold truncate text-gray-100 flex items-center space-x-1.5" title={mod.name}>
                        <span className="truncate">{mod.name}</span>
                        {mod.isDuplicate && (
                          <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-orange-500/20 text-orange-300 border border-orange-500/30 shrink-0">
                            Trùng lặp
                          </span>
                        )}
                        {mod.isOrphaned && !mod.isDuplicate && (
                          <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                            Thừa
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-gray-400 mt-0.5 whitespace-nowrap truncate font-medium flex items-center space-x-1.5">
                        <span className="text-gray-300 truncate max-w-[120px]" title={mod.version}>v{mod.version}</span>
                        <span className="text-gray-600">•</span>
                        <span>{(mod.size / (1024 * 1024)).toFixed(1)} MB</span>
                        {mod.configFiles && mod.configFiles.length > 0 && (
                          <>
                            <span className="text-gray-600">•</span>
                            <span className="text-blue-400">Config</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Quick actions: Config button & Toggle switch */}
                    <div className="flex items-center space-x-1 shrink-0 ml-1" onClick={(e) => e.stopPropagation()}>
                      {mod.configFiles && mod.configFiles.length > 0 && (
                        <button
                          onClick={() => {
                            setSelectedModId(mod.id);
                            setRightPanelMode('config');
                          }}
                          className="p-1 rounded text-gray-400 hover:text-blue-400 hover:bg-[#282d3c] transition"
                          title="Sửa cấu hình (Config)"
                        >
                          <Settings className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        onClick={() => handleRequestToggle(mod)}
                        className="p-1 text-gray-400 hover:text-emerald-400 transition cursor-pointer shrink-0 ml-1"
                        title={mod.enabled ? 'Tắt mod này' : 'Bật mod này'}
                      >
                        {mod.enabled ? (
                          <CheckSquare className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Square className="w-4 h-4 text-gray-500" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Area: Dynamic Panel */}
        <div className="flex-1 flex flex-col bg-[#14161b] overflow-hidden">
          {/* Top panel bar */}
          <div className="h-10 bg-[#16181d] border-b border-[#2a2d36] px-4 flex items-center justify-between">
            <div className="flex items-center space-x-1">
              <button
                onClick={() => setRightPanelMode('details')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  rightPanelMode === 'details'
                    ? 'bg-[#22252e] text-emerald-400 border border-[#333744]'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Chi tiết mod</span>
              </button>

              <button
                onClick={() => setRightPanelMode('config')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  rightPanelMode === 'config'
                    ? 'bg-[#22252e] text-blue-400 border border-[#333744]'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Sửa cấu hình ({selectedMod?.configFiles?.length || 0})</span>
              </button>

              <button
                onClick={() => setRightPanelMode('troubleshoot')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  rightPanelMode === 'troubleshoot'
                    ? 'bg-[#22252e] text-amber-400 border border-[#333744]'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Tìm lỗi 50/50</span>
              </button>

              <button
                onClick={handleScanCrashLog}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  rightPanelMode === 'crash_log'
                    ? 'bg-[#22252e] text-red-400 border border-[#333744]'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Nhật ký crash</span>
              </button>
            </div>

            {selectedMod && (
              <span className="text-[11px] text-gray-400 font-mono truncate max-w-[200px]">
                {selectedMod.fileName}
              </span>
            )}
          </div>

          {/* Panel Content */}
          <div className="flex-1 overflow-y-auto p-4">
            {/* VIEW 1: MOD DETAILS & DEPENDENCY GRAPH */}
            {rightPanelMode === 'details' && selectedMod && (
              <div className="max-w-2xl space-y-4">
                {/* Header card */}
                <div className="p-4 rounded-xl bg-[#191b22] border border-white/5 flex items-start space-x-3.5">
                  <div className="w-12 h-12 rounded-xl bg-[#121316] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                    {selectedMod.icon ? (
                      <img src={selectedMod.icon} alt="" className="w-full h-full object-cover pixelated" />
                    ) : (
                      <Package className="w-6 h-6 text-gray-500" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-2">
                      <h3 className="text-base font-bold text-gray-100 truncate">{selectedMod.name}</h3>
                      <span className="text-[10px] text-gray-400 font-mono">v{selectedMod.version}</span>
                      {selectedMod.isLibrary && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
                          Thư viện
                        </span>
                      )}
                      {selectedMod.provides && selectedMod.provides.length > 0 && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-purple-500/10 text-purple-400 border border-purple-500/20" title={`Cung cấp API: ${selectedMod.provides.join(', ')}`}>
                          API Provider
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-400 mt-1 leading-relaxed">
                      {selectedMod.description}
                    </div>
                  </div>
                </div>

                {/* Dependency Graph info */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Needs */}
                  <div className="p-3.5 rounded-xl bg-[#191b22] border border-white/5 space-y-2">
                    <div className="text-xs font-semibold text-gray-200 flex items-center space-x-1.5">
                      <Layers className="w-3.5 h-3.5 text-blue-400" />
                      <span>Thư viện cần có (Dependencies)</span>
                    </div>
                    <div className="space-y-1">
                      {Object.keys(selectedMod.depends).length === 0 ? (
                        <div className="text-[11px] text-gray-500 italic">Không có phụ thuộc khai báo</div>
                      ) : (
                        Object.entries(selectedMod.depends).map(([depId, ver]) => (
                          <div key={depId} className="flex items-center justify-between text-[11px] p-1.5 rounded bg-[#131418] border border-white/5">
                            <span className="font-mono text-gray-300">{depId}</span>
                            <span className="text-gray-500 font-mono text-[10px]">{String(ver)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Used by */}
                  <div className="p-3.5 rounded-xl bg-[#191b22] border border-white/5 space-y-2">
                    <div className="text-xs font-semibold text-gray-200 flex items-center space-x-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Các mod đang cần mod này</span>
                    </div>
                    <div className="space-y-1">
                      {selectedMod.dependents.length === 0 ? (
                        <div className="text-[11px] text-gray-500 italic">
                          {selectedMod.isLibrary 
                            ? '⚠️ Không có mod nào đang cần (Có thể thừa)' 
                            : 'Mod độc lập (Standalone)'}
                        </div>
                      ) : (
                        selectedMod.dependents.map(depName => (
                          <div key={depName} className="text-[11px] p-1.5 rounded bg-[#131418] border border-white/5 text-gray-300 truncate">
                            {depName}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Associated Config Files */}
                <div className="p-3.5 rounded-xl bg-[#191b22] border border-white/5 space-y-2">
                  <div className="text-xs font-semibold text-gray-200 flex items-center space-x-1.5">
                    <FileCode className="w-3.5 h-3.5 text-amber-400" />
                    <span>Tệp cấu hình liên quan (.toml / .json)</span>
                  </div>
                  {selectedMod.configFiles && selectedMod.configFiles.length > 0 ? (
                    <div className="space-y-1.5">
                      {selectedMod.configFiles.map(cfg => (
                        <div key={cfg.filePath} className="flex items-center justify-between p-2 rounded-lg bg-[#131418] border border-white/5">
                          <span className="text-xs font-mono text-gray-300">{cfg.fileName}</span>
                          <button
                            onClick={() => {
                              handleLoadConfig(cfg);
                              setRightPanelMode('config');
                            }}
                            className="px-2.5 py-1 rounded bg-[#252834] hover:bg-[#2e3240] text-blue-400 hover:text-blue-300 text-xs font-medium transition cursor-pointer"
                          >
                            Sửa file
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-gray-500 italic">
                      Mod này chưa tạo file config riêng trong thư mục config/ hoặc dùng cấu hình mặc định.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* VIEW 2: DIRECT CONFIG EDITOR */}
            {rightPanelMode === 'config' && (
              selectedMod && selectedMod.configFiles && selectedMod.configFiles.length > 0 ? (
                <div className="h-full flex flex-col space-y-3">
                  {/* Config subheader */}
                  <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-[#2a2d36]">
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-semibold text-gray-200">Tệp cấu hình:</span>
                      {selectedMod.configFiles.length > 1 ? (
                        <div className="flex items-center space-x-1 bg-[#1c1f26] p-0.5 rounded-lg border border-white/5">
                          {selectedMod.configFiles.map(c => (
                            <button
                              key={c.filePath}
                              onClick={() => handleLoadConfig(c)}
                              className={`px-2.5 py-1 rounded text-xs font-mono transition cursor-pointer ${
                                activeConfigFile?.filePath === c.filePath
                                  ? 'bg-[#292d38] text-blue-400 font-semibold'
                                  : 'text-gray-400 hover:text-gray-200'
                              }`}
                            >
                              {c.fileName}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs font-mono text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                          {activeConfigFile?.fileName || 'Chưa chọn file'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center space-x-2">
                      {configSaveStatus && (
                        <span className={`text-xs font-medium ${configSaveStatus.success ? 'text-emerald-400' : 'text-red-400'}`}>
                          {configSaveStatus.text}
                        </span>
                      )}
                      <button
                        onClick={handleSaveConfig}
                        disabled={configSaving || !activeConfigFile}
                        className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{configSaving ? 'Đang lưu...' : 'Lưu cấu hình'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Editor textarea */}
                  <div className="flex-1 min-h-[350px] relative rounded-xl overflow-hidden border border-[#2b2f3d] bg-[#111215]">
                    <textarea
                      value={configContent}
                      onChange={(e) => setConfigContent(e.target.value)}
                      className="w-full h-full p-4 font-mono text-xs text-gray-200 bg-transparent resize-none focus:outline-none leading-relaxed select-text"
                      placeholder="Nội dung file cấu hình..."
                      spellCheck={false}
                    />
                  </div>
                </div>
              ) : (
                <div className="max-w-xl mx-auto py-8 space-y-4">
                  <div className="p-6 rounded-2xl bg-[#191b22] border border-blue-500/20 space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mx-auto">
                      <Sliders className="w-6 h-6" />
                    </div>

                    <div className="text-center space-y-1.5">
                      <h3 className="text-sm font-bold text-gray-100">
                        {selectedMod ? `Mod ${selectedMod.name} chưa có file cấu hình` : 'Chưa có mod nào có file cấu hình'}
                      </h3>
                      <p className="text-xs text-gray-400 leading-relaxed max-w-md mx-auto">
                        Thư mục hiện tại chứa các file jar mod. Trong Minecraft, các file cấu hình (.toml, .json) chỉ được game tạo ra trong thư mục <code className="text-blue-400 font-mono">config/</code> khi bạn khởi động game cùng các mod đó.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#121317] border border-white/5 space-y-2 text-xs">
                      <div className="font-semibold text-gray-300">Bạn có thể chọn một trong hai cách:</div>
                      <div className="space-y-2 pt-1">
                        <div className="flex items-start space-x-2">
                          <span className="text-emerald-400 font-bold shrink-0">1.</span>
                          <span className="text-gray-400">
                            <strong className="text-gray-200">Khởi tạo nhanh config mẫu:</strong> Tạo ngay thư mục config với các mẫu cấu hình chuẩn của các mod client phổ biến (Shoulder Surfing, Sodium, Entity Culling, More Culling, Zoomify, Dynamic FPS, FerriteCore...) để bạn tinh chỉnh ngay.
                          </span>
                        </div>
                        <div className="flex items-start space-x-2">
                          <span className="text-blue-400 font-bold shrink-0">2.</span>
                          <span className="text-gray-400">
                            <strong className="text-gray-200">Liên kết thư mục config của game:</strong> Trỏ đến thư mục <code className="text-blue-400 font-mono">.minecraft/config</code> hoặc launcher profile mà bạn đã chơi.
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-center space-x-3 pt-2">
                      <button
                        onClick={handleInitSampleConfigs}
                        disabled={initSampleLoading}
                        className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition cursor-pointer shadow-md shadow-emerald-950/30 disabled:opacity-50"
                      >
                        <Sparkles className={`w-4 h-4 ${initSampleLoading ? 'animate-spin' : ''}`} />
                        <span>{initSampleLoading ? 'Đang tạo config...' : 'Khởi tạo thư mục config mẫu'}</span>
                      </button>

                      <button
                        onClick={handleSelectConfigDir}
                        className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-[#242835] hover:bg-[#2e3344] text-blue-400 hover:text-blue-300 border border-blue-500/20 text-xs font-semibold transition cursor-pointer"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>Chọn thư mục config của game</span>
                      </button>
                    </div>
                  </div>

                  {/* If other mods have configs, show quick links */}
                  {configModCount > 0 && (
                    <div className="p-4 rounded-xl bg-[#191b22] border border-white/5 space-y-2">
                      <div className="text-xs font-semibold text-gray-300">
                        Các mod đã có file cấu hình ({configModCount}):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {mods.filter(m => m.configFiles && m.configFiles.length > 0).map(m => (
                          <button
                            key={m.id}
                            onClick={() => {
                              setSelectedModId(m.id);
                              if (m.configFiles && m.configFiles.length > 0) {
                                handleLoadConfig(m.configFiles[0]);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#20232c] hover:bg-[#2b303c] text-blue-400 border border-blue-500/20 text-xs font-medium transition cursor-pointer"
                          >
                            {m.name} ({m.configFiles.length})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            )}

            {/* VIEW 3: 50/50 TROUBLESHOOTER (BINARY SEARCH) */}
            {rightPanelMode === 'troubleshoot' && (
              <div className="max-w-xl space-y-4">
                <div className="p-4 rounded-xl bg-[#191b22] border border-blue-500/20 space-y-3">
                  <div className="flex items-center space-x-2 text-blue-400">
                    <Activity className="w-5 h-5" />
                    <h3 className="text-sm font-bold text-gray-100">Chẩn đoán tìm mod lỗi (Phương pháp 50/50)</h3>
                  </div>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    Hệ thống sẽ tự động bật 1 nửa số mod và tắt 1 nửa còn lại. Sau mỗi lần vào game kiểm tra, bạn chỉ cần báo kết quả để ứng dụng khoanh vùng chính xác 1 mod duy nhất gây lỗi.
                  </p>

                  {bisectState ? (
                    <div className="space-y-4 pt-2">
                      {bisectState.finished ? (
                        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-center space-y-2">
                          <AlertTriangle className="w-8 h-8 text-red-400 mx-auto" />
                          <h4 className="text-sm font-bold text-gray-100">Đã phát hiện mod gây lỗi!</h4>
                          <div className="text-sm font-mono text-red-300 font-semibold p-2 rounded bg-[#131418] border border-red-500/20">
                            {bisectState.culpritName}
                          </div>
                          <p className="text-xs text-gray-400">
                            Bạn có thể tắt mod này hoặc kiểm tra lại file config của nó để khắc phục.
                          </p>
                          <div className="pt-2">
                            <button
                              onClick={handleRestoreBisect}
                              disabled={bisectLoading}
                              className="px-4 py-2 rounded-lg bg-[#252834] hover:bg-[#2e3240] text-emerald-400 text-xs font-semibold border border-emerald-500/20 transition cursor-pointer"
                            >
                              Khôi phục lại toàn bộ mod khác
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl bg-[#131418] border border-white/10 space-y-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-gray-200">Vòng thử nghiệm: #{bisectState.step}</span>
                            <span className="text-gray-400">Còn lại: {bisectState.remainingCount} mod nghi vấn</span>
                          </div>

                          <div className="text-xs text-gray-300 p-2 rounded bg-[#1a1c24] border border-white/5">
                            👉 Hiện đang <strong>bật {bisectState.testingCount} mod</strong> và <strong>tắt {bisectState.disabledCount} mod</strong>. Hãy mở game lên kiểm tra:
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 pt-1">
                            <button
                              onClick={() => handleBisectStep('error_persists')}
                              disabled={bisectLoading}
                              className="p-2.5 rounded-lg bg-red-600/20 hover:bg-red-600/30 border border-red-500/30 text-red-300 text-xs font-semibold transition cursor-pointer"
                            >
                              Vẫn bị lỗi
                            </button>
                            <button
                              onClick={() => handleBisectStep('error_gone')}
                              disabled={bisectLoading}
                              className="p-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-semibold transition cursor-pointer"
                            >
                              Đã hết lỗi
                            </button>
                          </div>

                          <button
                            onClick={handleRestoreBisect}
                            disabled={bisectLoading}
                            className="w-full py-1.5 text-[11px] text-gray-400 hover:text-white transition"
                          >
                            Hủy chẩn đoán và khôi phục ban đầu
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="pt-2">
                      <button
                        onClick={handleStartBisect}
                        disabled={bisectLoading}
                        className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition cursor-pointer"
                      >
                        {bisectLoading ? 'Đang chuẩn bị...' : 'Bắt đầu chẩn đoán 50/50'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* VIEW 4: CRASH LOG ANALYSIS */}
            {rightPanelMode === 'crash_log' && (
              <div className="max-w-2xl space-y-3.5">
                {/* Header toolbar */}
                <div className="flex items-center justify-between pb-2 border-b border-[#2a2d36] flex-wrap gap-2">
                  <div className="flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-semibold text-gray-200">Phân tích nhật ký crash</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => handleScanCrashLog()}
                      disabled={crashLoading}
                      className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-[#22252e] hover:bg-[#2b2f3b] text-gray-300 hover:text-white text-xs font-medium border border-white/5 transition cursor-pointer"
                      title="Tự động quét lại toàn bộ thư mục game và thư mục tạm /tmp"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${crashLoading ? 'animate-spin text-emerald-400' : ''}`} />
                      <span>Quét tự động</span>
                    </button>

                    <button
                      onClick={handleSelectCrashFile}
                      className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-[#22252e] hover:bg-[#2b2f3b] text-blue-400 hover:text-blue-300 text-xs font-medium border border-blue-500/20 transition cursor-pointer"
                      title="Chọn tệp log hoặc crash bất kỳ (trong /tmp, Downloads...)"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Chọn file log...</span>
                    </button>

                    <button
                      onClick={() => {
                        setShowPasteModal(prev => !prev);
                        if (!showPasteModal) handlePasteClipboard();
                      }}
                      className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-[#22252e] hover:bg-[#2b2f3b] text-purple-400 hover:text-purple-300 text-xs font-medium border border-purple-500/20 transition cursor-pointer"
                      title="Dán trực tiếp nội dung log từ clipboard"
                    >
                      <Clipboard className="w-3.5 h-3.5" />
                      <span>Dán log</span>
                    </button>
                  </div>
                </div>

                {/* Detected Logs Strip (Auto-detected across ~/.minecraft, /tmp, etc.) */}
                {availableLogs && availableLogs.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#16181f] border border-white/5 space-y-1.5">
                    <div className="text-[11px] text-gray-400 flex items-center justify-between">
                      <span>Phát hiện {availableLogs.length} tệp nhật ký gần đây:</span>
                      <span className="text-[10px] text-gray-500">(Bấm để chuyển đổi tệp phân tích)</span>
                    </div>
                    <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
                      {availableLogs.map((log) => {
                        const isCurrent = selectedLogPath === log.filePath;
                        const isTemp = log.category.includes('tmp');
                        const isCrash = log.category.includes('crash');

                        return (
                          <button
                            key={log.filePath}
                            onClick={() => handleScanCrashLog(log.filePath)}
                            className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition shrink-0 cursor-pointer ${
                              isCurrent
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                                : 'bg-[#1e212b] text-gray-300 hover:text-white border border-white/5'
                            }`}
                            title={`Đường dẫn: ${log.filePath}\nThời gian: ${log.dateStr}\nDung lượng: ${(log.size / 1024).toFixed(1)} KB`}
                          >
                            <span className="truncate max-w-[140px]">{log.fileName}</span>
                            <span className={`px-1 py-0.2 rounded text-[9px] font-semibold ${
                              isTemp 
                                ? 'bg-amber-500/20 text-amber-300' 
                                : isCrash 
                                  ? 'bg-red-500/20 text-red-300' 
                                  : 'bg-blue-500/20 text-blue-300'
                            }`}>
                              {isTemp ? '/tmp' : log.category}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Direct Paste Box (Drawer) */}
                {showPasteModal && (
                  <div className="p-3.5 rounded-xl bg-[#191b24] border border-purple-500/30 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2 text-purple-300 text-xs font-semibold">
                        <Clipboard className="w-4 h-4" />
                        <span>Dán nội dung log crash hoặc bảng điều khiển launcher</span>
                      </div>
                      <button
                        onClick={() => setShowPasteModal(false)}
                        className="text-gray-400 hover:text-white text-xs"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <textarea
                      value={pastedLogText}
                      onChange={(e) => setPastedLogText(e.target.value)}
                      placeholder="Dán toàn bộ nội dung log hoặc stack trace báo lỗi tại đây..."
                      className="w-full h-32 p-3 font-mono text-xs text-gray-200 bg-[#121318] border border-[#2c303f] rounded-lg resize-none focus:outline-none focus:border-purple-400/50"
                      spellCheck={false}
                    />

                    <div className="flex items-center justify-between pt-1">
                      <button
                        onClick={handlePasteClipboard}
                        className="flex items-center space-x-1.5 px-3 py-1 rounded-lg bg-[#252836] hover:bg-[#2f3345] text-gray-300 hover:text-white text-xs transition cursor-pointer"
                      >
                        <Clipboard className="w-3.5 h-3.5 text-purple-400" />
                        <span>Dán từ clipboard</span>
                      </button>

                      <div className="flex items-center space-x-2">
                        {pastedLogText && (
                          <button
                            onClick={() => setPastedLogText('')}
                            className="px-2 py-1 text-xs text-gray-400 hover:text-white"
                          >
                            Xóa
                          </button>
                        )}
                        <button
                          onClick={handleAnalyzePastedLog}
                          disabled={!pastedLogText.trim() || crashLoading}
                          className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Phân tích ngay</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Crash Report View */}
                {crashReport ? (
                  crashReport.error ? (
                    <div className="p-6 rounded-2xl bg-[#191b22] border border-white/5 text-center space-y-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mx-auto">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div className="text-xs text-gray-300 max-w-md mx-auto leading-relaxed">
                        {crashReport.error}
                      </div>
                      <div className="flex items-center justify-center space-x-2.5 pt-2">
                        <button
                          onClick={handleSelectCrashFile}
                          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Chọn file log thủ công</span>
                        </button>
                        <button
                          onClick={() => {
                            setShowPasteModal(true);
                            handlePasteClipboard();
                          }}
                          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#252836] hover:bg-[#2f3345] text-purple-300 text-xs font-medium border border-purple-500/20 transition cursor-pointer"
                        >
                          <Clipboard className="w-3.5 h-3.5" />
                          <span>Dán nội dung log</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Diagnostic Summary Card */}
                      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                        <div className="flex items-center justify-between text-xs text-gray-400 flex-wrap gap-1">
                          <div className="flex items-center space-x-1.5 min-w-0">
                            <span>Nguồn:</span>
                            <strong className="text-gray-200 font-mono truncate max-w-[200px]" title={crashReport.logPath || crashReport.logSource}>
                              {crashReport.logSource}
                            </strong>
                            {crashReport.logLocationType && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                {crashReport.logLocationType}
                              </span>
                            )}
                          </div>
                          <span>{crashReport.logDate}</span>
                        </div>

                        <div>
                          <div className="text-[11px] text-amber-300 font-semibold">Thủ phạm nghi vấn:</div>
                          <div className="text-sm font-bold text-gray-100 font-mono mt-0.5">{crashReport.culprit}</div>

                          {/* Quick 1-click mod disable action if matched */}
                          {culpritMod && (
                            <div className="mt-2 flex items-center justify-between p-2.5 rounded-lg bg-[#14161b] border border-red-500/30">
                              <div className="flex items-center space-x-2 text-xs min-w-0">
                                <span className="text-gray-400 shrink-0">Mod trong danh sách:</span>
                                <strong className="text-red-400 font-semibold truncate">{culpritMod.name}</strong>
                                <span className="text-gray-500 text-[10px]">v{culpritMod.version}</span>
                              </div>
                              {culpritMod.enabled ? (
                                <button
                                  onClick={() => handleRequestToggle(culpritMod)}
                                  className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition cursor-pointer shrink-0 ml-2"
                                >
                                  Tắt mod này ngay
                                </button>
                              ) : (
                                <span className="text-[11px] text-gray-400 italic">Đã tắt mod này</span>
                              )}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="text-[11px] text-amber-300 font-semibold">Hiện tượng & phân tích:</div>
                          <div className="text-xs text-gray-200 mt-0.5 leading-relaxed">{crashReport.summary}</div>
                        </div>

                        <div className="p-2.5 rounded-lg bg-[#14161b] border border-amber-500/20 text-xs text-emerald-300">
                          💡 <strong>Hướng xử lý gợi ý:</strong> {crashReport.advice}
                        </div>
                      </div>

                      {/* Log snippet with copy button */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-gray-400 font-semibold">
                          <span>Trích xuất nhật ký lỗi:</span>
                          <button
                            onClick={() => {
                              if (crashReport.preview) {
                                navigator.clipboard.writeText(crashReport.preview);
                                setCopiedLogSnippet(true);
                                setTimeout(() => setCopiedLogSnippet(false), 2000);
                              }
                            }}
                            className="flex items-center space-x-1 text-gray-400 hover:text-emerald-400 transition cursor-pointer"
                          >
                            {copiedLogSnippet ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span className="text-emerald-400 font-normal">Đã sao chép</span>
                              </>
                            ) : (
                              <>
                                <Clipboard className="w-3.5 h-3.5" />
                                <span className="font-normal">Sao chép log</span>
                              </>
                            )}
                          </button>
                        </div>
                        <div className="bg-[#111215] p-3 rounded-xl border border-white/5 font-mono text-[11px] text-gray-300 max-h-64 overflow-y-auto whitespace-pre select-text">
                          {crashReport.preview}
                        </div>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="p-8 rounded-2xl bg-[#16181f] border border-white/5 text-center space-y-4 my-4">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mx-auto">
                      <FileText className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-gray-200">Chưa tải báo cáo crash</h4>
                      <p className="text-xs text-gray-400 max-w-md mx-auto leading-relaxed">
                        Hệ thống sẽ tự động tìm kiếm các tệp nhật ký lỗi trong thư mục game, thư mục tạm <code className="text-amber-400 font-mono">/tmp</code> của Linux, hoặc bạn có thể dán trực tiếp lỗi từ bảng điều khiển launcher.
                      </p>
                    </div>
                    <div className="flex items-center justify-center space-x-2.5 pt-2">
                      <button
                        onClick={() => handleScanCrashLog()}
                        disabled={crashLoading}
                        className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition cursor-pointer shadow-md shadow-emerald-950/30"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${crashLoading ? 'animate-spin' : ''}`} />
                        <span>Quét tự động</span>
                      </button>
                      <button
                        onClick={handleSelectCrashFile}
                        className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-[#22252e] hover:bg-[#2b2f3b] text-blue-400 border border-blue-500/20 text-xs font-semibold transition cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Chọn file log...</span>
                      </button>
                      <button
                        onClick={() => {
                          setShowPasteModal(true);
                          handlePasteClipboard();
                        }}
                        className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-[#22252e] hover:bg-[#2b2f3b] text-purple-400 border border-purple-500/20 text-xs font-semibold transition cursor-pointer"
                      >
                        <Clipboard className="w-3.5 h-3.5" />
                        <span>Dán log trực tiếp</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* VIEW 5: ORPHANED LIBS LIST */}
            {rightPanelMode === 'orphans' && (
              <div className="max-w-xl space-y-3.5">
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <div className="flex items-center space-x-2 text-amber-400">
                    <Trash2 className="w-5 h-5" />
                    <h3 className="text-sm font-bold text-gray-100">Dọn dẹp thư viện thừa ({orphanCount})</h3>
                  </div>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    Đây là các mod thư viện vẫn đang kích hoạt nhưng không có bất kỳ mod nào khác đang sử dụng đến. Tắt bớt các thư viện này sẽ giúp game khởi động nhanh hơn và tiết kiệm RAM.
                  </p>
                  {orphanCount > 0 && (
                    <div className="pt-2">
                      <button
                        onClick={() => handleBatchToggleOrphans(true)}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition cursor-pointer"
                      >
                        Tắt an toàn tất cả ({orphanCount} thư viện)
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  {mods.filter(m => m.isOrphaned).map(mod => (
                    <div key={mod.filePath} className="flex items-center justify-between p-2.5 rounded-xl bg-[#191b22] border border-white/5">
                      <div>
                        <div className="text-xs font-semibold text-gray-200">{mod.name}</div>
                        <div className="text-[10px] text-gray-400 font-mono">{mod.fileName}</div>
                      </div>
                      <button
                        onClick={() => executeToggle(mod.filePath, false)}
                        className="px-3 py-1 rounded bg-[#252834] hover:bg-red-500/20 text-gray-300 hover:text-red-400 border border-white/5 text-xs transition cursor-pointer"
                      >
                        Tắt mod này
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Smart Dependency Modal */}
      {chainModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#1a1c23] border border-[#2e323e] rounded-xl shadow-2xl p-5 space-y-4">
            <div className="flex items-start space-x-3">
              <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-bold text-gray-100">
                  {chainModal.type === 'enable_missing_deps' 
                    ? 'Bật các thư viện đi kèm?' 
                    : 'Cảnh báo phụ thuộc mod'}
                </h3>
                <p className="text-xs text-gray-300 mt-1 leading-relaxed">
                  {chainModal.type === 'enable_missing_deps' ? (
                    <>
                      Mod <strong className="text-emerald-400">{chainModal.targetMod.name}</strong> cần các thư viện sau đang bị tắt để có thể khởi động:
                    </>
                  ) : (
                    <>
                      Tắt mod <strong className="text-red-400">{chainModal.targetMod.name}</strong> sẽ khiến các mod sau bị lỗi:
                    </>
                  )}
                </p>

                <div className="mt-2.5 p-2 rounded-lg bg-[#131418] border border-white/5 space-y-1 max-h-36 overflow-y-auto">
                  {(chainModal.deps || chainModal.dependents).map(item => (
                    <div key={item.id || item} className="text-xs font-mono text-gray-300 flex items-center space-x-1.5">
                      <span>•</span>
                      <span>{item.name || item}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2.5 pt-2 border-t border-[#2a2d36]">
              <button
                onClick={() => setChainModal(null)}
                className="px-3 py-1.5 rounded-lg text-gray-400 hover:text-white text-xs transition"
              >
                Hủy
              </button>
              {chainModal.type === 'enable_missing_deps' ? (
                <button
                  onClick={() => {
                    executeToggle(chainModal.targetMod.filePath, true);
                    chainModal.deps.forEach(d => executeToggle(d.filePath, true));
                    setChainModal(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                >
                  Bật tất cả cùng lúc
                </button>
              ) : (
                <button
                  onClick={() => {
                    executeToggle(chainModal.targetMod.filePath, false);
                    setChainModal(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition"
                >
                  Vẫn tắt mod này
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

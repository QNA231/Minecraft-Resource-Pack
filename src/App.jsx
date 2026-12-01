import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import PackList from './components/PackList';
import ConflictMatrix from './components/ConflictMatrix';
import TextureBrowser from './components/TextureBrowser';
import { AlertTriangle, Box, ListTree, Loader2, Globe, PanelRightClose, PanelRightOpen, CheckCircle2 } from 'lucide-react';

const Viewer3D = lazy(() => import('./components/Viewer3D'));
const BakeModal = lazy(() => import('./components/BakeModal'));
const ExportOrderModal = lazy(() => import('./components/ExportOrderModal'));
const ModrinthBrowser = lazy(() => import('./components/ModrinthBrowser'));

export default function App() {
  const [currentFolder, setCurrentFolder] = useState(() => {
    try {
      return localStorage.getItem('mc_last_pack_dir') || '';
    } catch (e) {
      return '';
    }
  });

  const [packs, setPacks] = useState([]);
  const [loading, setLoading] = useState(false);

  // Active view tab in middle panel: 'conflicts' | 'browser' | 'modrinth'
  const [middleTab, setMiddleTab] = useState('conflicts');

  // Resizable & collapsible Bento workspace panels
  const [leftWidth, setLeftWidth] = useState(() => {
    try {
      return Number(localStorage.getItem('mc_left_width')) || 336;
    } catch (e) {
      return 336;
    }
  });
  const [rightWidth, setRightWidth] = useState(() => {
    try {
      return Number(localStorage.getItem('mc_right_width')) || 400;
    } catch (e) {
      return 400;
    }
  });
  const [isPreviewOpen, setIsPreviewOpen] = useState(true);

  // Toast notification state
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = (message, type = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleSelectMiddleTab = (tab) => {
    setMiddleTab(tab);
    if (tab === 'modrinth') {
      setIsPreviewOpen(false);
    }
  };

  const startResizeLeft = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = leftWidth;
    let latest = origW;
    const onMove = (ev) => {
      latest = Math.min(460, Math.max(270, origW + (ev.clientX - startX)));
      setLeftWidth(latest);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      try {
        localStorage.setItem('mc_left_width', String(latest));
      } catch (err) {}
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeRight = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = rightWidth;
    let latest = origW;
    const onMove = (ev) => {
      latest = Math.min(560, Math.max(320, origW - (ev.clientX - startX)));
      setRightWidth(latest);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      try {
        localStorage.setItem('mc_right_width', String(latest));
      } catch (err) {}
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Active asset selected for 3d/2d preview
  const [activeAsset, setActiveAsset] = useState(null);
  const [isBakeOpen, setIsBakeOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const loadPacks = async (folder) => {
    setLoading(true);
    try {
      if (window.electronAPI) {
        const res = await window.electronAPI.scanPacks(folder);
        if (res.success) {
          setPacks(res.packs || []);
          setCurrentFolder(res.folder);
          try {
            localStorage.setItem('mc_last_pack_dir', res.folder);
          } catch (e) {}
        }
      }
    } catch (err) {
      console.error('Failed to scan packs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initFolders = async () => {
      let packTarget = currentFolder;
      if (window.electronAPI?.getInitialPaths) {
        try {
          const initPaths = await window.electronAPI.getInitialPaths();
          if (!packTarget && initPaths?.defaultPackDir) {
            packTarget = initPaths.defaultPackDir;
          }
        } catch (e) {}
      }
      if (packTarget) {
        setCurrentFolder(packTarget);
        loadPacks(packTarget);
      }
    };
    initFolders();
  }, []);

  const handleSelectFolder = async () => {
    if (!window.electronAPI) return;
    const res = await window.electronAPI.selectFolder(currentFolder);
    if (!res) return;
    const chosen = typeof res === 'object' ? res.path : res;
    if (chosen) {
      setCurrentFolder(chosen);
      try {
        localStorage.setItem('mc_last_pack_dir', chosen);
      } catch (e) {}
      loadPacks(chosen);
    }
  };

  const handleReorder = async (newPacks) => {
    setPacks(newPacks);
    if (window.electronAPI?.savePackOrder) {
      await window.electronAPI.savePackOrder(currentFolder, newPacks.map(p => p.fileName));
    }
  };

  const handleToggleEnable = (packId) => {
    setPacks(prev => prev.map(p => (p.id === packId ? { ...p, enabled: !p.enabled } : p)));
  };

  const handleSelectAll = () => {
    setPacks(prev => prev.map(p => ({ ...p, enabled: true })));
  };

  const handleDeselectAll = () => {
    setPacks(prev => prev.map(p => ({ ...p, enabled: false })));
  };

  const handleSelectAssetForPreview = (path, packId) => {
    const pack = packs.find(p => p.id === packId);
    setActiveAsset({
      path,
      packId,
      packName: pack ? pack.name : 'Unknown Pack'
    });
    setIsPreviewOpen(true);
  };

  const fetchAssetData = async (packId, relativePath) => {
    if (window.electronAPI) {
      return await window.electronAPI.getPackAsset(packId, relativePath);
    }
    return null;
  };

  const handleBake = async (options) => {
    if (window.electronAPI) {
      return await window.electronAPI.bakePacks(options);
    }
    return { success: false, error: 'Chỉ hoạt động trên ứng dụng Desktop' };
  };

  const handleSelectSaveFile = async (defaultName) => {
    if (window.electronAPI) {
      return await window.electronAPI.selectSaveFile(defaultName);
    }
    return null;
  };

  const handleOpenFolder = (fullPath) => {
    if (window.electronAPI) {
      window.electronAPI.openPath(fullPath);
    }
  };

  const handlePromotePackAbove = (packIdToPromote, targetPackId) => {
    const fromIdx = packs.findIndex(p => p.id === packIdToPromote);
    const toIdx = packs.findIndex(p => p.id === targetPackId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx <= toIdx) return;
    const updated = [...packs];
    const [moved] = updated.splice(fromIdx, 1);
    moved.enabled = true;
    updated.splice(toIdx, 0, moved);
    handleReorder(updated);
    showToast(`Đã đưa "${moved.name}" lên vị trí #${toIdx + 1}`);
  };

  const handleApplyPreset = (preset) => {
    if (!preset || !Array.isArray(preset.items)) return;
    const orderMap = new Map(preset.items.map((it, idx) => [it.fileName, { idx, enabled: it.enabled }]));
    const updated = [...packs]
      .map(p => {
        const saved = orderMap.get(p.fileName);
        return saved ? { ...p, enabled: saved.enabled } : { ...p, enabled: false };
      })
      .sort((a, b) => {
        const ia = orderMap.has(a.fileName) ? orderMap.get(a.fileName).idx : 99999;
        const ib = orderMap.has(b.fileName) ? orderMap.get(b.fileName).idx : 99999;
        return ia - ib;
      });
    handleReorder(updated);
    showToast(`Đã áp dụng preset "${preset.name}"`);
  };

  const handleImportPackFiles = async (filePaths) => {
    if (!window.electronAPI?.importPackFiles || !currentFolder || !filePaths?.length) return;
    const res = await window.electronAPI.importPackFiles({ targetDir: currentFolder, filePaths });
    if (res?.success && res.copiedCount > 0) {
      loadPacks(currentFolder);
      showToast(`Đã thêm ${res.copiedCount} tệp pack vào thư mục`);
    }
    return res;
  };

  const enabledPacks = packs.filter(p => p.enabled);

  const lazyFallback = (
    <div className="flex-1 flex items-center justify-center bg-[var(--bg-app)] text-[var(--text-secondary)] text-xs">
      <Loader2 className="w-4 h-4 animate-spin mr-2 text-emerald-500" />
      <span>Đang tải mô-đun...</span>
    </div>
  );

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Top Navigation */}
      <Navbar
        currentFolder={currentFolder}
        onSelectFolder={handleSelectFolder}
        onRefresh={() => loadPacks(currentFolder)}
        onOpenFolder={handleOpenFolder}
        onOpenBakeModal={() => setIsBakeOpen(true)}
        totalPacks={packs.length}
        enabledPacksCount={enabledPacks.length}
        loading={loading}
      />

      {/* Main Workspace: Floating Bento Columns with Resizable Splitters */}
      <div className="flex-1 flex overflow-hidden bg-[var(--bg-canvas)] p-2.5">
        {/* Column 1: Priority Stack & Pack Manager */}
        <div
          style={{ width: `${leftWidth}px` }}
          className="h-full shrink-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
        >
          <PackList
            packs={packs}
            currentFolder={currentFolder}
            onReorder={handleReorder}
            onToggleEnable={handleToggleEnable}
            onSelectAll={handleSelectAll}
            onDeselectAll={handleDeselectAll}
            onOpenExport={() => setIsExportOpen(true)}
            onApplyPreset={handleApplyPreset}
            onImportPackFiles={handleImportPackFiles}
          />
        </div>

        {/* Resizable Gutter 1 */}
        <div
          onMouseDown={startResizeLeft}
          title="Kéo để thay đổi độ rộng"
          className="w-2.5 h-full shrink-0 cursor-col-resize group flex items-center justify-center"
        >
          <div className="w-0.5 h-10 rounded-full bg-white/10 group-hover:bg-emerald-400/80 transition-colors" />
        </div>

        {/* Column 2: Conflict Matrix, Asset Browser & Modrinth Hub */}
        <div className="flex-1 min-w-[360px] h-full flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden">
          <div className="h-11 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-3 flex items-center justify-between gap-2">
            <div className="flex items-center space-x-1 overflow-x-auto no-scrollbar">
              <button
                onClick={() => handleSelectMiddleTab('conflicts')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 ${
                  middleTab === 'conflicts'
                    ? 'bg-[var(--bg-elevated)] text-emerald-400 border border-[var(--border-strong)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                <span>Bảng xung đột</span>
              </button>

              <button
                onClick={() => handleSelectMiddleTab('browser')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 ${
                  middleTab === 'browser'
                    ? 'bg-[var(--bg-elevated)] text-emerald-400 border border-[var(--border-strong)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ListTree className="w-3.5 h-3.5 text-blue-500" />
                <span>Kho tài nguyên hợp nhất</span>
              </button>

              <button
                onClick={() => handleSelectMiddleTab('modrinth')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 ${
                  middleTab === 'modrinth'
                    ? 'bg-[var(--bg-elevated)] text-emerald-400 border border-[var(--border-strong)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
                <span>Tải từ Modrinth</span>
              </button>
            </div>

            <button
              onClick={() => setIsPreviewOpen(!isPreviewOpen)}
              className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer shrink-0"
              title={isPreviewOpen ? 'Thu gọn khung xem trước 3d' : 'Mở khung xem trước 3d'}
            >
              {isPreviewOpen ? (
                <PanelRightClose className="w-3.5 h-3.5" />
              ) : (
                <>
                  <PanelRightOpen className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Xem trước</span>
                </>
              )}
            </button>
          </div>

          <div className="flex-1 overflow-hidden">
            {middleTab === 'conflicts' ? (
              <ConflictMatrix
                packs={packs}
                activeAsset={activeAsset}
                onSelectAssetForPreview={handleSelectAssetForPreview}
                onFetchAsset={fetchAssetData}
                onPromotePackAbove={handlePromotePackAbove}
              />
            ) : middleTab === 'browser' ? (
              <TextureBrowser
                packs={packs}
                activeAsset={activeAsset}
                onSelectAssetForPreview={handleSelectAssetForPreview}
                onFetchAsset={fetchAssetData}
              />
            ) : (
              <Suspense fallback={lazyFallback}>
                <ModrinthBrowser
                  packs={packs}
                  currentFolder={currentFolder}
                  onPackDownloaded={() => {
                    loadPacks(currentFolder);
                    showToast('Đã tải pack từ Modrinth và cập nhật danh sách');
                  }}
                />
              </Suspense>
            )}
          </div>
        </div>

        {/* Column 3: Resizable & Collapsible 3D Interactive Previewer */}
        {isPreviewOpen && (
          <>
            <div
              onMouseDown={startResizeRight}
              title="Kéo để thay đổi độ rộng"
              className="w-2.5 h-full shrink-0 cursor-col-resize group flex items-center justify-center"
            >
              <div className="w-0.5 h-10 rounded-full bg-white/10 group-hover:bg-emerald-400/80 transition-colors" />
            </div>

            <div
              style={{ width: `${rightWidth}px` }}
              className="h-full shrink-0 flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
            >
              <div className="h-11 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-3 flex items-center justify-between">
                <div className="flex items-center space-x-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Box className="w-4 h-4 text-emerald-500" />
                  <span>Xem trước 3d sandbox</span>
                </div>
                {activeAsset && (
                  <span className="text-[10px] text-[var(--text-secondary)] truncate max-w-[180px]" title={activeAsset.path}>
                    {activeAsset.path.split('/').pop()}
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-hidden">
                <Suspense fallback={lazyFallback}>
                  <Viewer3D
                    activeAsset={activeAsset}
                    packs={packs}
                    onFetchAsset={fetchAssetData}
                  />
                </Suspense>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Export Order Modal */}
      {isExportOpen && (
        <Suspense fallback={null}>
          <ExportOrderModal
            isOpen={isExportOpen}
            onClose={() => setIsExportOpen(false)}
            packs={packs}
            currentFolder={currentFolder}
            onOpenFolder={handleOpenFolder}
          />
        </Suspense>
      )}

      {/* Bake Modal */}
      {isBakeOpen && (
        <Suspense fallback={null}>
          <BakeModal
            isOpen={isBakeOpen}
            onClose={() => setIsBakeOpen(false)}
            enabledPacks={enabledPacks}
            currentFolder={currentFolder}
            onBake={handleBake}
            onSelectSaveFile={handleSelectSaveFile}
            onOpenFolder={handleOpenFolder}
          />
        </Suspense>
      )}

      {/* Lightweight Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center space-x-2 px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-emerald-500/40 shadow-2xl text-xs font-medium text-[var(--text-primary)]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

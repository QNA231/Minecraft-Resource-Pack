import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import PackList from './components/PackList';
import ConflictMatrix from './components/ConflictMatrix';
import Viewer3D from './components/Viewer3D';
import TextureBrowser from './components/TextureBrowser';
import BakeModal from './components/BakeModal';
import ExportOrderModal from './components/ExportOrderModal';
import ModStudio from './components/ModStudio';
import { Layers, AlertTriangle, Eye, Box, ListTree } from 'lucide-react';

export default function App() {
  const [studioMode, setStudioModeState] = useState(() => {
    try {
      return localStorage.getItem('mc_active_studio_mode') || 'mods';
    } catch (e) {
      return 'mods';
    }
  });

  const setStudioMode = (mode) => {
    setStudioModeState(mode);
    try {
      localStorage.setItem('mc_active_studio_mode', mode);
    } catch (e) {}
  };

  const [currentFolder, setCurrentFolder] = useState(() => {
    try {
      return localStorage.getItem('mc_last_pack_dir') || '';
    } catch (e) {
      return '';
    }
  });

  const [gameDir, setGameDir] = useState(() => {
    try {
      const saved = localStorage.getItem('mc_last_game_dir');
      if (saved) return saved;
      const packDir = localStorage.getItem('mc_last_pack_dir');
      if (packDir && packDir.toLowerCase().includes('mods')) return packDir;
      return 'D:\\Downloads\\mods';
    } catch (e) {
      return 'D:\\Downloads\\mods';
    }
  });
  const [packs, setPacks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Active view tab in middle panel: 'conflicts' or 'browser'
  const [middleTab, setMiddleTab] = useState('conflicts');

  // Active asset selected for 3D/2D preview
  const [activeAsset, setActiveAsset] = useState(null);

  // Bake modal state
  const [isBakeOpen, setIsBakeOpen] = useState(false);

  // Export order modal state
  const [isExportOpen, setIsExportOpen] = useState(false);

  const [modRefreshTick, setModRefreshTick] = useState(0);

  // Scan folder for packs
  const loadPacks = async (folder) => {
    setLoading(true);
    setError(null);
    try {
      if (window.electronAPI) {
        const res = await window.electronAPI.scanPacks(folder);
        if (res.success) {
          setPacks(res.packs || []);
          setCurrentFolder(res.folder);
          try {
            localStorage.setItem('mc_last_pack_dir', res.folder);
          } catch (e) {}
        } else {
          setError(res.error || 'Không thể quét thư mục');
        }
      } else {
        // Mock fallback for browser testing if opened outside Electron
        setPacks([
          {
            id: 'fa-base',
            name: 'FreshAnimations_v1.10.5',
            fileName: 'FreshAnimations_v1.10.5.zip',
            path: 'FreshAnimations_v1.10.5.zip',
            size: 15000000,
            packFormat: 97.1,
            fileCount: 420,
            files: ['assets/minecraft/textures/entity/creeper/creeper.png', 'assets/minecraft/optifine/cem/creeper.jem'],
            enabled: true
          }
        ]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initFolders = async () => {
      let packTarget = currentFolder;
      let modTarget = gameDir;

      if (window.electronAPI && window.electronAPI.getInitialPaths) {
        try {
          const initPaths = await window.electronAPI.getInitialPaths();
          if (initPaths) {
            if (!packTarget && initPaths.defaultPackDir) {
              packTarget = initPaths.defaultPackDir;
            }
            if (!modTarget && initPaths.defaultGameDir) {
              modTarget = initPaths.defaultGameDir;
            }
          }
        } catch (e) {}
      }

      // If pack target path points directly to mods folder, prioritize mod target and switch to mods
      if (packTarget && (packTarget.toLowerCase().endsWith('mods') || packTarget.toLowerCase().includes('mods'))) {
        modTarget = packTarget;
        setStudioMode('mods');
      }

      if (packTarget) {
        setCurrentFolder(packTarget);
        loadPacks(packTarget);
      }
      if (modTarget) {
        setGameDir(modTarget);
      }
    };
    initFolders();
  }, []);

  const handleSelectFolder = async () => {
    if (window.electronAPI) {
      const defaultToOpen = studioMode === 'mods' ? (gameDir || currentFolder) : currentFolder;
      const res = await window.electronAPI.selectFolder(defaultToOpen);
      if (!res) return;

      const chosen = typeof res === 'object' ? res.path : res;
      const suggestedMode = typeof res === 'object' ? res.suggestedMode : null;
      const hasMods = typeof res === 'object' ? res.hasMods : false;
      const hasPacks = typeof res === 'object' ? res.hasPacks : false;

      // Smart auto-detection of selected directory
      if (suggestedMode === 'mods' || (hasMods && !hasPacks)) {
        setGameDir(chosen);
        setStudioMode('mods');
        try {
          localStorage.setItem('mc_last_game_dir', chosen);
        } catch (e) {}
        setModRefreshTick(prev => prev + 1);
      } else if (suggestedMode === 'packs' || (hasPacks && !hasMods)) {
        setCurrentFolder(chosen);
        setStudioMode('packs');
        try {
          localStorage.setItem('mc_last_pack_dir', chosen);
        } catch (e) {}
        loadPacks(chosen);
      } else {
        // Fallback for custom or multi-purpose instances
        if (studioMode === 'mods') {
          setGameDir(chosen);
          try {
            localStorage.setItem('mc_last_game_dir', chosen);
          } catch (e) {}
          setModRefreshTick(prev => prev + 1);
        } else {
          setCurrentFolder(chosen);
          try {
            localStorage.setItem('mc_last_pack_dir', chosen);
          } catch (e) {}
          loadPacks(chosen);
        }
      }
    }
  };

  const handleReorder = async (newPacks) => {
    setPacks(newPacks);
    // Save order permanently to pack-order.json
    if (window.electronAPI && window.electronAPI.savePackOrder) {
      const fileNames = newPacks.map(p => p.fileName);
      await window.electronAPI.savePackOrder(currentFolder, fileNames);
    }
  };

  const handleToggleEnable = (packId) => {
    setPacks(prev => prev.map(p => p.id === packId ? { ...p, enabled: !p.enabled } : p));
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

  const enabledPacks = packs.filter(p => p.enabled);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#121316]">
      {/* Top Navigation */}
      <Navbar
        activeStudioMode={studioMode}
        onChangeStudioMode={setStudioMode}
        currentFolder={studioMode === 'mods' ? (gameDir || currentFolder) : currentFolder}
        onSelectFolder={handleSelectFolder}
        onRefresh={() => {
          if (studioMode === 'packs') {
            loadPacks(currentFolder);
          } else {
            setModRefreshTick(prev => prev + 1);
          }
        }}
        onOpenFolder={handleOpenFolder}
        onOpenBakeModal={() => setIsBakeOpen(true)}
        totalPacks={packs.length}
        enabledPacksCount={enabledPacks.length}
        loading={loading}
      />

      {studioMode === 'mods' ? (
        <ModStudio
          gameDir={gameDir || currentFolder}
          refreshTick={modRefreshTick}
          onSelectFolder={handleSelectFolder}
          onOpenFolder={handleOpenFolder}
        />
      ) : (
        /* Main Workspace: 3 Columns for Resource Packs */
        <div className="flex-1 flex overflow-hidden">
          {/* Column 1: Priority Stack & Pack Manager */}
          <div className="w-[340px] min-w-[320px] max-w-[380px] h-full shrink-0">
            <PackList
              packs={packs}
              onReorder={handleReorder}
              onToggleEnable={handleToggleEnable}
              onSelectAll={handleSelectAll}
              onDeselectAll={handleDeselectAll}
              onOpenExport={() => setIsExportOpen(true)}
            />
          </div>

          {/* Column 2: Conflict Matrix & Asset Inspector (Middle) */}
          <div className="flex-1 min-w-[380px] h-full flex flex-col border-r border-[#2a2d36]">
            {/* Subheader tabs */}
            <div className="h-10 bg-[#16181d] border-b border-[#2a2d36] px-3 flex items-center justify-between">
              <div className="flex items-center space-x-1">
                <button
                  onClick={() => setMiddleTab('conflicts')}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                    middleTab === 'conflicts'
                      ? 'bg-[#22252e] text-emerald-400 border border-[#333744]'
                      : 'text-gray-400 hover:text-gray-200'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  <span>Bảng xung đột (Conflicts)</span>
                </button>

                <button
                  onClick={() => setMiddleTab('browser')}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                    middleTab === 'browser'
                      ? 'bg-[#22252e] text-emerald-400 border border-[#333744]'
                      : 'text-gray-400 hover:text-gray-200'
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5 text-blue-400" />
                  <span>Kho tài nguyên hợp nhất</span>
                </button>
              </div>
            </div>

            {/* Middle Body */}
            <div className="flex-1 overflow-hidden">
              {middleTab === 'conflicts' ? (
                <ConflictMatrix
                  packs={packs}
                  activeAsset={activeAsset}
                  onSelectAssetForPreview={handleSelectAssetForPreview}
                />
              ) : (
                <TextureBrowser
                  packs={packs}
                  activeAsset={activeAsset}
                  onSelectAssetForPreview={handleSelectAssetForPreview}
                  onFetchAsset={fetchAssetData}
                />
              )}
            </div>
          </div>

          {/* Column 3: 3D Interactive Previewer (Right, 420px) */}
          <div className="w-[420px] min-w-[380px] max-w-[500px] h-full flex flex-col bg-[#14161b]">
            <div className="h-10 bg-[#16181d] border-b border-[#2a2d36] px-3 flex items-center justify-between">
              <div className="flex items-center space-x-1.5 text-xs font-semibold text-gray-200">
                <Box className="w-4 h-4 text-emerald-400" />
                <span>3D WebGL sandbox preview</span>
              </div>
              {activeAsset && (
                <span className="text-[10px] text-gray-400 truncate max-w-[180px]" title={activeAsset.path}>
                  {activeAsset.path.split('/').pop()}
                </span>
              )}
            </div>

            <div className="flex-1 overflow-hidden">
              <Viewer3D
                activeAsset={activeAsset}
                packs={packs}
                onFetchAsset={fetchAssetData}
              />
            </div>
          </div>
        </div>
      )}

      {/* Export Order Modal */}
      <ExportOrderModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        packs={packs}
        currentFolder={currentFolder}
        onOpenFolder={handleOpenFolder}
      />

      {/* Bake Modal */}
      <BakeModal
        isOpen={isBakeOpen}
        onClose={() => setIsBakeOpen(false)}
        enabledPacks={enabledPacks}
        currentFolder={currentFolder}
        gameDir={gameDir}
        onBake={handleBake}
        onSelectSaveFile={handleSelectSaveFile}
        onOpenFolder={handleOpenFolder}
      />
    </div>
  );
}

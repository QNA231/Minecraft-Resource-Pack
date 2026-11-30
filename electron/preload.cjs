const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getInitialPaths: () => ipcRenderer.invoke('get-initial-paths'),
  saveLastDir: (folderPath) => ipcRenderer.invoke('save-last-dir', folderPath),
  scanPacks: (folderPath) => ipcRenderer.invoke('scan-packs', folderPath),
  getPackAsset: (packPath, relativePath) => ipcRenderer.invoke('get-pack-asset', { packPath, relativePath }),
  savePackOrder: (folder, fileNames) => ipcRenderer.invoke('save-pack-order', { folder, fileNames }),
  exportOrderFile: (data) => ipcRenderer.invoke('export-order-file', data),
  analyzePacksBloat: (options) => ipcRenderer.invoke('analyze-packs-bloat', options),
  bakePacks: (options) => ipcRenderer.invoke('bake-packs', options),
  selectFolder: (defaultPath) => ipcRenderer.invoke('select-folder', defaultPath),
  selectSaveFile: (options) => ipcRenderer.invoke('select-save-file', options),
  openPath: (fullPath) => ipcRenderer.invoke('open-path', fullPath),
  
  // Mod Studio APIs
  scanMods: (gameDir) => ipcRenderer.invoke('scan-mods', gameDir),
  toggleMod: (data) => ipcRenderer.invoke('toggle-mod', data),
  batchToggleMods: (data) => ipcRenderer.invoke('batch-toggle-mods', data),
  readModConfig: (data) => ipcRenderer.invoke('read-mod-config', data),
  saveModConfig: (data) => ipcRenderer.invoke('save-mod-config', data),
  selectConfigDir: (defaultPath) => ipcRenderer.invoke('select-config-dir', defaultPath),
  initSampleConfigs: (gameDir) => ipcRenderer.invoke('init-sample-configs', gameDir),
  analyzeCrashLog: (options) => ipcRenderer.invoke('analyze-crash-log', options),
  selectCrashFile: () => ipcRenderer.invoke('select-crash-file'),
  getAvailableCrashLogs: (gameDir) => ipcRenderer.invoke('get-available-crash-logs', gameDir),
  troubleshootBisect: (data) => ipcRenderer.invoke('troubleshoot-bisect', data),

  onBakeProgress: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('bake-progress', subscription);
    return () => ipcRenderer.removeListener('bake-progress', subscription);
  }
});

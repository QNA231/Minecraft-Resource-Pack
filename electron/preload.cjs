const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getInitialPaths: () => ipcRenderer.invoke('get-initial-paths'),
  saveLastDir: (folderPath) => ipcRenderer.invoke('save-last-dir', folderPath),
  scanPacks: (folderPath) => ipcRenderer.invoke('scan-packs', folderPath),
  getPackAsset: (packPath, relativePath) => ipcRenderer.invoke('get-pack-asset', { packPath, relativePath }),
  savePackOrder: (folder, fileNames) => ipcRenderer.invoke('save-pack-order', { folder, fileNames }),
  exportOrderFile: (data) => ipcRenderer.invoke('export-order-file', data),
  importPackFiles: (data) => ipcRenderer.invoke('import-pack-files', data),
  bakePacks: (options) => ipcRenderer.invoke('bake-packs', options),
  selectFolder: (defaultPath) => ipcRenderer.invoke('select-folder', defaultPath),
  selectSaveFile: (options) => ipcRenderer.invoke('select-save-file', options),
  openPath: (fullPath) => ipcRenderer.invoke('open-path', fullPath),
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),

  // Modrinth Resource Pack Hub APIs
  modrinthSearch: (options) => ipcRenderer.invoke('modrinth-search', options),
  modrinthProjectDetails: (options) => ipcRenderer.invoke('modrinth-project-details', options),
  modrinthDownloadPack: (options) => ipcRenderer.invoke('modrinth-download-pack', options),
  modrinthCheckUpdates: (options) => ipcRenderer.invoke('modrinth-check-updates', options),

  onBakeProgress: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('bake-progress', subscription);
    return () => ipcRenderer.removeListener('bake-progress', subscription);
  }
});

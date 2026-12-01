const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const AdmZip = require('adm-zip');
const {
  JSON_MINIFY_EXTS,
  isJunkOrBloat,
  normalizePackAssetPath,
  parseOverlayRange,
  safeParseJsonText,
  minifyJsonBuffer,
  stripPngMetadata,
  downscalePngIfNeeded,
  readPackEntries,
  analyzePacksBloat,
  writeOptimizedZip,
  writeUnpackedFolderPack
} = require('./packOptimizer.cjs');

// ==========================================
// Persistent User Settings Storage
// ==========================================
function getSettingsFilePath() {
  try {
    return path.join(app.getPath('userData'), 'user_settings.json');
  } catch (e) {
    return path.join(os.homedir(), '.minecraft_pack_studio_settings.json');
  }
}

function loadUserSettings() {
  try {
    const p = getSettingsFilePath();
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch (e) {
    console.error('Failed to load user settings:', e);
  }
  return {};
}

function saveUserSettings(newSettings) {
  try {
    const p = getSettingsFilePath();
    const existing = loadUserSettings();
    const merged = { ...existing, ...newSettings };
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(merged, null, 2), 'utf8');
    return true;
  } catch (e) {
    console.error('Failed to save user settings:', e);
    return false;
  }
}

// ==========================================
// Cross-Platform Directory Resolution
// ==========================================
function getDefaultPackDir() {
  const saved = loadUserSettings();
  if (saved.lastPackDir && fs.existsSync(saved.lastPackDir)) {
    return saved.lastPackDir;
  }

  // Windows priority paths
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA;
    if (appData) {
      const mcWin = path.join(appData, '.minecraft', 'resourcepacks');
      if (fs.existsSync(mcWin)) return mcWin;
    }
  }

  // Linux priority paths (Fedora, Ubuntu, Arch, etc.)
  const mcLinux = path.join(os.homedir(), '.minecraft', 'resourcepacks');
  if (fs.existsSync(mcLinux)) return mcLinux;

  // macOS priority paths
  const mcMac = path.join(os.homedir(), 'Library', 'Application Support', 'minecraft', 'resourcepacks');
  if (fs.existsSync(mcMac)) return mcMac;

  // Fallbacks
  const downloads = path.join(os.homedir(), 'Downloads');
  if (fs.existsSync(downloads)) return downloads;
  return os.homedir();
}

function getDefaultOutputDir(baseDir, defaultName = 'MergedPack.zip') {
  if (baseDir && fs.existsSync(baseDir)) {
    const baseName = path.basename(baseDir).toLowerCase();
    if (baseName === 'assets') {
      return path.join(path.dirname(baseDir), defaultName);
    }
    return path.join(baseDir, defaultName);
  }

  const saved = loadUserSettings();
  if (saved.lastOutputDir && fs.existsSync(path.dirname(saved.lastOutputDir))) {
    return path.join(path.dirname(saved.lastOutputDir), defaultName);
  }

  const packDir = getDefaultPackDir();
  const packBaseName = path.basename(packDir).toLowerCase();
  if (packBaseName === 'assets') {
    return path.join(path.dirname(packDir), defaultName);
  }
  return path.join(packDir, defaultName);
}

// Custom isolated user data directory to prevent GPUCache locking issues across dev restarts
try {
  const customUserData = path.join(app.getPath('appData'), 'minecraft-pack-studio-v2');
  app.setPath('userData', customUserData);
} catch (e) {}

// Sandbox & GPU crash resilience
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu-sandbox');

// Linux sandbox compatibility flags
if (process.platform === 'linux') {
  if (process.argv.includes('--no-sandbox') || process.env.ELECTRON_NO_SANDBOX === '1') {
    app.commandLine.appendSwitch('no-sandbox');
    app.commandLine.appendSwitch('disable-gpu-sandbox');
  }
}

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1450,
    height: 920,
    minWidth: 1050,
    minHeight: 680,
    title: 'PackForge',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#0d0e11',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });

  const distPath = path.join(__dirname, '../dist/index.html');
  const appDistPath = path.join(app.getAppPath(), 'dist/index.html');
  
  if (fs.existsSync(distPath)) {
    mainWindow.loadFile(distPath);
  } else if (fs.existsSync(appDistPath)) {
    mainWindow.loadFile(appDistPath);
  } else {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173');
  }

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      mainWindow.reload();
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('console-message', (event, level, message) => {
    console.log(`[RENDERER LOG] ${message}`);
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ==========================================
// Filtering & Optimization Helpers
// (Shared core helpers imported from ./packOptimizer.cjs)
// ==========================================

function normalizeLegacyAssetPath(entryName) {
  const norm = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
  const assetsIdx = norm.indexOf('assets/');
  if (assetsIdx !== -1) {
    return norm.slice(assetsIdx);
  }
  return norm;
}

// Multi-version overlay resolver:
// Evaluates pack.mcmeta overlays and version folders to pick active folders matching targetFormat
// and explicitly excludes all inactive older version folders.
function getPackOverlays(zip, targetFormat = 97.1) {
  let mcmeta = null;
  const entries = zip.getEntries();
  const rootDirs = new Set();

  for (const e of entries) {
    const parts = e.entryName.split('/');
    if (parts.length > 1 && parts[0]) rootDirs.add(parts[0]);
    if (e.entryName.toLowerCase() === 'pack.mcmeta') {
      try {
        mcmeta = JSON.parse(e.getData().toString('utf8'));
      } catch (err) {}
    }
  }

  const overlayEntries = mcmeta?.overlays?.entries || [];
  const activeOverlays = new Set();
  const inactiveOverlays = new Set();

  if (overlayEntries.length > 0) {
    const matched = [];
    const unmatched = [];
    for (const ov of overlayEntries) {
      if (!ov || !ov.directory) continue;
      const range = parseOverlayRange(ov.formats || { min_format: ov.min_format, max_format: ov.max_format });
      if (targetFormat >= range.min && targetFormat <= range.max) {
        matched.push({ dir: ov.directory, range });
      } else {
        unmatched.push({ dir: ov.directory, range });
      }
    }

    if (matched.length > 0) {
      for (const m of matched) activeOverlays.add(m.dir);
      for (const u of unmatched) inactiveOverlays.add(u.dir);
    } else {
      // If none matched directly (pack's max format is lower than current MC format),
      // pick highest overlay with range.min <= targetFormat
      unmatched.sort((a, b) => b.range.max - a.range.max);
      const candidates = unmatched.filter(u => u.range.min <= targetFormat);
      if (candidates.length > 0) {
        activeOverlays.add(candidates[0].dir);
        for (const u of unmatched) {
          if (u.dir !== candidates[0].dir) inactiveOverlays.add(u.dir);
        }
      } else {
        for (const u of unmatched) inactiveOverlays.add(u.dir);
      }
    }
  }

  // Any other root directory that looks like a versioned folder (e.g. 1.21.x, 26.x, 21-x, cit_)
  // not marked active is marked inactive.
  const versionRegex = /^(\d+[\.\-_]\d+|cit_)/i;
  for (const d of rootDirs) {
    if (d === 'assets' || d === '__MACOSX') continue;
    if (versionRegex.test(d)) {
      if (!activeOverlays.has(d) && !inactiveOverlays.has(d)) {
        inactiveOverlays.add(d);
      }
    }
  }

  return { activeOverlays, inactiveOverlays, overlayEntries };
}

// In-memory LRU-style cache for unchanged pack archives (avoids re-parsing .zip on refresh)
const packInspectCache = new Map();

// Inspect pack metadata and file list (filtered to active version)
function inspectPack(packPath, targetFormat = 97.1) {
  try {
    const stats = fs.statSync(packPath);
    const cacheKey = `${packPath}|${stats.size}|${stats.mtimeMs}|${targetFormat}`;
    if (stats.isFile() && packInspectCache.has(cacheKey)) {
      const cached = packInspectCache.get(cacheKey);
      return { ...cached, enabled: true };
    }
    const fileName = path.basename(packPath);
    const isZip = fileName.toLowerCase().endsWith('.zip');
    
    let description = '';
    let packFormat = 97.1;
    let iconBase64 = null;
    const fileEntriesMap = new Map(); // canonicalPath -> canonicalPath

    if (isZip) {
      const zip = new AdmZip(packPath);
      const entries = zip.getEntries();
      const { activeOverlays, inactiveOverlays, overlayEntries } = getPackOverlays(zip, targetFormat);

      // 1. Base entries (skipping inactive version folders and system junk)
      for (const entry of entries) {
        if (entry.isDirectory) continue;
        const rawName = entry.entryName;
        if (isJunkOrBloat(rawName, false, false)) continue;

        const firstSegment = rawName.split('/')[0];
        if (inactiveOverlays.has(firstSegment) || activeOverlays.has(firstSegment)) continue;

        const canonical = normalizeLegacyAssetPath(rawName);
        const lower = canonical.toLowerCase();

        if (!fileEntriesMap.has(lower)) {
          fileEntriesMap.set(lower, canonical);
        }

        if (lower === 'pack.mcmeta') {
          try {
            const metaRaw = entry.getData().toString('utf8');
            const metaJson = JSON.parse(metaRaw);
            if (metaJson.pack) {
              packFormat = metaJson.pack.pack_format || packFormat;
              description = typeof metaJson.pack.description === 'string'
                ? metaJson.pack.description
                : JSON.stringify(metaJson.pack.description);
            }
          } catch (e) {}
        } else if (lower === 'pack.png' && !iconBase64) {
          try {
            const iconBuf = entry.getData();
            iconBase64 = `data:image/png;base64,${iconBuf.toString('base64')}`;
          } catch (e) {}
        }
      }

      // 2. Active overlays override base entries
      for (const ov of overlayEntries) {
        if (!activeOverlays.has(ov.directory)) continue;
        const prefix = ov.directory + '/';
        for (const entry of entries) {
          if (entry.isDirectory) continue;
          if (entry.entryName.startsWith(prefix)) {
            const rawName = entry.entryName;
            if (isJunkOrBloat(rawName, false, false)) continue;
            const canonical = normalizeLegacyAssetPath(rawName);
            fileEntriesMap.set(canonical.toLowerCase(), canonical);
          }
        }
      }
    } else if (stats.isDirectory()) {
      const mcmetaPath = path.join(packPath, 'pack.mcmeta');
      if (fs.existsSync(mcmetaPath)) {
        try {
          const metaJson = JSON.parse(fs.readFileSync(mcmetaPath, 'utf8'));
          if (metaJson.pack) {
            packFormat = metaJson.pack.pack_format || packFormat;
            description = typeof metaJson.pack.description === 'string'
              ? metaJson.pack.description
              : JSON.stringify(metaJson.pack.description);
          }
        } catch (e) {}
      }
      const iconPath = path.join(packPath, 'pack.png');
      if (fs.existsSync(iconPath)) {
        const iconBuf = fs.readFileSync(iconPath);
        iconBase64 = `data:image/png;base64,${iconBuf.toString('base64')}`;
      }

      function walkDir(currentPath, baseDir) {
        const files = fs.readdirSync(currentPath);
        for (const file of files) {
          const full = path.join(currentPath, file);
          const s = fs.statSync(full);
          if (s.isDirectory()) {
            walkDir(full, baseDir);
          } else {
            const rel = path.relative(baseDir, full).replace(/\\/g, '/');
            if (isJunkOrBloat(rel, false, false)) continue;
            const canonical = normalizeLegacyAssetPath(rel);
            fileEntriesMap.set(canonical.toLowerCase(), canonical);
          }
        }
      }
      walkDir(packPath, packPath);
    }

    const uniqueFiles = Array.from(fileEntriesMap.values());

    const resultObj = {
      id: packPath,
      name: fileName.replace(/\.zip$/i, ''),
      fileName,
      path: packPath,
      size: stats.size,
      packFormat,
      description: description || 'Không có mô tả',
      icon: iconBase64,
      fileCount: uniqueFiles.length,
      files: uniqueFiles,
      enabled: true
    };

    if (stats.isFile()) {
      const cacheKey = `${packPath}|${stats.size}|${stats.mtimeMs}|${targetFormat}`;
      if (packInspectCache.size >= 200) {
        const oldestKey = packInspectCache.keys().next().value;
        packInspectCache.delete(oldestKey);
      }
      packInspectCache.set(cacheKey, resultObj);
    }

    return { ...resultObj };
  } catch (err) {
    console.error('Failed to read pack:', packPath, err);
    return null;
  }
}

// ==========================================
// IPC Handlers
// ==========================================

// Get initial cross-platform paths
ipcMain.handle('get-initial-paths', async () => {
  const packDir = getDefaultPackDir();
  const outputDir = getDefaultOutputDir(packDir, 'MergedPack.zip');
  return {
    defaultPackDir: packDir,
    defaultOutputDir: outputDir
  };
});

// Save last used directory
ipcMain.handle('save-last-dir', async (event, folderPath) => {
  if (folderPath && fs.existsSync(folderPath)) {
    saveUserSettings({ lastPackDir: folderPath });
    return true;
  }
  return false;
});

// Scan folder for packs
ipcMain.handle('scan-packs', async (event, folderPath) => {
  const targetDir = folderPath || getDefaultPackDir();
  if (!fs.existsSync(targetDir)) {
    return { success: false, error: `Thư mục không tồn tại: ${targetDir}`, packs: [] };
  }

  // Save current directory as last used
  saveUserSettings({ lastPackDir: targetDir });

  try {
    const items = fs.readdirSync(targetDir);
    const packs = [];

    for (const item of items) {
      if (isJunkOrBloat(item, false, false)) continue;
      const fullPath = path.join(targetDir, item);
      const isZip = item.toLowerCase().endsWith('.zip');
      const isDir = fs.statSync(fullPath).isDirectory();

      if (isZip || (isDir && fs.existsSync(path.join(fullPath, 'pack.mcmeta')))) {
        const packInfo = inspectPack(fullPath, 97.1);
        if (packInfo) {
          packs.push(packInfo);
        }
      }
    }

    // Load saved pack order if exists in parent or current directory
    let orderFilePath = path.join(path.dirname(targetDir), 'pack-order.json');
    if (!fs.existsSync(orderFilePath)) {
      orderFilePath = path.join(targetDir, 'pack-order.json');
    }

    if (fs.existsSync(orderFilePath)) {
      try {
        const savedOrder = JSON.parse(fs.readFileSync(orderFilePath, 'utf8'));
        if (Array.isArray(savedOrder)) {
          packs.sort((a, b) => {
            const idxA = savedOrder.indexOf(a.fileName);
            const idxB = savedOrder.indexOf(b.fileName);
            if (idxA !== -1 && idxB !== -1) return idxA - idxB;
            if (idxA !== -1) return -1;
            if (idxB !== -1) return 1;
            return 0;
          });
        }
      } catch (e) {
        console.error('Error sorting by saved order:', e);
      }
    }

    return { success: true, folder: targetDir, packs };
  } catch (error) {
    return { success: false, error: error.message, packs: [] };
  }
});

// Save pack order
ipcMain.handle('save-pack-order', async (event, { folder, fileNames }) => {
  try {
    const targetFolder = folder || getDefaultPackDir();
    const parentDir = path.dirname(targetFolder);
    const orderFilePath = path.join(parentDir, 'pack-order.json');
    fs.writeFileSync(orderFilePath, JSON.stringify(fileNames, null, 2), 'utf8');

    // Also auto-generate human-readable pack-order.txt
    try {
      const txtLines = [
        '========================================================================',
        'DANH SÁCH THỨ TỰ RESOURCE PACK - PACKFORGE',
        `Thời gian cập nhật: ${new Date().toLocaleString('vi-VN')}`,
        `Thư mục: ${targetFolder}`,
        `Tổng số pack: ${fileNames.length}`,
        '========================================================================\n',
        '[THỨ TỰ TỪ TRÊN XUỐNG DƯỚI - TRÊN CÙNG LÀ ƯU TIÊN CAO NHẤT]\n'
      ];
      fileNames.forEach((name, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        txtLines.push(`#${num}. ${name}`);
      });
      txtLines.push('\n========================================================================');
      txtLines.push('Lưu ý Fresh Animations:');
      txtLines.push('- Các pack mở rộng FA+ cần nằm trên FreshAnimations gốc.');
      txtLines.push('========================================================================');

      const txtFilePath = path.join(parentDir, 'pack-order.txt');
      fs.writeFileSync(txtFilePath, txtLines.join('\n'), 'utf8');
    } catch (txtErr) {
      console.warn('Failed to auto-write pack-order.txt:', txtErr);
    }

    return { success: true, path: orderFilePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Export pack order to custom file dialog
ipcMain.handle('export-order-file', async (event, { content, defaultName, format = 'txt' }) => {
  try {
    const isJson = format === 'json';
    const filters = isJson
      ? [{ name: 'JSON file (*.json)', extensions: ['json'] }]
      : [{ name: 'Text file (*.txt)', extensions: ['txt'] }, { name: 'Markdown (*.md)', extensions: ['md'] }];

    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Xuất danh sách thứ tự Resource Pack',
      defaultPath: path.join(os.homedir(), 'Downloads', defaultName || (isJson ? 'pack-order.json' : 'pack-order.txt')),
      filters
    });

    if (result.canceled || !result.filePath) {
      return { success: false, canceled: true };
    }

    fs.writeFileSync(result.filePath, content, 'utf8');
    return { success: true, filePath: result.filePath };
  } catch (err) {
    console.error('Failed to export order file:', err);
    return { success: false, error: err.message };
  }
});

// Import external .zip pack files via drag-and-drop into current resourcepacks folder
ipcMain.handle('import-pack-files', async (event, { targetDir, filePaths = [] }) => {
  try {
    if (!targetDir || !fs.existsSync(targetDir)) {
      return { success: false, error: 'Thư mục đích không tồn tại' };
    }
    let copiedCount = 0;
    const skipped = [];

    for (const srcPath of filePaths) {
      if (!srcPath || !fs.existsSync(srcPath)) continue;
      const base = path.basename(srcPath);
      if (!base.toLowerCase().endsWith('.zip')) {
        skipped.push(base);
        continue;
      }
      const destPath = path.join(targetDir, base);
      if (path.resolve(srcPath) === path.resolve(destPath)) continue;
      fs.copyFileSync(srcPath, destPath);
      copiedCount++;
    }

    return { success: true, copiedCount, skipped };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Fetch asset data safely with active overlay precedence
ipcMain.handle('get-pack-asset', async (event, { packPath, relativePath }) => {
  try {
    if (!fs.existsSync(packPath)) return { success: false, error: 'File pack không tồn tại' };
    if (isJunkOrBloat(relativePath, false, false)) return { success: false, error: 'File rác hệ thống (bị bỏ qua)' };

    const normSearch = relativePath.replace(/\\/g, '/').toLowerCase();
    const isZip = packPath.toLowerCase().endsWith('.zip');

    if (isZip) {
      const zip = new AdmZip(packPath);
      const entries = zip.getEntries();
      const { activeOverlays, inactiveOverlays, overlayEntries } = getPackOverlays(zip, 97.1);

      let targetEntry = null;

      // 1. Check base entries
      for (const e of entries) {
        if (e.isDirectory) continue;
        const raw = e.entryName;
        const firstSegment = raw.split('/')[0];
        if (inactiveOverlays.has(firstSegment) || activeOverlays.has(firstSegment)) continue;

        const norm = normalizeLegacyAssetPath(raw).toLowerCase();
        if (norm === normSearch) {
          targetEntry = e;
          break;
        }
      }

      // 2. Active overlays override base entry
      for (const ov of overlayEntries) {
        if (!activeOverlays.has(ov.directory)) continue;
        const prefix = ov.directory + '/';
        for (const e of entries) {
          if (e.isDirectory) continue;
          if (e.entryName.startsWith(prefix)) {
            const norm = normalizeLegacyAssetPath(e.entryName).toLowerCase();
            if (norm === normSearch) {
              targetEntry = e;
              break;
            }
          }
        }
      }

      if (!targetEntry) return { success: false, error: `Không tìm thấy ${relativePath} trong pack` };

      const buf = targetEntry.getData();
      const ext = path.extname(normSearch).toLowerCase();
      let mime = 'application/octet-stream';
      if (ext === '.png') mime = 'image/png';
      else if (ext === '.json') mime = 'application/json';
      else if (ext === '.ogg') mime = 'audio/ogg';
      else if (ext === '.txt') mime = 'text/plain';

      return {
        success: true,
        mime,
        data: `data:${mime};base64,${buf.toString('base64')}`,
        rawText: (ext === '.json' || ext === '.txt') ? buf.toString('utf8') : null
      };
    } else {
      const full = path.join(packPath, relativePath);
      if (!fs.existsSync(full)) return { success: false, error: 'Asset not found' };
      const buf = fs.readFileSync(full);
      const ext = path.extname(normSearch).toLowerCase();
      let mime = 'image/png';
      if (ext === '.json') mime = 'application/json';
      return {
        success: true,
        mime,
        data: `data:${mime};base64,${buf.toString('base64')}`,
        rawText: ext === '.json' ? buf.toString('utf8') : null
      };
    }
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Analyze enabled packs before baking to detect sources of bloat & slowdown
// Bake / Consolidate Packs with Multi-Version Resolution, Asset Pruning, PNG/JSON Optimization, and Fast STORE ZIP / Folder Output
ipcMain.handle('bake-packs', async (event, options) => {
  const {
    packPathsInOrder = [],
    outputPath = getDefaultOutputDir(null, 'MergedPack.zip'),
    outputMode = 'zip', // 'zip' | 'folder'
    packName = 'MergedPack',
    packDescription = "PackForge Merged Pack",
    packFormat = 97.1,
    cleanOptimization = true,
    stripRpo = true,
    minifyJson = true,
    stripPngMeta = true,
    stripPbr = false,
    maxTextureSize = 0, // 0 (original) | 128 | 64 | 32
    keepLanguages = ['en_us', 'vi_vn'], // empty array keeps all languages
    excludedNamespaces = [],
    preservePolytoneOverlays = true
  } = options;

  try {
    const startTime = Date.now();
    const processedPaths = new Set();
    const mergedLang = {};
    const mergedSounds = {};
    const pendingFiles = new Map(); // canonicalLower -> { canonical, buffer }
    const preservedPolytoneMap = new Map(); // directory -> overlay entry

    let topIconBuffer = null;
    let totalMergedFiles = 0;
    let overriddenFiles = 0;
    let prunedBloatFiles = 0;
    let prunedPbrFiles = 0;
    let prunedLangFiles = 0;
    let prunedNamespaceFiles = 0;
    let optimizedJsonCount = 0;
    let optimizedPngCount = 0;
    let downscaledPngCount = 0;
    let rawBytesTotal = 0;
    let savedBytesTotal = 0;

    const keepLangSet = new Set(
      Array.isArray(keepLanguages) ? keepLanguages.map(l => String(l).trim().toLowerCase()).filter(Boolean) : []
    );
    const excludedNsSet = new Set(
      Array.isArray(excludedNamespaces) ? excludedNamespaces.map(n => String(n).trim().toLowerCase()).filter(Boolean) : []
    );

    const totalPacks = packPathsInOrder.length;

    // Phase 1: Collect & deduplicate active entries across all packs (top priority wins)
    for (let i = 0; i < totalPacks; i++) {
      const packPath = packPathsInOrder[i];
      if (!packPath || !fs.existsSync(packPath)) continue;

      const packFileName = path.basename(packPath);
      const percent = Math.round(((i + 1) / Math.max(1, totalPacks)) * 45);

      event.sender.send('bake-progress', {
        step: 'collecting',
        current: i + 1,
        total: totalPacks,
        packName: `Đang quét: ${packFileName}`,
        percent
      });

      const { filesMap, preservedPolytoneEntries, prunedCount } = readPackEntries(packPath, {
        targetFormat: Number(packFormat) || 97.1,
        preservePolytoneOverlays,
        stripRpo,
        cleanOptimization
      });

      prunedBloatFiles += prunedCount;

      if (preservePolytoneOverlays && Array.isArray(preservedPolytoneEntries)) {
        for (const ov of preservedPolytoneEntries) {
          if (ov && ov.directory && !preservedPolytoneMap.has(ov.directory)) {
            preservedPolytoneMap.set(ov.directory, ov);
          }
        }
      }

      // Build quick lookup of PNGs in this pack for accurate PBR pair detection
      const packPngSet = new Set();
      if (stripPbr) {
        for (const k of filesMap.keys()) {
          if (k.endsWith('.png')) packPngSet.add(k);
        }
      }

      for (const [lowerName, item] of filesMap) {
        if (lowerName === 'pack.mcmeta') continue;

        if (lowerName === 'pack.png' && !topIconBuffer) {
          topIconBuffer = item.getBuffer();
          continue;
        }

        // Filter excluded mod/third-party namespaces
        if (excludedNsSet.size > 0) {
          const nsMatch = lowerName.match(/(?:^|\/)assets\/([^/]+)\//);
          if (nsMatch && excludedNsSet.has(nsMatch[1])) {
            prunedNamespaceFiles++;
            prunedBloatFiles++;
            continue;
          }
        }

        // Filter unused language files (keeping e.g. en_us & vi_vn)
        if (lowerName.includes('/lang/') && lowerName.endsWith('.json')) {
          if (keepLangSet.size > 0) {
            const langCode = path.posix.basename(lowerName, '.json');
            if (!keepLangSet.has(langCode)) {
              prunedLangFiles++;
              prunedBloatFiles++;
              continue;
            }
          }
          const rawBuf = item.getBuffer();
          const langJson = safeParseJsonText(rawBuf.toString('utf8'));
          if (langJson && typeof langJson === 'object' && !Array.isArray(langJson)) {
            if (!mergedLang[item.canonical]) mergedLang[item.canonical] = {};
            for (const [k, v] of Object.entries(langJson)) {
              if (!(k in mergedLang[item.canonical])) {
                mergedLang[item.canonical][k] = v;
              }
            }
            continue;
          }
        }

        // Strip PBR Normal (_n.png) and Specular (_s.png) maps when paired with diffuse PNG
        if (stripPbr && lowerName.includes('/textures/') && (
          lowerName.endsWith('_n.png') || lowerName.endsWith('_s.png') ||
          lowerName.endsWith('_n.png.mcmeta') || lowerName.endsWith('_s.png.mcmeta')
        )) {
          const basePng = lowerName.replace(/_(n|s)\.png(\.mcmeta)?$/, '.png');
          if (packPngSet.has(basePng) || processedPaths.has(basePng)) {
            prunedPbrFiles++;
            prunedBloatFiles++;
            continue;
          }
        }

        // Deep merge sounds.json files across all packs
        if (lowerName.endsWith('sounds.json')) {
          const rawBuf = item.getBuffer();
          const soundsJson = safeParseJsonText(rawBuf.toString('utf8'));
          if (soundsJson && typeof soundsJson === 'object' && !Array.isArray(soundsJson)) {
            if (!mergedSounds[item.canonical]) mergedSounds[item.canonical] = {};
            for (const [k, v] of Object.entries(soundsJson)) {
              if (!(k in mergedSounds[item.canonical])) {
                mergedSounds[item.canonical][k] = v;
              }
            }
            continue;
          }
        }

        // Normal files: Highest priority pack wins
        if (!processedPaths.has(lowerName)) {
          processedPaths.add(lowerName);
          const rawBuf = item.getBuffer();
          rawBytesTotal += rawBuf.length;
          pendingFiles.set(lowerName, { canonical: item.canonical, buffer: rawBuf });
        } else {
          overriddenFiles++;
        }
      }
    }

    // Phase 2: Optimize collected JSON/JEM/JPM/MCMETA & PNG textures
    const finalFilesToWrite = new Map();
    const pendingEntries = Array.from(pendingFiles.entries());
    const totalPending = pendingEntries.length;

    for (let idx = 0; idx < totalPending; idx++) {
      const [lowerName, entry] = pendingEntries[idx];
      let buf = entry.buffer;
      const beforeLen = buf.length;
      const ext = path.posix.extname(lowerName);

      if (idx % 250 === 0 || idx === totalPending - 1) {
        const optPercent = 45 + Math.round(((idx + 1) / Math.max(1, totalPending)) * 40);
        event.sender.send('bake-progress', {
          step: 'optimizing',
          current: idx + 1,
          total: totalPending,
          packName: `Đang tối ưu tài nguyên (${idx + 1}/${totalPending})...`,
          percent: optPercent
        });
      }

      if (minifyJson && JSON_MINIFY_EXTS.has(ext)) {
        const minBuf = minifyJsonBuffer(buf);
        if (minBuf.length < buf.length) {
          buf = minBuf;
          optimizedJsonCount++;
        }
      } else if (ext === '.png') {
        if (maxTextureSize > 0) {
          const hasMcmeta = pendingFiles.has(lowerName + '.mcmeta');
          const downBuf = downscalePngIfNeeded(buf, entry.canonical, maxTextureSize, hasMcmeta, nativeImage);
          if (downBuf !== buf && downBuf.length > 0) {
            buf = downBuf;
            downscaledPngCount++;
          }
        }
        if (stripPngMeta) {
          const cleanBuf = stripPngMetadata(buf);
          if (cleanBuf.length < buf.length) {
            buf = cleanBuf;
            optimizedPngCount++;
          }
        }
      }

      if (buf.length < beforeLen) {
        savedBytesTotal += (beforeLen - buf.length);
      }

      finalFilesToWrite.set(entry.canonical, buf);
      totalMergedFiles++;
    }

    // Write merged lang files
    for (const [langPath, langObj] of Object.entries(mergedLang)) {
      const jsonStr = minifyJson ? JSON.stringify(langObj) : JSON.stringify(langObj, null, 2);
      finalFilesToWrite.set(langPath, Buffer.from(jsonStr, 'utf8'));
      totalMergedFiles++;
    }

    // Write merged sounds.json files
    for (const [soundPath, soundObj] of Object.entries(mergedSounds)) {
      const jsonStr = minifyJson ? JSON.stringify(soundObj) : JSON.stringify(soundObj, null, 2);
      finalFilesToWrite.set(soundPath, Buffer.from(jsonStr, 'utf8'));
      totalMergedFiles++;
    }

    // Write pack.mcmeta (retaining Polytone conditional overlays when present)
    const mcmetaContent = {
      pack: {
        pack_format: packFormat,
        supported_formats: {
          min_inclusive: 15,
          max_inclusive: 999
        },
        min_format: 15,
        max_format: 999,
        description: packDescription
      }
    };
    if (preservedPolytoneMap.size > 0) {
      mcmetaContent.overlays = {
        entries: Array.from(preservedPolytoneMap.values())
      };
    }
    const mcmetaStr = minifyJson ? JSON.stringify(mcmetaContent) : JSON.stringify(mcmetaContent, null, 2);
    finalFilesToWrite.set('pack.mcmeta', Buffer.from(mcmetaStr, 'utf8'));

    if (topIconBuffer) {
      const cleanIcon = stripPngMeta ? stripPngMetadata(topIconBuffer) : topIconBuffer;
      finalFilesToWrite.set('pack.png', cleanIcon);
    }

    // Phase 3: Write output (Optimized STORE+Deflate ZIP or Unpacked Directory)
    let actualOutputPath = outputPath;
    if (outputMode === 'folder') {
      actualOutputPath = outputPath.replace(/\.zip$/i, '');
      event.sender.send('bake-progress', {
        step: 'saving',
        current: totalPacks,
        total: totalPacks,
        packName: 'Đang xuất thư mục giải nén tải nhanh...',
        percent: 92
      });
      const writtenBytes = writeUnpackedFolderPack(actualOutputPath, finalFilesToWrite);
      saveUserSettings({ lastOutputDir: actualOutputPath });

      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      event.sender.send('bake-progress', {
        step: 'done',
        current: totalPacks,
        total: totalPacks,
        packName: 'Hoàn tất!',
        percent: 100
      });

      return {
        success: true,
        outputPath: actualOutputPath,
        outputMode: 'folder',
        totalFiles: totalMergedFiles,
        overriddenFiles,
        prunedFiles: prunedBloatFiles,
        prunedPbrFiles,
        prunedLangFiles,
        prunedNamespaceFiles,
        optimizedJsonCount,
        optimizedPngCount,
        downscaledPngCount,
        savedMB: (savedBytesTotal / (1024 * 1024)).toFixed(2) + ' MB',
        fileSize: (writtenBytes / (1024 * 1024)).toFixed(2) + ' MB',
        duration: `${duration}s`
      };
    } else {
      if (!actualOutputPath.toLowerCase().endsWith('.zip')) {
        actualOutputPath = actualOutputPath + '.zip';
      }
      event.sender.send('bake-progress', {
        step: 'saving',
        current: totalPacks,
        total: totalPacks,
        packName: 'Đang ghi tệp zip (không nén lại ảnh/âm thanh để game nạp nhanh)...',
        percent: 92
      });

      const outDir = path.dirname(actualOutputPath);
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }

      await writeOptimizedZip(actualOutputPath, finalFilesToWrite);
      saveUserSettings({ lastOutputDir: actualOutputPath });

      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      const outputStat = fs.statSync(actualOutputPath);

      event.sender.send('bake-progress', {
        step: 'done',
        current: totalPacks,
        total: totalPacks,
        packName: 'Hoàn tất!',
        percent: 100
      });

      return {
        success: true,
        outputPath: actualOutputPath,
        outputMode: 'zip',
        totalFiles: totalMergedFiles,
        overriddenFiles,
        prunedFiles: prunedBloatFiles,
        prunedPbrFiles,
        prunedLangFiles,
        prunedNamespaceFiles,
        optimizedJsonCount,
        optimizedPngCount,
        downscaledPngCount,
        savedMB: (savedBytesTotal / (1024 * 1024)).toFixed(2) + ' MB',
        fileSize: (outputStat.size / (1024 * 1024)).toFixed(2) + ' MB',
        duration: `${duration}s`
      };
    }
  } catch (error) {
    console.error('Bake error:', error);
    return { success: false, error: error.message };
  }
});

// Select folder dialog
ipcMain.handle('select-folder', async (event, defaultPath) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : getDefaultPackDir()
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const chosen = result.filePaths[0];
  saveUserSettings({ lastPackDir: chosen });
  return { path: chosen };
});

// Select save file dialog
ipcMain.handle('select-save-file', async (event, options) => {
  const opts = typeof options === 'string' ? { defaultName: options } : (options || {});
  const { defaultPath, defaultName = 'MergedPack.zip' } = opts;
  const targetDefault = defaultPath && fs.existsSync(path.dirname(defaultPath))
    ? defaultPath
    : getDefaultOutputDir(null, defaultName);

  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Chọn nơi lưu Resource Pack MergedPack',
    defaultPath: targetDefault,
    filters: [{ name: 'Minecraft Resource Pack', extensions: ['zip'] }]
  });
  if (result.canceled || !result.filePath) return null;
  saveUserSettings({ lastOutputDir: result.filePath });
  return result.filePath;
});

// Open file or directory in explorer/nautilus/finder
ipcMain.handle('open-path', async (event, targetPath) => {
  if (fs.existsSync(targetPath)) {
    shell.showItemInFolder(targetPath);
    return true;
  }
  return false;
});

// ==========================================
// Modrinth Resource Pack Hub APIs
// ==========================================

const MODRINTH_API_BASE = 'https://api.modrinth.com/v2';
const MODRINTH_HEADERS = {
  'User-Agent': 'MinecraftPackStudio/1.0.0 (github.com/QNA231/Minecraft-Resource-Pack)'
};

ipcMain.handle('open-external-url', async (event, url) => {
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

ipcMain.handle('modrinth-search', async (event, options = {}) => {
  try {
    const {
      query = '',
      gameVersion = '',
      category = '',
      sort = 'relevance',
      offset = 0,
      limit = 20
    } = options;

    const facets = [['project_type:resourcepack']];
    if (gameVersion) facets.push([`versions:${gameVersion}`]);
    if (category) facets.push([`categories:${category}`]);

    const params = new URLSearchParams({
      query,
      facets: JSON.stringify(facets),
      index: sort,
      offset: String(offset),
      limit: String(limit)
    });

    const resp = await fetch(`${MODRINTH_API_BASE}/search?${params.toString()}`, {
      headers: MODRINTH_HEADERS
    });
    if (!resp.ok) {
      return { success: false, error: `Modrinth trả về mã lỗi ${resp.status}` };
    }
    const data = await resp.json();
    return { success: true, ...data };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('modrinth-project-details', async (event, { projectId }) => {
  try {
    if (!projectId) return { success: false, error: 'Thiếu mã dự án Modrinth' };

    const [projResp, verResp] = await Promise.all([
      fetch(`${MODRINTH_API_BASE}/project/${encodeURIComponent(projectId)}`, { headers: MODRINTH_HEADERS }),
      fetch(`${MODRINTH_API_BASE}/project/${encodeURIComponent(projectId)}/version`, { headers: MODRINTH_HEADERS })
    ]);

    if (!projResp.ok) {
      return { success: false, error: `Không thể tải chi tiết dự án (${projResp.status})` };
    }

    const project = await projResp.json();
    const versions = verResp.ok ? await verResp.json() : [];

    return { success: true, project, versions };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

function computeFileSha1(filePath) {
  const crypto = require('crypto');
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha1');
    const stream = fs.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

ipcMain.handle('modrinth-download-pack', async (event, { url, filename, targetDir, sha1, replaceOldPath }) => {
  try {
    if (!url || !filename || !targetDir) {
      return { success: false, error: 'Thiếu thông tin tải tệp' };
    }
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const safeName = path.basename(filename);
    const destPath = path.join(targetDir, safeName);
    const tempPath = destPath + '.downloading';

    const resp = await fetch(url, { headers: MODRINTH_HEADERS });
    if (!resp.ok) {
      return { success: false, error: `Không thể tải tệp (${resp.status})` };
    }

    const arrayBuf = await resp.arrayBuffer();
    const buf = Buffer.from(arrayBuf);

    if (sha1) {
      const crypto = require('crypto');
      const actualSha1 = crypto.createHash('sha1').update(buf).digest('hex');
      if (actualSha1.toLowerCase() !== sha1.toLowerCase()) {
        return { success: false, error: 'Kiểm tra mã băm sha1 thất bại, tệp tải về không khớp.' };
      }
    }

    fs.writeFileSync(tempPath, buf);
    fs.renameSync(tempPath, destPath);

    // Clear pack cache for destination path
    for (const k of packInspectCache.keys()) {
      if (k.startsWith(destPath + '|')) packInspectCache.delete(k);
    }

    // If updating an existing pack with a different filename, remove the old file safely
    if (replaceOldPath && fs.existsSync(replaceOldPath) && path.resolve(replaceOldPath) !== path.resolve(destPath)) {
      try {
        fs.unlinkSync(replaceOldPath);
      } catch (eRm) {}
    }

    return { success: true, filePath: destPath, fileName: safeName };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('modrinth-check-updates', async (event, { packPaths = [], gameVersion = '' }) => {
  try {
    const hashToPack = new Map();
    const hashes = [];

    for (const p of packPaths) {
      if (!p || !p.toLowerCase().endsWith('.zip') || !fs.existsSync(p)) continue;
      try {
        const h = await computeFileSha1(p);
        hashToPack.set(h, p);
        hashes.push(h);
      } catch (e) {}
    }

    if (hashes.length === 0) {
      return { success: true, updates: [], matchedCount: 0 };
    }

    // Step 1: Identify current Modrinth version & project_id for each local hash
    const lookupResp = await fetch(`${MODRINTH_API_BASE}/version_files`, {
      method: 'POST',
      headers: { ...MODRINTH_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashes, algorithm: 'sha1' })
    });

    if (!lookupResp.ok) {
      return { success: false, error: `Modrinth lookup lỗi (${lookupResp.status})` };
    }

    const currentVersionsMap = await lookupResp.json();
    const matchedEntries = Object.entries(currentVersionsMap);

    if (matchedEntries.length === 0) {
      return { success: true, updates: [], matchedCount: 0 };
    }

    // Step 2: Fetch project metadata + versions for matched projects to find newer releases
    const updates = [];
    await Promise.all(
      matchedEntries.map(async ([hash, curVer]) => {
        const localPath = hashToPack.get(hash);
        if (!localPath || !curVer?.project_id) return;

        try {
          const [projResp, versResp] = await Promise.all([
            fetch(`${MODRINTH_API_BASE}/project/${curVer.project_id}`, { headers: MODRINTH_HEADERS }),
            fetch(`${MODRINTH_API_BASE}/project/${curVer.project_id}/version`, { headers: MODRINTH_HEADERS })
          ]);
          if (!projResp.ok || !versResp.ok) return;

          const project = await projResp.json();
          const allVersions = await versResp.json();

          // Filter candidate versions compatible with target gameVersion (or current version's game_versions)
          const targetVersions = gameVersion
            ? [gameVersion]
            : (Array.isArray(curVer.game_versions) ? curVer.game_versions : []);

          const candidates = allVersions.filter(v => {
            if (v.version_type === 'alpha') return false;
            if (targetVersions.length === 0) return true;
            return Array.isArray(v.game_versions) && v.game_versions.some(gv => targetVersions.includes(gv));
          });

          if (candidates.length > 0) {
            const latest = candidates[0]; // Modrinth returns newest first
            if (latest.id !== curVer.id && new Date(latest.date_published) > new Date(curVer.date_published)) {
              const primaryFile = latest.files?.find(f => f.primary) || latest.files?.[0];
              if (primaryFile) {
                updates.push({
                  localPath,
                  localFileName: path.basename(localPath),
                  projectId: project.id,
                  projectTitle: project.title,
                  iconUrl: project.icon_url,
                  currentVersionNumber: curVer.version_number,
                  latestVersionNumber: latest.version_number,
                  latestDate: latest.date_published,
                  gameVersions: latest.game_versions,
                  downloadUrl: primaryFile.url,
                  filename: primaryFile.filename,
                  size: primaryFile.size,
                  sha1: primaryFile.hashes?.sha1 || ''
                });
              }
            }
          }
        } catch (eProj) {}
      })
    );

    return { success: true, updates, matchedCount: matchedEntries.length };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

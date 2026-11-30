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
    if (fs.existsSync('D:\\Downloads\\Sor3nPack\\assets')) {
      return 'D:\\Downloads\\Sor3nPack\\assets';
    }
    const appData = process.env.APPDATA;
    if (appData) {
      const mcWin = path.join(appData, '.minecraft', 'resourcepacks');
      if (fs.existsSync(mcWin)) return mcWin;
    }
  }

  // Linux priority paths (Fedora, Ubuntu, Arch, etc.)
  const linuxSor3n = path.join(os.homedir(), 'Downloads', 'Sor3nPack', 'assets');
  if (fs.existsSync(linuxSor3n)) return linuxSor3n;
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

function getDefaultOutputDir(baseDir, defaultName = 'Sor3nPack.zip') {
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
    title: 'Minecraft Resource Pack Studio',
    backgroundColor: '#121316',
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

// Inspect pack metadata and file list (filtered to active version)
function inspectPack(packPath, targetFormat = 97.1) {
  try {
    const stats = fs.statSync(packPath);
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

    return {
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
  const outputDir = getDefaultOutputDir(packDir, 'Sor3nPack.zip');
  const gameDir = getDefaultGameDir();
  return {
    defaultPackDir: packDir,
    defaultOutputDir: outputDir,
    defaultGameDir: gameDir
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
        'DANH SÁCH THỨ TỰ RESOURCE PACK - SOR3NPACK',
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
function collectIdsFromModZip(mZip, outSet, depth = 0) {
  try {
    const fEntry = mZip.getEntry('fabric.mod.json');
    if (fEntry) {
      const meta = safeParseJson(fEntry.getData().toString('utf8'));
      if (meta && meta.id) outSet.add(String(meta.id).toLowerCase());
      if (meta && Array.isArray(meta.provides)) {
        for (const p of meta.provides) outSet.add(String(p).toLowerCase());
      }
    }
    const qEntry = mZip.getEntry('quilt.mod.json');
    if (qEntry) {
      const meta = safeParseJson(qEntry.getData().toString('utf8'));
      if (meta?.quilt_loader?.id) outSet.add(String(meta.quilt_loader.id).toLowerCase());
    }
    const forgeEntry = mZip.getEntry('META-INF/mods.toml');
    if (forgeEntry) {
      const idMatch = forgeEntry.getData().toString('utf8').match(/modId\s*=\s*["']([^"']+)["']/i);
      if (idMatch) outSet.add(idMatch[1].toLowerCase());
    }
    for (const entry of mZip.getEntries()) {
      const norm = entry.entryName.replace(/\\/g, '/');
      if (norm.startsWith('assets/')) {
        const parts = norm.split('/');
        if (parts[1]) outSet.add(parts[1].toLowerCase());
      } else if (depth < 1 && norm.startsWith('META-INF/jars/') && norm.toLowerCase().endsWith('.jar')) {
        try {
          const nestedZip = new AdmZip(entry.getData());
          collectIdsFromModZip(nestedZip, outSet, depth + 1);
        } catch (eNested) {}
      }
    }
  } catch (e) {}
}

ipcMain.handle('analyze-packs-bloat', async (event, { packPathsInOrder = [], gameDir = null, targetFormat = 97.1 } = {}) => {
  try {
    const installedModIdSet = new Set();
    const pathsInfo = resolveGamePaths(gameDir);
    if (pathsInfo && pathsInfo.modsDir && fs.existsSync(pathsInfo.modsDir)) {
      try {
        const modFiles = fs.readdirSync(pathsInfo.modsDir);
        for (const mf of modFiles) {
          const lower = mf.toLowerCase();
          if (!lower.endsWith('.jar')) continue;
          try {
            const mZip = new AdmZip(path.join(pathsInfo.modsDir, mf));
            collectIdsFromModZip(mZip, installedModIdSet, 0);
          } catch (eMod) {}
        }
      } catch (eMods) {}
    }
    const installedModIds = Array.from(installedModIdSet);

    const report = analyzePacksBloat({
      packPathsInOrder,
      installedModIds,
      targetFormat
    });

    return {
      success: true,
      hasModsContext: installedModIds.length > 0,
      installedModCount: installedModIds.length,
      ...report
    };
  } catch (err) {
    console.error('Analyze packs bloat error:', err);
    return { success: false, error: err.message };
  }
});

// Bake / Consolidate Packs with Multi-Version Resolution, Asset Pruning, PNG/JSON Optimization, and Fast STORE ZIP / Folder Output
ipcMain.handle('bake-packs', async (event, options) => {
  const {
    packPathsInOrder = [],
    outputPath = getDefaultOutputDir(null, 'Sor3nPack.zip'),
    outputMode = 'zip', // 'zip' | 'folder'
    packName = 'Sor3nPack',
    packDescription = "Sor3n's Pack",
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

// Inspect folder to detect whether it contains mods or resource packs
function inspectFolderType(folderPath) {
  if (!folderPath || !fs.existsSync(folderPath)) {
    return { hasMods: false, hasPacks: false, jarCount: 0, packCount: 0, suggestedMode: null };
  }

  let jarCount = 0;
  let packCount = 0;

  try {
    const items = fs.readdirSync(folderPath);
    for (const item of items) {
      const lower = item.toLowerCase();
      if (lower.endsWith('.jar') || lower.endsWith('.jar.disabled')) {
        jarCount++;
      }
      if (lower.endsWith('.zip') || lower === 'pack.mcmeta') {
        packCount++;
      }
    }

    const subMods = path.join(folderPath, 'mods');
    if (fs.existsSync(subMods)) {
      try {
        const modItems = fs.readdirSync(subMods);
        jarCount += modItems.filter(f => {
          const l = f.toLowerCase();
          return l.endsWith('.jar') || l.endsWith('.jar.disabled');
        }).length;
      } catch (e) {}
    }

    const subPacks = path.join(folderPath, 'resourcepacks');
    if (fs.existsSync(subPacks)) {
      try {
        const packItems = fs.readdirSync(subPacks);
        packCount += packItems.filter(f => {
          const l = f.toLowerCase();
          return l.endsWith('.zip') || fs.existsSync(path.join(subPacks, f, 'pack.mcmeta'));
        }).length;
      } catch (e) {}
    }
  } catch (e) {}

  let suggestedMode = null;
  if (jarCount > 0 && packCount === 0) {
    suggestedMode = 'mods';
  } else if (packCount > 0 && jarCount === 0) {
    suggestedMode = 'packs';
  } else if (jarCount > 0 && packCount > 0) {
    suggestedMode = 'both';
  }

  return { hasMods: jarCount > 0, hasPacks: packCount > 0, jarCount, packCount, suggestedMode };
}

// Select folder dialog
ipcMain.handle('select-folder', async (event, defaultPath) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : getDefaultPackDir()
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const chosen = result.filePaths[0];

  const info = inspectFolderType(chosen);
  if (info.suggestedMode === 'mods' || (info.hasMods && !info.hasPacks)) {
    saveUserSettings({ lastGameDir: chosen });
  } else if (info.suggestedMode === 'packs' || (info.hasPacks && !info.hasMods)) {
    saveUserSettings({ lastPackDir: chosen });
  } else {
    saveUserSettings({ lastPackDir: chosen, lastGameDir: chosen });
  }

  return {
    path: chosen,
    ...info
  };
});

// Select save file dialog
ipcMain.handle('select-save-file', async (event, options) => {
  const opts = typeof options === 'string' ? { defaultName: options } : (options || {});
  const { defaultPath, defaultName = 'Sor3nPack.zip' } = opts;
  const targetDefault = defaultPath && fs.existsSync(path.dirname(defaultPath))
    ? defaultPath
    : getDefaultOutputDir(null, defaultName);

  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Chọn nơi lưu Resource Pack Sor3nPack',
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
// Mod Studio Handlers & Dependency Resolver
// ==========================================

function getDefaultGameDir() {
  const saved = loadUserSettings();
  if (saved.lastGameDir && fs.existsSync(saved.lastGameDir)) {
    return saved.lastGameDir;
  }

  // Check if lastPackDir was actually a mods folder
  if (saved.lastPackDir && fs.existsSync(saved.lastPackDir)) {
    const base = path.basename(saved.lastPackDir).toLowerCase();
    if (base === 'mods') return saved.lastPackDir;
    try {
      const items = fs.readdirSync(saved.lastPackDir);
      if (items.some(f => f.toLowerCase().endsWith('.jar'))) {
        return saved.lastPackDir;
      }
    } catch (e) {}
  }

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA;
    if (appData) {
      const mcWin = path.join(appData, '.minecraft');
      if (fs.existsSync(mcWin)) return mcWin;
    }
  }

  const mcLinux = path.join(os.homedir(), '.minecraft');
  if (fs.existsSync(mcLinux)) return mcLinux;

  const mcMac = path.join(os.homedir(), 'Library', 'Application Support', 'minecraft');
  if (fs.existsSync(mcMac)) return mcMac;

  return path.join(os.homedir(), 'Downloads', 'Sor3nPack');
}

function resolveGamePaths(targetDir) {
  let base = targetDir;
  if (!base || !fs.existsSync(base)) {
    base = getDefaultGameDir();
  }
  if (!base || !fs.existsSync(base)) {
    base = os.homedir();
  }

  const cleanBase = base.replace(/[\\/]+$/, '');
  let gameDir = cleanBase;
  let modsDir = path.join(cleanBase, 'mods');

  // Case 1: user selected the mods folder directly (named 'mods')
  if (path.basename(cleanBase).toLowerCase() === 'mods') {
    gameDir = path.dirname(cleanBase);
    modsDir = cleanBase;
  } 
  // Case 2: user selected a folder containing .jar files directly (even if not named 'mods')
  else if (fs.existsSync(cleanBase)) {
    try {
      const items = fs.readdirSync(cleanBase);
      const hasJars = items.some(f => {
        const l = f.toLowerCase();
        return l.endsWith('.jar') || l.endsWith('.jar.disabled');
      });
      if (hasJars) {
        gameDir = path.dirname(cleanBase);
        modsDir = cleanBase;
      } else if (fs.existsSync(path.join(cleanBase, 'mods'))) {
        gameDir = cleanBase;
        modsDir = path.join(cleanBase, 'mods');
      }
    } catch (e) {}
  }

  const saved = loadUserSettings();
  let configDir = path.join(gameDir, 'config');
  if (saved.lastConfigDir && fs.existsSync(saved.lastConfigDir)) {
    configDir = saved.lastConfigDir;
  }
  const logsDir = path.join(gameDir, 'logs');
  const crashDir = path.join(gameDir, 'crash-reports');

  return { gameDir, modsDir, configDir, logsDir, crashDir };
}

function safeParseJson(rawText) {
  try {
    return JSON.parse(rawText);
  } catch (e) {
    try {
      // Escape raw unescaped newlines/tabs inside quotes
      const cleaned = rawText.replace(/"((?:[^"\\]|\\.)*)"/gs, (match) => {
        return match.replace(/\r\n|\n|\r/g, '\\n').replace(/\t/g, '\\t');
      });
      return JSON.parse(cleaned);
    } catch (e2) {
      return null;
    }
  }
}

function inspectMod(filePath, configDir) {
  const fileName = path.basename(filePath);
  const enabled = !fileName.endsWith('.disabled');
  const stats = fs.statSync(filePath);

  let modId = fileName.replace(/\.jar(\.disabled)?$/i, '');
  let modName = modId;
  let version = '1.0.0';
  let description = '';
  let environment = '*';
  let depends = {};
  let provides = [];
  let suggests = {};
  let recommends = {};
  let badges = [];
  let iconBase64 = null;
  let isLibrary = false;

  try {
    const zip = new AdmZip(filePath);
    const fabricEntry = zip.getEntry('fabric.mod.json');
    const quiltEntry = zip.getEntry('quilt.mod.json');
    const forgeEntry = zip.getEntry('META-INF/mods.toml');

    if (fabricEntry) {
      const meta = safeParseJson(fabricEntry.getData().toString('utf8'));
      if (meta) {
        if (meta.id) modId = meta.id;
        if (meta.name) modName = meta.name;
        if (meta.version) version = meta.version;
        if (meta.description) description = meta.description;
        if (meta.environment) environment = meta.environment;
        if (meta.depends) depends = meta.depends;

        if (meta.provides) {
          if (Array.isArray(meta.provides)) {
            provides = meta.provides;
          } else if (typeof meta.provides === 'object') {
            provides = Object.keys(meta.provides);
          }
        }
        if (meta.suggests) suggests = meta.suggests;
        if (meta.recommends) recommends = meta.recommends;

        // ModMenu metadata and badges
        if (meta.custom && meta.custom.modmenu) {
          if (Array.isArray(meta.custom.modmenu.badges)) {
            badges = meta.custom.modmenu.badges.map(b => String(b).toLowerCase());
          }
        }

        let iconPath = meta.icon;
        if (typeof iconPath === 'object' && iconPath) {
          iconPath = iconPath['128'] || iconPath['64'] || iconPath['32'] || Object.values(iconPath)[0];
        }
        if (iconPath) {
          const iconEntry = zip.getEntry(iconPath);
          if (iconEntry) {
            iconBase64 = `data:image/png;base64,${iconEntry.getData().toString('base64')}`;
          }
        }
      }
    } else if (quiltEntry) {
      const meta = safeParseJson(quiltEntry.getData().toString('utf8'));
      if (meta) {
        const qm = meta.quilt_loader || {};
        if (qm.id) modId = qm.id;
        if (meta.name || (meta.metadata && meta.metadata.name)) modName = meta.name || meta.metadata.name;
        if (qm.version) version = qm.version;
        if (meta.metadata && meta.metadata.description) description = meta.metadata.description;
        if (qm.depends) {
          if (Array.isArray(qm.depends)) {
            qm.depends.forEach(d => { if (d && d.id) depends[d.id] = d.versions || '*'; });
          } else {
            depends = qm.depends;
          }
        }
        if (qm.provides) {
          if (Array.isArray(qm.provides)) {
            provides = qm.provides.map(p => typeof p === 'string' ? p : p?.id).filter(Boolean);
          }
        }
      }
    } else if (forgeEntry) {
      const tomlText = forgeEntry.getData().toString('utf8');
      const idMatch = tomlText.match(/modId\s*=\s*["']([^"']+)["']/i);
      const nameMatch = tomlText.match(/displayName\s*=\s*["']([^"']+)["']/i);
      const verMatch = tomlText.match(/version\s*=\s*["']([^"']+)["']/i);
      const descMatch = tomlText.match(/description\s*=\s*'''([\s\S]*?)'''|description\s*=\s*["']([^"']+)["']/i);
      if (idMatch) modId = idMatch[1];
      if (nameMatch) modName = nameMatch[1];
      if (verMatch) version = verMatch[1];
      if (descMatch) description = (descMatch[1] || descMatch[2] || '').trim();
    }

    if (!iconBase64) {
      const commonIcons = [
        `assets/${modId}/icon.png`,
        `assets/${modId}/textures/icon.png`,
        'icon.png',
        'logo.png'
      ];
      for (const cPath of commonIcons) {
        const e = zip.getEntry(cPath);
        if (e) {
          iconBase64 = `data:image/png;base64,${e.getData().toString('base64')}`;
          break;
        }
      }
    }
  } catch (e) {
    console.warn('Failed to parse mod archive:', fileName, e.message);
  }

  const lowerId = modId.toLowerCase();
  const lowerName = modName.toLowerCase();

  // Strict list of pure backend library mod IDs (NO standalone gameplay or optimization mods)
  const STRICT_PURE_LIBS = [
    'fabric-api', 'fabricloader', 'cloth-config', 'cloth-config2',
    'yet_another_config_lib', 'yet_another_config_lib_v3', 'yacl', 'architectury',
    'midnightlib', 'owo', 'owo-lib', 'forgeconfigapiport',
    'puzzleslib', 'resourcefullib', 'balm-fabric', 'balm',
    'cardinal-components-base', 'cardinal-components-entity',
    'cardinal-components-block', 'cardinal-components-item', 'cardinal-components-world',
    'cardinal-components-scoreboard',
    'mixinextras', 'fzzy_config', 'iceberg', 'prism', 'searchables', 'cristellib',
    'fabric-language-kotlin', 'fabric-language-scala'
  ];

  // A mod is ONLY considered a library if officially badged as library by ModMenu OR matching STRICT_PURE_LIBS
  if (badges.includes('library') || STRICT_PURE_LIBS.some(k => lowerId === k || lowerId === k.replace(/[-_]/g, ''))) {
    isLibrary = true;
  }

  // Scan config files (both root config/ and 1-level subdirectories)
  const configFiles = [];
  if (fs.existsSync(configDir)) {
    try {
      const normId = lowerId.replace(/[-_]/g, '');
      const entries = fs.readdirSync(configDir, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.isFile()) {
          const cfgName = ent.name;
          const normCfg = cfgName.toLowerCase().replace(/[-_]/g, '');
          if (normCfg.includes(normId) && (cfgName.endsWith('.toml') || cfgName.endsWith('.json') || cfgName.endsWith('.json5') || cfgName.endsWith('.properties') || cfgName.endsWith('.txt') || cfgName.endsWith('.yaml') || cfgName.endsWith('.yml'))) {
            configFiles.push({
              fileName: cfgName,
              filePath: path.join(configDir, cfgName)
            });
          }
        } else if (ent.isDirectory()) {
          const subDirName = ent.name;
          const normSub = subDirName.toLowerCase().replace(/[-_]/g, '');
          const isDirMatch = normSub === normId || normSub.includes(normId) || normId.includes(normSub);
          try {
            const subEntries = fs.readdirSync(path.join(configDir, subDirName), { withFileTypes: true });
            for (const subEnt of subEntries) {
              if (subEnt.isFile()) {
                const subCfgName = subEnt.name;
                const normSubCfg = subCfgName.toLowerCase().replace(/[-_]/g, '');
                if ((isDirMatch || normSubCfg.includes(normId)) && (subCfgName.endsWith('.toml') || subCfgName.endsWith('.json') || subCfgName.endsWith('.json5') || subCfgName.endsWith('.properties') || subCfgName.endsWith('.txt') || subCfgName.endsWith('.yaml') || subCfgName.endsWith('.yml'))) {
                  configFiles.push({
                    fileName: `${subDirName}/${subCfgName}`,
                    filePath: path.join(configDir, subDirName, subCfgName)
                  });
                }
              }
            }
          } catch (eSub) {}
        }
      }
    } catch (e) {}
  }

  return {
    filePath,
    fileName,
    enabled,
    size: stats.size,
    modifiedTime: stats.mtimeMs,
    id: modId,
    name: modName,
    version,
    description: description || 'Không có mô tả chi tiết.',
    environment,
    depends,
    provides,
    suggests,
    recommends,
    badges,
    icon: iconBase64,
    isLibrary,
    configFiles,
    dependents: []
  };
}

// Global bisect state
let bisectSession = null;

// Scan mods in game directory
ipcMain.handle('scan-mods', async (event, folderPath) => {
  console.log('[MAIN] scan-mods received folderPath:', folderPath);
  try {
    const paths = resolveGamePaths(folderPath);
    console.log('[MAIN] resolveGamePaths result:', JSON.stringify(paths));
    const { gameDir, modsDir, configDir, logsDir, crashDir } = paths;

    if (gameDir && fs.existsSync(gameDir)) {
      saveUserSettings({ lastGameDir: gameDir });
    }

    if (!fs.existsSync(modsDir)) {
      console.log('[MAIN] modsDir does NOT exist:', modsDir);
      return {
        success: true,
        gameDir,
        modsDir,
        configDir,
        logsDir,
        crashDir,
        mods: [],
        orphanedMods: [],
        conflicts: [],
        totalCount: 0,
        enabledCount: 0
      };
    }

    const items = fs.readdirSync(modsDir);
    console.log('[MAIN] items in modsDir:', items.length);
    const mods = [];

    // Scan primary modsDir
    for (const item of items) {
      const lower = item.toLowerCase();
      const full = path.join(modsDir, item);
      try {
        const stat = fs.statSync(full);
        if (stat.isFile() && (lower.endsWith('.jar') || lower.endsWith('.jar.disabled'))) {
          const info = inspectMod(full, configDir);
          if (info) mods.push(info);
        } else if (stat.isDirectory()) {
          // Check 1 level of subdirectories (e.g. mods/1.21.1/*.jar)
          try {
            const subItems = fs.readdirSync(full);
            for (const sub of subItems) {
              const subLower = sub.toLowerCase();
              if (subLower.endsWith('.jar') || subLower.endsWith('.jar.disabled')) {
                const subFull = path.join(full, sub);
                const subStat = fs.statSync(subFull);
                if (subStat.isFile()) {
                  const info = inspectMod(subFull, configDir);
                  if (info) mods.push(info);
                }
              }
            }
          } catch (e) {}
        }
      } catch (e) {}
    }

    // 1. Build lookup maps: Mod ID map & Virtual API Provider map
    const modIdMap = new Map();
    const providedApiMap = new Map(); // virtualApi -> Set<mod>

    mods.forEach(m => {
      modIdMap.set(m.id.toLowerCase(), m);
      if (Array.isArray(m.provides)) {
        m.provides.forEach(p => {
          const pLower = String(p).toLowerCase();
          if (!providedApiMap.has(pLower)) {
            providedApiMap.set(pLower, new Set());
          }
          providedApiMap.get(pLower).add(m);
        });
      }
    });

    // 2. Populate dependents from depends, suggests, and recommends
    mods.forEach(mod => {
      if (!mod.enabled) return;

      const registerDependencies = (depObj) => {
        if (!depObj) return;
        const depKeys = Array.isArray(depObj)
          ? depObj.map(d => typeof d === 'string' ? d : d?.id).filter(Boolean)
          : Object.keys(depObj);

        for (const depId of depKeys) {
          if (!depId) continue;
          const depLower = depId.toLowerCase();

          // Direct mod match
          const target = modIdMap.get(depLower);
          if (target && target.id !== mod.id) {
            if (!target.dependents.includes(mod.name)) {
              target.dependents.push(mod.name);
            }
          }

          // Virtual provided API match (e.g. indium providing fabric-renderer-api-v1)
          if (providedApiMap.has(depLower)) {
            const providers = providedApiMap.get(depLower);
            providers.forEach(provider => {
              if (provider.id !== mod.id && !provider.dependents.includes(mod.name)) {
                provider.dependents.push(mod.name);
              }
            });
          }
        }
      };

      registerDependencies(mod.depends);
      registerDependencies(mod.suggests);
      registerDependencies(mod.recommends);
    });

    // 3. Detect orphaned libraries strictly (only pure backend libraries with 0 active dependents)
    const CORE_LOADERS = new Set(['fabric-api', 'fabricloader', 'minecraft', 'java', 'quilt_loader', 'forge', 'neoforge']);
    mods.forEach(mod => {
      if (mod.isLibrary && mod.enabled) {
        const isCoreLoader = CORE_LOADERS.has(mod.id.toLowerCase());
        if (!isCoreLoader && mod.dependents.length === 0) {
          mod.isOrphaned = true;
        }
      }
    });

    // Detect duplicate mods (same mod id enabled multiple times)
    const idCountMap = new Map();
    mods.filter(m => m.enabled).forEach(m => {
      const lower = m.id.toLowerCase();
      if (!idCountMap.has(lower)) idCountMap.set(lower, []);
      idCountMap.get(lower).push(m);
    });

    const duplicateConflicts = [];
    idCountMap.forEach((duplicates, id) => {
      if (duplicates.length > 1) {
        duplicates.forEach(m => m.isDuplicate = true);
        duplicateConflicts.push({
          ids: [id],
          activeMods: duplicates.map(m => m.name),
          title: `Trùng lặp mod: ${duplicates[0].name}`,
          desc: `Phát hiện ${duplicates.length} tệp cùng loại mod "${duplicates[0].name}" được bật đồng thời (${duplicates.map(m => m.fileName).join(', ')}). Game có thể gặp lỗi khởi động nếu không tắt bớt 1 bản.`
        });
      }
    });

    // Detect known redundancies & conflicts
    const KNOWN_CONFLICTS = [
      {
        ids: ['entityculling', 'moreculling'],
        title: 'Xung đột tối ưu hóa render (Culling)',
        desc: 'Cả hai mod đều can thiệp vào quy trình ẩn thực thể (Entity Culling). Nên giữ lại một trong hai để tránh lỗi nhấp nháy hoặc tụt FPS.'
      },
      {
        ids: ['shouldersurfing', 'betterthirdperson'],
        title: 'Trùng lặp góc nhìn thứ ba',
        desc: 'Hai mod cùng can thiệp vào ma trận camera F5, có thể gây đè góc nhìn hoặc lỗi tâm ngắm.'
      },
      {
        ids: ['sodium', 'optifine'],
        title: 'Không tương thích hệ thống render',
        desc: 'Sodium và OptiFine không thể hoạt động chung. Hãy dùng bộ Fabric chuẩn (Sodium + Iris).'
      },
      {
        ids: ['iris', 'optifine'],
        title: 'Trùng lặp engine shader',
        desc: 'Iris là giải pháp shader thay thế OptiFine trên Fabric.'
      },
      {
        ids: ['ferritecore', 'hydrogen'],
        title: 'Trùng lặp tối ưu hóa bộ nhớ',
        desc: 'Hai mod cùng can thiệp sâu vào cấu trúc dữ liệu game để giảm RAM, có thể gây bất ổn định khi bật cùng lúc.'
      }
    ];

    const detectedConflicts = [...duplicateConflicts];
    const enabledModIds = new Set(mods.filter(m => m.enabled).map(m => m.id.toLowerCase()));
    KNOWN_CONFLICTS.forEach(cf => {
      const matches = cf.ids.filter(id => enabledModIds.has(id));
      if (matches.length > 1) {
        detectedConflicts.push({
          ...cf,
          activeMods: matches
        });
      }
    });

    console.log('[MAIN] scan-mods returning mods count:', mods.length, 'conflicts:', detectedConflicts.length);
    return {
      success: true,
      gameDir,
      modsDir,
      configDir,
      logsDir,
      crashDir,
      mods,
      orphanedMods: mods.filter(m => m.isOrphaned),
      conflicts: detectedConflicts,
      totalCount: mods.length,
      enabledCount: mods.filter(m => m.enabled).length
    };
  } catch (error) {
    console.error('[MAIN] Scan mods error:', error);
    return { success: false, error: error.message, mods: [] };
  }
});

// Toggle single mod
ipcMain.handle('toggle-mod', async (event, { filePath, enabled }) => {
  try {
    if (!fs.existsSync(filePath)) return { success: false, error: 'File mod không tồn tại.' };
    const dir = path.dirname(filePath);
    const base = path.basename(filePath);
    let newPath = filePath;

    if (enabled && base.endsWith('.disabled')) {
      newPath = path.join(dir, base.replace(/\.disabled$/i, ''));
      fs.renameSync(filePath, newPath);
    } else if (!enabled && !base.endsWith('.disabled')) {
      newPath = path.join(dir, base + '.disabled');
      fs.renameSync(filePath, newPath);
    }

    return { success: true, newPath, enabled };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Batch toggle mods
ipcMain.handle('batch-toggle-mods', async (event, { updates }) => {
  try {
    const results = [];
    for (const item of updates) {
      const { filePath, enabled } = item;
      if (!fs.existsSync(filePath)) continue;
      const dir = path.dirname(filePath);
      const base = path.basename(filePath);
      let newPath = filePath;

      if (enabled && base.endsWith('.disabled')) {
        newPath = path.join(dir, base.replace(/\.disabled$/i, ''));
        fs.renameSync(filePath, newPath);
      } else if (!enabled && !base.endsWith('.disabled')) {
        newPath = path.join(dir, base + '.disabled');
        fs.renameSync(filePath, newPath);
      }
      results.push({ oldPath: filePath, newPath, enabled });
    }
    return { success: true, results };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Read mod config
ipcMain.handle('read-mod-config', async (event, filePath) => {
  try {
    if (!fs.existsSync(filePath)) return { success: false, error: 'File cấu hình không tồn tại.' };
    const content = fs.readFileSync(filePath, 'utf8');
    return { success: true, content, filePath, fileName: path.basename(filePath) };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Save mod config
ipcMain.handle('save-mod-config', async (event, { filePath, content }) => {
  try {
    fs.writeFileSync(filePath, content, 'utf8');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Select external config directory
ipcMain.handle('select-config-dir', async (event, defaultPath) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Chọn thư mục config của game Minecraft',
    properties: ['openDirectory'],
    defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : getDefaultGameDir()
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const chosen = result.filePaths[0];
  saveUserSettings({ lastConfigDir: chosen });
  return chosen;
});

// Initialize sample config files for popular mods
ipcMain.handle('init-sample-configs', async (event, gameDir) => {
  try {
    const { configDir } = resolveGamePaths(gameDir);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }

    const sampleConfigs = [
      {
        name: 'shouldersurfing-client.toml',
        content: `# Shoulder Surfing Reloaded configuration\n[perspective]\n\tadjust_player_transparency = false\n\tis_perspective_toggled = true\n\tcrosshair_type = "DYNAMIC"\n`
      },
      {
        name: 'sodium-options.json',
        content: `{\n  "quality": {\n    "weather_quality": "HIGH",\n    "leaf_quality": "FAST"\n  },\n  "advanced": {\n    "cpu_render_ahead_limit": 3\n  }\n}\n`
      },
      {
        name: 'entityculling.json',
        content: `{\n  "entityCulling": true,\n  "blockEntityCulling": true,\n  "renderNametagsThroughBlocks": false\n}\n`
      },
      {
        name: 'moreculling.toml',
        content: `[culling]\n\tcustom_entity_culling = true\n\titem_frame_culling = true\n`
      },
      {
        name: 'dynamic_fps.json',
        content: `{\n  "idle_fps": 15,\n  "unfocused_fps": 30\n}\n`
      },
      {
        name: 'ferritecore.toml',
        content: `[memory]\n\tfast_predicates = true\n\tmodel_deduplication = true\n`
      },
      {
        name: 'zoomify.json',
        content: `{\n  "zoom_in_time": 0.1,\n  "zoom_out_time": 0.1,\n  "default_zoom_level": 4.0\n}\n`
      }
    ];

    let createdCount = 0;
    for (const sc of sampleConfigs) {
      const p = path.join(configDir, sc.name);
      if (!fs.existsSync(p)) {
        fs.writeFileSync(p, sc.content, 'utf8');
        createdCount++;
      }
    }

    return { success: true, configDir, createdCount };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ==========================================
// Intelligent Multi-Source Crash Log Scanner & Analyzer
// Supports ~/.minecraft, /tmp, flatpak, Prism/Legacy launchers, custom file select, and clipboard text
// ==========================================

function findCandidateCrashLogs(gameDir) {
  const candidates = [];
  const seenPaths = new Set();

  function addCandidate(filePath, category) {
    if (!filePath || seenPaths.has(filePath)) return;
    try {
      if (fs.existsSync(filePath)) {
        const stat = fs.statSync(filePath);
        if (stat.isFile() && stat.size > 0 && stat.size < 50 * 1024 * 1024) {
          seenPaths.add(filePath);
          candidates.push({
            filePath,
            fileName: path.basename(filePath),
            category,
            mtime: stat.mtimeMs,
            dateStr: stat.mtime.toLocaleString('vi-VN'),
            size: stat.size
          });
        }
      }
    } catch (e) {}
  }

  const { crashDir, logsDir, gameDir: resolvedGameDir } = resolveGamePaths(gameDir);

  // 1. Game directory crash-reports
  if (fs.existsSync(crashDir)) {
    try {
      const files = fs.readdirSync(crashDir);
      for (const f of files) {
        if (f.startsWith('crash-') || f.includes('crash')) {
          addCandidate(path.join(crashDir, f), 'crash-reports');
        }
      }
    } catch (e) {}
  }

  // 2. Game directory logs
  if (fs.existsSync(logsDir)) {
    try {
      const files = fs.readdirSync(logsDir);
      for (const f of files) {
        if (f === 'latest.log' || f === 'debug.log') {
          addCandidate(path.join(logsDir, f), 'logs');
        }
      }
    } catch (e) {}
  }

  // 3. Game root directory (hs_err_pid*.log, launcher logs)
  if (fs.existsSync(resolvedGameDir)) {
    try {
      const files = fs.readdirSync(resolvedGameDir);
      for (const f of files) {
        const l = f.toLowerCase();
        if (l.startsWith('hs_err_pid') || l === 'launcher_log.txt' || l === 'output-client.txt') {
          addCandidate(path.join(resolvedGameDir, f), 'thư mục game');
        }
      }
    } catch (e) {}
  }

  // 4. Default ~/.minecraft on Linux / %APPDATA%\.minecraft
  const defaultMc = process.platform === 'win32'
    ? (process.env.APPDATA ? path.join(process.env.APPDATA, '.minecraft') : path.join(os.homedir(), '.minecraft'))
    : path.join(os.homedir(), '.minecraft');

  if (fs.existsSync(defaultMc) && path.resolve(defaultMc) !== path.resolve(resolvedGameDir)) {
    const mcCrash = path.join(defaultMc, 'crash-reports');
    if (fs.existsSync(mcCrash)) {
      try {
        fs.readdirSync(mcCrash).filter(f => f.startsWith('crash-') || f.includes('crash')).forEach(f => {
          addCandidate(path.join(mcCrash, f), '.minecraft/crash-reports');
        });
      } catch (e) {}
    }
    const mcLogs = path.join(defaultMc, 'logs');
    if (fs.existsSync(mcLogs)) {
      addCandidate(path.join(mcLogs, 'latest.log'), '.minecraft/logs');
      addCandidate(path.join(mcLogs, 'debug.log'), '.minecraft/logs');
    }
  }

  // 5. System Temp directory (/tmp or %TEMP%) - Essential for Fedora Linux & Launchers
  const tempDirs = new Set([os.tmpdir()]);
  if (process.platform === 'linux' || process.platform === 'darwin') {
    tempDirs.add('/tmp');
    tempDirs.add('/var/tmp');
  }

  const now = Date.now();
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000; // Within 7 days

  for (const tDir of tempDirs) {
    if (fs.existsSync(tDir)) {
      try {
        const items = fs.readdirSync(tDir);
        for (const item of items) {
          const l = item.toLowerCase();
          const matches = l.startsWith('hs_err_pid') ||
            l.includes('crash') ||
            l.includes('minecraft') ||
            l.includes('craft') ||
            l === 'latest.log' ||
            l.endsWith('.tmp') ||
            l.startsWith('tl_') ||
            l.startsWith('tlauncher') ||
            l.startsWith('prismlauncher') ||
            l.includes('fabric');

          if (matches) {
            const p = path.join(tDir, item);
            try {
              const stat = fs.statSync(p);
              if (stat.isFile() && (now - stat.mtimeMs) < maxAgeMs) {
                // If it's a generic .tmp file, verify it has text content related to Minecraft/Java
                if (l.endsWith('.tmp')) {
                  const fd = fs.openSync(p, 'r');
                  const buf = Buffer.alloc(1024);
                  const bytesRead = fs.readSync(fd, buf, 0, 1024, 0);
                  fs.closeSync(fd);
                  const sample = buf.toString('utf8', 0, bytesRead).toLowerCase();
                  if (sample.includes('minecraft') || sample.includes('fabric') || sample.includes('java') || sample.includes('exception') || sample.includes('error') || sample.includes('mixin')) {
                    addCandidate(p, 'thư mục tạm (/tmp)');
                  }
                } else {
                  addCandidate(p, 'thư mục tạm (/tmp)');
                }
              }
            } catch (statErr) {}
          }
        }
      } catch (e) {}
    }
  }

  // Sort candidate logs: newest first
  candidates.sort((a, b) => b.mtime - a.mtime);
  return candidates;
}

function parseAndDiagnoseCrashLog(logContent, logSource, logDate, sourceCategory = 'Tự động') {
  let summary = 'Chưa xác định được nguyên nhân cụ thể từ stack trace.';
  let culprit = 'Chưa xác định';
  let advice = 'Bạn có thể sử dụng công cụ chẩn đoán 50/50 để tự động khoanh vùng mod gây lỗi.';
  let identifiedModId = null;

  const lines = logContent.split('\n');
  const lower = logContent.toLowerCase();

  // 1. Missing dependencies (Fabric Loader / NeoForge)
  const missingDepMatch = logContent.match(/Mod '([^']+)' \(([^)]+)\) requires .*?(?:but only|which is missing)/i) ||
    logContent.match(/Mod '([^']+)' requires ([^,\n]+)/i) ||
    logContent.match(/Some of your mods are incompatible with the game or each other![\s\S]*?A potential solution has been determined:[\s\S]*?- ([\s\S]*?)(?:More details:|$)/i);

  if (missingDepMatch) {
    culprit = 'Thiếu thư viện / Phụ thuộc mod';
    if (missingDepMatch[1] && missingDepMatch[1].length < 150) {
      summary = `Lỗi phụ thuộc: ${missingDepMatch[1].trim()}`;
    } else {
      summary = 'Một hoặc nhiều mod đang thiếu thư viện phụ thuộc để có thể khởi động.';
    }
    advice = 'Kiểm tra thông báo chi tiết trong nhật ký bên dưới và tải các thư viện yêu cầu trên Modrinth hoặc CurseForge.';
  }
  // 2. Indium missing with Sodium (Fabric Rendering API)
  else if (lower.includes('rendereraccess') || (lower.includes('sodium') && lower.includes('continuity') && lower.includes('renderer'))) {
    culprit = 'Thiếu mod Indium';
    summary = 'Mod sử dụng Fabric Rendering API (như Continuity, Chipped...) cần có mod Indium khi chạy chung với Sodium.';
    advice = 'Tải và thêm mod "Indium" vào thư mục mods/ để Sodium hỗ trợ Fabric Rendering API.';
  }
  // 3. Shoulder Surfing Reloaded + Iris conflict
  else if (lower.includes('shouldersurfing') && (lower.includes('iris') || lower.includes('shader') || lower.includes('transparency') || lower.includes('normalmatrix'))) {
    culprit = 'Shoulder Surfing Reloaded';
    identifiedModId = 'shouldersurfing';
    summary = 'Xung đột ma trận camera góc nhìn thứ ba với Iris Shaders (gây đen giáp trên giá để giáp hoặc crash).';
    advice = 'Vào file shouldersurfing-client.toml, chỉnh adjust_player_transparency = false và crosshair_type = "STATIC".';
  }
  // 4. Polytone Core Shader Crash
  else if (lower.includes('polytone') && (lower.includes('shader') || lower.includes('mixin') || lower.includes('pipeline') || lower.includes('core'))) {
    culprit = 'Polytone';
    identifiedModId = 'polytone';
    summary = 'Mod Polytone xung đột khi nạp Core Shader hoặc biến dạng màu sắc texture trên Fabric.';
    advice = 'Mod Polytone đang gây văng resource pack hoặc crash shader. Bạn nên tắt mod Polytone.';
  }
  // 5. JVM Fatal Crash / Linux OpenGL Mesa Driver Crash (hs_err_pid)
  else if (lower.includes('a fatal error has been detected by the java runtime environment') || lower.includes('problematic frame:') || (lower.includes('sigsegv') && lower.includes('_dri.so'))) {
    culprit = 'Lỗi Driver Card đồ họa (OpenGL Mesa Linux)';
    if (lower.includes('iris_dri.so') || lower.includes('radeonsi_dri.so') || lower.includes('i965_dri.so') || lower.includes('mesa') || lower.includes('libgl.so')) {
      summary = 'Trình điều khiển đồ họa Mesa của Linux bị crash khi xử lý lệnh vẽ OpenGL của Shader.';
      advice = 'Chạy game với tham số môi trường: MESA_GL_VERSION_OVERRIDE=4.6 MESA_GLSL_VERSION_OVERRIDE=460 java -jar launcher.jar hoặc cập nhật Mesa trên Fedora (sudo dnf upgrade mesa*).';
    } else {
      summary = 'Máy ảo Java (JVM) gặp lỗi Fatal Crash nghiêm trọng từ thư viện phần cứng hoặc driver hệ thống.';
      advice = 'Kiểm tra driver card đồ họa, thử chuyển đổi giữa Wayland và X11 hoặc chạy qua tham số MESA.';
    }
  }
  // 6. Mixin Apply Failure
  else if (lower.includes('mixinapplyerror') || lower.includes('mixintransformererror') || lower.includes('critical injection failure')) {
    const mixinMatch = logContent.match(/in config \[([^\]]+)\] FAILED/i) || logContent.match(/Mixin \[([^\]]+)\]/i);
    const configName = mixinMatch ? mixinMatch[1].replace('.mixins.json', '') : 'Không rõ';
    culprit = `Lỗi Mixin (${configName})`;
    identifiedModId = configName;
    summary = `Mod ${configName} bị lỗi khi chèn mã can thiệp (Mixin) vào nhân game Minecraft.`;
    advice = `Thử cập nhật hoặc tạm thời tắt mod ${configName} để tránh xung đột với các mod tối ưu khác.`;
  }
  // 7. Duplicate Mods
  else if (lower.includes('duplicatemodsexception') || lower.includes('duplicate mod id found') || lower.includes('duplicate mod')) {
    const dupMatch = logContent.match(/duplicate mod id found: ([a-zA-Z0-9_-]+)/i) || logContent.match(/Duplicate mod '([^']+)'/i);
    const dupName = dupMatch ? dupMatch[1] : 'Trùng lặp';
    culprit = `Trùng lặp mod (${dupName})`;
    identifiedModId = dupName;
    summary = `Phát hiện có 2 file jar khác nhau cùng chứa mod "${dupName}".`;
    advice = `Vào bộ lọc "Trùng lặp" trong danh sách mod của ứng dụng và tắt/xóa bớt một trong hai bản.`;
  }
  // 8. Java Version Mismatch
  else if (lower.includes('unsupportedclassversionerror')) {
    const verMatch = logContent.match(/class file version ([0-9]+)/i);
    const verNum = verMatch ? parseInt(verMatch[1], 10) : 0;
    const reqJava = verNum === 65 ? 'Java 21' : verNum === 61 ? 'Java 17' : 'phiên bản Java mới hơn';
    culprit = `Sai phiên bản Java (Cần ${reqJava})`;
    summary = `Mod được biên dịch bằng ${reqJava}, nhưng Launcher đang chạy phiên bản Java cũ hơn.`;
    advice = `Vào cài đặt của Launcher và đổi đường dẫn Java sang ${reqJava}.`;
  }
  // 9. OutOfMemoryError
  else if (lower.includes('outofmemoryerror')) {
    culprit = 'Tràn bộ nhớ RAM (OutOfMemoryError)';
    summary = 'Minecraft đã sử dụng vượt quá dung lượng bộ nhớ RAM được cấp phát.';
    advice = 'Mở Launcher (Legacy / Prism / CurseForge) và nâng lượng RAM cấp phát (Xmx) lên tối thiểu 4GB - 6GB.';
  }
  // 10. General Exception Parser
  else {
    for (const line of lines) {
      if (line.includes('Description:')) {
        summary = line.replace('Description:', '').trim();
      }
      if (line.includes('Caused by:') || line.includes('Mixin apply failed:')) {
        summary = line.trim();
        const pkgMatch = line.match(/(?:at\s+|failed:\s+|Caused by:\s+[a-zA-Z0-9_.]*?)([a-zA-Z0-9_]{3,}\.[a-zA-Z0-9_.]+)/);
        if (pkgMatch) {
          const pkg = pkgMatch[1];
          if (!pkg.startsWith('java.') && !pkg.startsWith('sun.') && !pkg.startsWith('net.minecraft.') && !pkg.startsWith('com.mojang.')) {
            culprit = pkg.split('.').slice(0, 3).join('.');
          }
        }
        break;
      }
    }
  }

  return {
    success: true,
    logSource: path.basename(logSource),
    logPath: logSource,
    logLocationType: sourceCategory,
    logDate: typeof logDate === 'string' ? logDate : logDate.toLocaleString('vi-VN'),
    summary,
    culprit,
    identifiedModId,
    advice,
    preview: lines.slice(0, 150).join('\n')
  };
}

// Get all available crash/log candidates across directories
ipcMain.handle('get-available-crash-logs', async (event, gameDir) => {
  try {
    const candidates = findCandidateCrashLogs(gameDir);
    return { success: true, logs: candidates };
  } catch (err) {
    return { success: false, error: err.message, logs: [] };
  }
});

// Select custom crash/log file manually
ipcMain.handle('select-crash-file', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Chọn tệp nhật ký hoặc crash log',
      properties: ['openFile'],
      filters: [
        { name: 'Log & Crash files (*.log, *.txt, *.tmp, hs_err*)', extensions: ['log', 'txt', 'tmp'] },
        { name: 'Tất cả các tệp (*.*)', extensions: ['*'] }
      ]
    });

    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  } catch (err) {
    console.error('Failed to select crash file:', err);
    return null;
  }
});

// Analyze crash log (supports gameDir auto-scan, specific logPath, or rawContent pasted directly)
ipcMain.handle('analyze-crash-log', async (event, options) => {
  try {
    let logContent = '';
    let logSource = '';
    let logDate = new Date();
    let sourceCategory = 'Tự động';

    // Case 1: Raw content passed directly (e.g. from user clipboard)
    if (options && typeof options === 'object' && options.rawContent) {
      logContent = options.rawContent;
      logSource = options.sourceName || 'Dán từ clipboard';
      sourceCategory = 'Nội dung dán trực tiếp';
      logDate = new Date();
      return parseAndDiagnoseCrashLog(logContent, logSource, logDate, sourceCategory);
    }

    // Case 2: Specific file path requested
    const requestedPath = (options && typeof options === 'object') ? options.logPath : null;
    if (requestedPath && fs.existsSync(requestedPath)) {
      logSource = requestedPath;
      logContent = fs.readFileSync(requestedPath, 'utf8');
      const stat = fs.statSync(requestedPath);
      logDate = stat.mtime;
      sourceCategory = requestedPath.includes('tmp') ? 'thư mục tạm (/tmp)' : 'chọn thủ công';
      return parseAndDiagnoseCrashLog(logContent, logSource, logDate, sourceCategory);
    }

    // Case 3: Automatic intelligent multi-source scan
    const gameDir = typeof options === 'string' ? options : (options ? options.gameDir : null);
    const candidateLogs = findCandidateCrashLogs(gameDir);

    if (candidateLogs.length > 0) {
      const best = candidateLogs[0];
      logSource = best.filePath;
      logContent = fs.readFileSync(best.filePath, 'utf8');
      logDate = new Date(best.mtime);
      sourceCategory = best.category;

      const diagnosed = parseAndDiagnoseCrashLog(logContent, logSource, logDate, sourceCategory);
      diagnosed.availableLogs = candidateLogs;
      return diagnosed;
    }

    return {
      success: false,
      error: 'Không tìm thấy file crash-reports, logs hoặc file tạm trong /tmp nào gần đây. Bạn có thể bấm "Chọn file log..." hoặc "Dán log trực tiếp".'
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Interactive 50/50 Troubleshooter handler
ipcMain.handle('troubleshoot-bisect', async (event, options) => {
  const { action, gameDir, verdict } = options;
  const { modsDir } = resolveGamePaths(gameDir);

  try {
    if (action === 'start') {
      const items = fs.readdirSync(modsDir).filter(f => f.endsWith('.jar') || f.endsWith('.jar.disabled'));
      const originalStates = {};
      const allMods = [];

      items.forEach(f => {
        const full = path.join(modsDir, f);
        const isEnabled = !f.endsWith('.disabled');
        originalStates[full] = isEnabled;
        const lower = f.toLowerCase();
        // Do not disable essential loaders
        const isEssential = lower.includes('fabric-api') || lower.includes('fabricloader') || lower.includes('quilt') || lower.includes('neoforge');
        if (!isEssential && isEnabled) {
          allMods.push(full);
        }
      });

      if (allMods.length <= 1) {
        return { success: false, error: 'Cần có ít nhất 2 mod đang bật (không tính thư viện cốt lõi) để thực hiện chẩn đoán 50/50.' };
      }

      const half = Math.ceil(allMods.length / 2);
      const groupA = allMods.slice(0, half);
      const groupB = allMods.slice(half);

      // Disable group B, keep group A
      groupB.forEach(p => {
        if (!p.endsWith('.disabled')) {
          fs.renameSync(p, p + '.disabled');
        }
      });

      bisectSession = {
        modsDir,
        originalStates,
        suspects: allMods,
        activeGroup: groupA,
        inactiveGroup: groupB,
        step: 1
      };

      return {
        success: true,
        step: 1,
        remainingCount: allMods.length,
        testingCount: groupA.length,
        disabledCount: groupB.length
      };
    }

    if (action === 'next' && bisectSession) {
      const { activeGroup, inactiveGroup } = bisectSession;
      let newSuspects = [];

      if (verdict === 'error_persists') {
        // Culprit is inside activeGroup
        newSuspects = activeGroup;
      } else {
        // Error is gone -> Culprit was in inactiveGroup
        newSuspects = inactiveGroup;
      }

      if (newSuspects.length <= 1) {
        const culpritPath = newSuspects[0] || activeGroup[0];
        return {
          success: true,
          finished: true,
          culpritPath,
          culpritName: path.basename(culpritPath).replace(/\.jar(\.disabled)?$/i, '')
        };
      }

      // Halve again
      const half = Math.ceil(newSuspects.length / 2);
      const nextActive = newSuspects.slice(0, half);
      const nextInactive = newSuspects.slice(half);

      // Enable nextActive, disable others in newSuspects
      nextActive.forEach(p => {
        const current = p.endsWith('.disabled') ? p : p + '.disabled';
        if (fs.existsSync(current) && current.endsWith('.disabled')) {
          const target = current.replace(/\.disabled$/i, '');
          fs.renameSync(current, target);
        }
      });

      nextInactive.forEach(p => {
        const target = p.endsWith('.disabled') ? p : p + '.disabled';
        const clean = p.replace(/\.disabled$/i, '');
        if (fs.existsSync(clean)) {
          fs.renameSync(clean, clean + '.disabled');
        }
      });

      bisectSession.suspects = newSuspects;
      bisectSession.activeGroup = nextActive;
      bisectSession.inactiveGroup = nextInactive;
      bisectSession.step += 1;

      return {
        success: true,
        step: bisectSession.step,
        remainingCount: newSuspects.length,
        testingCount: nextActive.length,
        disabledCount: nextInactive.length
      };
    }

    if (action === 'restore' && bisectSession) {
      const { originalStates, modsDir: dir } = bisectSession;
      const currentItems = fs.readdirSync(dir);

      for (const item of currentItems) {
        const full = path.join(dir, item);
        const clean = item.replace(/\.disabled$/i, '');
        const matchingOriginalKey = Object.keys(originalStates).find(k => path.basename(k).replace(/\.disabled$/i, '') === clean);

        if (matchingOriginalKey) {
          const wasEnabled = originalStates[matchingOriginalKey];
          if (wasEnabled && item.endsWith('.disabled')) {
            fs.renameSync(full, path.join(dir, clean));
          } else if (!wasEnabled && !item.endsWith('.disabled')) {
            fs.renameSync(full, path.join(dir, clean + '.disabled'));
          }
        }
      }

      bisectSession = null;
      return { success: true, restored: true };
    }

    return { success: false, error: 'Thao tác chẩn đoán không hợp lệ hoặc phiên đã kết thúc.' };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

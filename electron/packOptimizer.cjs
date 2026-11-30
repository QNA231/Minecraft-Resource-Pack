const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const fflate = require('fflate');

// Core resource-pack & loader namespaces that should not be pruned by default
const PROTECTED_NAMESPACES = new Set([
  'minecraft',
  'optifine',
  'emf',
  'etf',
  'polytone',
  'iris',
  'sodium',
  'citresewn',
  'animatica',
  'custom_entity_models',
  'entity_texture_features',
  'entity_model_features',
  'continuity',
  'lambdynlights',
  'c',
  'fabric',
  'forge',
  'neoforge',
  'optigui',
  'respackopts',
  'fusion',
  'ctm',
  'custom_hud',
  'customhud',
  'moremcmeta',
  'chime'
]);

const ALREADY_COMPRESSED_EXTS = new Set([
  '.png', '.ogg', '.jpg', '.jpeg', '.webp', '.gif', '.mp4'
]);

const JSON_MINIFY_EXTS = new Set([
  '.json', '.jem', '.jpm', '.mcmeta'
]);

const DESIGN_AND_UNSUPPORTED_EXTS = new Set([
  '.psd', '.psb', '.xcf', '.bbmodel', '.blend', '.blend1',
  '.kra', '.pdn', '.ase', '.aseprite', '.svg', '.ai', '.eps',
  '.tga', '.bmp', '.tif', '.tiff',
  '.wav', '.mp3', '.flac', '.m4a', '.aac', '.wma',
  '.mp4', '.mov', '.avi', '.mkv',
  '.zip', '.rar', '.7z', '.tar', '.gz',
  '.exe', '.bat', '.sh', '.py', '.jar',
  '.html', '.htm', '.url', '.lnk', '.tmp', '.old', '.orig'
]);

const DOC_BLOAT_EXTS = new Set([
  '.txt', '.md', '.markdown', '.csv', '.bak', '.log', '.docx', '.pdf', '.ini'
]);

/**
 * Checks whether an entry path is system junk, designer source files,
 * unsupported media, Respackopts (.rpo), or doc bloat.
 */
function isJunkOrBloat(filePath, stripRpo = true, cleanOpt = true) {
  const lower = filePath.toLowerCase().replace(/\\/g, '/');
  const base = path.posix.basename(lower);

  if (
    lower.includes('__macosx') ||
    lower.includes('.ds_store') ||
    lower.includes('thumbs.db') ||
    lower.includes('desktop.ini') ||
    lower.includes('/._') ||
    lower.includes('/.git/') ||
    lower.startsWith('.git/') ||
    lower.includes('/.vscode/') ||
    lower.includes('/.idea/') ||
    base.startsWith('._') ||
    base === '.gitignore' ||
    base === '.gitattributes'
  ) {
    return true;
  }

  if (stripRpo && (lower.endsWith('.rpo') || lower.endsWith('.rpo.json'))) {
    return true;
  }

  const ext = path.posix.extname(lower);
  if (cleanOpt) {
    if (DESIGN_AND_UNSUPPORTED_EXTS.has(ext)) {
      return true;
    }
    if (DOC_BLOAT_EXTS.has(ext)) {
      const inAssets = lower.startsWith('assets/') || lower.includes('/assets/');
      // Preserve OptiGUI (.ini) configs and Minecraft texts/*.txt (splashes, credits, end)
      if (ext === '.ini' && inAssets) {
        return false;
      }
      if (ext === '.txt' && inAssets && lower.includes('/texts/')) {
        return false;
      }
      return true;
    }
  }

  return false;
}

/**
 * Normalizes path slashes and strips an optional prefix (like active overlay directory).
 */
function normalizePackAssetPath(entryName, stripPrefix = '') {
  let norm = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
  if (stripPrefix) {
    const cleanPrefix = stripPrefix.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') + '/';
    if (norm.startsWith(cleanPrefix)) {
      norm = norm.slice(cleanPrefix.length);
    }
  }
  return norm;
}

function parseOverlayRange(spec) {
  if (!spec) return { min: 0, max: 9999 };
  if (typeof spec === 'number') return { min: spec, max: spec };
  if (Array.isArray(spec)) {
    if (spec.length === 1) return { min: spec[0], max: spec[0] };
    return { min: spec[0], max: spec[1] };
  }
  if (typeof spec === 'object') {
    const min = spec.min_inclusive ?? spec.min_format ?? 0;
    const max = spec.max_inclusive ?? spec.max_format ?? 9999;
    return { min, max };
  }
  return { min: 0, max: 9999 };
}

/**
 * Strips C-style comments outside string literals and trailing commas so JSON/JEM/JPM parses cleanly.
 */
function stripJsonCommentsAndTrailingCommas(text) {
  let clean = text;
  if (clean.charCodeAt(0) === 0xFEFF) {
    clean = clean.slice(1);
  }

  let out = '';
  let inString = false;
  let escapeNext = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inString) {
      out += ch;
      if (escapeNext) {
        escapeNext = false;
      } else if (ch === '\\') {
        escapeNext = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < clean.length && clean[i] !== '\n') i++;
      out += '\n';
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < clean.length && !(clean[i] === '*' && clean[i + 1] === '/')) i++;
      i++;
      continue;
    }

    out += ch;
  }

  // Remove trailing commas before } or ] outside strings
  out = out.replace(/,\s*([}\]])/g, '$1');
  return out;
}

function safeParseJsonText(text) {
  try {
    return JSON.parse(text);
  } catch (e1) {
    try {
      return JSON.parse(stripJsonCommentsAndTrailingCommas(text));
    } catch (e2) {
      return null;
    }
  }
}

/**
 * Minifies any JSON, JEM, JPM, or MCMETA buffer safely.
 */
function minifyJsonBuffer(buf) {
  try {
    const text = buf.toString('utf8');
    const parsed = safeParseJsonText(text);
    if (parsed !== null && typeof parsed === 'object') {
      const minified = JSON.stringify(parsed);
      const outBuf = Buffer.from(minified, 'utf8');
      return outBuf.length < buf.length ? outBuf : buf;
    }
  } catch (e) {}
  return buf;
}

/**
 * Reads PNG width & height directly from the IHDR chunk without decompressing pixels.
 */
function getPngDimensions(buf) {
  if (!buf || buf.length < 24) return null;
  if (
    buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4E || buf[3] !== 0x47 ||
    buf[4] !== 0x0D || buf[5] !== 0x0A || buf[6] !== 0x1A || buf[7] !== 0x0A
  ) {
    return null;
  }
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

const CRITICAL_PNG_CHUNKS = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);

/**
 * Losslessly strips non-rendering PNG metadata chunks (iCCP, iTXt, tEXt, zTXt, eXIf, pHYs, etc.)
 * while keeping pixel data and CRC bytes completely untouched.
 */
function stripPngMetadata(buf) {
  if (!buf || buf.length < 24) return buf;
  if (
    buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4E || buf[3] !== 0x47 ||
    buf[4] !== 0x0D || buf[5] !== 0x0A || buf[6] !== 0x1A || buf[7] !== 0x0A
  ) {
    return buf;
  }

  try {
    const kept = [buf.subarray(0, 8)];
    let offset = 8;
    let strippedAny = false;

    while (offset + 12 <= buf.length) {
      const len = buf.readUInt32BE(offset);
      const totalChunkSize = 12 + len;
      if (offset + totalChunkSize > buf.length) {
        return buf; // Malformed chunk bounds; abort safely
      }
      const type = buf.toString('ascii', offset + 4, offset + 8);
      if (CRITICAL_PNG_CHUNKS.has(type)) {
        kept.push(buf.subarray(offset, offset + totalChunkSize));
      } else {
        strippedAny = true;
      }
      offset += totalChunkSize;
      if (type === 'IEND') break;
    }

    if (!strippedAny) return buf;
    const out = Buffer.concat(kept);
    return out.length < buf.length ? out : buf;
  } catch (e) {
    return buf;
  }
}

/**
 * Checks whether a texture path is safe to downscale without breaking UV pixel coordinates or sprite grids.
 */
function isSafeToDownscalePath(canonicalPath) {
  const lower = canonicalPath.toLowerCase();
  if (!lower.endsWith('.png')) return false;
  if (
    lower.includes('/textures/gui/') ||
    lower.includes('/textures/font/') ||
    lower.includes('/textures/colormap/') ||
    lower.includes('/textures/misc/') ||
    lower.includes('/optifine/') ||
    lower.includes('/emf/') ||
    lower.includes('/etf/') ||
    lower.includes('/mcpatcher/')
  ) {
    return false;
  }
  return (
    lower.includes('/textures/block/') ||
    lower.includes('/textures/item/') ||
    lower.includes('/textures/particle/') ||
    lower.includes('/textures/painting/') ||
    lower.includes('/textures/environment/') ||
    lower.includes('/textures/models/')
  );
}

/**
 * Downscales oversized PNG textures with crisp nearest-neighbor sampling to preserve pixel art edges,
 * while keeping animated strip aspect ratios intact.
 */
function downscalePngIfNeeded(buf, canonicalPath, maxTextureSize, hasMcmeta, nativeImage) {
  if (!maxTextureSize || maxTextureSize <= 0 || !nativeImage) return buf;
  if (!isSafeToDownscalePath(canonicalPath)) return buf;

  const dims = getPngDimensions(buf);
  if (!dims || dims.width <= 0 || dims.height <= 0) return buf;

  // Animated vertical strips have width = frame size, height = N * frame size
  const effectiveMax = hasMcmeta ? dims.width : Math.max(dims.width, dims.height);
  if (effectiveMax <= maxTextureSize) return buf;

  try {
    const scale = maxTextureSize / effectiveMax;
    const newWidth = Math.max(1, Math.round(dims.width * scale));
    const newHeight = Math.max(1, Math.round(dims.height * scale));
    const img = nativeImage.createFromBuffer(buf);
    if (img.isEmpty()) return buf;

    const size = img.getSize();
    const srcBitmap = img.toBitmap();
    if (
      srcBitmap &&
      size.width > 0 &&
      size.height > 0 &&
      srcBitmap.length === size.width * size.height * 4
    ) {
      const dstBitmap = Buffer.allocUnsafe(newWidth * newHeight * 4);
      for (let y = 0; y < newHeight; y++) {
        const srcY = Math.min(size.height - 1, Math.floor((y * size.height) / newHeight));
        const srcRowOffset = srcY * size.width * 4;
        const dstRowOffset = y * newWidth * 4;
        for (let x = 0; x < newWidth; x++) {
          const srcX = Math.min(size.width - 1, Math.floor((x * size.width) / newWidth));
          const sIdx = srcRowOffset + srcX * 4;
          const dIdx = dstRowOffset + x * 4;
          dstBitmap[dIdx] = srcBitmap[sIdx];
          dstBitmap[dIdx + 1] = srcBitmap[sIdx + 1];
          dstBitmap[dIdx + 2] = srcBitmap[sIdx + 2];
          dstBitmap[dIdx + 3] = srcBitmap[sIdx + 3];
        }
      }
      const crispImg = nativeImage.createFromBitmap(dstBitmap, { width: newWidth, height: newHeight });
      const out = crispImg.toPNG();
      return out && out.length > 0 ? out : buf;
    }

    const resized = img.resize({ width: newWidth, height: newHeight, quality: 'good' });
    const out = resized.toPNG();
    return out && out.length > 0 ? out : buf;
  } catch (e) {
    return buf;
  }
}

/**
 * Resolves overlay rules for a resource pack, properly handling nested overlay directories
 * and Polytone conditional overlays.
 */
function resolvePackOverlaysFromEntries(entryPaths, readEntryBuffer, targetFormat = 97.1, preservePolytoneOverlays = true) {
  let rootPrefix = '';
  let mcmeta = null;

  // Detect whether pack contents are nested inside one top-level wrapper folder
  const mcmetaCandidates = entryPaths.filter(p => p.toLowerCase().endsWith('pack.mcmeta'));
  mcmetaCandidates.sort((a, b) => a.length - b.length);
  if (mcmetaCandidates.length > 0) {
    const topMcmeta = mcmetaCandidates[0];
    const slashIdx = topMcmeta.lastIndexOf('/');
    if (slashIdx !== -1 && topMcmeta.split('/').length === 2) {
      rootPrefix = topMcmeta.slice(0, slashIdx + 1);
    }
    try {
      const buf = readEntryBuffer(topMcmeta);
      if (buf) mcmeta = safeParseJsonText(buf.toString('utf8'));
    } catch (e) {}
  }

  const overlayEntries = Array.isArray(mcmeta?.overlays?.entries) ? mcmeta.overlays.entries : [];
  const activeVersionOverlays = []; // Overlays flattened into base assets
  const inactiveOverlays = [];      // Version-mismatched overlays to drop completely
  const preservedPolytoneEntries = []; // Polytone conditional overlays kept intact
  const preservedOverlayDirs = [];

  const versionMatched = [];
  const versionUnmatched = [];

  for (const ov of overlayEntries) {
    if (!ov || !ov.directory) continue;
    const cleanDir = ov.directory.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

    if (ov.polytone_condition && preservePolytoneOverlays) {
      // Check format bounds if specified on polytone overlay
      if (ov.formats || ov.min_format !== undefined || ov.max_format !== undefined) {
        const r = parseOverlayRange(ov.formats || { min_format: ov.min_format, max_format: ov.max_format });
        if (targetFormat < r.min || targetFormat > r.max) {
          inactiveOverlays.push(cleanDir);
          continue;
        }
      }
      preservedPolytoneEntries.push({ ...ov, directory: cleanDir });
      preservedOverlayDirs.push(cleanDir);
      continue;
    }

    const range = parseOverlayRange(ov.formats || { min_format: ov.min_format, max_format: ov.max_format });
    if (targetFormat >= range.min && targetFormat <= range.max) {
      versionMatched.push(cleanDir);
    } else {
      versionUnmatched.push({ dir: cleanDir, range });
    }
  }

  if (versionMatched.length > 0) {
    activeVersionOverlays.push(...versionMatched);
    for (const u of versionUnmatched) inactiveOverlays.push(u.dir);
  } else if (versionUnmatched.length > 0) {
    versionUnmatched.sort((a, b) => b.range.max - a.range.max);
    const candidates = versionUnmatched.filter(u => u.range.min <= targetFormat);
    if (candidates.length > 0) {
      activeVersionOverlays.push(candidates[0].dir);
      for (const u of versionUnmatched) {
        if (u.dir !== candidates[0].dir) inactiveOverlays.push(u.dir);
      }
    } else {
      for (const u of versionUnmatched) inactiveOverlays.push(u.dir);
    }
  }

  // Fallback heuristic for unindexed version directories (1.21.x, 26.x, cit_...)
  const declaredDirs = new Set([...activeVersionOverlays, ...inactiveOverlays, ...preservedOverlayDirs]);
  const versionRegex = /^(\d+[\.\-_]\d+|cit_)/i;
  for (const raw of entryPaths) {
    const rel = rootPrefix && raw.startsWith(rootPrefix) ? raw.slice(rootPrefix.length) : raw;
    const firstSeg = rel.split('/')[0];
    if (!firstSeg || firstSeg === 'assets' || firstSeg === '__MACOSX') continue;
    if (versionRegex.test(firstSeg) && !declaredDirs.has(firstSeg)) {
      inactiveOverlays.push(firstSeg);
      declaredDirs.add(firstSeg);
    }
  }

  return {
    rootPrefix,
    mcmeta,
    activeVersionOverlays,
    inactiveOverlays,
    preservedOverlayDirs,
    preservedPolytoneEntries
  };
}

function matchesPrefixDir(relPath, dirs) {
  for (const d of dirs) {
    if (relPath === d || relPath.startsWith(d + '/')) {
      return d;
    }
  }
  return null;
}

/**
 * Unified pack reader supporting both .zip archives and unpacked directories.
 * Yields active canonical files (with version overlays applied and inactive overlays excluded).
 */
function readPackEntries(packPath, options = {}) {
  const {
    targetFormat = 97.1,
    preservePolytoneOverlays = true,
    stripRpo = true,
    cleanOptimization = true
  } = options;

  const stats = fs.statSync(packPath);
  const isZip = packPath.toLowerCase().endsWith('.zip') && stats.isFile();
  const filesMap = new Map(); // canonicalLower -> { canonical, getBuffer, sizeHint, rawName }
  let prunedCount = 0;

  if (isZip) {
    const zip = new AdmZip(packPath);
    const entries = zip.getEntries();
    const entryMap = new Map();
    const entryPaths = [];

    for (const e of entries) {
      if (e.isDirectory) continue;
      entryMap.set(e.entryName, e);
      entryPaths.push(e.entryName);
    }

    const {
      rootPrefix,
      mcmeta,
      activeVersionOverlays,
      inactiveOverlays,
      preservedOverlayDirs,
      preservedPolytoneEntries
    } = resolvePackOverlaysFromEntries(
      entryPaths,
      (name) => entryMap.get(name)?.getData(),
      targetFormat,
      preservePolytoneOverlays
    );

    const allOverlayDirs = [...activeVersionOverlays, ...inactiveOverlays, ...preservedOverlayDirs];

    // 1. Base files & preserved Polytone conditional overlay files
    for (const e of entries) {
      if (e.isDirectory) continue;
      const rawRel = rootPrefix && e.entryName.startsWith(rootPrefix)
        ? e.entryName.slice(rootPrefix.length)
        : e.entryName;

      if (isJunkOrBloat(rawRel, stripRpo, cleanOptimization)) {
        prunedCount++;
        continue;
      }

      if (matchesPrefixDir(rawRel, inactiveOverlays)) {
        prunedCount++;
        continue;
      }

      // Skip version overlays in step 1 (processed in step 2)
      if (matchesPrefixDir(rawRel, activeVersionOverlays)) {
        continue;
      }

      // Preserved Polytone overlay stays under its overlay folder path intact
      const canonical = normalizePackAssetPath(rawRel);
      const lower = canonical.toLowerCase();
      filesMap.set(lower, {
        canonical,
        getBuffer: () => e.getData(),
        sizeHint: e.header.size || 0
      });
    }

    // 2. Flatten active version overlays into base assets/
    for (const ovDir of activeVersionOverlays) {
      const prefix = ovDir + '/';
      for (const e of entries) {
        if (e.isDirectory) continue;
        const rawRel = rootPrefix && e.entryName.startsWith(rootPrefix)
          ? e.entryName.slice(rootPrefix.length)
          : e.entryName;

        if (!rawRel.startsWith(prefix)) continue;
        if (isJunkOrBloat(rawRel, stripRpo, cleanOptimization)) {
          prunedCount++;
          continue;
        }
        const canonical = normalizePackAssetPath(rawRel, ovDir);
        const lower = canonical.toLowerCase();
        filesMap.set(lower, {
          canonical,
          getBuffer: () => e.getData(),
          sizeHint: e.header.size || 0
        });
      }
    }

    return {
      filesMap,
      mcmeta,
      preservedPolytoneEntries,
      prunedCount,
      allOverlayDirs
    };
  }

  // Unpacked Directory Pack support
  if (stats.isDirectory()) {
    const diskMap = new Map();
    const entryPaths = [];

    function walk(dir) {
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) {
          walk(full);
        } else {
          const rel = path.relative(packPath, full).replace(/\\/g, '/');
          diskMap.set(rel, { full, size: fs.statSync(full).size });
          entryPaths.push(rel);
        }
      }
    }
    walk(packPath);

    const {
      rootPrefix,
      mcmeta,
      activeVersionOverlays,
      inactiveOverlays,
      preservedOverlayDirs,
      preservedPolytoneEntries
    } = resolvePackOverlaysFromEntries(
      entryPaths,
      (name) => {
        const info = diskMap.get(name);
        return info ? fs.readFileSync(info.full) : null;
      },
      targetFormat,
      preservePolytoneOverlays
    );

    for (const rel of entryPaths) {
      const rawRel = rootPrefix && rel.startsWith(rootPrefix) ? rel.slice(rootPrefix.length) : rel;
      if (isJunkOrBloat(rawRel, stripRpo, cleanOptimization)) {
        prunedCount++;
        continue;
      }
      if (matchesPrefixDir(rawRel, inactiveOverlays)) {
        prunedCount++;
        continue;
      }
      if (matchesPrefixDir(rawRel, activeVersionOverlays)) {
        continue;
      }
      const info = diskMap.get(rel);
      const canonical = normalizePackAssetPath(rawRel);
      filesMap.set(canonical.toLowerCase(), {
        canonical,
        getBuffer: () => fs.readFileSync(info.full),
        sizeHint: info.size
      });
    }

    for (const ovDir of activeVersionOverlays) {
      const prefix = ovDir + '/';
      for (const rel of entryPaths) {
        const rawRel = rootPrefix && rel.startsWith(rootPrefix) ? rel.slice(rootPrefix.length) : rel;
        if (!rawRel.startsWith(prefix)) continue;
        if (isJunkOrBloat(rawRel, stripRpo, cleanOptimization)) {
          prunedCount++;
          continue;
        }
        const info = diskMap.get(rel);
        const canonical = normalizePackAssetPath(rawRel, ovDir);
        filesMap.set(canonical.toLowerCase(), {
          canonical,
          getBuffer: () => fs.readFileSync(info.full),
          sizeHint: info.size
        });
      }
    }

    return {
      filesMap,
      mcmeta,
      preservedPolytoneEntries,
      prunedCount
    };
  }

  return { filesMap, mcmeta: null, preservedPolytoneEntries: [], prunedCount: 0 };
}

/**
 * Analyzes enabled packs before baking to pinpoint exact sources of bloat and load slowdown.
 */
function analyzePacksBloat({ packPathsInOrder = [], installedModIds = [], targetFormat = 97.1 }) {
  const seenPaths = new Set();
  const namespaceStats = new Map(); // ns -> { files, bytes, isProtected, isInstalledMod, isReferencedByPack }
  const nsRefFiles = new Map(); // ns -> Array<() => Buffer>
  const installedSet = new Set(installedModIds.map(id => id.toLowerCase()));

  let totalUniqueFiles = 0;
  let totalRawBytes = 0;
  let pbrCount = 0;
  let pbrBytes = 0;
  let highRes128Count = 0;
  let highRes128Bytes = 0;
  let highRes256Count = 0;
  let highRes256Bytes = 0;
  let langFilesCount = 0;
  let langBytes = 0;
  let jsonFilesCount = 0;
  let jsonBytes = 0;
  let junkAndInactiveCount = 0;
  let audioCount = 0;
  let audioBytes = 0;
  let polytoneOverlayCount = 0;

  for (const packPath of packPathsInOrder) {
    if (!packPath || !fs.existsSync(packPath)) continue;

    // Track junk & inactive overlay savings cleanly
    const { filesMap, preservedPolytoneEntries, prunedCount } = readPackEntries(packPath, {
      targetFormat,
      preservePolytoneOverlays: true,
      stripRpo: true,
      cleanOptimization: true
    });
    junkAndInactiveCount += prunedCount;
    polytoneOverlayCount += preservedPolytoneEntries.length;

    // Identify PBR pairs accurately: *_n.png / *_s.png paired with *.png in the same pack
    const pngKeys = new Set();
    for (const lower of filesMap.keys()) {
      if (lower.endsWith('.png')) pngKeys.add(lower);
    }

    for (const [lower, item] of filesMap) {
      if (lower === 'pack.mcmeta' || lower === 'pack.png') continue;
      if (seenPaths.has(lower)) continue;
      seenPaths.add(lower);

      const bytes = item.sizeHint || 0;
      totalUniqueFiles++;
      totalRawBytes += bytes;

      // Namespace extraction (assets/<ns>/...)
      const ext = path.posix.extname(lower);
      const assetsMatch = lower.match(/(?:^|\/)assets\/([^/]+)\//);
      if (assetsMatch) {
        const ns = assetsMatch[1];
        if (!namespaceStats.has(ns)) {
          namespaceStats.set(ns, {
            namespace: ns,
            files: 0,
            bytes: 0,
            isProtected: PROTECTED_NAMESPACES.has(ns),
            isInstalledMod: installedSet.has(ns),
            isReferencedByPack: false
          });
        }
        const nsObj = namespaceStats.get(ns);
        nsObj.files++;
        nsObj.bytes += bytes;

        if (JSON_MINIFY_EXTS.has(ext) || ext === '.properties' || ext === '.ini') {
          if (!nsRefFiles.has(ns)) nsRefFiles.set(ns, []);
          nsRefFiles.get(ns).push(item.getBuffer);
        }
      }

      // Language files
      if (lower.includes('/lang/') && lower.endsWith('.json')) {
        langFilesCount++;
        langBytes += bytes;
      }

      // JSON / JEM / JPM / MCMETA
      if (JSON_MINIFY_EXTS.has(ext)) {
        jsonFilesCount++;
        jsonBytes += bytes;
      }

      // Audio
      if (ext === '.ogg') {
        audioCount++;
        audioBytes += bytes;
      }

      // PBR Normal / Specular maps check
      if (lower.includes('/textures/') && (lower.endsWith('_n.png') || lower.endsWith('_s.png') || lower.endsWith('_n.png.mcmeta') || lower.endsWith('_s.png.mcmeta'))) {
        const basePng = lower.replace(/_(n|s)\.png(\.mcmeta)?$/, '.png');
        if (pngKeys.has(basePng)) {
          pbrCount++;
          pbrBytes += bytes;
        }
      }

      // Texture resolution check via PNG IHDR header (fast check for safe downscaleable textures)
      if (ext === '.png' && isSafeToDownscalePath(item.canonical)) {
        try {
          const buf = item.getBuffer();
          const dims = getPngDimensions(buf);
          if (dims) {
            const hasMcmeta = filesMap.has(lower + '.mcmeta');
            const effectiveRes = hasMcmeta ? dims.width : Math.max(dims.width, dims.height);
            if (effectiveRes >= 256) {
              highRes256Count++;
              highRes256Bytes += buf.length;
            } else if (effectiveRes >= 128) {
              highRes128Count++;
              highRes128Bytes += buf.length;
            }
          }
        } catch (e) {}
      }
    }
  }

  // Transitive dependency scan: keep any pack-internal namespace referenced by protected/installed namespaces
  // (e.g. betterleaves, fluffy_carpets, flower_clusters, punchy, vocal_villagers)
  const reachable = new Set();
  const queue = [];
  for (const [ns, obj] of namespaceStats) {
    if (obj.isProtected || obj.isInstalledMod) {
      reachable.add(ns);
      queue.push(ns);
    }
  }
  const refRegex = /(?:^|["'=,\s])([a-z0-9_.-]+):[a-z0-9_./-]+/g;
  while (queue.length > 0) {
    const curNs = queue.shift();
    const getters = nsRefFiles.get(curNs);
    if (!getters) continue;
    for (const getBuf of getters) {
      try {
        const text = getBuf().toString('utf8');
        refRegex.lastIndex = 0;
        let m;
        while ((m = refRegex.exec(text)) !== null) {
          const refNs = m[1];
          if (namespaceStats.has(refNs) && !reachable.has(refNs)) {
            reachable.add(refNs);
            queue.push(refNs);
            const targetObj = namespaceStats.get(refNs);
            targetObj.isReferencedByPack = true;
            targetObj.isProtected = true;
          }
        }
      } catch (e) {}
    }
  }

  const namespaces = Array.from(namespaceStats.values())
    .sort((a, b) => b.bytes - a.bytes);

  return {
    totalUniqueFiles,
    totalRawMB: +(totalRawBytes / (1024 * 1024)).toFixed(2),
    pbrCount,
    pbrMB: +(pbrBytes / (1024 * 1024)).toFixed(2),
    highRes128Count,
    highRes128MB: +(highRes128Bytes / (1024 * 1024)).toFixed(2),
    highRes256Count,
    highRes256MB: +(highRes256Bytes / (1024 * 1024)).toFixed(2),
    langFilesCount,
    langMB: +(langBytes / (1024 * 1024)).toFixed(2),
    jsonFilesCount,
    jsonMB: +(jsonBytes / (1024 * 1024)).toFixed(2),
    audioCount,
    audioMB: +(audioBytes / (1024 * 1024)).toFixed(2),
    junkAndInactiveCount,
    polytoneOverlayCount,
    namespaces
  };
}

/**
 * Streams a map of canonical files to an optimized ZIP using fflate:
 * - Already compressed media (.png, .ogg, .jpg) use STORE (level 0) -> zero Java Inflater overhead.
 * - Text/JSON/Shaders use Deflate (level 6) -> compact archive size.
 */
function writeOptimizedZip(outputPath, filesToWrite) {
  return new Promise((resolve, reject) => {
    const outStream = fs.createWriteStream(outputPath);
    outStream.on('error', reject);

    const zip = new fflate.Zip((err, data, final) => {
      if (err) {
        outStream.destroy();
        reject(err);
        return;
      }
      if (data && data.length > 0) {
        outStream.write(data);
      }
      if (final) {
        outStream.end(resolve);
      }
    });

    for (const [canonicalPath, buf] of filesToWrite) {
      const ext = path.posix.extname(canonicalPath.toLowerCase());
      const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);

      if (ALREADY_COMPRESSED_EXTS.has(ext)) {
        const entry = new fflate.ZipPassThrough(canonicalPath);
        zip.add(entry);
        entry.push(u8, true);
      } else {
        const entry = new fflate.ZipDeflate(canonicalPath, { level: 6 });
        zip.add(entry);
        entry.push(u8, true);
      }
    }

    zip.end();
  });
}

/**
 * Writes an unpacked directory resource pack for maximum parallel Minecraft loading speed.
 */
function writeUnpackedFolderPack(outputDir, filesToWrite) {
  if (fs.existsSync(outputDir)) {
    fs.rmSync(outputDir, { recursive: true, force: true });
  }
  fs.mkdirSync(outputDir, { recursive: true });

  let totalBytes = 0;
  for (const [canonicalPath, buf] of filesToWrite) {
    const targetFile = path.join(outputDir, canonicalPath);
    const parent = path.dirname(targetFile);
    if (!fs.existsSync(parent)) {
      fs.mkdirSync(parent, { recursive: true });
    }
    fs.writeFileSync(targetFile, buf);
    totalBytes += buf.length;
  }
  return totalBytes;
}

module.exports = {
  PROTECTED_NAMESPACES,
  ALREADY_COMPRESSED_EXTS,
  JSON_MINIFY_EXTS,
  isJunkOrBloat,
  normalizePackAssetPath,
  parseOverlayRange,
  safeParseJsonText,
  minifyJsonBuffer,
  getPngDimensions,
  stripPngMetadata,
  downscalePngIfNeeded,
  readPackEntries,
  analyzePacksBloat,
  writeOptimizedZip,
  writeUnpackedFolderPack
};

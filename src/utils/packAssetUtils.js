/**
 * Shared resource pack asset filtering, classification, and shadow detection helpers.
 */

export function isJunkOrNonPreviewable(filePath) {
  const l = String(filePath || '').toLowerCase();
  if (l.includes('__macosx') || l.includes('.ds_store') || l.includes('/._') || l.startsWith('._')) return true;
  if (l.endsWith('.lang') || l.endsWith('.txt') || l.endsWith('.md') || l.includes('readme')) return true;
  if (l.endsWith('.fsh') || l.endsWith('.vsh') || l.endsWith('.glsl') || l.endsWith('.properties') || l.endsWith('.rpo')) return true;
  if (l.endsWith('.mcmeta') || l.endsWith('.bbmodel') || l.endsWith('.schematic') || l.endsWith('.nbt') || l.endsWith('.dat')) return true;
  if (l.endsWith('.jem') || l.endsWith('.jpm') || l.endsWith('.json') || l.endsWith('.ini')) return true;
  return false;
}

export function classifyAssetCategory(lowerPath) {
  if (lowerPath.includes('/textures/block/') || lowerPath.includes('/models/block/')) return 'block';
  if (lowerPath.includes('/textures/item/') || lowerPath.includes('/models/item/')) return 'item';
  if (lowerPath.includes('/textures/entity/') || lowerPath.includes('/optifine/cem/') || lowerPath.includes('/entity_model_features/')) return 'entity';
  if (lowerPath.includes('/textures/gui/') || lowerPath.includes('/hud/') || lowerPath.includes('/font/')) return 'gui';
  if (lowerPath.includes('/sounds/') || lowerPath.endsWith('.ogg')) return 'sound';
  return 'other';
}

export const CATEGORY_LABELS = {
  all: 'Tất cả',
  block: 'Khối',
  item: 'Vật phẩm',
  entity: 'Thực thể',
  gui: 'Giao diện',
  sound: 'Âm thanh',
  other: 'Khác'
};

/**
 * Computes per-pack win/shadow counts across enabled packs so packs that are
 * 100% shadowed by higher-priority packs are flagged clearly.
 */
export function computePackShadowStats(packs) {
  const claimed = new Set();
  const stats = new Map(); // packId -> { activeFiles, winningFiles, isFullyShadowed }

  for (const pack of packs) {
    if (!pack.enabled) continue;
    let activeFiles = 0;
    let winningFiles = 0;
    const seenInPack = new Set();

    for (const rawPath of pack.files || []) {
      const norm = rawPath.replace(/\\/g, '/').toLowerCase();
      if (seenInPack.has(norm)) continue;
      seenInPack.add(norm);
      if (norm === 'pack.mcmeta' || norm === 'pack.png') continue;
      if (isJunkOrNonPreviewable(norm)) continue;

      activeFiles++;
      if (!claimed.has(norm)) {
        claimed.add(norm);
        winningFiles++;
      }
    }

    stats.set(pack.id, {
      activeFiles,
      winningFiles,
      isFullyShadowed: activeFiles > 0 && winningFiles === 0
    });
  }

  return stats;
}

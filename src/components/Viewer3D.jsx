import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { 
  Rotate3d, 
  RefreshCcw, 
  Layers, 
  Eye,
  Sliders,
  Sparkles,
  Maximize2,
  Image as ImageIcon,
  Box,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { 
  createVoxelItemMesh, 
  createTorchMesh, 
  createEndermanMesh,
  createHorseMesh,
  createCreeperMesh,
  createHumanoidMesh,
  createLeggingsMesh,
  createArmorStandWithArmor,
  createElytraMesh,
  createVillagerIllagerMesh,
  createGhastMesh,
  createCowMesh,
  createPigMesh,
  createSheepMesh,
  createSpiderMesh,
  createWolfMesh,
  createIronGolemMesh,
  createSlimeMesh,
  createChickenMesh,
  createChestMesh,
  createAmethystMesh,
  createCrossPlantMesh,
  createFlat2DCardMesh,
  createSquidMesh,
  createGuardianMesh,
  createFishMesh,
  createLlamaChestMesh,
  parseMinecraftBlockModel,
  parseJEMModel
} from '../utils/minecraftModels';
import { 
  identifyMobFromPath, 
  hasVanillaMobModel, 
  buildVanillaMobMesh, 
  getVanillaMobMeta 
} from '../utils/vanillaMobRenderer';

// Helper: Resolve smart candidate CEM model names for texture variants & layers (e.g. horse_armor, creeper3/4, etc.)
function getCandidateCEMModelNames(fileBase, mobId, imgWidth, imgHeight) {
  const names = [];

  // Direct fileBase (e.g. spider, horse, creeper_mud)
  if (fileBase) names.push(fileBase);

  // Horse layers & armor
  if (fileBase.includes('horse_armor') || (mobId === 'horse' && fileBase.includes('armor'))) {
    names.push('horse_armor');
  }
  if (fileBase.includes('skeleton_horse_armor')) names.push('skeleton_horse_armor');
  if (fileBase.includes('zombie_horse_armor')) names.push('zombie_horse_armor');
  if (fileBase.includes('horse_saddle') || (mobId === 'horse' && fileBase.includes('saddle'))) {
    names.push('horse_saddle');
  }

  // Creeper layers & variants
  if (fileBase.includes('creeper_armor') || fileBase.includes('creeper_charge')) {
    names.push('creeper_charge', 'creeper_charge2', 'creeper_charge3', 'creeper_charge4');
  }
  if (mobId === 'creeper') {
    if (imgHeight >= 64) {
      names.push('creeper3', 'creeper4', 'creeper2', 'creeper');
    } else {
      names.push('creeper', 'creeper2');
    }
  }

  // Other entity layers
  if (fileBase.includes('drowned_outer')) names.push('drowned_outer');
  if (fileBase.includes('bogged_outer')) names.push('bogged_outer');
  if (fileBase.includes('cat_collar')) names.push('cat_collar');
  if (fileBase.includes('wolf_armor')) names.push('wolf_armor');
  if (fileBase.includes('wolf_collar')) names.push('wolf_collar');
  if (fileBase.includes('llama_decor') || fileBase.includes('llama_chest')) names.push('llama_decor');

  // Base mobId
  if (mobId && !names.includes(mobId)) names.push(mobId);

  return [...new Set(names)];
}

export default function Viewer3D({ 
  activeAsset, 
  packs,
  onFetchAsset 
}) {
  const mountRef = useRef(null);
  const [viewMode, setViewMode] = useState('3d');
  const [modelSource, setModelSource] = useState('vanilla'); // Default to 100% stable Vanilla 90 Mob Base, toggleable to 'pack'
  const [detectedMob, setDetectedMob] = useState(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [hasEnchantGlint, setHasEnchantGlint] = useState(false);
  const [textureStatus, setTextureStatus] = useState('Sẵn sàng');
  const [sourcePackName, setSourcePackName] = useState('Chưa chọn asset');

  const autoRotateRef = useRef(autoRotate);
  const viewModeRef = useRef(viewMode);
  const hasAssetRef = useRef(Boolean(activeAsset));
  const glintActiveRef = useRef(false);
  const requestRenderRef = useRef(() => {});
  const gridRef = useRef(null);
  
  // Compute if current asset is an enchantable weapon, tool, armor, or magic item
  const isEnchantable = React.useMemo(() => {
    if (!activeAsset || !activeAsset.path) return false;
    const l = activeAsset.path.toLowerCase();

    // If file explicitly is enchanted glint or enchanted book/item
    if (l.includes('enchant') || l.includes('glint')) return true;

    // Only items, equipment, and armor pieces can receive enchantment
    const isItemOrArmor = l.includes('/textures/item/') || l.includes('/models/item/') || l.includes('equipment') || l.includes('armor') || l.includes('legging');
    if (!isItemOrArmor) return false;

    // Weapons & Tools
    const tools = [
      'sword', 'pickaxe', 'axe', 'shovel', 'hoe',
      'bow', 'crossbow', 'trident', 'mace',
      'fishing_rod', 'shears', 'flint_and_steel', 'brush',
      'on_a_stick'
    ];

    // Armor & Defense (including model layers)
    const armor = [
      'helmet', 'chestplate', 'leggings', 'legging', 'boots',
      'elytra', 'shield', 'wolf_armor', 'turtle_shell',
      'layer_1', 'layer_2'
    ];

    return tools.some(t => l.includes(t)) || armor.some(a => l.includes(a));
  }, [activeAsset]);

  // Reset glint when switching to non-enchantable asset
  useEffect(() => {
    if (!isEnchantable) {
      setHasEnchantGlint(false);
    }
  }, [isEnchantable, activeAsset]);
  
  // 2d Viewer zoom & pan state
  const [zoomLevel, setZoomLevel] = useState(1);
  const [pan2d, setPan2d] = useState({ x: 0, y: 0 });
  const panDragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    setZoomLevel(1);
    setPan2d({ x: 0, y: 0 });
  }, [activeAsset]);

  const [rawImageData, setRawImageData] = useState(null);
  const [rawImageDim, setRawImageDim] = useState({ w: 0, h: 0 });
  const [animFrames, setAnimFrames] = useState(1);
  const [currentFrame, setCurrentFrame] = useState(0);

  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const meshGroupRef = useRef(null);
  const reqIdRef = useRef(null);
  const isDraggingRef = useRef(false);
  const prevMouseRef = useRef({ x: 0, y: 0 });
  const animIntervalRef = useRef(null);

  // Keep live state refs in sync and kick off rendering on demand
  useEffect(() => {
    autoRotateRef.current = autoRotate;
    viewModeRef.current = viewMode;
    hasAssetRef.current = Boolean(activeAsset);
    glintActiveRef.current = Boolean(hasEnchantGlint && isEnchantable);
    requestRenderRef.current();
  }, [autoRotate, viewMode, activeAsset, hasEnchantGlint, isEnchantable]);

  // Initialize Three.js scene ONCE (never torn down on asset/glint toggles)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 400;
    const height = container.clientHeight || 400;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#14161b');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(2.4, 2.0, 3.2);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.4);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xfffaed, 1.8);
    sunLight.position.set(5, 8, 6);
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x8faadb, 0.7);
    fillLight.position.set(-5, -2, -5);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(6, 12, 0x2a2d36, 0x1d2027);
    grid.position.y = -0.9;
    scene.add(grid);
    gridRef.current = grid;

    const group = new THREE.Group();
    scene.add(group);
    meshGroupRef.current = group;

    const clock = new THREE.Clock();
    let rafActive = false;

    const needsContinuousLoop = () =>
      !document.hidden &&
      viewModeRef.current === '3d' &&
      hasAssetRef.current &&
      (autoRotateRef.current || isDraggingRef.current || glintActiveRef.current);

    const renderFrame = () => {
      const elapsedTime = clock.getElapsedTime();

      if (meshGroupRef.current) {
        if (autoRotateRef.current && !isDraggingRef.current) {
          meshGroupRef.current.rotation.y += 0.01;
        }
        if (meshGroupRef.current.userData.isItem && autoRotateRef.current) {
          meshGroupRef.current.position.y = Math.sin(elapsedTime * 2.5) * 0.06;
        } else if (!meshGroupRef.current.userData.isItem) {
          meshGroupRef.current.position.y = 0;
        }

        if (glintActiveRef.current) {
          const glint = (Math.sin(elapsedTime * 4.0) * 0.5 + 0.5) * 0.7 + 0.3;
          meshGroupRef.current.traverse((child) => {
            if (child.isMesh && child.material && child.material.emissive && !child.userData.noGlint) {
              child.material.emissive.setRGB(0.55 * glint, 0.12 * glint, 0.85 * glint);
              child.material.emissiveIntensity = 1.6;
            }
          });
        } else {
          meshGroupRef.current.traverse((child) => {
            if (child.isMesh && child.material && child.material.emissive && !child.userData.isTorchFlame) {
              if (child.material.emissiveIntensity !== 0) {
                child.material.emissive.setRGB(0, 0, 0);
                child.material.emissiveIntensity = 0;
              }
            }
          });
        }
      }

      renderer.render(scene, camera);
    };

    const loop = () => {
      if (!needsContinuousLoop()) {
        rafActive = false;
        return;
      }
      renderFrame();
      reqIdRef.current = requestAnimationFrame(loop);
    };

    const scheduleRender = () => {
      if (document.hidden || viewModeRef.current !== '3d') return;
      renderFrame();
      if (needsContinuousLoop() && !rafActive) {
        rafActive = true;
        reqIdRef.current = requestAnimationFrame(loop);
      }
    };

    requestRenderRef.current = scheduleRender;
    scheduleRender();

    const onVisibilityChange = () => {
      if (!document.hidden) scheduleRender();
    };

    const onMouseDown = (e) => {
      isDraggingRef.current = true;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
      scheduleRender();
    };

    const onMouseMove = (e) => {
      if (!isDraggingRef.current || !meshGroupRef.current) return;
      const deltaX = e.clientX - prevMouseRef.current.x;
      const deltaY = e.clientY - prevMouseRef.current.y;
      meshGroupRef.current.rotation.y += deltaX * 0.01;
      meshGroupRef.current.rotation.x += deltaY * 0.01;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
      if (!rafActive) renderFrame();
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
      scheduleRender();
    };

    const onWheel = (e) => {
      camera.position.multiplyScalar(1 + e.deltaY * 0.001);
      camera.position.clampLength(1.0, 9.0);
      if (!rafActive) renderFrame();
    };

    const dom = renderer.domElement;
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    dom.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

    const handleResize = () => {
      if (!container || !rendererRef.current) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
      renderFrame();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      rafActive = false;
      cancelAnimationFrame(reqIdRef.current);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      dom.removeEventListener('mousedown', onMouseDown);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, []);

  // Update Model Geometry & Textures
  useEffect(() => {
    const group = meshGroupRef.current;
    if (!group) return;

    if (animIntervalRef.current) clearInterval(animIntervalRef.current);

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    }

    if (!activeAsset) {
      setSourcePackName('Chưa chọn tài nguyên');
      setTextureStatus('Sẵn sàng xem trước');
      setRawImageData(null);
      group.userData.isItem = false;
      requestRenderRef.current();
      return;
    }

    const pathLower = activeAsset.path.toLowerCase();
    const packLower = (activeAsset.packName || '').toLowerCase();

    // Auto-detect enchantment effect only if this item can be enchanted
    const isEnchantPack = packLower.includes('enchant') || pathLower.includes('enchant') || pathLower.includes('glint');
    if (isEnchantPack && isEnchantable && !hasEnchantGlint) {
      setHasEnchantGlint(true);
    }

    // ACCURATE DETECTION OF ASSET TYPE
    let targetModel = 'auto';
    let detectedMobId = null;

    // 1. ALL GUI / INTERFACE / HUD / CONTAINER SCREENS / SPRITES / PARTICLES -> CARD 2D!
    if (
      pathLower.includes('/textures/gui/') || 
      pathLower.includes('/gui/') || 
      pathLower.includes('optigui') || 
      pathLower.includes('/container/') || 
      pathLower.includes('/sprites/') || 
      pathLower.includes('/widgets/') || 
      pathLower.includes('/hud/') || 
      pathLower.includes('icons.png') || 
      pathLower.includes('widgets.png') || 
      pathLower.includes('heart') || 
      pathLower.includes('/font/') || 
      pathLower.includes('colormap') ||
      pathLower.includes('particle')
    ) {
      targetModel = 'card2d';
    } 
    // 2. ALL ITEMS (Voxel Extrusion) - CRITICAL: Must be checked BEFORE mobs so eggs & buckets are 3D items, not mobs!
    else if (
      pathLower.includes('/textures/item/') || 
      pathLower.includes('/models/item/') ||
      pathLower.includes('spawn_egg') ||
      pathLower.includes('_bucket')
    ) {
      targetModel = 'item';
    }
    // 3. ACTUAL 3D CHEST ENTITY (e.g. textures/entity/chest/normal.png, ender.png, trapped.png)
    else if (pathLower.includes('/textures/entity/chest/') || pathLower.includes('/entity/chest/')) {
      targetModel = 'chest';
    }
    // 4. LLAMA SIDE CHESTS
    else if (pathLower.includes('llama_chest') || pathLower.includes('llama_chests')) {
      targetModel = 'llama_chest';
    }
    // 5. LEGGINGS & ARMOR PIECES
    else if (pathLower.includes('humanoid_leggings') || pathLower.includes('legging') || pathLower.includes('_layer_2')) {
      targetModel = 'leggings';
    } else if (pathLower.includes('elytra')) {
      targetModel = 'elytra';
    } else if (pathLower.includes('models/armor') || pathLower.includes('_layer_1') || pathLower.includes('equipment/humanoid/') || pathLower.includes('armor_stand')) {
      targetModel = 'armor_stand';
    }
    // 6. TORCH & AMETHYST & PLANTS
    else if (pathLower.includes('torch') && !pathLower.includes('torchflower')) {
      targetModel = 'torch';
    } else if (pathLower.includes('amethyst_bud') || pathLower.includes('amethyst_cluster') || (pathLower.includes('amethyst') && !pathLower.includes('amethyst_block'))) {
      targetModel = 'amethyst';
    } else if (pathLower.includes('flower') || pathLower.includes('sapling') || pathLower.includes('grass') || pathLower.includes('mushroom') || pathLower.includes('lily_pad') || pathLower.includes('sugar_cane') || pathLower.includes('bamboo')) {
      targetModel = 'plant';
    } 
    // 7. BLOCK (1x1x1 Cube)
    else if (pathLower.includes('/textures/block/')) {
      targetModel = 'block';
    } 
    // 8. MOBS & ENTITIES (Custom Pack CEM / JSON Model priority, Vanilla Base fallback)
    else {
      const mobCandidate = identifyMobFromPath(pathLower);
      if (mobCandidate) {
        targetModel = 'mob';
        detectedMobId = mobCandidate;
        setDetectedMob(mobCandidate);
      } else {
        targetModel = 'card2d';
        setDetectedMob(null);
      }
    }

    const loadTexture = async () => {
      setTextureStatus('Đang đọc asset...');
      const res = await onFetchAsset(activeAsset.packId, activeAsset.path);

      if (!res || !res.data) {
        setTextureStatus('Không thể đọc file hoặc file không hợp lệ');
        return;
      }

      setSourcePackName(activeAsset.packName);

      // Handle JEM (OptiFine CEM / Fresh Animations) model directly if clicked
      if (res.rawText && (pathLower.endsWith('.jem') || pathLower.includes('/cem/'))) {
        try {
          const jemJson = JSON.parse(res.rawText);
          const jemFileName = pathLower.substring(pathLower.lastIndexOf('/') + 1).replace(/\.jem$/, '');
          const mobCandidate = identifyMobFromPath(`textures/entity/${jemFileName}/${jemFileName}.png`) || jemFileName;

          let jemTexture = null;
          let jemTexW = 64;
          let jemTexH = 64;

          const textureCandidates = [
            `assets/minecraft/textures/entity/${jemFileName}/${jemFileName}.png`,
            `assets/minecraft/textures/entity/${jemFileName}.png`,
            `assets/minecraft/textures/entity/${mobCandidate}/${mobCandidate}.png`,
            `assets/minecraft/textures/entity/${mobCandidate}.png`
          ];

          let foundTexPack = null;
          let foundTexPath = null;
          const searchPacks = [
            (packs || []).find(p => p.id === activeAsset.packId),
            ...(packs || []).filter(p => p.enabled && p.id !== activeAsset.packId)
          ].filter(Boolean);

          for (const sp of searchPacks) {
            if (!Array.isArray(sp.files)) continue;
            for (const tc of textureCandidates) {
              const tm = sp.files.find(f => f.toLowerCase().replace(/\\/g, '/') === tc);
              if (tm) {
                foundTexPack = sp;
                foundTexPath = tm;
                break;
              }
            }
            if (foundTexPath) break;
          }

          if (foundTexPath && foundTexPack) {
            const texRes = await onFetchAsset(foundTexPack.id, foundTexPath);
            if (texRes && texRes.data) {
              const jemImg = new Image();
              jemImg.src = texRes.data;
              await new Promise(r => { jemImg.onload = r; jemImg.onerror = r; });
              jemTexW = jemImg.naturalWidth || 64;
              jemTexH = jemImg.naturalHeight || 64;
              jemTexture = new THREE.Texture(jemImg);
              jemTexture.magFilter = THREE.NearestFilter;
              jemTexture.minFilter = THREE.NearestFilter;
              jemTexture.needsUpdate = true;
            }
          }

          const parsedJem = parseJEMModel(jemJson, jemTexture, jemTexW, jemTexH, mobCandidate);
          if (parsedJem) {
            group.add(parsedJem);
            setTextureStatus(`Mô hình Thực Thể CEM 3D (${jemFileName}) ${foundTexPack ? `[${foundTexPack.name}]` : ''}`);
            group.userData.isItem = false;
            return;
          }
        } catch (e) {
          console.error('Error parsing JEM:', e);
        }
      }

      // JSON Blockbench block model
      if (res.rawText && (pathLower.endsWith('.json') || pathLower.includes('/models/'))) {
        try {
          const modelJson = JSON.parse(res.rawText);
          const parsedMesh = parseMinecraftBlockModel(modelJson, null);
          if (parsedMesh) {
            group.add(parsedMesh);
            setTextureStatus(`Mô hình Blockbench 3D (${modelJson.elements?.length || 0} chi tiết)`);
            group.userData.isItem = false;
            return;
          }
        } catch (e) {}
      }

      // Image loading
      const img = new Image();
      img.src = res.data;
      await new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = () => resolve();
      });

      const imgWidth = img.naturalWidth || 16;
      const imgHeight = img.naturalHeight || 16;

      setRawImageData(res.data);
      setRawImageDim({ w: imgWidth, h: imgHeight });

      const isStrip = imgHeight > imgWidth && (imgHeight % imgWidth === 0);
      const frameCount = isStrip ? (imgHeight / imgWidth) : 1;
      setAnimFrames(frameCount);

      const getFrameCanvas = (frameIndex) => {
        const c = document.createElement('canvas');
        c.width = imgWidth;
        c.height = imgWidth;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, frameIndex * imgWidth, imgWidth, imgWidth, 0, 0, imgWidth, imgWidth);
        return c;
      };

      const baseCanvas = getFrameCanvas(0);
      const baseTex = new THREE.CanvasTexture(baseCanvas);
      baseTex.magFilter = THREE.NearestFilter;
      baseTex.minFilter = THREE.NearestFilter;
      baseTex.needsUpdate = true;

      const fullTex = new THREE.Texture(img);
      fullTex.magFilter = THREE.NearestFilter;
      fullTex.minFilter = THREE.NearestFilter;
      fullTex.needsUpdate = true;

      // Handle animated textures in 3D
      if (frameCount > 1) {
        let f = 0;
        animIntervalRef.current = setInterval(() => {
          f = (f + 1) % frameCount;
          setCurrentFrame(f);
          const fCanvas = getFrameCanvas(f);
          baseTex.image = fCanvas;
          baseTex.needsUpdate = true;
        }, 100);
      }

      group.userData.isItem = (targetModel === 'item');

      // BUILD ACCURATE 3D MODEL
      // 1. MOB ENTITIES (Option to choose Pack Custom CEM / Blockbench Model vs Vanilla 90 Mob Base)
      if ((targetModel === 'mob' || targetModel === 'vanilla_mob') && detectedMobId) {
        let customModelMesh = null;
        let customPackInfo = null;

        const norm = pathLower.replace(/\\/g, '/');
        const fileBase = norm.substring(norm.lastIndexOf('/') + 1).replace(/\.png$/, '');

        // Only search custom pack models if user didn't explicitly choose 'vanilla'
        if (modelSource === 'pack') {
          const candidateNames = getCandidateCEMModelNames(fileBase, detectedMobId, imgWidth, imgHeight);
          const candidateModelPaths = [];

          for (const name of candidateNames) {
            candidateModelPaths.push(`assets/minecraft/optifine/cem/${name}.jem`);
            candidateModelPaths.push(`optifine/cem/${name}.jem`);
            candidateModelPaths.push(`assets/minecraft/models/entity/${name}.json`);
            candidateModelPaths.push(`assets/minecraft/models/${name}.json`);
          }

          // Priority 1: Check active pack first
          const activePack = (packs || []).find(p => p.id === activeAsset.packId);
          let foundCustom = null;

          if (activePack && Array.isArray(activePack.files)) {
            for (const cand of candidateModelPaths) {
              const match = activePack.files.find(f => f.toLowerCase().replace(/\\/g, '/') === cand);
              if (match) {
                foundCustom = { pack: activePack, modelPath: match };
                break;
              }
            }
          }

          // Priority 2: Check other enabled packs in priority order
          if (!foundCustom && Array.isArray(packs)) {
            const otherEnabledPacks = packs.filter(p => p.enabled && p.id !== activeAsset.packId);
            for (const p of otherEnabledPacks) {
              if (!Array.isArray(p.files)) continue;
              for (const cand of candidateModelPaths) {
                const match = p.files.find(f => f.toLowerCase().replace(/\\/g, '/') === cand);
                if (match) {
                  foundCustom = { pack: p, modelPath: match };
                  break;
                }
              }
              if (foundCustom) break;
            }
          }

          // If custom model found in resource pack, load and parse it with vanilla bone pivots
          if (foundCustom) {
            try {
              const modelRes = await onFetchAsset(foundCustom.pack.id, foundCustom.modelPath);
              if (modelRes && modelRes.rawText) {
                if (foundCustom.modelPath.endsWith('.jem')) {
                  const jemJson = JSON.parse(modelRes.rawText);
                  customModelMesh = parseJEMModel(jemJson, fullTex, imgWidth, imgHeight, detectedMobId);
                  customPackInfo = `Mô hình Pack 3D [CEM / Fresh Animations] (${foundCustom.pack.name})`;
                } else if (foundCustom.modelPath.endsWith('.json')) {
                  const jsonModel = JSON.parse(modelRes.rawText);
                  customModelMesh = parseMinecraftBlockModel(jsonModel, fullTex);
                  customPackInfo = `Mô hình Pack 3D [Blockbench JSON] (${foundCustom.pack.name})`;
                }
              }
            } catch (e) {
              console.error('Error loading custom pack model:', e);
            }
          }
        }

        if (customModelMesh) {
          group.add(customModelMesh);
          setTextureStatus(customPackInfo);
        } else if (hasVanillaMobModel(detectedMobId)) {
          // Priority 3 / Explicit Vanilla mode: Official 90 Minecraft Vanilla Mob Models (Base Fallback)
          const mobMesh = buildVanillaMobMesh(detectedMobId, fullTex);
          if (mobMesh) {
            group.add(mobMesh);
            const meta = getVanillaMobMeta(detectedMobId);
            setTextureStatus(`Mô hình Gốc Vanilla 3D (${meta?.name || detectedMobId}) [Tài nguyên Mặc định]`);
          } else {
            const card = createFlat2DCardMesh(fullTex, imgWidth, imgHeight);
            group.add(card);
            setTextureStatus(`Texture 2D (${imgWidth}x${imgHeight})`);
          }
        } else {
          const card = createFlat2DCardMesh(fullTex, imgWidth, imgHeight);
          group.add(card);
          setTextureStatus(`Texture 2D (${imgWidth}x${imgHeight})`);
        }
      } 
      // 2. SPECIAL BLOCKS & ENTITIES
      else if (targetModel === 'torch') {
        const torch = createTorchMesh(baseTex, pathLower);
        group.add(torch);
        setTextureStatus(`Cây Đuốc 3D Chuẩn Blockbench (${imgWidth}x${imgWidth})`);
      } else if (targetModel === 'chest') {
        const chest = createChestMesh(fullTex, imgWidth, imgHeight);
        group.add(chest);
        setTextureStatus(`Mô hình Rương 3D (${imgWidth}x${imgHeight})`);
      } else if (targetModel === 'llama_chest') {
        const llamaChest = createLlamaChestMesh(fullTex, imgWidth, imgHeight);
        group.add(llamaChest);
        setTextureStatus(`Mô hình Rương Đeo Llama 3D (${imgWidth}x${imgHeight})`);
      } else if (targetModel === 'leggings') {
        const isLeather = pathLower.includes('leather') && !pathLower.includes('overlay') && !pathLower.includes('horse');
        const leggings = createLeggingsMesh(fullTex, imgWidth, imgHeight, isLeather);
        group.add(leggings);
        setTextureStatus(`Mô hình Xà Cạp / Giáp Quần 3D (Leggings) ${isLeather ? '(Da Nhuộm #A06540)' : ''} (${imgWidth}x${imgHeight})`);
      } else if (targetModel === 'armor_stand') {
        const isLeather = pathLower.includes('leather') && !pathLower.includes('overlay') && !pathLower.includes('horse');
        const armorStand = createArmorStandWithArmor(fullTex, imgWidth, imgHeight, isLeather);
        group.add(armorStand);
        setTextureStatus(`Mô hình Giá Đỡ Mặc Giáp 3D ${isLeather ? '(Da Nhuộm #A06540)' : ''} (${imgWidth}x${imgHeight})`);
      } else if (targetModel === 'elytra') {
        const elytra = createElytraMesh(fullTex, imgWidth, imgHeight);
        group.add(elytra);
        setTextureStatus(`Mô hình Cánh Elytra 3D (${imgWidth}x${imgHeight})`);
      } else if (targetModel === 'amethyst') {
        const amethyst = createAmethystMesh(baseTex, pathLower.includes('cluster'));
        group.add(amethyst);
        setTextureStatus(`Tinh Thể Thạch Anh 3D (Amethyst)`);
      } else if (targetModel === 'plant') {
        const plant = createCrossPlantMesh(baseTex);
        group.add(plant);
        setTextureStatus(`Mô hình Cây Cỏ / Hoa 3D (${imgWidth}x${imgWidth})`);
      } else if (targetModel === 'item') {
        const offCtx = baseCanvas.getContext('2d');
        const imgData = offCtx.getImageData(0, 0, imgWidth, imgWidth);
        const itemVoxelMesh = createVoxelItemMesh(imgData, imgWidth, imgWidth, hasEnchantGlint && isEnchantable);
        group.add(itemVoxelMesh);
        setTextureStatus(`Vật Phẩm 3D (${imgWidth}x${imgWidth}${frameCount > 1 ? `, ${frameCount} frames` : ''})`);
      } else if (targetModel === 'card2d') {
        const card = createFlat2DCardMesh(fullTex, imgWidth, imgHeight);
        group.add(card);
        setTextureStatus(`Thẻ 2D Chuẩn (${imgWidth}x${imgHeight})`);
      } else {
        const geo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
        const mat = new THREE.MeshStandardMaterial({ map: baseTex, roughness: 0.6 });
        group.add(new THREE.Mesh(geo, mat));
        setTextureStatus(`Khối lập phương 3d (${imgWidth}x${imgWidth})`);
      }

      requestRenderRef.current();
    };

    loadTexture();

    return () => {
      if (animIntervalRef.current) clearInterval(animIntervalRef.current);
    };
  }, [activeAsset, hasEnchantGlint, isEnchantable, modelSource]);

  const resetCamera = () => {
    if (meshGroupRef.current) {
      meshGroupRef.current.rotation.set(0, 0, 0);
      requestRenderRef.current();
    }
  };

  return (
    <div className="relative flex flex-col h-full bg-[var(--bg-app)] select-none overflow-hidden transition-colors">
      {/* Top Bar Controls */}
      <div className="p-2 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)] z-10 flex-wrap gap-1.5">
        {/* Switch Mode: 3d vs 2d Texture */}
        <div className="flex items-center space-x-1 bg-[var(--bg-app)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
          <button
            onClick={() => setViewMode('3d')}
            className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
              viewMode === '3d'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>Mô hình 3d</span>
          </button>

          <button
            onClick={() => setViewMode('2d')}
            className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
              viewMode === '2d'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Xem ảnh 2d</span>
          </button>
        </div>

        {/* Switch Model Source (Only for mob entities): Pack cem vs Vanilla Base */}
        {viewMode === '3d' && detectedMob && (
          <div className="flex items-center space-x-1 bg-[var(--bg-app)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
            <button
              onClick={() => setModelSource('pack')}
              className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                modelSource === 'pack'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Dựng mô hình từ Resource Pack (Fresh Animations / OptiFine cem)"
            >
              <span>Pack 3d (cem)</span>
            </button>
            <button
              onClick={() => setModelSource('vanilla')}
              className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                modelSource === 'vanilla'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Dựng mô hình chuẩn game Minecraft"
            >
              <span>Vanilla base</span>
            </button>
          </div>
        )}

        {/* 3d controls */}
        {viewMode === '3d' ? (
          <div className="flex items-center space-x-1 flex-wrap">
            {isEnchantable && (
              <button
                onClick={() => setHasEnchantGlint(!hasEnchantGlint)}
                className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold border transition cursor-pointer ${
                  hasEnchantGlint
                    ? 'bg-purple-600/20 text-purple-300 border-purple-500/50'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-[var(--border-subtle)]'
                }`}
                title="Bật/Tắt hiệu ứng phù phép tím lấp lánh"
              >
                <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                <span>Phù phép</span>
              </button>
            )}

            <button
              onClick={() => setAutoRotate(!autoRotate)}
              className={`p-1 rounded text-xs transition cursor-pointer ${
                autoRotate ? 'text-emerald-400 bg-emerald-500/10' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title={autoRotate ? 'Dừng tự động xoay' : 'Bật tự động xoay'}
            >
              <Rotate3d className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={resetCamera}
              className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
              title="Khôi phục góc nhìn"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          /* 2d Zoom Controls */
          <div className="flex items-center space-x-1">
            <button
              onClick={() => setZoomLevel(prev => Math.max(0.25, +(prev / 1.25).toFixed(2)))}
              className="p-1 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-xs border border-[var(--border-subtle)] cursor-pointer"
              title="Thu nhỏ"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-mono text-[var(--text-secondary)] px-1 min-w-[38px] text-center">
              {Math.round(zoomLevel * 100)}%
            </span>
            <button
              onClick={() => setZoomLevel(prev => Math.min(8, +(prev * 1.25).toFixed(2)))}
              className="p-1 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-xs border border-[var(--border-subtle)] cursor-pointer"
              title="Phóng to"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                setZoomLevel(1);
                setPan2d({ x: 0, y: 0 });
              }}
              className="px-1.5 py-1 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[10px] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
              title="Đặt lại kích thước & vị trí"
            >
              100%
            </button>
          </div>
        )}
      </div>

      {/* Main View Area */}
      <div className="flex-1 relative overflow-hidden flex items-center justify-center">
        <div
          ref={mountRef}
          className={`w-full h-full cursor-grab active:cursor-grabbing outline-none ${viewMode === '3d' ? 'block' : 'hidden'}`}
        />
        {viewMode === '3d' && !activeAsset && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
            <div className="max-w-[260px] p-5 rounded-2xl bg-[var(--bg-surface)]/95 border border-[var(--border-strong)] shadow-xl text-center space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 mx-auto">
                <Box className="w-5 h-5" />
              </div>
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Chọn tài nguyên để xem trước
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Bấm vào bất kỳ khối, vật phẩm hoặc thực thể nào ở cột giữa để dựng mô hình 3d hoặc soi điểm ảnh 2d.
              </p>
            </div>
          </div>
        )}
        {viewMode === '2d' && (
          /* 2d Texture Inspector with Smooth Wheel Zoom & Drag Pan */
          <div
            className="w-full h-full flex flex-col bg-[var(--bg-app)] overflow-hidden"
            onWheel={(e) => {
              if (!rawImageData) return;
              const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
              setZoomLevel(prev => Math.min(8, Math.max(0.25, +(prev * factor).toFixed(3))));
            }}
          >
            {rawImageData ? (() => {
              const baseScale = Math.min(220 / Math.max(1, rawImageDim.w), 220 / Math.max(1, rawImageDim.h));
              const baseW = Math.max(16, Math.round(rawImageDim.w * baseScale));
              const baseH = Math.max(16, Math.round(rawImageDim.h * baseScale));

              return (
                <>
                  <div
                    className="flex-1 relative overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing"
                    onMouseDown={(e) => {
                      panDragRef.current = {
                        active: true,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: pan2d.x,
                        origY: pan2d.y
                      };
                    }}
                    onMouseMove={(e) => {
                      if (!panDragRef.current.active) return;
                      setPan2d({
                        x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
                        y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY)
                      });
                    }}
                    onMouseUp={() => { panDragRef.current.active = false; }}
                    onMouseLeave={() => { panDragRef.current.active = false; }}
                    onDoubleClick={() => {
                      setZoomLevel(1);
                      setPan2d({ x: 0, y: 0 });
                    }}
                  >
                    <div
                      className="p-3 rounded-xl border border-[var(--border-strong)] shadow-xl flex items-center justify-center select-none"
                      style={{
                        transform: `translate(${pan2d.x}px, ${pan2d.y}px) scale(${zoomLevel})`,
                        transformOrigin: 'center',
                        backgroundImage: 'linear-gradient(45deg, #18191d 25%, transparent 25%), linear-gradient(-45deg, #18191d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #18191d 75%), linear-gradient(-45deg, transparent 75%, #18191d 75%)',
                        backgroundSize: '20px 20px',
                        backgroundColor: '#121316'
                      }}
                    >
                      <img
                        src={rawImageData}
                        alt=""
                        draggable={false}
                        style={{ width: `${baseW}px`, height: `${baseH}px` }}
                        className="pixelated pointer-events-none"
                      />
                    </div>
                  </div>

                  <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center space-y-0.5 shrink-0">
                    <div className="text-xs font-mono text-emerald-400 font-bold">
                      Kích thước gốc: {rawImageDim.w} x {rawImageDim.h} px
                    </div>
                    {animFrames > 1 && (
                      <div className="text-[11px] text-amber-400 font-mono font-semibold">
                        Hoạt ảnh động: {animFrames} khung ({rawImageDim.w}x{rawImageDim.w} / khung)
                      </div>
                    )}
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Cuộn chuột để zoom (25%–800%) • Kéo để di chuyển • Nhấp đúp để đặt lại
                    </div>
                  </div>
                </>
              );
            })() : (
              <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
                Chưa có ảnh texture nào được chọn
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Info */}
      <div className="p-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between text-xs">
        <div className="flex items-center space-x-2 min-w-0">
          <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] text-[var(--text-muted)] truncate">
              {sourcePackName}
            </div>
            <div className="text-[11px] font-semibold text-emerald-400 truncate">
              {textureStatus}
            </div>
          </div>
        </div>

        {viewMode === '3d' && (
          <div className="text-[10px] text-[var(--text-muted)] shrink-0">
            Kéo xoay • Cuộn phóng to/nhỏ
          </div>
        )}
      </div>
    </div>
  );
}

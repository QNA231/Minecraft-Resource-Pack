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
  
  // 2D Viewer zoom scale
  const [zoomLevel, setZoomLevel] = useState(1);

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

  // Initialize Three.js scene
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

    const group = new THREE.Group();
    scene.add(group);
    meshGroupRef.current = group;

    let clock = new THREE.Clock();

    const animate = () => {
      reqIdRef.current = requestAnimationFrame(animate);
      const elapsedTime = clock.getElapsedTime();

      if (meshGroupRef.current) {
        if (autoRotate && !isDraggingRef.current) {
          meshGroupRef.current.rotation.y += 0.01;
        }
        if (meshGroupRef.current.userData.isItem) {
          meshGroupRef.current.position.y = Math.sin(elapsedTime * 2.5) * 0.06;
        } else {
          meshGroupRef.current.position.y = 0;
        }

        // Shimmering Enchantment Glint pulse (Royal Purple wave on enchantable items only)
        // Stand base & wooden rods (noGlint) are strictly excluded
        if (hasEnchantGlint && isEnchantable) {
          const glint = (Math.sin(elapsedTime * 4.0) * 0.5 + 0.5) * 0.7 + 0.3;
          meshGroupRef.current.traverse((child) => {
            if (child.isMesh && child.material && child.material.emissive && !child.userData.noGlint) {
              child.material.emissive.setRGB(0.55 * glint, 0.12 * glint, 0.85 * glint);
              child.material.emissiveIntensity = 1.6;
            }
          });
        } else {
          meshGroupRef.current.traverse((child) => {
            if (child.isMesh && child.material && child.material.emissive) {
              if (!child.userData.isTorchFlame) {
                child.material.emissive.setRGB(0, 0, 0);
                child.material.emissiveIntensity = 0;
              }
            }
          });
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    const onMouseDown = (e) => {
      isDraggingRef.current = true;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e) => {
      if (!isDraggingRef.current || !meshGroupRef.current) return;
      const deltaX = e.clientX - prevMouseRef.current.x;
      const deltaY = e.clientY - prevMouseRef.current.y;
      meshGroupRef.current.rotation.y += deltaX * 0.01;
      meshGroupRef.current.rotation.x += deltaY * 0.01;
      prevMouseRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseUp = () => { isDraggingRef.current = false; };
    const onWheel = (e) => {
      camera.position.multiplyScalar(1 + e.deltaY * 0.001);
      camera.position.clampLength(1.0, 9.0);
    };

    const dom = renderer.domElement;
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    dom.addEventListener('wheel', onWheel, { passive: true });

    const handleResize = () => {
      if (!container || !rendererRef.current) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(reqIdRef.current);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      dom.removeEventListener('mousedown', onMouseDown);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, [hasEnchantGlint, isEnchantable]);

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
      const geo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
      const mat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.5 });
      group.add(new THREE.Mesh(geo, mat));
      setSourcePackName('Chọn một tài nguyên từ danh sách');
      setTextureStatus('Chờ chọn asset...');
      setRawImageData(null);
      group.userData.isItem = false;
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
        setTextureStatus(`Khối Lập Phương 3D (${imgWidth}x${imgWidth})`);
      }
    };

    loadTexture();

    return () => {
      if (animIntervalRef.current) clearInterval(animIntervalRef.current);
    };
  }, [activeAsset, hasEnchantGlint, isEnchantable, modelSource]);

  const resetCamera = () => {
    if (meshGroupRef.current) {
      meshGroupRef.current.rotation.set(0, 0, 0);
    }
  };

  return (
    <div className="relative flex flex-col h-full bg-[#14161b] select-none overflow-hidden">
      {/* Top Bar Controls */}
      <div className="p-2 border-b border-[#252833] flex items-center justify-between bg-[#171920] z-10 flex-wrap gap-1.5">
        {/* Switch Mode: 3D vs 2D Texture */}
        <div className="flex items-center space-x-1 bg-[#1f2229] p-0.5 rounded-lg border border-[#323642]">
          <button
            onClick={() => setViewMode('3d')}
            className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold transition ${
              viewMode === '3d'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>Mô hình 3D</span>
          </button>

          <button
            onClick={() => setViewMode('2d')}
            className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold transition ${
              viewMode === '2d'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Xem Ảnh 2D</span>
          </button>
        </div>

        {/* Switch Model Source (Only for mob entities): Pack CEM vs Vanilla Base */}
        {viewMode === '3d' && detectedMob && (
          <div className="flex items-center space-x-1 bg-[#1f2229] p-0.5 rounded-lg border border-[#323642]">
            <button
              onClick={() => setModelSource('pack')}
              className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold transition ${
                modelSource === 'pack'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
              title="Dựng mô hình từ Resource Pack (Fresh Animations / OptiFine CEM)"
            >
              <span>Pack 3D (CEM)</span>
            </button>
            <button
              onClick={() => setModelSource('vanilla')}
              className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold transition ${
                modelSource === 'vanilla'
                  ? 'bg-amber-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
              title="Dựng mô hình chuẩn game Minecraft (90 Vanilla Mob Base chuẩn 100%)"
            >
              <span>Vanilla Base</span>
            </button>
          </div>
        )}

        {/* 3D controls */}
        {viewMode === '3d' ? (
          <div className="flex items-center space-x-1 flex-wrap">
            {/* Enchantment Glint Toggle (ONLY visible for enchantable weapons, tools, armor, books) */}
            {isEnchantable && (
              <button
                onClick={() => setHasEnchantGlint(!hasEnchantGlint)}
                className={`flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-semibold border transition ${
                  hasEnchantGlint
                    ? 'bg-purple-600/30 text-purple-300 border-purple-500/60 shadow-lg shadow-purple-950/40'
                    : 'bg-[#1f2229] text-gray-400 hover:text-gray-200 border-[#323642]'
                }`}
                title="Bật/Tắt hiệu ứng Phù Phép tím lấp lánh (Enchantment Shimmer)"
              >
                <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                <span>Phù Phép</span>
              </button>
            )}

            <button
              onClick={() => setAutoRotate(!autoRotate)}
              className={`p-1 rounded text-xs transition ${
                autoRotate ? 'text-emerald-400 bg-emerald-500/10' : 'text-gray-400 hover:text-gray-200'
              }`}
              title={autoRotate ? 'Dừng tự động xoay' : 'Bật tự động xoay'}
            >
              <Rotate3d className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={resetCamera}
              className="p-1 rounded text-gray-400 hover:text-gray-200 hover:bg-[#252933] transition"
              title="Khôi phục góc nhìn"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          /* 2D Zoom Controls */
          <div className="flex items-center space-x-1">
            <button
              onClick={() => setZoomLevel(prev => Math.max(0.5, prev - 0.25))}
              className="p-1 rounded bg-[#1f2229] hover:bg-[#282c35] text-gray-300 text-xs border border-[#323642]"
              title="Thu nhỏ"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-mono text-gray-300 px-1">
              {Math.round(zoomLevel * 100)}%
            </span>
            <button
              onClick={() => setZoomLevel(prev => Math.min(4, prev + 0.25))}
              className="p-1 rounded bg-[#1f2229] hover:bg-[#282c35] text-gray-300 text-xs border border-[#323642]"
              title="Phóng to"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setZoomLevel(1)}
              className="px-1.5 py-1 rounded bg-[#1f2229] hover:bg-[#282c35] text-[10px] text-gray-300 border border-[#323642]"
              title="Đặt lại kích thước"
            >
              100%
            </button>
          </div>
        )}
      </div>

      {/* Main View Area */}
      <div className="flex-1 relative overflow-hidden flex items-center justify-center">
        {viewMode === '3d' ? (
          <div 
            ref={mountRef} 
            className="w-full h-full cursor-grab active:cursor-grabbing outline-none"
          />
        ) : (
          /* LARGE 2D TEXTURE INSPECTOR */
          <div className="w-full h-full p-4 flex flex-col items-center justify-center overflow-auto bg-[#101115]">
            {rawImageData ? (
              <div className="flex flex-col items-center space-y-4 max-w-full">
                <div 
                  className="p-4 rounded-xl border border-[#2e323e] shadow-2xl flex items-center justify-center overflow-auto"
                  style={{
                    backgroundImage: 'linear-gradient(45deg, #18191d 25%, transparent 25%), linear-gradient(-45deg, #18191d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #18191d 75%), linear-gradient(-45deg, transparent 75%, #18191d 75%)',
                    backgroundSize: '20px 20px',
                    backgroundColor: '#121316'
                  }}
                >
                  <img
                    src={rawImageData}
                    alt=""
                    style={{ transform: `scale(${zoomLevel})`, transformOrigin: 'center' }}
                    className="max-w-[360px] max-h-[360px] object-contain pixelated transition-transform duration-150"
                  />
                </div>

                <div className="text-center space-y-1">
                  <div className="text-xs font-mono text-emerald-300 font-bold">
                    Kích thước: {rawImageDim.w} x {rawImageDim.h} px
                  </div>
                  {animFrames > 1 && (
                    <div className="text-xs text-amber-400 font-mono font-semibold">
                      Hoạt ảnh động: {animFrames} frames ({rawImageDim.w}x{rawImageDim.w} / frame)
                    </div>
                  )}
                  <div className="text-[11px] text-gray-400">
                    Texture sắc nét pixel-perfect nguyên bản (Độ phân giải chuẩn)
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-gray-500">
                Chưa có ảnh texture nào được chọn
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Info HUD */}
      <div className="p-2.5 border-t border-[#252833] bg-[#171920] flex items-center justify-between text-xs">
        <div className="flex items-center space-x-2 min-w-0">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] text-gray-400 truncate">
              {sourcePackName}
            </div>
            <div className="text-[11px] font-semibold text-emerald-300 truncate">
              {textureStatus}
            </div>
          </div>
        </div>

        {viewMode === '3d' && (
          <div className="text-[10px] text-gray-400 shrink-0">
            Kéo xoay • Cuộn zoom
          </div>
        )}
      </div>
    </div>
  );
}

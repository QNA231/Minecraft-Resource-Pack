import * as THREE from 'three';
import vanillaMobModels from '../data/vanillaMobModels.json';

/**
 * Identify mob ID from a texture asset path
 */
export function identifyMobFromPath(filePath) {
  if (!filePath) return null;
  const norm = filePath.toLowerCase().replace(/\\/g, '/');

  // Must be in an entity folder (standard textures, optifine random entities, or CEM)
  let sub = null;
  if (norm.includes('textures/entity/')) {
    sub = norm.split('textures/entity/')[1];
  } else if (norm.includes('random/entity/')) {
    sub = norm.split('random/entity/')[1];
  } else if (norm.includes('optifine/cem/')) {
    sub = norm.split('optifine/cem/')[1];
  } else if (norm.includes('models/entity/')) {
    sub = norm.split('models/entity/')[1];
  } else if (norm.includes('/entity/')) {
    sub = norm.split('/entity/')[1];
  }

  if (!sub) return null;

  // Specific priority overrides
  if (sub.includes('horse/donkey') || sub.includes('/donkey')) return 'donkey';
  if (sub.includes('horse/mule') || sub.includes('/mule')) return 'mule';
  if (sub.includes('horse/skeleton_horse') || sub.includes('/skeleton_horse')) return 'skeleton_horse';
  if (sub.includes('horse/zombie_horse') || sub.includes('/zombie_horse')) return 'zombie_horse';
  if (sub.includes('horse/') || sub.startsWith('horse.')) return 'horse';

  if (sub.includes('guardian_elder') || sub.includes('elder_guardian')) return 'elder_guardian';
  if (sub.includes('guardian')) return 'guardian';

  if (sub.includes('glow_squid')) return 'glow_squid';
  if (sub.includes('squid')) return 'squid';

  if (sub.includes('cave_spider')) return 'cave_spider';
  if (sub.includes('spider')) return 'spider';

  if (sub.includes('wither_skeleton')) return 'wither_skeleton';
  if (sub.includes('stray')) return 'stray';
  if (sub.includes('bogged')) return 'bogged';
  if (sub.includes('skeleton')) return 'skeleton';

  if (sub.includes('drowned')) return 'drowned';
  if (sub.includes('husk')) return 'husk';
  if (sub.includes('zombie_villager')) return 'zombie_villager';
  if (sub.includes('zombified_piglin')) return 'zombified_piglin';
  if (sub.includes('zombie')) return 'zombie';

  if (sub.includes('piglin_brute')) return 'piglin_brute';
  if (sub.includes('piglin')) return 'piglin';
  if (sub.includes('zoglin')) return 'zoglin';
  if (sub.includes('hoglin')) return 'hoglin';

  if (sub.includes('magma_cube')) return 'magma_cube';
  if (sub.includes('slime')) return 'slime';

  if (sub.includes('iron_golem')) return 'iron_golem';
  if (sub.includes('snow_golem')) return 'snow_golem';

  if (sub.includes('wandering_trader')) return 'wandering_trader';
  if (sub.includes('trader_llama')) return 'trader_llama';
  if (sub.includes('llama')) return 'llama';

  if (sub.includes('ender_dragon') || sub.includes('enderdragon')) return 'ender_dragon';
  if (sub.includes('enderman')) return 'enderman';
  if (sub.includes('endermite')) return 'endermite';

  if (sub.includes('polar_bear') || sub.includes('bear/polar')) return 'polar_bear';

  // Check direct mob ID matches
  for (const id of Object.keys(vanillaMobModels)) {
    if (sub.includes(`/${id}/`) || sub.includes(`/${id}.`) || sub.startsWith(`${id}/`) || sub.startsWith(`${id}.`)) {
      return id;
    }
  }

  const firstSeg = sub.split('/')[0].replace(/\.png$/, '');
  if (vanillaMobModels[firstSeg]) return firstSeg;

  return null;
}

/**
 * Check if mob ID exists in the vanilla models library
 */
export function hasVanillaMobModel(mobId) {
  return Boolean(mobId && vanillaMobModels[mobId]);
}

/**
 * Get mob metadata
 */
export function getVanillaMobMeta(mobId) {
  return vanillaMobModels[mobId] || null;
}

/**
 * Build 100% accurate official Minecraft 3D mob model from vanilla quad geometry
 */
export function buildVanillaMobMesh(mobId, texture, options = {}) {
  const mobData = vanillaMobModels[mobId];
  if (!mobData || !mobData.layers || !mobData.layers[0]) return null;

  const root = mobData.layers[0].root;
  const mobGroup = new THREE.Group();

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.1,
    roughness: 0.8,
    metalness: 0.1,
    side: THREE.DoubleSide
  });

  function buildNode(node) {
    const group = new THREE.Group();

    if (node.offset) {
      // Invert Y and Z to convert Minecraft coordinates to Three.js coordinates
      group.position.set(node.offset[0], -node.offset[1], -node.offset[2]);
    }
    if (node.rotation) {
      // Apply Euler rotation in radians (X preserved, Y and Z negated for Three.js coordinates)
      group.rotation.set(node.rotation[0], -node.rotation[1], -node.rotation[2], 'ZYX');
    }

    if (node.quads && node.quads.length > 0) {
      const positions = [];
      const uvs = [];

      for (const quad of node.quads) {
        // Quad has 4 points: [p0, p1, p2, p3], each is [x, y, z, u, v]
        // Triangles: 0, 1, 2 and 0, 2, 3
        const indices = [0, 1, 2, 0, 2, 3];
        for (const idx of indices) {
          const pt = quad[idx];
          positions.push(pt[0], -pt[1], -pt[2]);
          uvs.push(pt[3], 1.0 - pt[4]);
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geom.computeVertexNormals();

      const mesh = new THREE.Mesh(geom, material);
      group.add(mesh);
    }

    if (node.children) {
      for (const childNode of Object.values(node.children)) {
        group.add(buildNode(childNode));
      }
    }

    return group;
  }

  const innerGroup = new THREE.Group();
  innerGroup.add(buildNode(root));
  mobGroup.add(innerGroup);

  // Auto-center innerGroup so geometry center of mass is precisely at (0, 0, 0)
  innerGroup.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(innerGroup);
  const center = new THREE.Vector3();
  bbox.getCenter(center);
  const size = new THREE.Vector3();
  bbox.getSize(size);

  innerGroup.position.set(-center.x, -center.y, -center.z);

  // Scale accurately to match Minecraft 3D viewport (1 block = 16 px = 1.2 units -> scale = 0.075)
  // Large entities (Ender Dragon, Warden, Ghast) clamped to 2.4 units max so they fit comfortably
  // Tiny entities (Tadpole, Slime, Silverfish) scaled up to 1.0 unit min so they are clearly visible
  const maxDim = Math.max(size.x, size.y, size.z);
  const baseScale = 0.075;
  let fitScale = baseScale;

  if (maxDim * baseScale > 2.4) {
    fitScale = 2.4 / maxDim;
  } else if (maxDim * baseScale < 1.0 && maxDim > 0) {
    fitScale = 1.0 / maxDim;
  }

  mobGroup.scale.set(fitScale, fitScale, fitScale);

  mobGroup.userData = {
    mobId,
    mobName: mobData.name || mobId,
    category: mobData.category,
    camera: mobData.camera
  };

  return mobGroup;
}

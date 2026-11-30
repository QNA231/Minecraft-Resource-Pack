import * as THREE from 'three';
import vanillaMobModels from '../data/vanillaMobModels.json';

// 1. Helper: Map standard Minecraft UVs onto a BoxGeometry (Exact Blockbench Box UV Mapping)
// canonW & canonH are the canonical texture grid size that the box coordinates were designed for
// (e.g. 64x64 for Humanoid, 64x32 for Creeper/Leggings, 64x64 for modern Java Horse, 128x128 for Ghast/Harness/Iron Golem)
export function createMinecraftBox(w, h, d, u, v, canonW = 64, canonH = 64, mirror = false, mat, texW = null, texH = null, texD = null) {
  const scale = 0.075;
  const geo = new THREE.BoxGeometry(w * scale, h * scale, d * scale);
  const uvAttr = geo.attributes.uv;

  // Use integer texture mapping dimensions to avoid fractional UV pixel drifting
  const tw = texW !== null ? texW : Math.round(w);
  const th = texH !== null ? texH : Math.round(h);
  const td = texD !== null ? texD : Math.round(d);

  function setFace(faceIndex, u0, v0, u1, v1) {
    let x0 = u0 / canonW;
    let x1 = u1 / canonW;
    const y0 = 1 - (v1 / canonH);
    const y1 = 1 - (v0 / canonH);
    const off = faceIndex * 4;

    // Three.js BoxGeometry face vertices:
    // v0: top-left (x0, y1)
    // v1: top-right (x1, y1)
    // v2: bottom-left (x0, y0)
    // v3: bottom-right (x1, y0)
    uvAttr.setXY(off + 0, x0, y1);
    uvAttr.setXY(off + 1, x1, y1);
    uvAttr.setXY(off + 2, x0, y0);
    uvAttr.setXY(off + 3, x1, y0);
  }

  if (!mirror) {
    // Face 0: +X (Mob's Left)
    setFace(0, u + td + tw, v + td, u + 2 * td + tw, v + td + th);
    // Face 1: -X (Mob's Right)
    setFace(1, u, v + td, u + td, v + td + th);
    // Face 2: +Y (Top / Up)
    setFace(2, u + td, v, u + td + tw, v + td);
    // Face 3: -Y (Bottom / Down)
    setFace(3, u + td + tw, v, u + td + 2 * tw, v + td);
    // Face 4: +Z (Front / South)
    setFace(4, u + td, v + td, u + td + tw, v + td + th);
    // Face 5: -Z (Back / North)
    setFace(5, u + 2 * td + tw, v + td, u + 2 * td + 2 * tw, v + td + th);
  } else {
    // Mirrored (Minecraft / Blockbench convention: Left & Right swap, +Z & -Z flip X)
    setFace(0, u + td, v + td, u, v + td + th);
    setFace(1, u + 2 * td + tw, v + td, u + td + tw, v + td + th);
    setFace(2, u + td + tw, v, u + td, v + td);
    setFace(3, u + td + 2 * tw, v, u + td + tw, v + td);
    setFace(4, u + td + tw, v + td, u + td, v + td + th);
    setFace(5, u + 2 * td + 2 * tw, v + td, u + 2 * td + tw, v + td + th);
  }

  uvAttr.needsUpdate = true;
  return new THREE.Mesh(geo, mat);
}

// Helper: Create default material for entity models (supports optional tinting like leather brown)
export function createEntityMaterial(texture, tintColor = null) {
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.65,
    metalness: 0.05,
    transparent: true,
    alphaTest: 0.08,
    side: THREE.DoubleSide
  });
  if (tintColor !== null && tintColor !== undefined) {
    mat.color = new THREE.Color(tintColor);
  }
  return mat;
}

// 2. Authentic Minecraft / Blockbench Torch (supports unlit redstone torch)
// Exactly 1 single 2x10x2 blockbench box - no fake extra cubes that offset pixels!
export function createTorchMesh(texture, torchType = 'torch') {
  const group = new THREE.Group();
  const scale = 0.12;
  const tw = 16;
  const th = 16;
  const typeLower = torchType.toLowerCase();
  const isOff = typeLower.includes('_off') || typeLower.includes('unlit');

  const geo = new THREE.BoxGeometry(2 * scale, 10 * scale, 2 * scale);
  const uvAttr = geo.attributes.uv;

  function setFace(faceIndex, u0, v0, u1, v1) {
    const x0 = u0 / tw;
    const x1 = u1 / tw;
    const y0 = 1 - (v1 / th);
    const y1 = 1 - (v0 / th);
    const off = faceIndex * 4;
    uvAttr.setXY(off + 0, x0, y1);
    uvAttr.setXY(off + 1, x1, y1);
    uvAttr.setXY(off + 2, x0, y0);
    uvAttr.setXY(off + 3, x1, y0);
  }

  // Canonical Blockbench vanilla torch stick & flame UVs (1:1 with minecraft/models/block/torch.json)
  setFace(0, 7, 6, 9, 16);
  setFace(1, 7, 6, 9, 16);
  setFace(2, 7, 6, 9, 8);   // Top tip
  setFace(3, 7, 14, 9, 16); // Bottom stick
  setFace(4, 7, 6, 9, 16);
  setFace(5, 7, 6, 9, 16);
  uvAttr.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.65,
    metalness: 0.05,
    transparent: true,
    alphaTest: 0.1
  });

  const stick = new THREE.Mesh(geo, mat);
  stick.position.y = -1 * scale;
  group.add(stick);

  // When torch is lit: ambient point light at the head (no artificial cubes overlaying texture)
  if (!isOff) {
    let flameColorHex = 0xffa033;
    if (typeLower.includes('soul')) flameColorHex = 0x00e1ff;
    else if (typeLower.includes('redstone')) flameColorHex = 0xff2200;
    else if (typeLower.includes('copper')) flameColorHex = 0x24e0aa;

    const light = new THREE.PointLight(flameColorHex, 2.2, 5);
    light.position.y = 3.8 * scale;
    group.add(light);
  }

  return group;
}

// 3. 3D Leggings Model on Armor Stand Mannequin (Layer 2 / humanoid_leggings)
export function createLeggingsMesh(texture, tw = 64, th = 32, isLeather = false) {
  const group = new THREE.Group();
  const scale = 0.075;
  const canonW = 64;
  const canonH = 32;

  // Complete Wooden Armor Stand Mannequin Structure (noGlint to prevent enchanting stand)
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x825b39, roughness: 0.85 });

  // Base Plate: 12 x 1 x 12
  const base = new THREE.Mesh(new THREE.BoxGeometry(12 * scale, 1 * scale, 12 * scale), woodMat);
  base.userData.noGlint = true;
  base.position.y = -12.5 * scale;
  group.add(base);

  // Two vertical leg poles
  const pole1 = new THREE.Mesh(new THREE.BoxGeometry(2 * scale, 12 * scale, 2 * scale), woodMat);
  pole1.userData.noGlint = true;
  pole1.position.set(-2.1 * scale, -6 * scale, 0);
  group.add(pole1);

  const pole2 = new THREE.Mesh(new THREE.BoxGeometry(2 * scale, 12 * scale, 2 * scale), woodMat);
  pole2.userData.noGlint = true;
  pole2.position.set(2.1 * scale, -6 * scale, 0);
  group.add(pole2);

  // Hip cross bar
  const hipBar = new THREE.Mesh(new THREE.BoxGeometry(8 * scale, 2 * scale, 2 * scale), woodMat);
  hipBar.userData.noGlint = true;
  hipBar.position.y = 0 * scale;
  group.add(hipBar);

  // Spine & Shoulders
  const spine = new THREE.Mesh(new THREE.BoxGeometry(2 * scale, 12 * scale, 2 * scale), woodMat);
  spine.userData.noGlint = true;
  spine.position.y = 7 * scale;
  group.add(spine);

  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(12 * scale, 2 * scale, 2 * scale), woodMat);
  shoulder.userData.noGlint = true;
  shoulder.position.y = 12 * scale;
  group.add(shoulder);

  const headStick = new THREE.Mesh(new THREE.BoxGeometry(2 * scale, 6 * scale, 2 * scale), woodMat);
  headStick.userData.noGlint = true;
  headStick.position.y = 16 * scale;
  group.add(headStick);

  // Leggings armor pieces (auto-tinted with Minecraft leather brown if leather)
  const armorMat = createEntityMaterial(texture, isLeather ? 0xa06540 : null);

  // Waist / Pelvis / Belt: 8.6 x 12 x 4.6 at [16, 16], tex dimensions 8 x 12 x 4
  const waist = createMinecraftBox(8.6, 12, 4.6, 16, 16, canonW, canonH, false, armorMat, 8, 12, 4);
  waist.position.y = 6 * scale;
  group.add(waist);

  // Right Legging: 4.4 x 12 x 4.4 at [0, 16], tex dimensions 4 x 12 x 4
  const rLeg = createMinecraftBox(4.4, 12, 4.4, 0, 16, canonW, canonH, false, armorMat, 4, 12, 4);
  rLeg.position.set(-2.1 * scale, -6 * scale, 0);
  group.add(rLeg);

  // Left Legging: 4.4 x 12 x 4.4 at [0, 16], tex dimensions 4 x 12 x 4 (mirrored)
  const lLeg = createMinecraftBox(4.4, 12, 4.4, 0, 16, canonW, canonH, true, armorMat, 4, 12, 4);
  lLeg.position.set(2.1 * scale, -6 * scale, 0);
  group.add(lLeg);

  return group;
}

// 4. 3D Armor Stand with Layer 1 Armor (Helmet, Chestplate, Arms, Boots)
export function createArmorStandWithArmor(texture, tw = 64, th = 32, isLeather = false) {
  const group = new THREE.Group();
  const scale = 0.075;
  const canonW = 64;
  const canonH = 32;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x825b39, roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(12 * scale, 1 * scale, 12 * scale), woodMat);
  base.userData.noGlint = true;
  base.position.y = -14 * scale;
  group.add(base);

  const pole1 = new THREE.Mesh(new THREE.BoxGeometry(2 * scale, 12 * scale, 2 * scale), woodMat);
  pole1.userData.noGlint = true;
  pole1.position.set(-2.2 * scale, -7.5 * scale, 0);
  group.add(pole1);

  const pole2 = new THREE.Mesh(new THREE.BoxGeometry(2 * scale, 12 * scale, 2 * scale), woodMat);
  pole2.userData.noGlint = true;
  pole2.position.set(2.2 * scale, -7.5 * scale, 0);
  group.add(pole2);

  const spine = new THREE.Mesh(new THREE.BoxGeometry(2 * scale, 12 * scale, 2 * scale), woodMat);
  spine.userData.noGlint = true;
  spine.position.y = 4 * scale;
  group.add(spine);

  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(12 * scale, 2 * scale, 2 * scale), woodMat);
  shoulder.userData.noGlint = true;
  shoulder.position.y = 9 * scale;
  group.add(shoulder);

  const armorMat = createEntityMaterial(texture, isLeather ? 0xa06540 : null);

  // Helmet: 9 x 9 x 9 at [0, 0]
  const helmet = createMinecraftBox(9, 9, 9, 0, 0, canonW, canonH, false, armorMat, 8, 8, 8);
  helmet.position.y = 15 * scale;
  group.add(helmet);

  // Chestplate: 9 x 13 x 5 at [16, 16]
  const chest = createMinecraftBox(9, 13, 5, 16, 16, canonW, canonH, false, armorMat, 8, 12, 4);
  chest.position.y = 4 * scale;
  group.add(chest);

  // Right & Left Arms: 5 x 13 x 5 at [40, 16]
  const rArm = createMinecraftBox(5, 13, 5, 40, 16, canonW, canonH, false, armorMat, 4, 12, 4);
  rArm.position.set(-6 * scale, 4 * scale, 0);
  group.add(rArm);

  const lArm = createMinecraftBox(5, 13, 5, 40, 16, canonW, canonH, true, armorMat, 4, 12, 4);
  lArm.position.set(6 * scale, 4 * scale, 0);
  group.add(lArm);

  // Right & Left Boots: 4.8 x 6 x 4.8 at [0, 16]
  const rBoot = createMinecraftBox(4.8, 6, 4.8, 0, 16, canonW, canonH, false, armorMat, 4, 12, 4);
  rBoot.position.set(-2.3 * scale, -9.5 * scale, 0);
  group.add(rBoot);

  const lBoot = createMinecraftBox(4.8, 6, 4.8, 0, 16, canonW, canonH, true, armorMat, 4, 12, 4);
  lBoot.position.set(2.3 * scale, -9.5 * scale, 0);
  group.add(lBoot);

  return group;
}

// 5. 3D Ghast Model & 3D Ghast Harness
export function createGhastMesh(texture, tw = 64, th = 64, isHarness = false) {
  const group = new THREE.Group();
  const scale = 0.06;
  const canonW = 128;
  const canonH = 128;

  // Base white ghast body underlay when viewing harness
  if (isHarness) {
    const underlayMat = new THREE.MeshStandardMaterial({ color: 0xeaeaea, roughness: 0.9 });
    const underBody = new THREE.Mesh(new THREE.BoxGeometry(16 * scale, 16 * scale, 16 * scale), underlayMat);
    underBody.position.y = 5 * scale;
    group.add(underBody);

    const coords = [-5, 0, 5];
    coords.forEach(x => {
      coords.forEach(z => {
        const tentacle = new THREE.Mesh(new THREE.BoxGeometry(2 * scale, 10 * scale, 2 * scale), underlayMat);
        tentacle.position.set(x * scale, -8 * scale, z * scale);
        group.add(tentacle);
      });
    });
  }

  const mat = createEntityMaterial(texture);

  if (isHarness) {
    // 3D Ghast Harness wrapped around body cleanly without floating parts
    // Inner harness belt: 16.5 x 16.5 x 16.5 at [0, 32]
    const h1 = createMinecraftBox(16.5, 16.5, 16.5, 0, 32, canonW, canonH, false, mat, 16, 16, 16);
    h1.position.y = 5 * scale;
    group.add(h1);

    // Outer harness belt: 16.8 x 16.8 x 16.8 at [0, 0]
    const h2 = createMinecraftBox(16.8, 16.8, 16.8, 0, 0, canonW, canonH, false, mat, 16, 16, 16);
    h2.position.y = 5 * scale;
    group.add(h2);

    // Riding Handle Straps on top: [64, 62]
    const handleL = createMinecraftBox(2, 2, 2, 64, 62, canonW, canonH, false, mat, 1, 1, 1);
    handleL.position.set(-2 * scale, 13.5 * scale, 4 * scale);
    group.add(handleL);

    const handleR = createMinecraftBox(2, 2, 2, 64, 62, canonW, canonH, false, mat, 1, 1, 1);
    handleR.position.set(2 * scale, 13.5 * scale, 4 * scale);
    group.add(handleR);
  } else {
    // Normal Ghast: 16 x 16 x 16 body + 9 tentacles
    const ghastCanon = tw >= 128 ? 128 : 64;
    const body = createMinecraftBox(16, 16, 16, 0, 0, ghastCanon, ghastCanon, false, mat, 16, 16, 16);
    body.position.y = 5 * scale;
    group.add(body);

    const coords = [-5, 0, 5];
    coords.forEach(x => {
      coords.forEach(z => {
        const tentacle = createMinecraftBox(2, 10, 2, 0, 0, ghastCanon, ghastCanon, false, mat, 2, 10, 2);
        tentacle.position.set(x * scale, -8 * scale, z * scale);
        group.add(tentacle);
      });
    });
  }

  return group;
}

// 6. Master-Crafted 3D Minecraft Java Horse Rig (Modern 64x64 & Classic 128x64)
export function createHorseMesh(texture, tw = 64, th = 64, isArmorOverlay = false) {
  const group = new THREE.Group();
  const scale = 0.055;
  const isClassic = (tw >= 128 && th <= 64);

  if (isArmorOverlay) {
    const underlayMat = new THREE.MeshStandardMaterial({ color: 0x6e4324, roughness: 0.85 });
    if (isClassic) {
      group.add(buildClassicHorseModel(underlayMat, scale, 1.0));
    } else {
      group.add(buildModernHorseModel(underlayMat, scale, 1.0));
    }
  }

  const mat = createEntityMaterial(texture);
  const horseMesh = isClassic
    ? buildClassicHorseModel(mat, scale, isArmorOverlay ? 1.03 : 1.0)
    : buildModernHorseModel(mat, scale, isArmorOverlay ? 1.03 : 1.0);
  group.add(horseMesh);

  group.position.y = 0.1;
  return group;
}

function buildModernHorseModel(mat, scale, expand = 1.0) {
  const hGroup = new THREE.Group();
  const canonW = 64;
  const canonH = 64;

  const addBox = (w, h, d, u, v, px, py, pz, rx = 0, ry = 0, rz = 0, mirror = false) => {
    const box = createMinecraftBox(w * expand, h * expand, d * expand, u, v, canonW, canonH, mirror, mat, w, h, d);
    box.position.set(px * scale, py * scale, pz * scale);
    if (rx || ry || rz) box.rotation.set(rx, ry, rz);
    hGroup.add(box);
    return box;
  };

  // Body: 10 x 10 x 22 at [0, 32]
  addBox(10, 10, 22, 0, 32, 0, 3, 0);

  // Neck: 4 x 12 x 7 at [0, 35], angled forward 20°
  addBox(4, 12, 7, 0, 35, 0, 8.5, -8.5, 0.35, 0, 0);

  // Mane: 2 x 12 x 2 at [56, 36]
  addBox(2, 12, 2, 56, 36, 0, 9.5, -6.5, 0.35, 0, 0);

  // Head: 6 x 5 x 7 at [0, 13]
  addBox(6, 5, 7, 0, 13, 0, 14.5, -13);

  // Snout: 4 x 5 x 5 at [0, 25]
  addBox(4, 5, 5, 0, 25, 0, 13.5, -17.5);

  // Left & Right Ears: 2 x 2 x 1 at [19, 16]
  addBox(2, 2, 1, 19, 16, 1.5, 17.5, -11);
  addBox(2, 2, 1, 19, 16, -1.5, 17.5, -11, 0, 0, 0, true);

  // 4 Legs: 4 x 11 x 4 at [48, 21]
  addBox(4, 11, 4, 48, 21, 2.8, -7.5, -6.5);
  addBox(4, 11, 4, 48, 21, -2.8, -7.5, -6.5, 0, 0, 0, true);
  addBox(4, 11, 4, 48, 21, 2.8, -7.5, 7.5);
  addBox(4, 11, 4, 48, 21, -2.8, -7.5, 7.5, 0, 0, 0, true);

  // Tail: 3 x 14 x 4 at [42, 36], angled backwards
  addBox(3, 14, 4, 42, 36, 0, 3, 11, -0.3, 0, 0);

  return hGroup;
}

function buildClassicHorseModel(mat, scale, expand = 1.0) {
  const hGroup = new THREE.Group();
  const canonW = 128;
  const canonH = 64;

  const addBox = (w, h, d, u, v, px, py, pz, rx = 0, ry = 0, rz = 0, mirror = false) => {
    const box = createMinecraftBox(w * expand, h * expand, d * expand, u, v, canonW, canonH, mirror, mat, w, h, d);
    box.position.set(px * scale, py * scale, pz * scale);
    if (rx || ry || rz) box.rotation.set(rx, ry, rz);
    hGroup.add(box);
    return box;
  };

  // Body: 10 x 10 x 24 at [38, 0]
  addBox(10, 10, 24, 38, 0, 0, 3, 0);

  // Neck: 4 x 14 x 8 at [25, 1], angled forward
  addBox(4, 14, 8, 25, 1, 0, 9, -9, 0.35, 0, 0);

  // Mane: 2 x 16 x 4 at [49, 1]
  addBox(2, 16, 4, 49, 1, 0, 10.5, -7, 0.35, 0, 0);

  // Head: 5 x 5 x 7 at [0, 0]
  addBox(5, 5, 7, 0, 0, 0, 15, -13.5);

  // Snout: 4 x 3 x 6 at [0, 12]
  addBox(4, 3, 6, 0, 12, 0, 14.5, -18);

  // Jaw: 4 x 2 x 5 at [1, 21]
  addBox(4, 2, 5, 1, 21, 0, 12.5, -17.5);

  // Left & Right Ears: 2 x 3 x 1 at [0, 0]
  addBox(2, 3, 1, 0, 0, 1.5, 18.5, -11);
  addBox(2, 3, 1, 0, 0, -1.5, 18.5, -11, 0, 0, 0, true);

  // Tail: [83, 1] & [86, 1]
  addBox(2, 2, 3, 83, 1, 0, 3.5, 12.5, -0.35, 0, 0);
  addBox(3, 4, 7, 86, 1, 0, 2.5, 15.5, -0.35, 0, 0);

  // Front Legs: Thigh [1, 30], Cannon [1, 42], Hoof [1, 50]
  // Front Right
  addBox(3, 8, 4, 1, 30, 2.8, -1, -6.5);
  addBox(3, 5, 3, 1, 42, 2.8, -5, -6.5);
  addBox(4, 3, 4, 1, 50, 2.8, -8, -6.5);

  // Front Left (mirrored)
  addBox(3, 8, 4, 1, 30, -2.8, -1, -6.5, 0, 0, 0, true);
  addBox(3, 5, 3, 1, 42, -2.8, -5, -6.5, 0, 0, 0, true);
  addBox(4, 3, 4, 1, 50, -2.8, -8, -6.5, 0, 0, 0, true);

  // Back Legs: Thigh [16, 28], Cannon [16, 42], Hoof [18, 50]
  // Back Right
  addBox(4, 9, 5, 16, 28, 2.8, -0.5, 7.5);
  addBox(3, 5, 3, 16, 42, 2.8, -5, 7.5);
  addBox(4, 3, 4, 18, 50, 2.8, -8, 7.5);

  // Back Left (mirrored)
  addBox(4, 9, 5, 16, 28, -2.8, -0.5, 7.5, 0, 0, 0, true);
  addBox(3, 5, 3, 16, 42, -2.8, -5, 7.5, 0, 0, 0, true);
  addBox(4, 3, 4, 18, 50, -2.8, -8, 7.5, 0, 0, 0, true);

  return hGroup;
}

// 7. 3D Enderman Model
export function createEndermanMesh(texture, tw = 64, th = 32, isEyesOverlay = false) {
  const group = new THREE.Group();
  const scale = 0.06;
  const canonW = 64;
  const canonH = 32;

  // If this is an eyes overlay (enderman_eyes.png / enderman_e.png),
  // render an underlay dark Enderman body silhouette so the eyes and particles aren't floating in empty air!
  if (isEyesOverlay) {
    const underlayMat = new THREE.MeshStandardMaterial({
      color: 0x141418,
      roughness: 0.9,
      metalness: 0.05
    });
    group.add(buildEndermanModel(underlayMat, scale, 1.0, canonW, canonH));
  }

  const mat = createEntityMaterial(texture);
  if (isEyesOverlay) {
    mat.emissive = new THREE.Color(0xa832d4); // Vibrant Enderman purple glow
    mat.emissiveIntensity = 1.3;
    mat.transparent = true;
    mat.depthWrite = false;
  }

  const endermanMesh = buildEndermanModel(mat, scale, isEyesOverlay ? 1.02 : 1.0, canonW, canonH);
  group.add(endermanMesh);

  group.position.y = 0.4;
  return group;
}

function buildEndermanModel(mat, scale, expand = 1.0, canonW = 64, canonH = 32) {
  const eGroup = new THREE.Group();

  const addBox = (w, h, d, u, v, px, py, pz, rx = 0, ry = 0, rz = 0, mirror = false) => {
    const box = createMinecraftBox(w * expand, h * expand, d * expand, u, v, canonW, canonH, mirror, mat, w, h, d);
    box.position.set(px * scale, py * scale, pz * scale);
    if (rx || ry || rz) box.rotation.set(rx, ry, rz);
    eGroup.add(box);
    return box;
  };

  // Head: 8 x 8 x 8 at [0, 0]
  addBox(8, 8, 8, 0, 0, 0, 15.5, 0);

  // Outer Jaw / Headwear: 8.2 x 5 x 8.2 at [0, 16]
  addBox(8.2, 5, 8.2, 0, 16, 0, 14, 0);

  // Torso: 8 x 12 x 4 at [32, 16]
  addBox(8, 12, 4, 32, 16, 0, 5.5, 0);

  // Arms: 2 x 30 x 2 at [56, 0]
  addBox(2, 30, 2, 56, 0, -5, -3.5, 0);
  addBox(2, 30, 2, 56, 0, 5, -3.5, 0, 0, 0, 0, true);

  // Legs: 2 x 30 x 2 at [56, 0]
  addBox(2, 30, 2, 56, 0, -2, -15.5, 0);
  addBox(2, 30, 2, 56, 0, 2, -15.5, 0, 0, 0, 0, true);

  return eGroup;
}

// 8. 3D Humanoid Model (Player, Zombie, Skeleton)
export function createHumanoidMesh(texture, tw = 64, th = 64) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.075;
  const canonW = 64;
  const canonH = th <= 32 ? 32 : 64;
  const isOldSkin = (canonH === 32);

  const head = createMinecraftBox(8, 8, 8, 0, 0, canonW, canonH, false, mat);
  head.position.y = 12 * scale;
  group.add(head);

  const headwear = createMinecraftBox(8.8, 8.8, 8.8, 32, 0, canonW, canonH, false, mat);
  headwear.position.y = 12 * scale;
  group.add(headwear);

  const torso = createMinecraftBox(8, 12, 4, 16, 16, canonW, canonH, false, mat);
  torso.position.y = 2 * scale;
  group.add(torso);

  if (!isOldSkin) {
    const jacket = createMinecraftBox(8.6, 12.6, 4.6, 16, 32, canonW, canonH, false, mat);
    jacket.position.y = 2 * scale;
    group.add(jacket);
  }

  const rArm = createMinecraftBox(4, 12, 4, 40, 16, canonW, canonH, false, mat);
  rArm.position.set(-6 * scale, 2 * scale, 0);
  group.add(rArm);

  const lArmUV = isOldSkin ? [40, 16] : [32, 48];
  const lArm = createMinecraftBox(4, 12, 4, lArmUV[0], lArmUV[1], canonW, canonH, isOldSkin, mat);
  lArm.position.set(6 * scale, 2 * scale, 0);
  group.add(lArm);

  const rLeg = createMinecraftBox(4, 12, 4, 0, 16, canonW, canonH, false, mat);
  rLeg.position.set(-2 * scale, -10 * scale, 0);
  group.add(rLeg);

  const lLegUV = isOldSkin ? [0, 16] : [16, 48];
  const lLeg = createMinecraftBox(4, 12, 4, lLegUV[0], lLegUV[1], canonW, canonH, isOldSkin, mat);
  lLeg.position.set(2 * scale, -10 * scale, 0);
  group.add(lLeg);

  return group;
}

// 9. 3D Villager / Illager Model
export function createVillagerIllagerMesh(texture, tw = 64, th = 64) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.075;
  const canonW = 64;
  const canonH = 64;

  const head = createMinecraftBox(8, 10, 8, 0, 0, canonW, canonH, false, mat);
  head.position.y = 13 * scale;
  group.add(head);

  const nose = createMinecraftBox(2, 4, 2, 24, 0, canonW, canonH, false, mat);
  nose.position.set(0, 11.5 * scale, -5 * scale);
  group.add(nose);

  const torso = createMinecraftBox(8, 12, 4, 16, 20, canonW, canonH, false, mat);
  torso.position.y = 2 * scale;
  group.add(torso);

  const skirt = createMinecraftBox(9, 12, 5, 0, 38, canonW, canonH, false, mat);
  skirt.position.y = -2 * scale;
  group.add(skirt);

  const arms = createMinecraftBox(10, 8, 4, 40, 38, canonW, canonH, false, mat);
  arms.position.set(0, 2.5 * scale, -2.5 * scale);
  group.add(arms);

  const rLeg = createMinecraftBox(4, 12, 4, 0, 22, canonW, canonH, false, mat);
  rLeg.position.set(-2 * scale, -10 * scale, 0);
  group.add(rLeg);

  const lLeg = createMinecraftBox(4, 12, 4, 0, 22, canonW, canonH, true, mat);
  lLeg.position.set(2 * scale, -10 * scale, 0);
  group.add(lLeg);

  return group;
}

// 10. 3D Elytra Wings Model
export function createElytraMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const scale = 0.075;
  const canonW = 64;
  const canonH = 32;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x825b39, roughness: 0.85 });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(6 * scale, 12 * scale, 3 * scale), woodMat);
  torso.position.y = 2 * scale;
  group.add(torso);

  const mat = createEntityMaterial(texture);

  const rWing = createMinecraftBox(10, 20, 2, 22, 0, canonW, canonH, false, mat);
  rWing.position.set(-5 * scale, 3 * scale, 3 * scale);
  rWing.rotation.set(0.3, -0.2, 0.4);
  group.add(rWing);

  const lWing = createMinecraftBox(10, 20, 2, 22, 0, canonW, canonH, true, mat);
  lWing.position.set(5 * scale, 3 * scale, 3 * scale);
  lWing.rotation.set(0.3, 0.2, -0.4);
  group.add(lWing);

  return group;
}

// 11. 3D Creeper Model
export function createCreeperMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.075;
  const canonW = 64;
  const canonH = 32;

  const head = createMinecraftBox(8, 8, 8, 0, 0, canonW, canonH, false, mat);
  head.position.y = 10 * scale;
  group.add(head);

  const body = createMinecraftBox(8, 12, 4, 16, 16, canonW, canonH, false, mat);
  body.position.y = 0;
  group.add(body);

  const legPositions = [
    [-2 * scale, -9 * scale, 3 * scale],
    [2 * scale, -9 * scale, 3 * scale],
    [-2 * scale, -9 * scale, -3 * scale],
    [2 * scale, -9 * scale, -3 * scale]
  ];

  legPositions.forEach(pos => {
    const leg = createMinecraftBox(4, 6, 4, 0, 16, canonW, canonH, false, mat);
    leg.position.set(...pos);
    group.add(leg);
  });

  return group;
}

// 12. 3D Cow / Mooshroom Model
export function createCowMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.065;
  const canonW = 64;
  const canonH = 32;

  const body = createMinecraftBox(12, 18, 10, 18, 4, canonW, canonH, false, mat);
  body.position.set(0, 3 * scale, 1 * scale);
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const head = createMinecraftBox(8, 8, 6, 0, 0, canonW, canonH, false, mat);
  head.position.set(0, 8 * scale, -9 * scale);
  group.add(head);

  const rHorn = createMinecraftBox(1, 3, 1, 22, 0, canonW, canonH, false, mat);
  rHorn.position.set(-4.5 * scale, 12 * scale, -8 * scale);
  group.add(rHorn);

  const lHorn = createMinecraftBox(1, 3, 1, 22, 0, canonW, canonH, true, mat);
  lHorn.position.set(4.5 * scale, 12 * scale, -8 * scale);
  group.add(lHorn);

  const udder = createMinecraftBox(4, 6, 2, 52, 0, canonW, canonH, false, mat);
  udder.position.set(0, -2.5 * scale, 4 * scale);
  udder.rotation.x = Math.PI / 2;
  group.add(udder);

  const legPositions = [
    [-4 * scale, -8 * scale, -6 * scale],
    [4 * scale, -8 * scale, -6 * scale],
    [-4 * scale, -8 * scale, 6 * scale],
    [4 * scale, -8 * scale, 6 * scale]
  ];
  legPositions.forEach(pos => {
    const leg = createMinecraftBox(4, 12, 4, 0, 16, canonW, canonH, false, mat);
    leg.position.set(...pos);
    group.add(leg);
  });

  return group;
}

// 13. 3D Pig Model
export function createPigMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.07;
  const canonW = 64;
  const canonH = 32;

  const body = createMinecraftBox(10, 16, 8, 28, 8, canonW, canonH, false, mat);
  body.position.set(0, 2 * scale, 0);
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const head = createMinecraftBox(8, 8, 8, 0, 0, canonW, canonH, false, mat);
  head.position.set(0, 6 * scale, -8 * scale);
  group.add(head);

  const snout = createMinecraftBox(4, 3, 1, 16, 16, canonW, canonH, false, mat);
  snout.position.set(0, 4.5 * scale, -12.5 * scale);
  group.add(snout);

  const legs = [
    [-3 * scale, -7 * scale, -5 * scale],
    [3 * scale, -7 * scale, -5 * scale],
    [-3 * scale, -7 * scale, 5 * scale],
    [3 * scale, -7 * scale, 5 * scale]
  ];
  legs.forEach(p => {
    const leg = createMinecraftBox(4, 6, 4, 0, 16, canonW, canonH, false, mat);
    leg.position.set(...p);
    group.add(leg);
  });

  return group;
}

// 14. 3D Sheep Model
export function createSheepMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.065;
  const canonW = 64;
  const canonH = 32;

  const body = createMinecraftBox(12, 16, 10, 28, 8, canonW, canonH, false, mat);
  body.position.set(0, 3 * scale, 0);
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const head = createMinecraftBox(6, 6, 8, 0, 0, canonW, canonH, false, mat);
  head.position.set(0, 7.5 * scale, -9 * scale);
  group.add(head);

  const legs = [
    [-3 * scale, -8 * scale, -5 * scale],
    [3 * scale, -8 * scale, -5 * scale],
    [-3 * scale, -8 * scale, 5 * scale],
    [3 * scale, -8 * scale, 5 * scale]
  ];
  legs.forEach(p => {
    const leg = createMinecraftBox(4, 12, 4, 0, 16, canonW, canonH, false, mat);
    leg.position.set(...p);
    group.add(leg);
  });

  return group;
}

// 15. 3D Spider Model
export function createSpiderMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.065;
  const canonW = 64;
  const canonH = 32;

  const head = createMinecraftBox(8, 6, 6, 32, 4, canonW, canonH, false, mat);
  head.position.set(0, 2 * scale, -6 * scale);
  group.add(head);

  const neck = createMinecraftBox(6, 6, 6, 0, 0, canonW, canonH, false, mat);
  neck.position.set(0, 2 * scale, 0);
  group.add(neck);

  const abdomen = createMinecraftBox(10, 8, 12, 0, 12, canonW, canonH, false, mat);
  abdomen.position.set(0, 3 * scale, 8 * scale);
  group.add(abdomen);

  for (let i = 0; i < 4; i++) {
    const zOffset = (-3 + i * 2) * scale;
    const rLeg = createMinecraftBox(16, 2, 2, 18, 0, canonW, canonH, false, mat);
    rLeg.position.set(-8 * scale, 1 * scale, zOffset);
    rLeg.rotation.z = -0.3;
    group.add(rLeg);

    const lLeg = createMinecraftBox(16, 2, 2, 18, 0, canonW, canonH, true, mat);
    lLeg.position.set(8 * scale, 1 * scale, zOffset);
    lLeg.rotation.z = 0.3;
    group.add(lLeg);
  }

  return group;
}

// 16. 3D Wolf / Dog Model
export function createWolfMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.07;
  const canonW = 64;
  const canonH = 32;

  const head = createMinecraftBox(6, 6, 4, 0, 0, canonW, canonH, false, mat);
  head.position.set(0, 5.5 * scale, -7 * scale);
  group.add(head);

  const snout = createMinecraftBox(3, 3, 4, 0, 10, canonW, canonH, false, mat);
  snout.position.set(0, 4.5 * scale, -10 * scale);
  group.add(snout);

  const rEar = createMinecraftBox(2, 2, 1, 16, 14, canonW, canonH, false, mat);
  rEar.position.set(-2 * scale, 9 * scale, -6 * scale);
  group.add(rEar);

  const lEar = createMinecraftBox(2, 2, 1, 16, 14, canonW, canonH, true, mat);
  lEar.position.set(2 * scale, 9 * scale, -6 * scale);
  group.add(lEar);

  const mane = createMinecraftBox(8, 6, 7, 21, 0, canonW, canonH, false, mat);
  mane.position.set(0, 4 * scale, -3 * scale);
  group.add(mane);

  const body = createMinecraftBox(6, 9, 6, 18, 14, canonW, canonH, false, mat);
  body.position.set(0, 3 * scale, 3 * scale);
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const legs = [
    [-2 * scale, -5 * scale, -4 * scale],
    [2 * scale, -5 * scale, -4 * scale],
    [-2 * scale, -5 * scale, 6 * scale],
    [2 * scale, -5 * scale, 6 * scale]
  ];
  legs.forEach(p => {
    const leg = createMinecraftBox(2, 8, 2, 0, 18, canonW, canonH, false, mat);
    leg.position.set(...p);
    group.add(leg);
  });

  const tail = createMinecraftBox(2, 8, 2, 9, 18, canonW, canonH, false, mat);
  tail.position.set(0, 3 * scale, 8 * scale);
  tail.rotation.x = -Math.PI / 4;
  group.add(tail);

  return group;
}

// 17. 3D Iron Golem Model
export function createIronGolemMesh(texture, tw = 128, th = 128) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.045;
  const canonW = 128;
  const canonH = 128;

  const head = createMinecraftBox(8, 10, 8, 0, 0, canonW, canonH, false, mat);
  head.position.set(0, 16 * scale, -2 * scale);
  group.add(head);

  const nose = createMinecraftBox(2, 4, 2, 24, 0, canonW, canonH, false, mat);
  nose.position.set(0, 14 * scale, -7 * scale);
  group.add(nose);

  const torso = createMinecraftBox(18, 12, 11, 0, 40, canonW, canonH, false, mat);
  torso.position.set(0, 5 * scale, 0);
  group.add(torso);

  const waist = createMinecraftBox(9, 5, 6, 0, 70, canonW, canonH, false, mat);
  waist.position.set(0, -3.5 * scale, 0);
  group.add(waist);

  const rArm = createMinecraftBox(4, 30, 6, 60, 21, canonW, canonH, false, mat);
  rArm.position.set(-12 * scale, 2 * scale, 0);
  group.add(rArm);

  const lArm = createMinecraftBox(4, 30, 6, 60, 58, canonW, canonH, false, mat);
  lArm.position.set(12 * scale, 2 * scale, 0);
  group.add(lArm);

  const rLeg = createMinecraftBox(6, 16, 5, 37, 0, canonW, canonH, false, mat);
  rLeg.position.set(-4.5 * scale, -14 * scale, 0);
  group.add(rLeg);

  const lLeg = createMinecraftBox(6, 16, 5, 60, 0, canonW, canonH, false, mat);
  lLeg.position.set(4.5 * scale, -14 * scale, 0);
  group.add(lLeg);

  return group;
}

// 18. 3D Slime Model
export function createSlimeMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const scale = 0.09;
  const canonW = 64;
  const canonH = 32;

  const outerMat = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    opacity: 0.65,
    roughness: 0.1,
    metalness: 0.1
  });

  const innerMat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.5
  });

  const outer = createMinecraftBox(12, 12, 12, 0, 0, canonW, canonH, false, outerMat);
  group.add(outer);

  const inner = createMinecraftBox(6, 6, 6, 0, 16, canonW, canonH, false, innerMat);
  group.add(inner);

  return group;
}

// 19. 3D Chicken Model
export function createChickenMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.08;
  const canonW = 64;
  const canonH = 32;

  const head = createMinecraftBox(4, 6, 3, 0, 0, canonW, canonH, false, mat);
  head.position.set(0, 6 * scale, -4 * scale);
  group.add(head);

  const bill = createMinecraftBox(4, 2, 2, 14, 0, canonW, canonH, false, mat);
  bill.position.set(0, 5 * scale, -6 * scale);
  group.add(bill);

  const wattle = createMinecraftBox(2, 2, 2, 14, 4, canonW, canonH, false, mat);
  wattle.position.set(0, 3 * scale, -5 * scale);
  group.add(wattle);

  const body = createMinecraftBox(6, 8, 6, 0, 9, canonW, canonH, false, mat);
  body.position.set(0, 1 * scale, 0);
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const rWing = createMinecraftBox(1, 4, 6, 24, 13, canonW, canonH, false, mat);
  rWing.position.set(-3.5 * scale, 2 * scale, 0);
  group.add(rWing);

  const lWing = createMinecraftBox(1, 4, 6, 24, 13, canonW, canonH, true, mat);
  lWing.position.set(3.5 * scale, 2 * scale, 0);
  group.add(lWing);

  const rLeg = createMinecraftBox(3, 5, 3, 26, 0, canonW, canonH, false, mat);
  rLeg.position.set(-1.5 * scale, -5.5 * scale, 1 * scale);
  group.add(rLeg);

  const lLeg = createMinecraftBox(3, 5, 3, 26, 0, canonW, canonH, true, mat);
  lLeg.position.set(1.5 * scale, -5.5 * scale, 1 * scale);
  group.add(lLeg);

  return group;
}

// 20. 3D Chest Model
export function createChestMesh(texture, tw = 64, th = 64) {
  const group = new THREE.Group();
  const mat = createEntityMaterial(texture);
  const scale = 0.075;
  const canonW = 64;
  const canonH = 64;

  const base = createMinecraftBox(14, 10, 14, 0, 19, canonW, canonH, false, mat);
  base.position.y = -3 * scale;
  group.add(base);

  const lid = createMinecraftBox(14, 5, 14, 0, 0, canonW, canonH, false, mat);
  lid.position.y = 4.5 * scale;
  group.add(lid);

  const latch = createMinecraftBox(2, 4, 1, 0, 0, canonW, canonH, false, mat);
  latch.position.set(0, 3 * scale, -7.5 * scale);
  group.add(latch);

  return group;
}

// 21. Amethyst Crystal Bud & Cluster
export function createAmethystMesh(texture, isCluster = false) {
  const group = new THREE.Group();
  const width = isCluster ? 1.6 : 1.2;
  const height = isCluster ? 1.8 : 1.4;

  const mat = new THREE.MeshStandardMaterial({ 
    map: texture, 
    side: THREE.DoubleSide, 
    transparent: true,
    alphaTest: 0.15,
    roughness: 0.2,
    metalness: 0.3,
    emissive: new THREE.Color(0x4a1f75),
    emissiveIntensity: 0.45
  });

  for (let i = 0; i < 3; i++) {
    const geo = new THREE.PlaneGeometry(width, height);
    const plane = new THREE.Mesh(geo, mat);
    plane.rotation.y = (i * Math.PI) / 3;
    plane.position.y = 0.1;
    group.add(plane);
  }

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1f162b, roughness: 0.8 });
  const baseGeo = new THREE.BoxGeometry(0.8, 0.15, 0.8);
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = -height / 2 + 0.1;
  group.add(base);

  return group;
}

// 22. Cross Plant Model (flowers, saplings, tall grass, mushrooms)
export function createCrossPlantMesh(texture) {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1.4, 1.4);
  const mat = new THREE.MeshStandardMaterial({ 
    map: texture, 
    side: THREE.DoubleSide, 
    transparent: true,
    alphaTest: 0.1,
    roughness: 0.6
  });

  const p1 = new THREE.Mesh(geo, mat);
  p1.rotation.y = Math.PI / 4;
  group.add(p1);

  const p2 = new THREE.Mesh(geo, mat);
  p2.rotation.y = -Math.PI / 4;
  group.add(p2);

  return group;
}

// 23. Voxel 3D Item Extrusion
export function createVoxelItemMesh(imageData, width, height, hasEnchantment = false) {
  const group = new THREE.Group();
  const maxDim = Math.max(width, height);
  const pixelSize = 1.8 / maxDim;
  const depth = pixelSize * 1.2;

  const geometry = new THREE.BoxGeometry(pixelSize, pixelSize, depth);
  const materialCache = new Map();
  const data = imageData.data;

  const offsetX = -(width * pixelSize) / 2;
  const offsetY = (height * pixelSize) / 2;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      if (a < 15) continue;

      const hex = (r << 16) | (g << 8) | b;
      let mat = materialCache.get(hex);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.35,
          metalness: 0.15,
          emissive: hasEnchantment ? new THREE.Color(0x8822ee) : new THREE.Color(0x000000),
          emissiveIntensity: hasEnchantment ? 0.45 : 0
        });
        materialCache.set(hex, mat);
      }

      const voxel = new THREE.Mesh(geometry, mat);
      voxel.position.set(
        offsetX + x * pixelSize + pixelSize / 2,
        offsetY - y * pixelSize - pixelSize / 2,
        0
      );
      group.add(voxel);
    }
  }

  group.rotation.z = -Math.PI / 8;
  return group;
}

// 24. Flat 2D Card
export function createFlat2DCardMesh(texture, width, height) {
  const group = new THREE.Group();
  const aspect = height / width;
  const cardWidth = 2.0;
  const cardHeight = cardWidth * aspect;

  const geo = new THREE.PlaneGeometry(cardWidth, cardHeight);
  const mat = new THREE.MeshBasicMaterial({ 
    map: texture, 
    transparent: true,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(geo, mat);
  group.add(mesh);
  return group;
}

// Part name alias map to resolve OptiFine CEM part names to official Minecraft Java bone pivots
const CEM_PART_ALIASES = {
  leg1: ['right_hind_leg', 'leg1', 'right_leg'],
  leg2: ['left_hind_leg', 'leg2', 'left_leg'],
  leg3: ['right_front_leg', 'right_middle_hind_leg', 'right_arm'],
  leg4: ['left_front_leg', 'left_middle_hind_leg', 'left_arm'],
  leg5: ['right_middle_front_leg'],
  leg6: ['left_middle_front_leg'],
  leg7: ['right_front_leg'],
  leg8: ['left_front_leg'],
  neck: ['body0', 'head_parts', 'neck', 'head'],
  body: ['body', 'body1'],
  head: ['head', 'head_parts'],
  front_left_leg: ['left_front_leg'],
  front_right_leg: ['right_front_leg'],
  back_left_leg: ['left_hind_leg'],
  back_right_leg: ['right_hind_leg']
};

export function resolveVanillaPivot(mobId, part) {
  if (!mobId || !vanillaMobModels[mobId]) return [0, 0, 0];
  const mob = vanillaMobModels[mobId];
  const p = {};
  function walk(node, name) {
    if (node.offset) p[name] = node.offset;
    if (node.children) {
      for (const [k, v] of Object.entries(node.children)) walk(v, k);
    }
  }
  walk(mob.layers[0].root, 'root');
  if (p[part]) return p[part];
  const aliases = CEM_PART_ALIASES[part] || [];
  for (const a of aliases) {
    if (p[a]) return p[a];
  }
  return [0, 0, 0];
}

// 25. Parse OptiFine / CEM / Fresh Animations / Blockbench JEM models with vanilla bone pivots
export function parseJEMModel(jemData, texture, texW = 64, texH = 64, mobId = null) {
  const root = new THREE.Group();
  const innerGroup = new THREE.Group();
  root.add(innerGroup);

  const canonW = jemData.textureSize ? jemData.textureSize[0] : texW;
  const canonH = jemData.textureSize ? jemData.textureSize[1] : texH;

  const mat = createEntityMaterial(texture);
  const scale = 0.075;

  function parsePart(part, parentGroup, isRootModel = false) {
    const partGroup = new THREE.Group();

    const invX = (part.invertAxis && part.invertAxis.includes('x')) ? -1 : 1;
    const invY = (part.invertAxis && part.invertAxis.includes('y')) ? -1 : 1;
    const invZ = (part.invertAxis && part.invertAxis.includes('z')) ? -1 : 1;

    // In OptiFine CEM, each root model part replaces a vanilla bone at its vanilla pivot point
    let posX = 0, posY = 0, posZ = 0;
    if (isRootModel && mobId) {
      const [vpX, vpY, vpZ] = resolveVanillaPivot(mobId, part.part);
      posX += vpX;
      posY += vpY;
      posZ += vpZ;
    }

    if (part.translate && Array.isArray(part.translate)) {
      posX += part.translate[0] * invX;
      posY += part.translate[1] * invY;
      posZ += part.translate[2] * invZ;
    }

    partGroup.position.set(posX * scale, -posY * scale, -posZ * scale);

    if (part.rotate && Array.isArray(part.rotate)) {
      partGroup.rotation.set(
        THREE.MathUtils.degToRad(part.rotate[0] * invX || 0),
        THREE.MathUtils.degToRad(-part.rotate[1] * invY || 0),
        THREE.MathUtils.degToRad(-part.rotate[2] * invZ || 0),
        'ZYX'
      );
    }

    if (part.boxes && Array.isArray(part.boxes)) {
      for (const box of part.boxes) {
        if (!box.coordinates) continue;
        let [x, y, z, w, h, d] = box.coordinates;
        const [u, v] = box.textureOffset || [0, 0];
        const mirror = !!(box.mirrorTexture === 'u' || part.mirrorTexture === 'u');

        // Apply box inflation for layered textures (eyes, overlay, clothing)
        const inflate = (box.sizeAdd || 0) * 2;
        w = Math.max(0.01, w + inflate);
        h = Math.max(0.01, h + inflate);
        d = Math.max(0.01, d + inflate);

        const mesh = createMinecraftBox(w, h, d, u, v, canonW, canonH, mirror, mat);
        mesh.position.set(
          (x + w / 2) * scale,
          (-y - h / 2) * scale,
          (-z - d / 2) * scale
        );
        partGroup.add(mesh);
      }
    }

    if (part.submodels && Array.isArray(part.submodels)) {
      for (const sub of part.submodels) {
        parsePart(sub, partGroup, false);
      }
    }

    parentGroup.add(partGroup);
  }

  if (jemData.models && Array.isArray(jemData.models)) {
    for (const m of jemData.models) {
      parsePart(m, innerGroup, true);
    }
  }

  // Auto-center and fit into viewport nicely
  innerGroup.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(innerGroup);
  const center = new THREE.Vector3();
  bbox.getCenter(center);
  const size = new THREE.Vector3();
  bbox.getSize(size);

  innerGroup.position.set(-center.x, -center.y, -center.z);

  const maxDim = Math.max(size.x, size.y, size.z);
  let fitScale = 1.0;
  if (maxDim > 2.4) {
    fitScale = 2.4 / maxDim;
  } else if (maxDim < 1.0 && maxDim > 0) {
    fitScale = 1.0 / maxDim;
  }
  root.scale.set(fitScale, fitScale, fitScale);

  return root;
}

// 26. Blockbench / Minecraft Block Model JSON parser
export function parseMinecraftBlockModel(jsonModel, texture) {
  const group = new THREE.Group();
  if (!jsonModel || !Array.isArray(jsonModel.elements)) return null;

  const mat = new THREE.MeshStandardMaterial({ 
    map: texture, 
    roughness: 0.6,
    transparent: true,
    alphaTest: 0.1
  });

  for (const elem of jsonModel.elements) {
    if (!elem.from || !elem.to) continue;
    const [fx, fy, fz] = elem.from;
    const [tx, ty, tz] = elem.to;

    const w = Math.abs(tx - fx) / 16;
    const h = Math.abs(ty - fy) / 16;
    const d = Math.abs(tz - fz) / 16;

    if (w <= 0 || h <= 0 || d <= 0) continue;

    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);

    const cx = (fx + tx) / 32 - 0.5;
    const cy = (fy + ty) / 32 - 0.5;
    const cz = (fz + tz) / 32 - 0.5;
    mesh.position.set(cx, cy, cz);

    if (elem.rotation && elem.rotation.origin && elem.rotation.angle) {
      const [ox, oy, oz] = elem.rotation.origin;
      const originX = ox / 16 - 0.5;
      const originY = oy / 16 - 0.5;
      const originZ = oz / 16 - 0.5;
      const axis = elem.rotation.axis || 'y';
      const rad = THREE.MathUtils.degToRad(elem.rotation.angle);

      mesh.position.sub(new THREE.Vector3(originX, originY, originZ));
      if (axis === 'x') mesh.rotation.x = rad;
      else if (axis === 'y') mesh.rotation.y = rad;
      else if (axis === 'z') mesh.rotation.z = rad;
      mesh.position.applyEuler(mesh.rotation);
      mesh.position.add(new THREE.Vector3(originX, originY, originZ));
    }

    group.add(mesh);
  }

  return group;
}

// 27. 3D Squid / Glow Squid Model (Canonical Minecraft 64x32 texture)
export function createSquidMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const scale = 0.07;
  const canonW = 64;
  const canonH = 32;
  const mat = createEntityMaterial(texture);

  // Body: 12 x 16 x 12 at [0, 0]
  const body = createMinecraftBox(12, 16, 12, 0, 0, canonW, canonH, false, mat);
  body.position.y = 6 * scale;
  group.add(body);

  // 8 Tentacles: 2 x 18 x 2 at [48, 0]
  const radius = 4.5 * scale;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const tentacle = createMinecraftBox(2, 18, 2, 48, 0, canonW, canonH, false, mat);
    tentacle.position.set(x, -11 * scale, z);
    tentacle.rotation.y = angle;
    group.add(tentacle);
  }

  return group;
}

// 28. 3D Guardian / Elder Guardian Model (Canonical Minecraft 64x64 texture)
export function createGuardianMesh(texture, tw = 64, th = 64) {
  const group = new THREE.Group();
  const scale = 0.07;
  const canonW = 64;
  const canonH = 64;
  const mat = createEntityMaterial(texture);

  // Body: 12 x 12 x 12 at [0, 0]
  const body = createMinecraftBox(12, 12, 12, 0, 0, canonW, canonH, false, mat);
  group.add(body);

  // Eye: 2 x 4 x 1 at [8, 0]
  const eye = createMinecraftBox(2, 4, 1, 8, 0, canonW, canonH, false, mat);
  eye.position.set(0, 0, -6.1 * scale);
  group.add(eye);

  // Tail Segments 1 & 2
  const tail1 = createMinecraftBox(4, 4, 8, 40, 0, canonW, canonH, false, mat);
  tail1.position.set(0, 0, 10 * scale);
  group.add(tail1);

  const tail2 = createMinecraftBox(3, 3, 8, 0, 54, canonW, canonH, false, mat);
  tail2.position.set(0, 0, 17 * scale);
  group.add(tail2);

  // 12 Spikes protruding outward from the body
  const spikeOffsets = [
    [0, 8, 0], [0, -8, 0], [8, 0, 0], [-8, 0, 0],
    [5, 5, -5], [-5, 5, -5], [5, -5, -5], [-5, -5, -5],
    [5, 5, 5], [-5, 5, 5], [5, -5, 5], [-5, -5, 5]
  ];
  spikeOffsets.forEach(([sx, sy, sz]) => {
    const spike = createMinecraftBox(2, 6, 2, 0, 0, canonW, canonH, false, mat, 2, 4, 2);
    spike.position.set(sx * scale, sy * scale, sz * scale);
    group.add(spike);
  });

  return group;
}

// 29. 3D Fish Model (Salmon & Cod - 32x32 texture)
export function createFishMesh(texture, tw = 32, th = 32, isCod = false) {
  const group = new THREE.Group();
  const scale = 0.085;
  const canonW = 32;
  const canonH = 32;
  const mat = createEntityMaterial(texture);

  if (isCod) {
    // Cod: Body 2 x 4 x 7 at [0, 0]
    const body = createMinecraftBox(2, 4, 7, 0, 0, canonW, canonH, false, mat);
    group.add(body);
    // Head: 2 x 4 x 3 at [11, 0]
    const head = createMinecraftBox(2, 4, 3, 11, 0, canonW, canonH, false, mat);
    head.position.set(0, 0, -4.5 * scale);
    group.add(head);
    // Tail fin: 0.2 x 4 x 4 at [22, 3]
    const fin = createMinecraftBox(0.2, 4, 4, 22, 3, canonW, canonH, false, mat);
    fin.position.set(0, 0, 5 * scale);
    group.add(fin);
  } else {
    // Salmon: Body 2 x 5 x 8 at [0, 0]
    const body = createMinecraftBox(2, 5, 8, 0, 0, canonW, canonH, false, mat);
    group.add(body);
    // Head: 2 x 4 x 4 at [0, 13]
    const head = createMinecraftBox(2, 4, 4, 0, 13, canonW, canonH, false, mat);
    head.position.set(0, -0.5 * scale, -5.5 * scale);
    group.add(head);
    // Tail fin: 0.2 x 5 x 5 at [20, 10]
    const fin = createMinecraftBox(0.2, 5, 5, 20, 10, canonW, canonH, false, mat);
    fin.position.set(0, 0, 6 * scale);
    group.add(fin);
  }

  return group;
}

// 30. 3D Llama Side Chests (equipment/llama_chests.png)
export function createLlamaChestMesh(texture, tw = 64, th = 32) {
  const group = new THREE.Group();
  const scale = 0.075;
  const canonW = 64;
  const canonH = 32;
  const mat = createEntityMaterial(texture);

  // Left chest: 8 x 8 x 3
  const chestL = createMinecraftBox(8, 8, 3, 0, 0, canonW, canonH, false, mat);
  chestL.position.set(-6 * scale, 0, 0);
  group.add(chestL);

  // Right chest: 8 x 8 x 3
  const chestR = createMinecraftBox(8, 8, 3, 0, 0, canonW, canonH, true, mat);
  chestR.position.set(6 * scale, 0, 0);
  group.add(chestR);

  return group;
}

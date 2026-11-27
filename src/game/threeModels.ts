import * as THREE from 'three';
import { createOvalTrackLUT3D, OvalTrackLUT3D, sampleTrack3D } from './trackGeometry';

export interface FreightPalette {
  name: string;
  locoBody: number;
  locoRoof: number;
  wagonRust: number;
  wagonGreen: number;
}

export const FREIGHT_PALETTES: FreightPalette[] = [
  {
    name: 'UzTE Mainline',
    locoBody: 0xb92b24, // Classic crimson mainline diesel (photo 1)
    locoRoof: 0x2a3038,
    wagonRust: 0xa64e39, // Weathered terracotta gondola (photo 2)
    wagonGreen: 0x1e4d3b, // Deep freight green gondola (photo 1)
  },
  {
    name: 'Steel Heavy',
    locoBody: 0x991b1b,
    locoRoof: 0x1f2937,
    wagonRust: 0x9a4431,
    wagonGreen: 0x215241,
  },
  {
    name: 'Cobalt Express',
    locoBody: 0x1d4e89,
    locoRoof: 0x262f3b,
    wagonRust: 0xa64e39,
    wagonGreen: 0x1e4d3b,
  },
  {
    name: 'Industrial Emerald',
    locoBody: 0x14533b,
    locoRoof: 0x242a30,
    wagonRust: 0xa64e39,
    wagonGreen: 0x2c4c3e,
  },
];

export interface LocomotiveRig {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  cargoMeshes: THREE.Mesh[];
  exhaustWorldOffset: THREE.Vector3;
}

export interface WagonRig {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  cargoMeshes: THREE.Mesh[];
}

export interface OlishStationRig {
  group: THREE.Group;
  stackMeshes: THREE.Mesh[];
  craneTrolley: THREE.Group;
  dockTopCenter: THREE.Vector3;
  conveyorStartX: number;
  conveyorEndX: number;
  conveyorY: number;
  conveyorZ: number;
}

export interface SotishStationRig {
  group: THREE.Group;
  bayLight: THREE.PointLight;
}

export interface YardEnvironmentRig {
  group: THREE.Group;
  olishStation: OlishStationRig;
  sotishStation: SotishStationRig;
  sharedCargoMat: THREE.MeshStandardMaterial;
}

export interface GhostYardRig {
  group: THREE.Group;
  signMesh: THREE.Mesh;
  signMat: THREE.MeshStandardMaterial;
  hitProxy: THREE.Mesh;
}

export interface ProceduralTextures {
  ground: THREE.CanvasTexture;
  gravel: THREE.CanvasTexture;
  timber: THREE.CanvasTexture;
  chevron: THREE.CanvasTexture;
  corrugated: THREE.CanvasTexture;
  maxAnisotropy: number;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const applySettings = (tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  // 1. Ground terrain texture (dry steppe grass & gravel earth like the reference photo!)
  const gCanvas = document.createElement('canvas');
  gCanvas.width = 256;
  gCanvas.height = 256;
  const gCtx = gCanvas.getContext('2d')!;
  gCtx.fillStyle = '#7c7b5c';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 1 + Math.random() * 3;
    const shade = Math.random();
    gCtx.fillStyle =
      shade < 0.35
        ? 'rgba(92, 99, 68, 0.45)'
        : shade < 0.7
          ? 'rgba(138, 132, 98, 0.38)'
          : 'rgba(110, 102, 78, 0.3)';
    gCtx.fillRect(x, y, s, s);
  }
  const ground = applySettings(new THREE.CanvasTexture(gCanvas), 34, 48);

  // 2. Crushed granite gravel ballast texture
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 256;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#7b8087';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1 + Math.random() * 2.5;
    const v = 90 + Math.floor(Math.random() * 80);
    bCtx.fillStyle = `rgb(${v}, ${v + 1}, ${v + 3})`;
    bCtx.fillRect(x, y, r, r);
  }
  const gravel = applySettings(new THREE.CanvasTexture(bCanvas), 26, 2);

  // 3. Strapped freight / timber crate texture
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 256;
  tCanvas.height = 256;
  const tCtx = tCanvas.getContext('2d')!;
  tCtx.fillStyle = '#bd8449';
  tCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    const y0 = row * 64;
    tCtx.fillStyle = row % 2 === 0 ? '#c48c50' : '#b2783e';
    tCtx.fillRect(0, y0, 256, 61);
    tCtx.fillStyle = '#5c3614';
    tCtx.fillRect(0, y0 + 61, 256, 3);
    tCtx.strokeStyle = 'rgba(84, 46, 16, 0.28)';
    tCtx.lineWidth = 1.5;
    for (let g = 0; g < 9; g++) {
      const gy = y0 + 6 + g * 6;
      tCtx.beginPath();
      tCtx.moveTo(0, gy);
      tCtx.bezierCurveTo(85, gy + 2, 170, gy - 2, 256, gy);
      tCtx.stroke();
    }
  }
  tCtx.fillStyle = '#202429';
  tCtx.fillRect(32, 0, 12, 256);
  tCtx.fillRect(212, 0, 12, 256);
  const timber = applySettings(new THREE.CanvasTexture(tCanvas), 1, 1);

  // 4. Hazard chevron stripes
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 128;
  cCanvas.height = 128;
  const cCtx = cCanvas.getContext('2d')!;
  cCtx.fillStyle = '#eab308';
  cCtx.fillRect(0, 0, 128, 128);
  cCtx.fillStyle = '#18181b';
  for (let i = -128; i < 256; i += 32) {
    cCtx.beginPath();
    cCtx.moveTo(i, 0);
    cCtx.lineTo(i + 16, 0);
    cCtx.lineTo(i - 48, 128);
    cCtx.lineTo(i - 64, 128);
    cCtx.closePath();
    cCtx.fill();
  }
  const chevron = applySettings(new THREE.CanvasTexture(cCanvas), 2, 1);

  // 5. Corrugated industrial steel wall texture
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 256;
  sCanvas.height = 256;
  const sCtx = sCanvas.getContext('2d')!;
  for (let x = 0; x < 256; x += 16) {
    sCtx.fillStyle = (x / 16) % 2 === 0 ? '#5b6670' : '#4a545d';
    sCtx.fillRect(x, 0, 8, 256);
    sCtx.fillStyle = '#3c454e';
    sCtx.fillRect(x + 8, 0, 8, 256);
  }
  const corrugated = applySettings(new THREE.CanvasTexture(sCanvas), 3, 1);

  return { ground, gravel, timber, chevron, corrugated, maxAnisotropy };
}

export function createSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 160);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillRect(0, 142, 512, 18);

  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 24, 496, 112);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 50px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 66);

  ctx.fillStyle = '#fde047';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 256, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildHeavyBogie(
  wheelMat: THREE.Material,
  frameMat: THREE.Material,
  wheelsOut: THREE.Mesh[],
  threeAxle = false
): THREE.Group {
  const bogie = new THREE.Group();

  const frameLen = threeAxle ? 1.82 : 1.38;
  const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.2, frameLen), frameMat);
  sideFrame.position.y = 0.26;
  sideFrame.castShadow = true;
  bogie.add(sideFrame);

  const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.11, 16);
  wheelGeo.rotateZ(Math.PI / 2);

  const flangeGeo = new THREE.CylinderGeometry(0.255, 0.255, 0.03, 16);
  flangeGeo.rotateZ(Math.PI / 2);

  const axleGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.26, 10);
  axleGeo.rotateZ(Math.PI / 2);

  const zOffsets = threeAxle ? [-0.66, 0, 0.66] : [-0.46, 0.46];
  for (const zOff of zOffsets) {
    const axle = new THREE.Mesh(axleGeo, frameMat);
    axle.position.set(0, 0.22, zOff);
    bogie.add(axle);

    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(side * 0.54, 0.22, zOff);
      wheel.castShadow = true;
      bogie.add(wheel);
      wheelsOut.push(wheel);

      const flange = new THREE.Mesh(flangeGeo, wheelMat);
      flange.position.set(side * 0.49, 0.22, zOff);
      bogie.add(flange);
    }
  }

  return bogie;
}

/**
 * Mainline crimson boxy freight locomotive inspired by reference photo 1 (TE10/VL80 style):
 * - Flat/slightly sloped twin-windshield front face
 * - Bold white horizontal front stripe
 * - Central round upper searchlight + twin rectangular lower headlights + buffer skirt
 * - Chamfered dark charcoal roof with vents, exhaust & twin heavy 3-axle bogies
 */
export function buildFreightLocomotive(
  paletteIndex: number,
  textures: ProceduralTextures,
  trainId: number,
  stage: number
): LocomotiveRig {
  const palette = FREIGHT_PALETTES[paletteIndex % FREIGHT_PALETTES.length];
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    roughness: 0.55,
    metalness: 0.72,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x646c75,
    roughness: 0.28,
    metalness: 0.88,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: palette.locoBody,
    roughness: 0.44,
    metalness: 0.24,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0x7c1d18,
    roughness: 0.52,
    metalness: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: palette.locoRoof,
    roughness: 0.55,
    metalness: 0.48,
  });
  const whiteBandMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.35,
    metalness: 0.1,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f1b24,
    roughness: 0.08,
    metalness: 0.92,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 1.8,
    roughness: 0.1,
  });

  // 1. Twin 3-Axle Heavy Mainline Bogies + Fuel Tank
  const frontBogie = buildHeavyBogie(wheelMat, frameMat, wheels, true);
  frontBogie.position.set(0, 0, 1.38);
  group.add(frontBogie);

  const rearBogie = buildHeavyBogie(wheelMat, frameMat, wheels, true);
  rearBogie.position.set(0, 0, -1.38);
  group.add(rearBogie);

  const fuelTank = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.36, 1.35), frameMat);
  fuelTank.position.set(0, 0.3, 0);
  fuelTank.castShadow = true;
  group.add(fuelTank);

  // 2. Heavy Underframe & Buffer Skirts (Snowplow apron in front)
  const underframe = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.24, 4.75), frameMat);
  underframe.position.set(0, 0.54, 0);
  underframe.castShadow = true;
  group.add(underframe);

  const frontSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.32, 0.22), frameMat);
  frontSkirt.position.set(0, 0.36, 2.34);
  frontSkirt.castShadow = true;
  group.add(frontSkirt);

  const rearCoupler = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.34), frameMat);
  rearCoupler.position.set(0, 0.48, -2.48);
  group.add(rearCoupler);

  // 3. Full-Width Boxy Mainline Carbody (like TE10 / VL80 in photo 1)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.24, 4.62), bodyMat);
  mainBody.position.set(0, 1.26, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  // Bold white horizontal front stripe & wraparound nose band (photo 1!)
  const frontWhiteBand = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.24, 0.42), whiteBandMat);
  frontWhiteBand.position.set(0, 1.18, 2.14);
  group.add(frontWhiteBand);

  // Side white accent stripe along length
  const sideWhiteStripe = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.1, 4.5), whiteBandMat);
  sideWhiteStripe.position.set(0, 0.88, 0);
  group.add(sideWhiteStripe);

  // Corrugated side radiator/louver panels
  for (let zPos = -1.6; zPos <= 0.8; zPos += 0.6) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.55, 0.42), ribMat);
    louver.position.set(0, 1.42, zPos);
    group.add(louver);
  }

  // 4. Front Cab Twin Windshields + Center Searchlight + Twin Lower Headlights
  for (const xSign of [-0.36, 0.36]) {
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.06), glassMat);
    windshield.position.set(xSign, 1.62, 2.31);
    group.add(windshield);

    // Side cab windows
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.58), glassMat);
    sideWin.position.set(Math.sign(xSign) * 0.76, 1.62, 1.85);
    group.add(sideWin);

    // Lower rectangular headlights (photo 1!)
    const lowerLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.06), headlightMat);
    lowerLight.position.set(Math.sign(xSign) * 0.52, 0.94, 2.32);
    group.add(lowerLight);
  }

  // Central round upper searchlight (photo 1!)
  const upperLight = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14), headlightMat);
  upperLight.rotation.x = Math.PI / 2;
  upperLight.position.set(0, 1.38, 2.32);
  group.add(upperLight);

  // Front coupler pocket
  const frontPocket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.16), frameMat);
  frontPocket.position.set(0, 0.74, 2.34);
  group.add(frontPocket);

  // 5. Chamfered Dark Charcoal Roof + Dynamic Brake Resistors & Exhaust Stacks
  const roofBase = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.18, 4.46), roofMat);
  roofBase.position.set(0, 1.97, 0);
  roofBase.castShadow = true;
  group.add(roofBase);

  const roofCrown = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.16, 4.18), roofMat);
  roofCrown.position.set(0, 2.12, -0.05);
  roofCrown.castShadow = true;
  group.add(roofCrown);

  // Roof vent boxes / cooling fans & insulators
  for (const zPos of [-1.45, -0.45, 0.55]) {
    const fanHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.12, 12), frameMat);
    fanHousing.position.set(0, 2.24, zPos);
    group.add(fanHousing);
  }

  // Exhaust stack
  const exhaust = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.36), frameMat);
  exhaust.position.set(0, 2.26, -0.95);
  group.add(exhaust);

  // Roof horn
  const horn = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.24), frameMat);
  horn.position.set(0, 2.24, 1.75);
  group.add(horn);

  // Optional tiny roof cargo rack slots (locoCapacity = 2)
  const cargoMat = new THREE.MeshStandardMaterial({
    map: textures.timber,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.1,
  });
  const cargoMeshes: THREE.Mesh[] = [];
  const cargoGeo = new THREE.BoxGeometry(0.86, 0.26, 0.75);
  for (let i = 0; i < 2; i++) {
    const cm = new THREE.Mesh(cargoGeo, cargoMat);
    cm.position.set(0, 2.34 + i * 0.28, -1.85);
    cm.visible = false;
    group.add(cm);
    cargoMeshes.push(cm);
  }

  // Raycast click proxy
  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 2.5, 4.9),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.set(0, 1.25, 0);
  hitProxy.userData = { kind: 'train', trainId, stage };
  hitProxy.layers.set(1);
  group.add(hitProxy);

  return {
    group,
    wheels,
    cargoMeshes,
    exhaustWorldOffset: new THREE.Vector3(0, 2.42, -0.95),
  };
}

/**
 * Tall Ribbed Open-Top Freight Gondola ("Poluvagon") matching photo 2 (image_8f4cdba7.png):
 * - Alternating weathered terracotta-rust & freight forest-green steel body
 * - Tall exterior vertical steel ribs (stanchions), top flange rim, end ladders, corner brake wheel
 * - Twin dark 2-axle bogies
 * - 12 tall heaped cargo slots inside stacking right above the top rim!
 */
export function buildFreightWagon(
  paletteIndex: number,
  wagonIndex: number,
  textures: ProceduralTextures,
  sharedCargoMat: THREE.MeshStandardMaterial
): WagonRig {
  const palette = FREIGHT_PALETTES[paletteIndex % FREIGHT_PALETTES.length];
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  // Alternate between rust-red and deep green gondolas like photo 1 & 2!
  const wagonColor = wagonIndex % 2 === 0 ? palette.wagonRust : palette.wagonGreen;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x181c21,
    roughness: 0.52,
    metalness: 0.75,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x646c75,
    roughness: 0.28,
    metalness: 0.88,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: wagonColor,
    roughness: 0.62,
    metalness: 0.34,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: wagonColor,
    roughness: 0.55,
    metalness: 0.45,
  });
  const brakeWheelMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.45,
    metalness: 0.4,
  });

  // 1. Twin 2-Axle Bogies
  const frontBogie = buildHeavyBogie(wheelMat, frameMat, wheels, false);
  frontBogie.position.set(0, 0, 1.18);
  group.add(frontBogie);

  const rearBogie = buildHeavyBogie(wheelMat, frameMat, wheels, false);
  rearBogie.position.set(0, 0, -1.18);
  group.add(rearBogie);

  // 2. Heavy Steel Underframe Sill & Couplers
  const sill = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.2, 3.74), frameMat);
  sill.position.set(0, 0.48, 0);
  sill.castShadow = true;
  group.add(sill);

  const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 3.6), frameMat);
  floorDeck.position.set(0, 0.6, 0);
  floorDeck.receiveShadow = true;
  group.add(floorDeck);

  for (const zSign of [-1, 1]) {
    const coup = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.32), frameMat);
    coup.position.set(0, 0.46, zSign * 1.98);
    group.add(coup);
  }

  // 3. Tall Gondola Walls (Photo 2 proportions!)
  const wallH = 1.24;
  const wallCenterY = 0.62 + wallH / 2;

  const sideWallGeo = new THREE.BoxGeometry(0.08, wallH, 3.64);
  const topRimGeo = new THREE.BoxGeometry(0.13, 0.09, 3.68);
  const ribGeo = new THREE.BoxGeometry(0.08, wallH + 0.04, 0.11);

  for (const xSign of [-1, 1]) {
    const sw = new THREE.Mesh(sideWallGeo, wallMat);
    sw.position.set(xSign * 0.68, wallCenterY, 0);
    sw.castShadow = true;
    sw.receiveShadow = true;
    group.add(sw);

    // Top flange rim
    const rim = new THREE.Mesh(topRimGeo, ribMat);
    rim.position.set(xSign * 0.68, 0.62 + wallH + 0.02, 0);
    group.add(rim);

    // 7 exterior vertical steel ribs along each side wall (photo 2!)
    for (let r = 0; r < 7; r++) {
      const zRib = -1.62 + r * 0.54;
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(xSign * 0.73, wallCenterY, zRib);
      rib.castShadow = true;
      group.add(rib);
    }
  }

  // End walls
  const endWallGeo = new THREE.BoxGeometry(1.42, wallH, 0.09);
  for (const zSign of [-1, 1]) {
    const ew = new THREE.Mesh(endWallGeo, wallMat);
    ew.position.set(0, wallCenterY, zSign * 1.8);
    ew.castShadow = true;
    group.add(ew);
  }

  // Corner red brake handwheel (photo 2!)
  const brakeWheel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 8, 14), brakeWheelMat);
  brakeWheel.rotation.y = Math.PI / 2;
  brakeWheel.position.set(0.75, 0.76, -1.66);
  group.add(brakeWheel);

  // 4. Tall Stacked Cargo inside the Gondola (2 cols x 6 vertical tiers = 12 cargo slots!)
  // Rises from y=0.80 up to y=2.65 (towering cleanly above the 1.88 gondola rim!)
  const cargoMeshes: THREE.Mesh[] = [];
  const bundleGeo = new THREE.BoxGeometry(0.57, 0.32, 3.36);

  for (let i = 0; i < 12; i++) {
    const col = i % 2;
    const tier = Math.floor(i / 2); // 0..5 vertical layers!
    const mesh = new THREE.Mesh(bundleGeo, sharedCargoMat);
    mesh.position.set(col === 0 ? -0.3 : 0.3, 0.8 + tier * 0.33, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = false;
    group.add(mesh);
    cargoMeshes.push(mesh);
  }

  void textures;
  return { group, wheels, cargoMeshes };
}

export function buildOlishJoyiStation(
  cx: number,
  cz: number,
  rz: number,
  textures: ProceduralTextures,
  sharedCargoMat: THREE.MeshStandardMaterial,
  stage: number
): OlishStationRig {
  const group = new THREE.Group();
  const dockZ = cz - rz - 2.95;
  const dockX = cx;

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.86,
    metalness: 0.08,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.42,
    metalness: 0.78,
  });
  const gantryYellowMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.38,
    metalness: 0.45,
  });
  const beltMat = new THREE.MeshStandardMaterial({
    color: 0x22272e,
    roughness: 0.75,
    metalness: 0.2,
  });

  // 1. Massive Concrete Staging Yard Apron
  const apron = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.48, 4.2), concreteMat);
  apron.position.set(dockX, 0.24, dockZ);
  apron.receiveShadow = true;
  apron.castShadow = true;
  group.add(apron);

  // 2. Rapid Conveyor Bridge from Left Mill -> Olish Joyi Dock
  const conveyorStartX = -34;
  const conveyorEndX = dockX - 6.4;
  const conveyorLen = conveyorEndX - conveyorStartX;
  const conveyorCenterX = (conveyorStartX + conveyorEndX) / 2;
  const conveyorY = 0.68;
  const conveyorZ = dockZ;

  const beltBed = new THREE.Mesh(new THREE.BoxGeometry(conveyorLen, 0.24, 1.65), steelMat);
  beltBed.position.set(conveyorCenterX, conveyorY - 0.12, conveyorZ);
  beltBed.castShadow = true;
  group.add(beltBed);

  const beltSurface = new THREE.Mesh(new THREE.BoxGeometry(conveyorLen, 0.06, 1.36), beltMat);
  beltSurface.position.set(conveyorCenterX, conveyorY + 0.02, conveyorZ);
  group.add(beltSurface);

  const legGeo = new THREE.BoxGeometry(0.24, 0.56, 1.4);
  for (let lx = conveyorStartX + 2; lx < conveyorEndX; lx += 4.5) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, 0.28, conveyorZ);
    leg.castShadow = true;
    group.add(leg);
  }

  // Sawmill / Intake Warehouse at left end
  const millShed = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 3.4, 3.8),
    new THREE.MeshStandardMaterial({
      map: textures.corrugated,
      roughness: 0.6,
      metalness: 0.55,
    })
  );
  millShed.position.set(conveyorStartX + 1.2, 1.7, conveyorZ);
  millShed.castShadow = true;
  millShed.receiveShadow = true;
  group.add(millShed);

  // 3. Tall Heavy Gantry Crane straddling Dock & Top Railway Track (elevated clearance for tall piles!)
  const railZ = cz - rz;
  const craneSpanZ = Math.abs(dockZ - railZ) + 2.8;
  const craneCenterZ = (dockZ + railZ) / 2 - 0.25;

  const legGeoTall = new THREE.BoxGeometry(0.4, 5.8, 0.4);
  for (const lx of [dockX - 6.2, dockX + 6.2]) {
    for (const lz of [dockZ - 1.8, railZ + 1.35]) {
      const col = new THREE.Mesh(legGeoTall, gantryYellowMat);
      col.position.set(lx, 2.9, lz);
      col.castShadow = true;
      group.add(col);
    }
  }

  const beamGeo = new THREE.BoxGeometry(13.2, 0.52, 0.45);
  for (const bz of [craneCenterZ - craneSpanZ * 0.24, craneCenterZ + craneSpanZ * 0.24]) {
    const beam = new THREE.Mesh(beamGeo, gantryYellowMat);
    beam.position.set(dockX, 5.85, bz);
    beam.castShadow = true;
    group.add(beam);
  }

  const craneTrolley = new THREE.Group();
  craneTrolley.position.set(dockX, 5.75, craneCenterZ);
  const trolleyBody = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 2.8), steelMat);
  trolleyBody.castShadow = true;
  craneTrolley.add(trolleyBody);
  const hoistCable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 8), steelMat);
  hoistCable.position.set(0, -0.95, 0);
  craneTrolley.add(hoistCable);
  group.add(craneTrolley);

  const signTex = createSignTexture(
    'OLISH JOYI',
    `${stage}-BOSQICH YUK OMBORI`,
    '#18181b',
    '#d97706',
    textures.maxAnisotropy
  );
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 1.45, 0.16),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35, metalness: 0.2 })
  );
  signMesh.position.set(dockX, 6.72, railZ + 1.35);
  signMesh.castShadow = true;
  group.add(signMesh);

  // 4. Towering 108-Slot Cargo Pile (6 cols x 3 rows x 6 tiers high!)
  const stackMeshes: THREE.Mesh[] = [];
  const stackGeo = new THREE.BoxGeometry(1.75, 0.46, 0.92);
  const cols = 6;
  const rows = 3;
  const perTier = cols * rows; // 18 per tier -> 6 tiers = 108 stacked bundles!

  for (let i = 0; i < 108; i++) {
    const tier = Math.floor(i / perTier);
    const rem = i % perTier;
    const row = Math.floor(rem / cols);
    const col = rem % cols;

    const m = new THREE.Mesh(stackGeo, sharedCargoMat);
    m.position.set(
      dockX - 4.8 + col * 1.92,
      0.72 + tier * 0.47,
      dockZ - 1.05 + row * 1.05
    );
    m.castShadow = true;
    m.receiveShadow = true;
    m.visible = false;
    group.add(m);
    stackMeshes.push(m);
  }

  // Click raycast proxy
  const clickProxy = new THREE.Mesh(
    new THREE.BoxGeometry(40, 5.2, 5.0),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  clickProxy.position.set(dockX - 13, 2.2, dockZ);
  clickProxy.userData = { kind: 'olish', stage };
  clickProxy.layers.set(1);
  group.add(clickProxy);

  return {
    group,
    stackMeshes,
    craneTrolley,
    dockTopCenter: new THREE.Vector3(dockX, 1.8, dockZ),
    conveyorStartX,
    conveyorEndX,
    conveyorY,
    conveyorZ,
  };
}

export function buildSotishJoyiStation(
  cx: number,
  cz: number,
  rz: number,
  textures: ProceduralTextures,
  stage: number,
  cargoValue: number
): SotishStationRig {
  const group = new THREE.Group();
  const stationZ = cz + rz;
  const stationX = cx;

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x525860,
    roughness: 0.85,
    metalness: 0.1,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.corrugated,
    color: 0x9ca3af,
    roughness: 0.55,
    metalness: 0.52,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x164e3a,
    roughness: 0.48,
    metalness: 0.45,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.4,
    metalness: 0.78,
  });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.16, 4.9), concreteMat);
  pad.position.set(stationX, 0.04, stationZ);
  pad.receiveShadow = true;
  group.add(pad);

  // Tall portal clearance for tall gondola cargo!
  const wallGeo = new THREE.BoxGeometry(8.6, 3.6, 0.36);
  for (const zOff of [-1.95, 1.95]) {
    const w = new THREE.Mesh(wallGeo, wallMat);
    w.position.set(stationX, 1.86, stationZ + zOff);
    w.castShadow = true;
    w.receiveShadow = true;
    group.add(w);
  }

  const colGeo = new THREE.BoxGeometry(0.34, 3.7, 0.38);
  for (const xOff of [-4.2, 4.2]) {
    for (const zOff of [-1.85, 1.85]) {
      const col = new THREE.Mesh(colGeo, steelMat);
      col.position.set(stationX + xOff, 1.88, stationZ + zOff);
      col.castShadow = true;
      group.add(col);
    }
  }

  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.36, 4.6), roofMat);
  roof.position.set(stationX, 3.82, stationZ);
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  const signTex = createSignTexture(
    'SOTISH JOYI',
    `${stage}-BOSQICH · +${cargoValue} TANGA/YUK`,
    '#14532d',
    '#f59e0b',
    textures.maxAnisotropy
  );
  const roofSignMesh = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 1.45, 0.18),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35, metalness: 0.2 })
  );
  roofSignMesh.position.set(stationX, 4.68, stationZ + 1.92);
  roofSignMesh.castShadow = true;
  group.add(roofSignMesh);

  const bayLight = new THREE.PointLight(0xfbbf24, 1.8, 12, 2);
  bayLight.position.set(stationX, 3.25, stationZ);
  group.add(bayLight);

  return { group, bayLight };
}

/**
 * Builds one complete unlocked railway yard at vertical offset cz.
 */
export function buildYardInstance(
  stage: number,
  cz: number,
  rx: number,
  rz: number,
  cargoColor: number,
  textures: ProceduralTextures
): YardEnvironmentRig {
  const group = new THREE.Group();
  const lut = createOvalTrackLUT3D(0, cz, rx, rz);

  // 1. Gravel Ballast Bed
  const ballastPts: THREE.Vector3[] = [];
  for (let i = 0; i < 128; i++) {
    const theta = (i / 128) * Math.PI * 2;
    ballastPts.push(new THREE.Vector3(rx * Math.cos(theta), 0.02, cz + rz * Math.sin(theta)));
  }
  const trackCurve = new THREE.CatmullRomCurve3(ballastPts, true);
  const ballastGeo = new THREE.TubeGeometry(trackCurve, 144, 1.42, 8, true);
  ballastGeo.scale(1, 0.14, 1);
  const ballastMat = new THREE.MeshStandardMaterial({
    map: textures.gravel,
    roughness: 0.9,
    metalness: 0.05,
  });
  const ballast = new THREE.Mesh(ballastGeo, ballastMat);
  ballast.position.y = 0.04;
  ballast.receiveShadow = true;
  group.add(ballast);

  // 2. Instanced Sleepers
  const tieCount = Math.floor(lut.totalLength / 0.56);
  const tieGeo = new THREE.BoxGeometry(1.76, 0.09, 0.24);
  const tieMat = new THREE.MeshStandardMaterial({
    color: 0x563f2c,
    roughness: 0.86,
    metalness: 0.06,
  });
  const tiesInstanced = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);
  tiesInstanced.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < tieCount; i++) {
    const pt = sampleTrack3D(lut, (i / tieCount) * lut.totalLength);
    dummy.position.set(pt.x, 0.08, pt.z);
    dummy.rotation.set(0, pt.yaw, 0);
    dummy.updateMatrix();
    tiesInstanced.setMatrixAt(i, dummy.matrix);
  }
  tiesInstanced.instanceMatrix.needsUpdate = true;
  tiesInstanced.computeBoundingSphere();
  group.add(tiesInstanced);

  // 3. Twin Steel Rails
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.22,
    metalness: 0.9,
  });
  for (const offset of [-0.54, 0.54]) {
    const railPts: THREE.Vector3[] = [];
    for (let i = 0; i < 144; i++) {
      const pt = sampleTrack3D(lut, (i / 144) * lut.totalLength);
      railPts.push(new THREE.Vector3(pt.x + pt.nx * offset, 0.145, pt.z + pt.nz * offset));
    }
    const railCurve = new THREE.CatmullRomCurve3(railPts, true);
    const railGeo = new THREE.TubeGeometry(railCurve, 160, 0.045, 6, true);
    const railMesh = new THREE.Mesh(railGeo, railMat);
    railMesh.castShadow = true;
    group.add(railMesh);
  }

  // 4. Railway Catenary Lattice Poles around outer curve (matching photo 1!)
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.45,
    metalness: 0.72,
  });
  const poleAngles = [0.22, 0.78, 2.36, 2.92, 3.4, 5.95];
  for (const ang of poleAngles) {
    const px = (rx + 2.3) * Math.cos(ang);
    const pz = cz + (rz + 2.3) * Math.sin(ang);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.4, 0.18), poleMat);
    mast.position.set(px, 2.2, pz);
    mast.castShadow = true;
    group.add(mast);

    // Cross-arm over track
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.1), poleMat);
    arm.position.set(px - Math.cos(ang) * 1.1, 4.1, pz - Math.sin(ang) * 1.1);
    arm.rotation.y = -ang;
    group.add(arm);
  }

  // 5. Shared Cargo Material + Stations
  const sharedCargoMat = new THREE.MeshStandardMaterial({
    map: textures.timber,
    color: cargoColor,
    roughness: 0.7,
    metalness: 0.12,
  });

  const olishStation = buildOlishJoyiStation(0, cz, rz, textures, sharedCargoMat, stage);
  group.add(olishStation.group);

  // Import cargo value dynamically via stage formula
  const cargoVal = Math.round(10 * Math.pow(2.25, stage - 1));
  const sotishStation = buildSotishJoyiStation(0, cz, rz, textures, stage, cargoVal);
  group.add(sotishStation.group);

  return {
    group,
    olishStation,
    sotishStation,
    sharedCargoMat,
  };
}

/**
 * Builds the hazy / ghosted ("hiralashib turgan") next yard immediately below the last unlocked yard!
 */
export function buildGhostNextYard(
  rx: number,
  rz: number,
  textures: ProceduralTextures
): GhostYardRig {
  const group = new THREE.Group();

  const ghostMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.6,
    metalness: 0.2,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const ghostAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.4,
    metalness: 0.3,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  // Misty semi-transparent veil covering the locked zone
  const veil = new THREE.Mesh(
    new THREE.PlaneGeometry(rx * 2 + 12, rz * 2 + 11),
    new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  veil.rotation.x = -Math.PI / 2;
  veil.position.y = 0.03;
  group.add(veil);

  // Ghosted oval track outline
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 96; i++) {
    const th = (i / 96) * Math.PI * 2;
    pts.push(new THREE.Vector3(rx * Math.cos(th), 0.16, rz * Math.sin(th)));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const ghostTrack = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.72, 6, true), ghostMat);
  ghostTrack.scale.set(1, 0.25, 1);
  group.add(ghostTrack);

  // Ghosted Olish joyi & Sotish joyi silhouettes
  const ghostDock = new THREE.Mesh(new THREE.BoxGeometry(12.5, 1.4, 3.8), ghostMat);
  ghostDock.position.set(0, 0.8, -rz - 2.9);
  group.add(ghostDock);

  const ghostCrane = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.55, 2.2), ghostAccentMat);
  ghostCrane.position.set(0, 5.4, -rz - 1.2);
  group.add(ghostCrane);

  const ghostDepot = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.4, 4.2), ghostMat);
  ghostDepot.position.set(0, 1.7, rz);
  group.add(ghostDepot);

  // Ghosted Train Silhouette sitting on the curve
  const ghostLoco = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.9, 1.5), ghostAccentMat);
  ghostLoco.position.set(-rx, 1.1, 0);
  ghostLoco.rotation.y = Math.PI / 2;
  group.add(ghostLoco);

  // Central Big Unlock Price Signboard floating cleanly above the hazy yard
  const signTex = createSignTexture(
    '2-BOSQICH',
    'OCHISH: 280 TANGA',
    '#1e293b',
    '#f59e0b',
    textures.maxAnisotropy
  );
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.35,
    metalness: 0.2,
  });
  const signMesh = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.1, 0.36), signMat);
  signMesh.position.set(0, 3.2, 0);
  signMesh.rotation.x = -0.35;
  signMesh.castShadow = true;
  group.add(signMesh);

  // Large invisible click box covering the entire hazy yard so clicking anywhere on it unlocks!
  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(rx * 2 + 8, 6, rz * 2 + 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.set(0, 2.5, 0);
  hitProxy.userData = { kind: 'unlock_next' };
  hitProxy.layers.set(1);
  group.add(hitProxy);

  return { group, signMesh, signMat, hitProxy };
}

export function buildContinuousGround(scene: THREE.Scene, textures: ProceduralTextures): void {
  const groundGeo = new THREE.PlaneGeometry(360, 520);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.ground,
    roughness: 0.92,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.set(0, -0.02, 120);
  ground.receiveShadow = true;
  scene.add(ground);

  // Perimeter trees along left/right flanks extending south along Z
  const treePositions: Array<{ x: number; z: number; scale: number }> = [];
  for (let row = 0; row < 28; row++) {
    const zBase = -18 + row * 12;
    for (const side of [-1, 1]) {
      const tx = side * (24 + Math.random() * 14);
      const tz = zBase + (Math.random() - 0.5) * 6;
      treePositions.push({ x: tx, z: tz, scale: 0.85 + Math.random() * 0.75 });
    }
  }

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.1, 7);
  trunkGeo.translate(0, 0.55, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4e3524, roughness: 0.9 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  trunks.castShadow = true;

  const foliageGeo = new THREE.ConeGeometry(1.05, 2.8, 8);
  foliageGeo.translate(0, 2.1, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x3b593c, roughness: 0.86 });
  const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, treePositions.length);
  foliage.castShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  treePositions.forEach((tp, idx) => {
    dummy.position.set(tp.x, 0, tp.z);
    dummy.rotation.set(0, idx * 1.1, 0);
    dummy.scale.setScalar(tp.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);
    foliage.setMatrixAt(idx, dummy.matrix);

    color.setHSL(0.28 + (Math.random() - 0.5) * 0.05, 0.28, 0.24 + Math.random() * 0.08);
    foliage.setColorAt(idx, color);
  });

  trunks.instanceMatrix.needsUpdate = true;
  foliage.instanceMatrix.needsUpdate = true;
  if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  foliage.computeBoundingSphere();
  scene.add(trunks);
  scene.add(foliage);
}

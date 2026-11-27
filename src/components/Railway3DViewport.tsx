import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from '../game/sound';
import {
  buildContinuousGround,
  buildFreightLocomotive,
  buildFreightWagon,
  buildGhostNextYard,
  buildYardInstance,
  createProceduralTextures,
  createSignTexture,
  GhostYardRig,
  LocomotiveRig,
  ProceduralTextures,
  WagonRig,
  YardEnvironmentRig,
} from '../game/threeModels';
import {
  circularDistance,
  createOvalTrackLUT3D,
  getDistanceAtTheta3D,
  OvalTrackLUT3D,
  sampleTrack3D,
  wrapDistance,
} from '../game/trackGeometry';
import {
  FloatingPopup,
  FlyingItem,
  GAME_CONFIG,
  GameSnapshot,
  getSpeedCost,
  getStageSpec,
  getTrainCost,
  getVagonCost,
  SmokeParticle,
  TRACK_DIMENSIONS,
  Train,
  YardState,
  YardSummary,
} from '../game/types';

export interface Railway3DHandle {
  buySpeed: () => void;
  buyVagon: () => void;
  buyTrain: () => void;
  unlockNextStage: () => void;
  focusStage: (stage: number) => void;
  focusGhostYard: () => void;
  resetCamera: () => void;
  resetGame: () => void;
}

interface Railway3DViewportProps {
  paused: boolean;
  onSnapshot: (snapshot: GameSnapshot) => void;
}

interface SavedYard {
  speedLevel: number;
  dockStock: number;
  trainWagonCounts: number[];
}

interface SavedState3D {
  coins: number;
  totalDelivered: number;
  yards: SavedYard[];
}

interface ProjectedPopup {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  opacity: number;
}

const STORAGE_KEY = 'temir_yol_tycoon_multi_3d_v1';

// Module-scoped scratch helpers for zero GC in loop
const _projVec = new THREE.Vector3();
const _exhaustVec = new THREE.Vector3();
const _camDelta = new THREE.Vector3();
const _defaultOffset = new THREE.Vector3(0, 21.5, 25.5);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createYardState(
  stage: number,
  nextIdRef: { current: number },
  saved?: SavedYard
): YardState {
  const spec = getStageSpec(stage);
  const cz = (stage - 1) * TRACK_DIMENSIONS.YARD_SPACING_Z;
  const lut = createOvalTrackLUT3D(0, cz, TRACK_DIMENSIONS.RX, TRACK_DIMENSIONS.RZ);
  const counts =
    saved && saved.trainWagonCounts.length > 0 ? saved.trainWagonCounts : [2, 1];

  const trains: Train[] = [];
  for (let i = 0; i < counts.length; i++) {
    const dist = wrapDistance(
      (i / counts.length) * lut.totalLength + lut.totalLength * 0.58,
      lut.totalLength
    );
    const wCount = Math.min(spec.maxWagonsPerTrain, Math.max(0, counts[i]));
    const wagons = [];
    for (let w = 0; w < wCount; w++) {
      wagons.push({
        id: nextIdRef.current++,
        cargo: 0,
        capacity: spec.wagonCapacity,
      });
    }
    trains.push({
      id: nextIdRef.current++,
      distance: dist,
      locoCargo: 0,
      locoCapacity: spec.locoCapacity,
      wagons,
      boostTimer: 0,
      colorIndex: (stage - 1 + i) % 4,
    });
  }

  return {
    stage,
    cz,
    speedLevel: saved ? Math.max(1, saved.speedLevel) : 1,
    dockStock: saved
      ? Math.min(spec.maxDockStock, saved.dockStock)
      : GAME_CONFIG.INITIAL_DOCK_STOCK,
    trains,
    incoming: [
      { id: nextIdRef.current++, progress: 0.12, laneOffset: -0.1, yaw: 0.02 },
      { id: nextIdRef.current++, progress: 0.34, laneOffset: 0.12, yaw: -0.02 },
      { id: nextIdRef.current++, progress: 0.56, laneOffset: -0.05, yaw: 0.01 },
      { id: nextIdRef.current++, progress: 0.78, laneOffset: 0.08, yaw: -0.01 },
      { id: nextIdRef.current++, progress: 0.92, laneOffset: 0.0, yaw: 0.02 },
    ],
    spawnTimer: 0,
    smokeTimer: 0,
    sellLightBoost: 0,
    craneTargetX: 0,
  };
}

interface SimWorld {
  coins: number;
  totalDelivered: number;
  activeStage: number;
  yards: YardState[];
  flyingItems: FlyingItem[];
  popups: FloatingPopup[];
  smokeParticles: SmokeParticle[];
  nextId: { current: number };
  carCooldowns: Map<string, number>;
  carPrevDistPickup: Map<string, number>;
}

function loadSaved(): SavedState3D | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedState3D;
    if (
      typeof parsed.coins === 'number' &&
      Array.isArray(parsed.yards) &&
      parsed.yards.length > 0
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveWorld(sim: SimWorld): void {
  try {
    const payload: SavedState3D = {
      coins: sim.coins,
      totalDelivered: sim.totalDelivered,
      yards: sim.yards.map((y) => ({
        speedLevel: y.speedLevel,
        dockStock: y.dockStock,
        trainWagonCounts: y.trains.map((t) => t.wagons.length),
      })),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export const Railway3DViewport = forwardRef<Railway3DHandle, Railway3DViewportProps>(
  ({ paused, onSnapshot }, ref) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const pausedRef = useRef(paused);
    pausedRef.current = paused;

    const [popups, setPopups] = useState<ProjectedPopup[]>([]);
    const [contextLost, setContextLost] = useState(false);

    const simRef = useRef<SimWorld | null>(null);
    if (!simRef.current) {
      const saved = loadSaved();
      const nextIdRef = { current: 100 };
      const yards = saved
        ? saved.yards.map((sy, idx) => createYardState(idx + 1, nextIdRef, sy))
        : [createYardState(1, nextIdRef)];

      simRef.current = {
        coins: saved ? saved.coins : GAME_CONFIG.INITIAL_COINS,
        totalDelivered: saved ? saved.totalDelivered : 0,
        activeStage: 1,
        yards,
        flyingItems: [],
        popups: [],
        smokeParticles: [],
        nextId: nextIdRef,
        carCooldowns: new Map(),
        carPrevDistPickup: new Map(),
      };
    }

    const sceneHooksRef = useRef<{
      syncWorldMeshes: () => void;
      glideToZ: (targetZ: number) => void;
      resetCamera: () => void;
    } | null>(null);

    const emitSnapshot = useCallback(() => {
      const sim = simRef.current;
      if (!sim) return;

      const yardSummaries: YardSummary[] = sim.yards.map((y) => {
        const spec = getStageSpec(y.stage);
        return {
          stage: y.stage,
          name: spec.name,
          cargoValue: spec.cargoValue,
          speedLevel: y.speedLevel,
          trainCount: y.trains.length,
          wagonCount: y.trains.reduce((acc, t) => acc + t.wagons.length, 0),
          dockStock: y.dockStock,
          maxDockStock: spec.maxDockStock,
        };
      });

      const activeIdx = Math.min(sim.yards.length - 1, Math.max(0, sim.activeStage - 1));
      const activeYard = yardSummaries[activeIdx];
      const activeRaw = sim.yards[activeIdx];
      const activeSpec = getStageSpec(activeRaw.stage);

      const speedCost = getSpeedCost(activeYard.speedLevel, activeRaw.stage);
      const vagonCost = getVagonCost(activeYard.wagonCount, activeRaw.stage);
      const trainCost = getTrainCost(activeYard.trainCount, activeRaw.stage);

      const hasRoomForVagon = activeRaw.trains.some(
        (t) => t.wagons.length < activeSpec.maxWagonsPerTrain
      );
      const maxTrainsReached = activeYard.trainCount >= activeSpec.maxTrains;
      const maxWagonsReached = !hasRoomForVagon;

      const nextStage = sim.yards.length + 1;
      const nextSpec = getStageSpec(nextStage);

      onSnapshot({
        coins: sim.coins,
        totalDelivered: sim.totalDelivered,
        unlockedCount: sim.yards.length,
        activeStage: activeRaw.stage,
        activeYard,
        yards: yardSummaries,
        nextStage,
        nextStageName: nextSpec.name,
        nextStageCargoLabel: nextSpec.cargoLabel,
        nextStageCargoValue: nextSpec.cargoValue,
        nextStageCost: nextSpec.unlockCost,
        canUnlockNextStage: sim.coins >= nextSpec.unlockCost,
        speedCost,
        vagonCost,
        trainCost,
        canBuySpeed: sim.coins >= speedCost,
        canBuyVagon: !maxWagonsReached && sim.coins >= vagonCost,
        canBuyTrain: !maxTrainsReached && sim.coins >= trainCost,
        maxTrainsReached,
        maxWagonsReached,
        maxTrainsLimit: activeSpec.maxTrains,
        wagonCapacity: activeSpec.wagonCapacity,
      });
    }, [onSnapshot]);

    const doUnlockNextStage = useCallback(() => {
      const sim = simRef.current;
      if (!sim) return false;
      const nextStage = sim.yards.length + 1;
      const nextSpec = getStageSpec(nextStage);
      if (sim.coins < nextSpec.unlockCost) return false;

      sim.coins -= nextSpec.unlockCost;
      const newYard = createYardState(nextStage, sim.nextId);
      sim.yards.push(newYard);
      sim.activeStage = nextStage;
      soundEngine.playLevelUp();

      sim.popups.push({
        id: sim.nextId.current++,
        x: 0,
        y: 4.5,
        z: newYard.cz,
        text: `${nextStage}-BOSQICH OCHILDI! (+${nextSpec.cargoValue} tanga/yuk)`,
        color: '#fde047',
        age: 0,
        duration: 2.0,
      });

      sceneHooksRef.current?.syncWorldMeshes();
      sceneHooksRef.current?.glideToZ(newYard.cz);
      saveWorld(sim);
      emitSnapshot();
      return true;
    }, [emitSnapshot]);

    useImperativeHandle(
      ref,
      () => ({
        buySpeed: () => {
          const sim = simRef.current;
          if (!sim) return;
          const yard = sim.yards[Math.min(sim.yards.length - 1, Math.max(0, sim.activeStage - 1))];
          const cost = getSpeedCost(yard.speedLevel, yard.stage);
          if (sim.coins < cost) return;
          sim.coins -= cost;
          yard.speedLevel += 1;
          soundEngine.playUpgrade();

          sim.popups.push({
            id: sim.nextId.current++,
            x: 0,
            y: 3.4,
            z: yard.cz,
            text: `Tezlik +20% (Daraja ${yard.speedLevel})`,
            color: '#60a5fa',
            age: 0,
            duration: 1.2,
          });
          saveWorld(sim);
          emitSnapshot();
        },

        buyVagon: () => {
          const sim = simRef.current;
          if (!sim) return;
          const yard = sim.yards[Math.min(sim.yards.length - 1, Math.max(0, sim.activeStage - 1))];
          const spec = getStageSpec(yard.stage);
          const totalWagons = yard.trains.reduce((acc, t) => acc + t.wagons.length, 0);
          const cost = getVagonCost(totalWagons, yard.stage);
          if (sim.coins < cost) return;

          let targetTrain: Train | null = null;
          for (const train of yard.trains) {
            if (train.wagons.length < spec.maxWagonsPerTrain) {
              if (!targetTrain || train.wagons.length < targetTrain.wagons.length) {
                targetTrain = train;
              }
            }
          }
          if (!targetTrain) return;

          sim.coins -= cost;
          targetTrain.wagons.push({
            id: sim.nextId.current++,
            cargo: 0,
            capacity: spec.wagonCapacity,
          });
          soundEngine.playUpgrade();

          const lut = createOvalTrackLUT3D(0, yard.cz, TRACK_DIMENSIONS.RX, TRACK_DIMENSIONS.RZ);
          const pt = sampleTrack3D(
            lut,
            targetTrain.distance -
              TRACK_DIMENSIONS.LOCO_TO_FIRST_WAGON -
              (targetTrain.wagons.length - 1) * TRACK_DIMENSIONS.WAGON_SPACING
          );
          sim.popups.push({
            id: sim.nextId.current++,
            x: pt.x,
            y: 2.8,
            z: pt.z,
            text: `+Vagon (${spec.wagonCapacity} yuk)`,
            color: '#34d399',
            age: 0,
            duration: 1.2,
          });
          sceneHooksRef.current?.syncWorldMeshes();
          saveWorld(sim);
          emitSnapshot();
        },

        buyTrain: () => {
          const sim = simRef.current;
          if (!sim) return;
          const yard = sim.yards[Math.min(sim.yards.length - 1, Math.max(0, sim.activeStage - 1))];
          const spec = getStageSpec(yard.stage);
          if (yard.trains.length >= spec.maxTrains) return;
          const cost = getTrainCost(yard.trains.length, yard.stage);
          if (sim.coins < cost) return;

          const lut = createOvalTrackLUT3D(0, yard.cz, TRACK_DIMENSIONS.RX, TRACK_DIMENSIONS.RZ);
          const totalLen = lut.totalLength;
          const sorted = [...yard.trains]
            .map((t) => wrapDistance(t.distance, totalLen))
            .sort((a, b) => a - b);

          let bestDist = 0;
          let maxGap = -1;
          for (let i = 0; i < sorted.length; i++) {
            const curr = sorted[i];
            const next = i === sorted.length - 1 ? sorted[0] + totalLen : sorted[i + 1];
            const gap = next - curr;
            if (gap > maxGap) {
              maxGap = gap;
              bestDist = wrapDistance(curr + gap / 2, totalLen);
            }
          }

          sim.coins -= cost;
          yard.trains.push({
            id: sim.nextId.current++,
            distance: bestDist,
            locoCargo: 0,
            locoCapacity: spec.locoCapacity,
            wagons: [
              {
                id: sim.nextId.current++,
                cargo: 0,
                capacity: spec.wagonCapacity,
              },
            ],
            boostTimer: 1.5,
            colorIndex: (yard.stage - 1 + yard.trains.length) % 4,
          });
          soundEngine.playWhistle();

          const pt = sampleTrack3D(lut, bestDist);
          sim.popups.push({
            id: sim.nextId.current++,
            x: pt.x,
            y: 3.0,
            z: pt.z,
            text: 'Yangi poyezd!',
            color: '#f87171',
            age: 0,
            duration: 1.3,
          });
          sceneHooksRef.current?.syncWorldMeshes();
          saveWorld(sim);
          emitSnapshot();
        },

        unlockNextStage: () => {
          const unlocked = doUnlockNextStage();
          if (!unlocked && simRef.current) {
            // If not enough coins yet, glide camera down to inspect the hazy yard!
            const ghostZ = simRef.current.yards.length * TRACK_DIMENSIONS.YARD_SPACING_Z;
            sceneHooksRef.current?.glideToZ(ghostZ);
          }
        },

        focusStage: (stage: number) => {
          const sim = simRef.current;
          if (!sim) return;
          const clamped = Math.min(sim.yards.length, Math.max(1, stage));
          sim.activeStage = clamped;
          sceneHooksRef.current?.glideToZ((clamped - 1) * TRACK_DIMENSIONS.YARD_SPACING_Z);
          emitSnapshot();
        },

        focusGhostYard: () => {
          const sim = simRef.current;
          if (!sim) return;
          const ghostZ = sim.yards.length * TRACK_DIMENSIONS.YARD_SPACING_Z;
          sceneHooksRef.current?.glideToZ(ghostZ);
        },

        resetCamera: () => {
          sceneHooksRef.current?.resetCamera();
        },

        resetGame: () => {
          localStorage.removeItem(STORAGE_KEY);
          const nextIdRef = { current: 100 };
          simRef.current = {
            coins: GAME_CONFIG.INITIAL_COINS,
            totalDelivered: 0,
            activeStage: 1,
            yards: [createYardState(1, nextIdRef)],
            flyingItems: [],
            popups: [],
            smokeParticles: [],
            nextId: nextIdRef,
            carCooldowns: new Map(),
            carPrevDistPickup: new Map(),
          };
          sceneHooksRef.current?.syncWorldMeshes();
          sceneHooksRef.current?.resetCamera();
          emitSnapshot();
        },
      }),
      [doUnlockNextStage, emitSnapshot]
    );

    useEffect(() => {
      emitSnapshot();
    }, [emitSnapshot]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const width = Math.max(320, container.clientWidth);
      const height = Math.max(320, container.clientHeight);
      renderer.setSize(width, height);
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const skyColor = new THREE.Color(0xc5d2d8);
      scene.background = skyColor;
      scene.fog = new THREE.FogExp2(0xc5d2d8, 0.0085);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 260);
      // Positioned slightly angled so Yard 1 + edge of Hazy Yard 2 below are visible
      camera.position.set(0, 22.5, 29.0);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0.8, 3.2);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.screenSpacePanning = false;
      controls.minPolarAngle = 0.28;
      controls.maxPolarAngle = Math.PI / 2.22;
      controls.minDistance = 14;
      controls.maxDistance = 64;
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.PAN,
      };
      controls.update();

      // Lighting Rig
      const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x5c5c44, 0.72);
      scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.95);
      sunLight.position.set(22, 34, 20);
      sunLight.castShadow = !isSoftwareGl;
      sunLight.shadow.mapSize.width = 2048;
      sunLight.shadow.mapSize.height = 2048;
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 96;
      const d = 32;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.025;
      scene.add(sunLight);
      scene.add(sunLight.target);

      const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.52);
      rimLight.position.set(-24, 16, -22);
      scene.add(rimLight);

      const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
      const textures: ProceduralTextures = createProceduralTextures(maxAnisotropy);

      buildContinuousGround(scene, textures);

      // Build Ghost Next Yard (positioned right below the last unlocked yard!)
      const ghostRig: GhostYardRig = buildGhostNextYard(
        TRACK_DIMENSIONS.RX,
        TRACK_DIMENSIONS.RZ,
        textures
      );
      scene.add(ghostRig.group);

      // Maps for dynamic yard environments, trains, wagons, and track LUTs
      const yardRigs = new Map<number, YardEnvironmentRig>();
      const yardLuts = new Map<number, OvalTrackLUT3D>();
      const yardIncomingPools = new Map<number, THREE.Mesh[]>();
      const locoRigs = new Map<number, LocomotiveRig>();
      const wagonRigs = new Map<number, WagonRig>();
      const trainsGroup = new THREE.Group();
      scene.add(trainsGroup);

      // Shared flying/smoke pools
      const flyingCargoPool: THREE.Mesh[] = [];
      const flyingCoinPool: THREE.Mesh[] = [];
      const flyingCargoGeo = new THREE.BoxGeometry(1.05, 0.36, 0.68);
      const flyingCoinGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.09, 14);
      flyingCoinGeo.rotateX(Math.PI / 2);
      const flyingCargoMat = new THREE.MeshStandardMaterial({
        map: textures.timber,
        roughness: 0.7,
        metalness: 0.1,
      });
      const coinMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0x92400e,
        emissiveIntensity: 0.25,
        roughness: 0.22,
        metalness: 0.88,
      });
      for (let i = 0; i < 48; i++) {
        const fc = new THREE.Mesh(flyingCargoGeo, flyingCargoMat);
        fc.castShadow = true;
        fc.visible = false;
        scene.add(fc);
        flyingCargoPool.push(fc);

        const fg = new THREE.Mesh(flyingCoinGeo, coinMat);
        fg.visible = false;
        scene.add(fg);
        flyingCoinPool.push(fg);
      }

      const smokePool: THREE.Mesh[] = [];
      const smokeGeo = new THREE.DodecahedronGeometry(0.3, 1);
      const smokeMat = new THREE.MeshStandardMaterial({
        color: 0xd1d5db,
        roughness: 0.95,
        transparent: true,
        opacity: 0.5,
      });
      for (let i = 0; i < 90; i++) {
        const sm = new THREE.Mesh(smokeGeo, smokeMat);
        sm.visible = false;
        scene.add(sm);
        smokePool.push(sm);
      }

      let lastGhostStage = -1;
      const incomingGeo = new THREE.BoxGeometry(1.45, 0.42, 0.78);

      const syncWorldMeshes = () => {
        const sim = simRef.current;
        if (!sim) return;

        // 1. Sync unlocked yards
        const activeStages = new Set(sim.yards.map((y) => y.stage));
        for (const [stg, rig] of yardRigs.entries()) {
          if (!activeStages.has(stg)) {
            scene.remove(rig.group);
            yardRigs.delete(stg);
            yardLuts.delete(stg);
            const pool = yardIncomingPools.get(stg);
            if (pool) {
              pool.forEach((m) => scene.remove(m));
              yardIncomingPools.delete(stg);
            }
          }
        }

        const activeTrainIds = new Set<number>();
        const activeWagonIds = new Set<number>();

        for (const yard of sim.yards) {
          const spec = getStageSpec(yard.stage);
          if (!yardRigs.has(yard.stage)) {
            const yRig = buildYardInstance(
              yard.stage,
              yard.cz,
              TRACK_DIMENSIONS.RX,
              TRACK_DIMENSIONS.RZ,
              spec.cargoColor,
              textures
            );
            scene.add(yRig.group);
            yardRigs.set(yard.stage, yRig);
            yardLuts.set(
              yard.stage,
              createOvalTrackLUT3D(0, yard.cz, TRACK_DIMENSIONS.RX, TRACK_DIMENSIONS.RZ)
            );

            const pool: THREE.Mesh[] = [];
            for (let i = 0; i < 42; i++) {
              const m = new THREE.Mesh(incomingGeo, yRig.sharedCargoMat);
              m.castShadow = true;
              m.visible = false;
              scene.add(m);
              pool.push(m);
            }
            yardIncomingPools.set(yard.stage, pool);
          }

          const yRig = yardRigs.get(yard.stage)!;

          for (const train of yard.trains) {
            activeTrainIds.add(train.id);
            if (!locoRigs.has(train.id)) {
              const lRig = buildFreightLocomotive(
                train.colorIndex,
                textures,
                train.id,
                yard.stage
              );
              trainsGroup.add(lRig.group);
              locoRigs.set(train.id, lRig);
            }
            for (let wIdx = 0; wIdx < train.wagons.length; wIdx++) {
              const wagon = train.wagons[wIdx];
              activeWagonIds.add(wagon.id);
              if (!wagonRigs.has(wagon.id)) {
                const wRig = buildFreightWagon(
                  train.colorIndex,
                  wIdx,
                  textures,
                  yRig.sharedCargoMat
                );
                trainsGroup.add(wRig.group);
                wagonRigs.set(wagon.id, wRig);
              }
            }
          }
        }

        for (const [id, rig] of locoRigs.entries()) {
          if (!activeTrainIds.has(id)) {
            trainsGroup.remove(rig.group);
            locoRigs.delete(id);
          }
        }
        for (const [id, rig] of wagonRigs.entries()) {
          if (!activeWagonIds.has(id)) {
            trainsGroup.remove(rig.group);
            wagonRigs.delete(id);
          }
        }

        // 2. Position Ghost Next Yard directly below the last unlocked yard!
        const nextStage = sim.yards.length + 1;
        const ghostZ = sim.yards.length * TRACK_DIMENSIONS.YARD_SPACING_Z;
        ghostRig.group.position.set(0, 0, ghostZ);

        if (lastGhostStage !== nextStage) {
          lastGhostStage = nextStage;
          const nextSpec = getStageSpec(nextStage);
          const newTex = createSignTexture(
            `${nextStage}-BOSQICH: ${nextSpec.cargoLabel.toUpperCase()}`,
            `OCHISH: ${nextSpec.unlockCost.toLocaleString('en-US')} TANGA (+${nextSpec.cargoValue}/YUK)`,
            '#1e293b',
            '#f59e0b',
            textures.maxAnisotropy
          );
          if (ghostRig.signMat.map) ghostRig.signMat.map.dispose();
          ghostRig.signMat.map = newTex;
          ghostRig.signMat.needsUpdate = true;
        }
      };

      syncWorldMeshes();

      let glideActive = false;
      let glideTargetZ = 3.2;

      controls.addEventListener('start', () => {
        glideActive = false;
      });
      controls.addEventListener('change', () => {
        const sim = simRef.current;
        const maxZ = (sim ? sim.yards.length : 1) * TRACK_DIMENSIONS.YARD_SPACING_Z + 6;
        controls.target.x = THREE.MathUtils.clamp(controls.target.x, -22, 22);
        controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0, 6);
        controls.target.z = THREE.MathUtils.clamp(controls.target.z, -6, maxZ);

        // Auto-select closest unlocked yard when user manually pans up/down
        if (sim && !glideActive) {
          let closestStage = 1;
          let minD = Infinity;
          for (const y of sim.yards) {
            const dist = Math.abs(controls.target.z - y.cz);
            if (dist < minD) {
              minD = dist;
              closestStage = y.stage;
            }
          }
          if (sim.activeStage !== closestStage) {
            sim.activeStage = closestStage;
          }
        }
      });

      sceneHooksRef.current = {
        syncWorldMeshes,
        glideToZ: (z: number) => {
          glideTargetZ = z;
          glideActive = true;
        },
        resetCamera: () => {
          glideTargetZ = 3.2;
          glideActive = true;
          camera.position.set(0, 22.5, 29.0);
        },
      };

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Keyboard W/S or ArrowUp/ArrowDown panning along Z
      const keysDown = new Set<string>();
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 's' || e.key === 'w') {
          keysDown.add(e.key.toLowerCase());
          glideActive = false;
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        keysDown.delete(e.key.toLowerCase());
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);

      // Raycasting on pointer click
      const raycaster = new THREE.Raycaster();
      raycaster.layers.set(1);
      const pointerNDC = new THREE.Vector2();
      let pointerDownX = 0;
      let pointerDownY = 0;

      const onPointerDown = (e: PointerEvent) => {
        pointerDownX = e.clientX;
        pointerDownY = e.clientY;
      };

      const onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 7) return;
        const sim = simRef.current;
        if (!sim) return;

        const rect = renderer.domElement.getBoundingClientRect();
        pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointerNDC, camera);
        const hits = raycaster.intersectObjects(scene.children, true);
        if (hits.length === 0) return;

        const hitData = hits[0].object.userData as {
          kind?: string;
          trainId?: number;
          stage?: number;
        };

        if (hitData.kind === 'unlock_next') {
          const unlocked = doUnlockNextStage();
          if (!unlocked) {
            const nextSpec = getStageSpec(sim.yards.length + 1);
            const ghostZ = sim.yards.length * TRACK_DIMENSIONS.YARD_SPACING_Z;
            soundEngine.playLoadClack();
            sim.popups.push({
              id: sim.nextId.current++,
              x: 0,
              y: 5.5,
              z: ghostZ,
              text: `${nextSpec.unlockCost.toLocaleString('en-US')} tanga kerak!`,
              color: '#f87171',
              age: 0,
              duration: 1.1,
            });
          }
          return;
        }

        if (hitData.kind === 'train' && typeof hitData.trainId === 'number') {
          const yard = sim.yards.find((y) => y.stage === hitData.stage);
          const train = yard?.trains.find((t) => t.id === hitData.trainId);
          const lut = yard ? yardLuts.get(yard.stage) : undefined;
          if (train && lut) {
            train.boostTimer = 2.6;
            soundEngine.playWhistle();
            const pt = sampleTrack3D(lut, train.distance);
            sim.popups.push({
              id: sim.nextId.current++,
              x: pt.x,
              y: 3.0,
              z: pt.z,
              text: 'Tezlashtirildi!',
              color: '#f59e0b',
              age: 0,
              duration: 0.9,
            });
          }
        } else if (hitData.kind === 'olish' && typeof hitData.stage === 'number') {
          const yard = sim.yards.find((y) => y.stage === hitData.stage);
          if (yard) {
            for (let k = 0; k < 4; k++) {
              if (yard.incoming.length < 40) {
                yard.incoming.push({
                  id: sim.nextId.current++,
                  progress: 0.02 + k * 0.05,
                  laneOffset: (Math.random() - 0.5) * 0.34,
                  yaw: (Math.random() - 0.5) * 0.1,
                });
              }
            }
            soundEngine.playLoadClack();
            sim.popups.push({
              id: sim.nextId.current++,
              x: 0,
              y: 4.0,
              z: yard.cz - TRACK_DIMENSIONS.RZ - 3,
              text: '+4 Yuk',
              color: '#fbbf24',
              age: 0,
              duration: 0.8,
            });
          }
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const resizeObserver = new ResizeObserver(() => {
        const w = Math.max(320, container.clientWidth);
        const h = Math.max(320, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      resizeObserver.observe(container);

      let frameId = 0;
      let lastTime = performance.now();
      let snapshotTimer = 0;
      let saveTimer = 0;
      let popupTimer = 0;

      const updateSimulation = (dt: number) => {
        const sim = simRef.current;
        if (!sim) return;

        let snapshotDirty = false;

        for (const yard of sim.yards) {
          const spec = getStageSpec(yard.stage);
          const lut = yardLuts.get(yard.stage);
          const yRig = yardRigs.get(yard.stage);
          const incomingPool = yardIncomingPools.get(yard.stage);
          if (!lut || !yRig || !incomingPool) continue;

          const totalLen = lut.totalLength;
          const pickupDist = getDistanceAtTheta3D(lut, -Math.PI / 2);
          const sellDist = getDistanceAtTheta3D(lut, Math.PI / 2);

          const speedMult = Math.pow(GAME_CONFIG.SPEED_STEP_MULTIPLIER, yard.speedLevel - 1);
          const baseSpeed = GAME_CONFIG.BASE_SPEED_UNITS * speedMult;

          // 1. Rapid Cargo Accumulation at Olish joyi!
          const activeSpawnInterval = Math.max(
            0.055,
            spec.spawnInterval / (1 + (yard.speedLevel - 1) * 0.14)
          );
          yard.spawnTimer += dt;
          while (yard.spawnTimer >= activeSpawnInterval) {
            yard.spawnTimer -= activeSpawnInterval;
            if (yard.incoming.length < 38 && yard.dockStock < spec.maxDockStock) {
              yard.incoming.push({
                id: sim.nextId.current++,
                progress: 0,
                laneOffset: (Math.random() - 0.5) * 0.36,
                yaw: (Math.random() - 0.5) * 0.1,
              });
            }
          }

          const beltSpeed = GAME_CONFIG.CONVEYOR_SPEED_BASE * (1 + (yard.speedLevel - 1) * 0.15);
          for (let i = yard.incoming.length - 1; i >= 0; i--) {
            const item = yard.incoming[i];
            item.progress += beltSpeed * dt;
            if (item.progress >= 1) {
              yard.incoming.splice(i, 1);
              if (yard.dockStock < spec.maxDockStock) {
                yard.dockStock += 1;
              }
            }
          }

          // 2. Advance Trains & Tall Wagon Loading / Selling
          yard.smokeTimer += dt;
          const emitSmoke = yard.smokeTimer >= 0.095;
          if (emitSmoke) yard.smokeTimer = 0;

          for (const train of yard.trains) {
            if (train.boostTimer > 0) {
              train.boostTimer = Math.max(0, train.boostTimer - dt);
            }
            const activeSpeed = train.boostTimer > 0 ? baseSpeed * 1.65 : baseSpeed;
            train.distance = wrapDistance(train.distance + activeSpeed * dt, totalLen);

            const lRig = locoRigs.get(train.id);
            const locoPt = sampleTrack3D(lut, train.distance);
            if (lRig) {
              lRig.group.position.set(locoPt.x, 0.145, locoPt.z);
              lRig.group.rotation.y = locoPt.yaw;
              const wheelSpin = (activeSpeed * dt) / 0.22;
              for (const wh of lRig.wheels) wh.rotation.x += wheelSpin;
              for (let c = 0; c < lRig.cargoMeshes.length; c++) {
                lRig.cargoMeshes[c].visible = c < train.locoCargo;
              }

              if (emitSmoke || (train.boostTimer > 0 && Math.random() < 0.45)) {
                _exhaustVec.copy(lRig.exhaustWorldOffset);
                lRig.group.localToWorld(_exhaustVec);
                sim.smokeParticles.push({
                  x: _exhaustVec.x,
                  y: _exhaustVec.y,
                  z: _exhaustVec.z,
                  vx: (Math.random() - 0.5) * 0.45,
                  vy: 1.5 + Math.random() * 0.7,
                  vz: (Math.random() - 0.5) * 0.45,
                  scale: 0.48,
                  age: 0,
                  maxAge: 1.05 + Math.random() * 0.4,
                });
              }
            }

            const cars: Array<{
              key: string;
              dist: number;
              getCargo: () => number;
              setCargo: (v: number) => void;
              capacity: number;
            }> = [
              {
                key: `loco-${train.id}`,
                dist: train.distance,
                getCargo: () => train.locoCargo,
                setCargo: (v) => {
                  train.locoCargo = v;
                },
                capacity: train.locoCapacity,
              },
            ];

            for (let w = 0; w < train.wagons.length; w++) {
              const wagon = train.wagons[w];
              const wDist = wrapDistance(
                train.distance -
                  TRACK_DIMENSIONS.LOCO_TO_FIRST_WAGON -
                  w * TRACK_DIMENSIONS.WAGON_SPACING,
                totalLen
              );
              const wPt = sampleTrack3D(lut, wDist);
              const wRig = wagonRigs.get(wagon.id);
              if (wRig) {
                wRig.group.position.set(wPt.x, 0.145, wPt.z);
                wRig.group.rotation.y = wPt.yaw;
                const wheelSpin = (activeSpeed * dt) / 0.22;
                for (const wh of wRig.wheels) wh.rotation.x += wheelSpin;
                for (let c = 0; c < wRig.cargoMeshes.length; c++) {
                  wRig.cargoMeshes[c].visible = c < wagon.cargo;
                }
              }

              cars.push({
                key: `wagon-${wagon.id}`,
                dist: wDist,
                getCargo: () => wagon.cargo,
                setCargo: (v) => {
                  wagon.cargo = v;
                },
                capacity: wagon.capacity,
              });
            }

            const pickupRadius = 5.6;
            const sellRadius = 4.0;

            for (const car of cars) {
              const cd = Math.max(0, (sim.carCooldowns.get(car.key) ?? 0) - dt);
              sim.carCooldowns.set(car.key, cd);

              const dPickup = circularDistance(car.dist, pickupDist, totalLen);
              const prevDPickup = sim.carPrevDistPickup.get(car.key) ?? 999;
              sim.carPrevDistPickup.set(car.key, dPickup);

              if (dPickup <= pickupRadius && yard.dockStock > 0 && car.getCargo() < car.capacity) {
                const carPt = sampleTrack3D(lut, car.dist);
                yard.craneTargetX = THREE.MathUtils.clamp(carPt.x, -4.8, 4.8);

                if (cd <= 0) {
                  const batch = Math.min(2, yard.dockStock, car.capacity - car.getCargo());
                  yard.dockStock -= batch;
                  car.setCargo(car.getCargo() + batch);
                  sim.carCooldowns.set(car.key, 0.065);
                  if (yard.stage === sim.activeStage) soundEngine.playLoadClack();
                  snapshotDirty = true;

                  sim.flyingItems.push({
                    id: sim.nextId.current++,
                    x0: yRig.olishStation.dockTopCenter.x + (Math.random() - 0.5) * 4.5,
                    y0: yRig.olishStation.dockTopCenter.y + 0.9,
                    z0: yRig.olishStation.dockTopCenter.z,
                    x1: carPt.x,
                    y1: 1.5 + car.getCargo() * 0.16,
                    z1: carPt.z,
                    t: 0,
                    duration: 0.18,
                    kind: 'cargo',
                  });
                }
              } else if (
                prevDPickup <= pickupRadius &&
                dPickup > pickupRadius &&
                yard.dockStock > 0 &&
                car.getCargo() < car.capacity
              ) {
                const rem = Math.min(yard.dockStock, car.capacity - car.getCargo());
                if (rem > 0) {
                  const carPt = sampleTrack3D(lut, car.dist);
                  yard.dockStock -= rem;
                  car.setCargo(car.getCargo() + rem);
                  snapshotDirty = true;
                  sim.flyingItems.push({
                    id: sim.nextId.current++,
                    x0: yRig.olishStation.dockTopCenter.x,
                    y0: yRig.olishStation.dockTopCenter.y + 0.9,
                    z0: yRig.olishStation.dockTopCenter.z,
                    x1: carPt.x,
                    y1: 1.8,
                    z1: carPt.z,
                    t: 0,
                    duration: 0.16,
                    kind: 'cargo',
                  });
                }
              }

              // Sell at Sotish joyi
              const dSell = circularDistance(car.dist, sellDist, totalLen);
              if (dSell <= sellRadius && car.getCargo() > 0) {
                const soldCount = car.getCargo();
                car.setCargo(0);
                const earned = soldCount * spec.cargoValue;
                sim.coins += earned;
                sim.totalDelivered += soldCount;
                yard.sellLightBoost = 0.45;
                if (yard.stage === sim.activeStage) soundEngine.playCoinChime(soldCount);
                snapshotDirty = true;

                const carPt = sampleTrack3D(lut, car.dist);
                const coinCount = Math.min(5, soldCount);
                for (let c = 0; c < coinCount; c++) {
                  sim.flyingItems.push({
                    id: sim.nextId.current++,
                    x0: carPt.x + (Math.random() - 0.5) * 0.9,
                    y0: 1.6,
                    z0: carPt.z,
                    x1: (Math.random() - 0.5) * 2.4,
                    y1: 4.8 + Math.random() * 1.2,
                    z1: yard.cz + TRACK_DIMENSIONS.RZ,
                    t: 0,
                    duration: 0.38,
                    kind: 'coin',
                  });
                }

                sim.popups.push({
                  id: sim.nextId.current++,
                  x: (Math.random() - 0.5) * 2.4,
                  y: 5.0,
                  z: yard.cz + TRACK_DIMENSIONS.RZ,
                  text: `+${earned.toLocaleString('en-US')}`,
                  color: '#fde047',
                  age: 0,
                  duration: 1.15,
                });
              }
            }
          }

          // 3. Update Dock Towering Stack Meshes & Conveyor Meshes
          for (let i = 0; i < yRig.olishStation.stackMeshes.length; i++) {
            yRig.olishStation.stackMeshes[i].visible = i < yard.dockStock;
          }
          yRig.olishStation.craneTrolley.position.x = THREE.MathUtils.damp(
            yRig.olishStation.craneTrolley.position.x,
            yard.craneTargetX,
            5.5,
            dt
          );

          yard.sellLightBoost = Math.max(0, yard.sellLightBoost - dt);
          yRig.sotishStation.bayLight.intensity = 1.8 + yard.sellLightBoost * 8.0;

          for (let i = 0; i < incomingPool.length; i++) {
            const mesh = incomingPool[i];
            if (i < yard.incoming.length) {
              const item = yard.incoming[i];
              mesh.visible = true;
              mesh.position.set(
                THREE.MathUtils.lerp(
                  yRig.olishStation.conveyorStartX + 2.4,
                  yRig.olishStation.conveyorEndX,
                  item.progress
                ),
                yRig.olishStation.conveyorY + 0.24,
                yRig.olishStation.conveyorZ + item.laneOffset
              );
              mesh.rotation.y = item.yaw;
            } else {
              mesh.visible = false;
            }
          }
        }

        // Update Shared Flying Items
        let fcIdx = 0;
        let fgIdx = 0;
        for (let i = sim.flyingItems.length - 1; i >= 0; i--) {
          const item = sim.flyingItems[i];
          item.t += dt / item.duration;
          if (item.t >= 1) {
            sim.flyingItems.splice(i, 1);
            continue;
          }
          const ease = 1 - Math.pow(1 - item.t, 2);
          const x = item.x0 + (item.x1 - item.x0) * ease;
          const y = item.y0 + (item.y1 - item.y0) * ease + Math.sin(item.t * Math.PI) * 1.4;
          const z = item.z0 + (item.z1 - item.z0) * ease;

          if (item.kind === 'cargo' && fcIdx < flyingCargoPool.length) {
            const m = flyingCargoPool[fcIdx++];
            m.visible = true;
            m.position.set(x, y, z);
            m.rotation.y = item.t * 1.5;
          } else if (item.kind === 'coin' && fgIdx < flyingCoinPool.length) {
            const m = flyingCoinPool[fgIdx++];
            m.visible = true;
            m.position.set(x, y, z);
            m.rotation.y = item.t * 8;
          }
        }
        for (let i = fcIdx; i < flyingCargoPool.length; i++) flyingCargoPool[i].visible = false;
        for (let i = fgIdx; i < flyingCoinPool.length; i++) flyingCoinPool[i].visible = false;

        // Update Smoke
        for (let i = sim.smokeParticles.length - 1; i >= 0; i--) {
          const sp = sim.smokeParticles[i];
          sp.age += dt;
          if (sp.age >= sp.maxAge) {
            sim.smokeParticles.splice(i, 1);
            continue;
          }
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.z += sp.vz * dt;
          sp.scale += dt * 0.9;
        }
        for (let i = 0; i < smokePool.length; i++) {
          const sm = smokePool[i];
          if (i < sim.smokeParticles.length) {
            const sp = sim.smokeParticles[i];
            sm.visible = true;
            sm.position.set(sp.x, sp.y, sp.z);
            const s = sp.scale * (1 - (sp.age / sp.maxAge) * 0.35);
            sm.scale.setScalar(s);
          } else {
            sm.visible = false;
          }
        }

        // Update Floating Popups
        for (let i = sim.popups.length - 1; i >= 0; i--) {
          const p = sim.popups[i];
          p.age += dt;
          p.y += dt * 1.6;
          if (p.age >= p.duration) {
            sim.popups.splice(i, 1);
          }
        }

        snapshotTimer += dt;
        if (snapshotDirty || snapshotTimer >= 0.2) {
          snapshotTimer = 0;
          emitSnapshot();
        }

        saveTimer += dt;
        if (saveTimer >= 1.5) {
          saveTimer = 0;
          saveWorld(sim);
        }
      };

      const projectPopups = () => {
        const sim = simRef.current;
        if (!sim) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        const next: ProjectedPopup[] = [];
        for (const p of sim.popups) {
          _projVec.set(p.x, p.y, p.z).project(camera);
          if (_projVec.z > 1) continue;
          next.push({
            id: p.id,
            x: ((_projVec.x + 1) / 2) * w,
            y: (-(_projVec.y - 1) / 2) * h,
            text: p.text,
            color: p.color,
            opacity: Math.max(0, 1 - p.age / p.duration),
          });
        }
        setPopups(next);
      };

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const tick = () => {
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        // Smooth keyboard W/S or ArrowUp/ArrowDown panning down to the hazy yard!
        const sim = simRef.current;
        const maxZ = (sim ? sim.yards.length : 1) * TRACK_DIMENSIONS.YARD_SPACING_Z + 4;
        if (keysDown.has('arrowdown') || keysDown.has('s')) {
          const dz = Math.min(26 * dt, maxZ - controls.target.z);
          controls.target.z += dz;
          camera.position.z += dz;
        }
        if (keysDown.has('arrowup') || keysDown.has('w')) {
          const dz = Math.min(26 * dt, controls.target.z + 4);
          controls.target.z -= dz;
          camera.position.z -= dz;
        }

        if (glideActive) {
          const alpha = 1 - Math.exp(-5.5 * dt);
          _camDelta.subVectors(camera.position, controls.target);
          // Blend offset slightly back toward comfortable viewing offset if zoomed weirdly
          const nextZ = THREE.MathUtils.lerp(controls.target.z, glideTargetZ, alpha);
          const dz = nextZ - controls.target.z;
          controls.target.z = nextZ;
          controls.target.x = THREE.MathUtils.lerp(controls.target.x, 0, alpha);
          camera.position.z += dz;
          camera.position.x = THREE.MathUtils.lerp(
            camera.position.x,
            controls.target.x + _defaultOffset.x,
            alpha * 0.5
          );
          if (Math.abs(controls.target.z - glideTargetZ) < 0.08) {
            glideActive = false;
          }
        }

        controls.update();

        // Keep directional shadow frustum centered around active viewport Z
        sunLight.position.set(22, 34, controls.target.z + 18);
        sunLight.target.position.set(0, 0, controls.target.z);
        sunLight.target.updateMatrixWorld();

        if (!pausedRef.current) {
          updateSimulation(dt);
        }

        popupTimer += dt;
        if (popupTimer >= 0.032) {
          popupTimer = 0;
          projectPopups();
        }

        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      tick();

      return () => {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        if (simRef.current) {
          saveWorld(simRef.current);
        }

        controls.dispose();
        envTex.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, [doUnlockNextStage, emitSnapshot]);

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#c5d2d8]">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Projected 3D Floating Score Popups */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {popups.map((p) => (
            <div
              key={p.id}
              style={{
                transform: `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%)`,
                opacity: p.opacity,
                color: p.color,
              }}
              className="absolute top-0 left-0 font-mono text-base font-extrabold tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] whitespace-nowrap"
            >
              {p.text}
            </div>
          ))}
        </div>

        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#14181d] text-white">
            <p className="text-sm font-medium">3D grafika qayta tiklanmoqda...</p>
          </div>
        )}
      </div>
    );
  }
);

Railway3DViewport.displayName = 'Railway3DViewport';

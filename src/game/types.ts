export interface Wagon {
  id: number;
  cargo: number;
  capacity: number;
}

export interface Train {
  id: number;
  distance: number;
  locoCargo: number;
  locoCapacity: number;
  wagons: Wagon[];
  boostTimer: number;
  colorIndex: number;
}

export interface IncomingCargo {
  id: number;
  progress: number;
  laneOffset: number;
  yaw: number;
}

export interface FlyingItem {
  id: number;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  t: number;
  duration: number;
  kind: 'cargo' | 'coin';
}

export interface FloatingPopup {
  id: number;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface SmokeParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  age: number;
  maxAge: number;
}

export interface StageSpec {
  stage: number; // 1-indexed
  name: string;
  cargoLabel: string;
  cargoValue: number;
  wagonCapacity: number;
  locoCapacity: number;
  maxTrains: number;
  maxWagonsPerTrain: number;
  spawnInterval: number;
  maxDockStock: number;
  cargoColor: number;
  unlockCost: number;
}

export interface YardState {
  stage: number;
  cz: number;
  speedLevel: number;
  dockStock: number;
  trains: Train[];
  incoming: IncomingCargo[];
  spawnTimer: number;
  smokeTimer: number;
  sellLightBoost: number;
  craneTargetX: number;
}

export interface YardSummary {
  stage: number;
  name: string;
  cargoValue: number;
  speedLevel: number;
  trainCount: number;
  wagonCount: number;
  dockStock: number;
  maxDockStock: number;
}

export interface GameSnapshot {
  coins: number;
  totalDelivered: number;
  unlockedCount: number;
  activeStage: number;
  activeYard: YardSummary;
  yards: YardSummary[];
  nextStage: number;
  nextStageName: string;
  nextStageCargoLabel: string;
  nextStageCargoValue: number;
  nextStageCost: number;
  canUnlockNextStage: boolean;
  speedCost: number;
  vagonCost: number;
  trainCost: number;
  canBuySpeed: boolean;
  canBuyVagon: boolean;
  canBuyTrain: boolean;
  maxTrainsReached: boolean;
  maxWagonsReached: boolean;
  maxTrainsLimit: number;
  wagonCapacity: number;
}

export const TRACK_DIMENSIONS = {
  CX: 0,
  YARD_SPACING_Z: 34,
  RX: 17.5,
  RZ: 9.8,
  LOCO_TO_FIRST_WAGON: 5.0,
  WAGON_SPACING: 4.15,
};

export const GAME_CONFIG = {
  INITIAL_COINS: 80,
  INITIAL_DOCK_STOCK: 46,
  BASE_SPEED_UNITS: 5.5,
  SPEED_STEP_MULTIPLIER: 1.2,
  CONVEYOR_SPEED_BASE: 0.72,
  SPEED_BASE_COST: 45,
  SPEED_COST_GROWTH: 1.5,
  VAGON_BASE_COST: 65,
  VAGON_COST_GROWTH: 1.48,
  TRAIN_BASE_COST: 160,
  TRAIN_COST_GROWTH: 1.72,
  STAGE_UNLOCK_BASE_COST: 280,
  STAGE_UNLOCK_GROWTH: 2.75,
};

const STAGE_THEMES = [
  { name: "Yog'och Maydoni", cargo: 'Taxta & Xoda', color: 0xc28546 },
  { name: "Qurilish & G'isht", cargo: "G'isht & Beton", color: 0xb94a38 },
  { name: "Metallurgiya", cargo: "Po'lat Balkalar", color: 0x64748b },
  { name: 'Kon & Ruda', cargo: 'Mis Rudasi', color: 0xb45309 },
  { name: 'Konteyner Porti', cargo: 'Sanoat Yuklari', color: 0x0f766e },
  { name: 'Oltin & Eksport', cargo: 'Qimmatbaho Yuk', color: 0xd97706 },
];

export function getStageSpec(stage: number): StageSpec {
  const safeStage = Math.max(1, stage);
  const idx = (safeStage - 1) % STAGE_THEMES.length;
  const cycle = Math.floor((safeStage - 1) / STAGE_THEMES.length);
  const theme = STAGE_THEMES[idx];
  const name = cycle > 0 ? `${theme.name} ${cycle + 1}` : theme.name;

  return {
    stage: safeStage,
    name,
    cargoLabel: theme.cargo,
    // Each new stage below sells noticeably more expensive cargo!
    cargoValue: Math.round(10 * Math.pow(2.25, safeStage - 1)),
    // Tall wagons: 8 units at stage 1, climbing up to 12 units stacked high above rim!
    wagonCapacity: Math.min(12, 8 + Math.floor((safeStage - 1) / 2) * 2),
    locoCapacity: 2,
    maxTrains: Math.min(8, 5 + Math.floor((safeStage - 1) / 2)),
    maxWagonsPerTrain: Math.min(6, 4 + Math.floor((safeStage - 1) / 2)),
    // Very fast cargo arrival so Olish joyi piles up tall and abundant!
    spawnInterval: Math.max(0.075, 0.14 / (1 + (safeStage - 1) * 0.18)),
    // Massive dock pile (90 to 108 visible stacked bundles!)
    maxDockStock: Math.min(108, 90 + (safeStage - 1) * 6),
    cargoColor: theme.color,
    unlockCost:
      safeStage <= 1
        ? 0
        : Math.round(
            GAME_CONFIG.STAGE_UNLOCK_BASE_COST *
              Math.pow(GAME_CONFIG.STAGE_UNLOCK_GROWTH, safeStage - 2)
          ),
  };
}

export function getSpeedCost(speedLevel: number, stage = 1): number {
  const stageScale = Math.pow(1.6, stage - 1);
  return Math.round(
    GAME_CONFIG.SPEED_BASE_COST *
      stageScale *
      Math.pow(GAME_CONFIG.SPEED_COST_GROWTH, speedLevel - 1)
  );
}

export function getVagonCost(totalWagons: number, stage = 1): number {
  const stageScale = Math.pow(1.6, stage - 1);
  const purchases = Math.max(0, totalWagons - 1);
  return Math.round(
    GAME_CONFIG.VAGON_BASE_COST *
      stageScale *
      Math.pow(GAME_CONFIG.VAGON_COST_GROWTH, purchases)
  );
}

export function getTrainCost(trainCount: number, stage = 1): number {
  const stageScale = Math.pow(1.6, stage - 1);
  const purchases = Math.max(0, trainCount - 2);
  return Math.round(
    GAME_CONFIG.TRAIN_BASE_COST *
      stageScale *
      Math.pow(GAME_CONFIG.TRAIN_COST_GROWTH, purchases)
  );
}

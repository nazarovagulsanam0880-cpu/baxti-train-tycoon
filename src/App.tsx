import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUpCircle,
  ChevronDown,
  ChevronUp,
  Focus,
  Gauge,
  Pause,
  Play,
  Plus,
  RotateCcw,
  TrainFront,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Railway3DHandle, Railway3DViewport } from './components/Railway3DViewport';
import { soundEngine } from './game/sound';
import { GAME_CONFIG, GameSnapshot, getStageSpec } from './game/types';

const INITIAL_SPEC = getStageSpec(1);
const INITIAL_NEXT_SPEC = getStageSpec(2);

const INITIAL_SNAPSHOT: GameSnapshot = {
  coins: GAME_CONFIG.INITIAL_COINS,
  totalDelivered: 0,
  unlockedCount: 1,
  activeStage: 1,
  activeYard: {
    stage: 1,
    name: INITIAL_SPEC.name,
    cargoValue: INITIAL_SPEC.cargoValue,
    speedLevel: 1,
    trainCount: 2,
    wagonCount: 3,
    dockStock: GAME_CONFIG.INITIAL_DOCK_STOCK,
    maxDockStock: INITIAL_SPEC.maxDockStock,
  },
  yards: [
    {
      stage: 1,
      name: INITIAL_SPEC.name,
      cargoValue: INITIAL_SPEC.cargoValue,
      speedLevel: 1,
      trainCount: 2,
      wagonCount: 3,
      dockStock: GAME_CONFIG.INITIAL_DOCK_STOCK,
      maxDockStock: INITIAL_SPEC.maxDockStock,
    },
  ],
  nextStage: 2,
  nextStageName: INITIAL_NEXT_SPEC.name,
  nextStageCargoLabel: INITIAL_NEXT_SPEC.cargoLabel,
  nextStageCargoValue: INITIAL_NEXT_SPEC.cargoValue,
  nextStageCost: INITIAL_NEXT_SPEC.unlockCost,
  canUnlockNextStage: GAME_CONFIG.INITIAL_COINS >= INITIAL_NEXT_SPEC.unlockCost,
  speedCost: GAME_CONFIG.SPEED_BASE_COST,
  vagonCost: GAME_CONFIG.VAGON_BASE_COST,
  trainCost: GAME_CONFIG.TRAIN_BASE_COST,
  canBuySpeed: GAME_CONFIG.INITIAL_COINS >= GAME_CONFIG.SPEED_BASE_COST,
  canBuyVagon: GAME_CONFIG.INITIAL_COINS >= GAME_CONFIG.VAGON_BASE_COST,
  canBuyTrain: GAME_CONFIG.INITIAL_COINS >= GAME_CONFIG.TRAIN_BASE_COST,
  maxTrainsReached: false,
  maxWagonsReached: false,
  maxTrainsLimit: INITIAL_SPEC.maxTrains,
  wagonCapacity: INITIAL_SPEC.wagonCapacity,
};

function CoinGlyph({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="9.5" fill="#F59E0B" stroke="#78350F" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="6.5" stroke="#FEF3C7" strokeWidth="1.2" strokeOpacity="0.85" />
      <path
        d="M12 8V16M9.8 10.2C9.8 9.2 10.7 8.6 12 8.6C13.3 8.6 14.1 9.2 14.1 10.1C14.1 11.1 13.1 11.5 12 11.8C10.9 12.1 9.9 12.5 9.9 13.6C9.9 14.6 10.8 15.2 12 15.2C13.3 15.2 14.2 14.6 14.2 13.6"
        stroke="#78350F"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function App() {
  const viewportRef = useRef<Railway3DHandle | null>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot>(INITIAL_SNAPSHOT);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const handleSnapshot = useCallback((next: GameSnapshot) => {
    setSnapshot(next);
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '1') {
        viewportRef.current?.buySpeed();
      } else if (e.key === '2') {
        viewportRef.current?.buyVagon();
      } else if (e.key === '3') {
        viewportRef.current?.buyTrain();
      } else if (e.key === '4') {
        viewportRef.current?.unlockNextStage();
      } else if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((c) => !c);
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const speedMultiplier = Math.pow(
    GAME_CONFIG.SPEED_STEP_MULTIPLIER,
    snapshot.activeYard.speedLevel - 1
  ).toFixed(1);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#161b20] text-[#f3f4f6]">
      {/* Full-Viewport 3D Multi-Yard Railway World */}
      <Railway3DViewport
        ref={viewportRef}
        paused={paused}
        onSnapshot={handleSnapshot}
      />

      {/* Top Industrial HUD Bar */}
      <header className="pointer-events-auto absolute top-0 inset-x-0 z-10 flex items-center justify-between gap-4 px-4 sm:px-6 py-2.5 bg-[#151a1f]/95 border-b border-white/10">
        {/* Brand & Active Stage */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#b92b24] text-white border border-white/15 shrink-0">
            <TrainFront className="w-5 h-5" />
          </div>
          <div className="flex items-center gap-2 whitespace-nowrap">
            <h1 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white">
              Temir Yo&apos;l Tycoon 3D
            </h1>
            <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-xs sm:text-sm font-bold text-amber-400 hidden sm:inline">
              {snapshot.activeStage}-Bosqich: {snapshot.activeYard.name}
            </span>
          </div>
        </div>

        {/* Balance & Active Yard Stats */}
        <div className="flex items-center gap-4 sm:gap-6 min-w-0">
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#232a32] border border-amber-500/40 shrink-0">
            <CoinGlyph className="w-5 h-5 shrink-0" />
            <span className="text-xs font-medium text-amber-200/80 hidden sm:inline">
              Balans:
            </span>
            <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-amber-300">
              {snapshot.coins.toLocaleString('en-US')}
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-3 text-xs text-slate-300 whitespace-nowrap font-mono tabular-nums">
            <span className="text-emerald-400 font-semibold">
              Yuk: +{snapshot.activeYard.cargoValue}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              /
            </span>
            <span>
              Olish joyi: {snapshot.activeYard.dockStock}/{snapshot.activeYard.maxDockStock}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              /
            </span>
            <span>
              {snapshot.activeYard.trainCount} poyezd · {snapshot.activeYard.wagonCount} vagon
            </span>
            <span className="text-slate-600" aria-hidden="true">
              /
            </span>
            <span>Sotildi: {snapshot.totalDelivered}</span>
          </div>
        </div>

        {/* Utility Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => viewportRef.current?.resetCamera()}
            aria-label="Kamerani tiklash"
            title="Kamerani 1-bosqichga qaytarish"
            className="flex items-center justify-center w-9 h-9 rounded-lg border border-white/15 bg-[#222931] text-slate-200 hover:bg-[#2d3640] active:scale-95 transition cursor-pointer"
          >
            <Focus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Ovozni yoqish' : "Ovozni o'chirish"}
            title={muted ? 'Ovozni yoqish' : "Ovozni o'chirish"}
            className="flex items-center justify-center w-9 h-9 rounded-lg border border-white/15 bg-[#222931] text-slate-200 hover:bg-[#2d3640] active:scale-95 transition cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Davom ettirish' : 'Pauza'}
            title={paused ? 'Davom ettirish (Space)' : 'Pauza (Space)'}
            className="flex items-center gap-1.5 px-3 h-9 rounded-lg border border-white/15 bg-[#222931] text-xs font-semibold text-white hover:bg-[#2d3640] active:scale-95 transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{paused ? 'Davom' : 'Pauza'}</span>
          </button>

          <button
            type="button"
            onClick={() => viewportRef.current?.resetGame()}
            aria-label="Qayta boshlash"
            title="O'yinni qayta boshlash"
            className="flex items-center justify-center w-9 h-9 rounded-lg border border-white/15 bg-[#222931] text-slate-300 hover:text-red-400 hover:border-red-500/40 hover:bg-[#2d2224] active:scale-95 transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Pause Overlay */}
      {paused && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/35">
          <div className="px-6 py-3 rounded-xl bg-[#161b20] border border-white/20 shadow-2xl font-display text-xl font-bold text-white">
            O&apos;yin pauzada
          </div>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className={`pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(1020px,96vw)] transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
        }`}
      >
        {/* Top Tab Strip: Yard Switcher + Ghost Preview Jump + Collapse Toggle */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-1.5">
          <div className="pointer-events-auto flex items-center gap-1 px-1.5 py-1 rounded-t-lg bg-[#161b20]/95 border border-b-0 border-white/15 overflow-x-auto max-w-full">
            {snapshot.yards.map((y) => (
              <button
                key={y.stage}
                type="button"
                onClick={() => viewportRef.current?.focusStage(y.stage)}
                className={`px-2.5 py-0.5 rounded text-xs font-mono font-bold transition whitespace-nowrap cursor-pointer ${
                  y.stage === snapshot.activeStage
                    ? 'bg-amber-500 text-[#18181b]'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {y.stage}-Maydon
              </button>
            ))}

            <button
              type="button"
              onClick={() => viewportRef.current?.focusGhostYard()}
              className="flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-mono font-semibold text-amber-300/90 hover:text-amber-200 hover:bg-white/10 transition whitespace-nowrap cursor-pointer"
              title="Pastdagi hira maydonga tushish"
            >
              <ArrowDown className="w-3 h-3" />
              <span>{snapshot.nextStage}-Maydon (Pastda)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-[#161b20]/95 border border-b-0 border-white/15 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer whitespace-nowrap"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Ochish</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Yashirish</span>
              </>
            )}
          </button>
        </div>

        {/* 4 Industrial Action Buttons: +Speed, +Vagon, +Train, Keyingi Bosqich */}
        <div className="pointer-events-auto grid grid-cols-2 lg:grid-cols-4 gap-2.5 p-2.5 rounded-2xl bg-[#151a1f]/95 border border-white/15 shadow-2xl">
          {/* +Speed */}
          <button
            type="button"
            onClick={() => viewportRef.current?.buySpeed()}
            disabled={!snapshot.canBuySpeed}
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[58px] rounded-xl border text-left transition active:scale-[0.98] ${
              snapshot.canBuySpeed
                ? 'bg-[#1e2630] border-sky-500/60 hover:bg-[#24303e] cursor-pointer'
                : 'bg-[#1a1f25] border-white/10 opacity-55 cursor-not-allowed'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="font-display text-sm sm:text-base font-extrabold text-white whitespace-nowrap">
                  +Speed
                </span>
              </div>
              <div className="text-[11px] sm:text-xs text-slate-400 truncate">
                {snapshot.activeStage}-maydon · {speedMultiplier}x tezlik
              </div>
            </div>

            <div
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono tabular-nums text-xs sm:text-sm font-bold shrink-0 ${
                snapshot.canBuySpeed
                  ? 'bg-sky-600 text-white'
                  : 'bg-white/10 text-slate-400'
              }`}
            >
              <CoinGlyph className="w-3.5 h-3.5 shrink-0" />
              <span>{snapshot.speedCost.toLocaleString('en-US')}</span>
            </div>
          </button>

          {/* +Vagon */}
          <button
            type="button"
            onClick={() => viewportRef.current?.buyVagon()}
            disabled={!snapshot.canBuyVagon}
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[58px] rounded-xl border text-left transition active:scale-[0.98] ${
              snapshot.canBuyVagon
                ? 'bg-[#1b2926] border-emerald-500/60 hover:bg-[#213430] cursor-pointer'
                : 'bg-[#1a1f25] border-white/10 opacity-55 cursor-not-allowed'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-display text-sm sm:text-base font-extrabold text-white whitespace-nowrap">
                  +Vagon
                </span>
              </div>
              <div className="text-[11px] sm:text-xs text-slate-400 truncate">
                {snapshot.activeYard.wagonCount} vagon · {snapshot.wagonCapacity} yuk/vagon
              </div>
            </div>

            <div
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono tabular-nums text-xs sm:text-sm font-bold shrink-0 ${
                snapshot.maxWagonsReached
                  ? 'bg-white/10 text-slate-400'
                  : snapshot.canBuyVagon
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white/10 text-slate-400'
              }`}
            >
              {snapshot.maxWagonsReached ? (
                <span>Max</span>
              ) : (
                <>
                  <CoinGlyph className="w-3.5 h-3.5 shrink-0" />
                  <span>{snapshot.vagonCost.toLocaleString('en-US')}</span>
                </>
              )}
            </div>
          </button>

          {/* +Train */}
          <button
            type="button"
            onClick={() => viewportRef.current?.buyTrain()}
            disabled={!snapshot.canBuyTrain}
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[58px] rounded-xl border text-left transition active:scale-[0.98] ${
              snapshot.canBuyTrain
                ? 'bg-[#2a1d1f] border-red-500/65 hover:bg-[#362225] cursor-pointer'
                : 'bg-[#1a1f25] border-white/10 opacity-55 cursor-not-allowed'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <TrainFront className="w-4 h-4 text-red-400 shrink-0" />
                <span className="font-display text-sm sm:text-base font-extrabold text-white whitespace-nowrap">
                  +Train
                </span>
              </div>
              <div className="text-[11px] sm:text-xs text-slate-400 truncate">
                Poyezd: {snapshot.activeYard.trainCount}/{snapshot.maxTrainsLimit}
              </div>
            </div>

            <div
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono tabular-nums text-xs sm:text-sm font-bold shrink-0 ${
                snapshot.maxTrainsReached
                  ? 'bg-white/10 text-slate-400'
                  : snapshot.canBuyTrain
                    ? 'bg-[#b91c1c] text-white'
                    : 'bg-white/10 text-slate-400'
              }`}
            >
              {snapshot.maxTrainsReached ? (
                <span>Max</span>
              ) : (
                <>
                  <CoinGlyph className="w-3.5 h-3.5 shrink-0" />
                  <span>{snapshot.trainCost.toLocaleString('en-US')}</span>
                </>
              )}
            </div>
          </button>

          {/* Keyingi Bosqich (Buy & Unlock Next Yard Below) */}
          <button
            type="button"
            onClick={() => viewportRef.current?.unlockNextStage()}
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[58px] rounded-xl border text-left transition active:scale-[0.98] cursor-pointer ${
              snapshot.canUnlockNextStage
                ? 'bg-[#2d2415] border-amber-400/85 hover:bg-[#3a2e18]'
                : 'bg-[#1c2026] border-amber-500/30 hover:bg-[#222830]'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <ArrowUpCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="font-display text-sm sm:text-base font-extrabold text-amber-300 whitespace-nowrap">
                  {snapshot.nextStage}-Bosqich
                </span>
              </div>
              <div className="text-[11px] sm:text-xs text-amber-200/75 truncate">
                {snapshot.nextStageCargoLabel} · +{snapshot.nextStageCargoValue} tanga
              </div>
            </div>

            <div
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono tabular-nums text-xs sm:text-sm font-bold shrink-0 ${
                snapshot.canUnlockNextStage
                  ? 'bg-amber-500 text-[#18181b]'
                  : 'bg-white/10 text-amber-300/75'
              }`}
            >
              <CoinGlyph className="w-3.5 h-3.5 shrink-0" />
              <span>{snapshot.nextStageCost.toLocaleString('en-US')}</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}

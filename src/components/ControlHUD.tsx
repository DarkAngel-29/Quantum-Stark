import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  FlaskConical,
  KeyRound,
  Lock,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  StepForward,
  X,
} from 'lucide-react';
import {
  getPolarizationSymbol,
  type BB84Metrics,
  type PhotonEvent,
} from '../engine/bb84Engine';
import type { ActivePhotonFlight, CameraPreset } from './OpticalBench3D';
import {
  GuidedTourCard,
  TermTip,
  type StoryAct,
  type StoryProgress,
} from './GuidedTourCard';
import { CheckpointModal } from './CheckpointModal';

export type AppMode = 'story' | 'sandbox';
export type PlaybackSpeed = '0.5x' | '1x' | '2x' | 'Instant';

interface ControlHUDProps {
  appMode: AppMode;
  storyAct: StoryAct;
  storyProgress: StoryProgress;
  events: PhotonEvent[];
  metrics: BB84Metrics;
  eveEnabled: boolean;
  eveRate: number;
  noiseRate: number;
  speed: PlaybackSpeed;
  batchSize: 16 | 32;
  isStreaming: boolean;
  activeFlight: ActivePhotonFlight | null;
  lastCompletedEvent: PhotonEvent | null;
  selectedEvent: PhotonEvent | null;
  cameraPreset: CameraPreset;
  showEve: boolean;
  showQuantumMath: boolean;
  onModeChange: (mode: AppMode) => void;
  onToggleQuantumMath: () => void;
  onPrevAct: () => void;
  onNextAct: () => void;
  onJumpToAct: (act: StoryAct) => void;
  onCheckpointComplete: () => void;
  onRetakeCheck: () => void;
  onEveToggle: (enabled: boolean) => void;
  onEveRateChange: (val: number) => void;
  onNoiseRateChange: (val: number) => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  onBatchSizeChange: (size: 16 | 32) => void;
  onFireStream: () => void;
  onFireStoryBatch: (count: number) => void;
  onStopStream: () => void;
  onStepOne: () => void;
  onReset: () => void;
  onSelectEvent: (event: PhotonEvent | null) => void;
  onCameraPresetChange: (preset: CameraPreset) => void;
}

const ALL_CAMERA_OPTIONS: { id: CameraPreset; label: string; eveOnly?: boolean }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'alice', label: 'Alice Emitter' },
  { id: 'eve', label: 'Eve Interceptor', eveOnly: true },
  { id: 'bob', label: 'Bob Detector' },
];

const SPEED_OPTIONS: PlaybackSpeed[] = ['0.5x', '1x', '2x', 'Instant'];

/** Builds a 1-sentence plain-English cause-and-effect story for any completed photon */
function formatCauseAndEffectStory(ev: PhotonEvent): string {
  if (!ev.basisMatch) {
    if (ev.eveCollapsedWrongBasis) {
      return `Alice sent a ${ev.aliceBasis} photon, Eve guessed ${ev.eveBasis} and scrambled it, and Bob picked the wrong ${ev.bobBasis} filter — discarded during filter matching (sifting).`;
    }
    return `Alice sent a ${ev.aliceBasis} photon (bit ${ev.aliceBit}), but Bob guessed the wrong ${ev.bobBasis} filter and read a random ${ev.bobBit} — discarded during filter matching (sifting).`;
  }

  if (ev.isError) {
    if (ev.eveCollapsedWrongBasis) {
      return `Alice sent a ${ev.aliceBasis} photon, Eve guessed ${ev.eveBasis} and scrambled it, so Bob read the wrong bit (${ev.bobBit}) even though he used the right ${ev.bobBasis} filter!`;
    }
    if (ev.noiseOccurred) {
      return `Alice sent a ${ev.aliceBasis} photon (bit ${ev.aliceBit}), cable static flipped it mid-fiber, so Bob read ${ev.bobBit} instead of ${ev.aliceBit} even with the matching ${ev.bobBasis} filter!`;
    }
    return `Alice sent a ${ev.aliceBasis} photon (bit ${ev.aliceBit}), yet Bob read ${ev.bobBit} using the ${ev.bobBasis} filter — mismatch flagged!`;
  }

  const isSample = (ev.index * 5 + (ev.aliceBit ^ ev.bobBit)) % 7 < 2;
  const sampleOutcome = isSample
    ? 'sacrificed in the public sample check.'
    : 'kept unrevealed in the secret key!';

  if (ev.eveCollapsedWrongBasis) {
    return `Alice sent a ${ev.aliceBasis} photon (bit ${ev.aliceBit}), Eve guessed ${ev.eveBasis} and scrambled it, but Bob happened to read ${ev.bobBit} anyway with his matching ${ev.bobBasis} filter — ${sampleOutcome}`;
  }
  if (ev.eveIntercepted) {
    return `Alice sent a ${ev.aliceBasis} photon (bit ${ev.aliceBit}), Eve guessed the matching ${ev.eveBasis} filter without changing it, and Bob read bit ${ev.bobBit} — ${sampleOutcome}`;
  }
  return `Alice sent a ${ev.aliceBasis} photon (bit ${ev.aliceBit}) and Bob picked the matching ${ev.bobBasis} filter, so he reliably read bit ${ev.bobBit} — ${sampleOutcome}`;
}

/** Tracks live animation stage (0..1) for the active photon narrator */
function useLiveFlightStage(
  activeFlight: ActivePhotonFlight | null,
  showEve: boolean
): string | null {
  const [stageText, setStageText] = useState<string | null>(null);

  useEffect(() => {
    if (!activeFlight) {
      setStageText(null);
      return;
    }

    const update = () => {
      const t = Math.min(
        1,
        Math.max(0, (performance.now() - activeFlight.startedAt) / activeFlight.durationMs)
      );
      const ev = activeFlight.event;
      const sym = getPolarizationSymbol(ev.aliceAngle);

      if (!showEve) {
        if (t < 0.14) {
          setStageText(
            `1/2 · Alice tilts photon #${ev.index} using ${ev.aliceBasis} filter → ${ev.aliceAngle}° (${sym})`
          );
        } else if (t < 0.86) {
          setStageText(
            `1/2 · Photon #${ev.index} (${ev.aliceBasis} ${ev.aliceAngle}° ${sym}) traveling through the fiber toward Bob...`
          );
        } else {
          setStageText(
            `2/2 · Bob checks with ${ev.bobBasis} filter → Detector Bit ${ev.bobBit} (${
              ev.basisMatch ? 'Match ✓' : 'Mismatch ✗'
            })`
          );
        }
        return;
      }

      if (t < 0.14) {
        setStageText(
          `1/3 · Alice encodes bit ${ev.aliceBit} using ${ev.aliceBasis} filter → tilting light ${ev.aliceAngle}° (${sym})`
        );
      } else if (t < 0.5) {
        setStageText(
          `1/3 · Photon #${ev.index} (${ev.aliceAngle}° ${sym}) traveling through optical fiber toward Eve...`
        );
      } else if (t < 0.86) {
        if (ev.eveIntercepted && ev.eveCollapsedWrongBasis) {
          setStageText(
            `2/3 · Eve spied with wrong ${ev.eveBasis} filter! Photon scrambled from ${ev.aliceAngle}° → ${ev.eveAngle}°!`
          );
        } else if (ev.eveIntercepted) {
          setStageText(
            `2/3 · Eve spied with matching ${ev.eveBasis} filter — photon unchanged, heading to Bob...`
          );
        } else {
          setStageText(`2/3 · Passing Eve untouched — heading to Bob's receiver...`);
        }
      } else {
        setStageText(
          `3/3 · Bob checks with ${ev.bobBasis} filter → Detector Bit ${ev.bobBit} (${
            ev.isError ? 'ERROR!' : ev.basisMatch ? 'Match ✓' : 'Mismatch ✗'
          })`
        );
      }
    };

    update();
    const id = window.setInterval(update, 60);
    return () => window.clearInterval(id);
  }, [activeFlight, showEve]);

  return stageText;
}

export function ControlHUD({
  appMode,
  storyAct,
  storyProgress,
  events,
  metrics,
  eveEnabled,
  eveRate,
  noiseRate,
  speed,
  batchSize,
  isStreaming,
  activeFlight,
  lastCompletedEvent,
  selectedEvent,
  cameraPreset,
  showEve,
  showQuantumMath,
  onModeChange,
  onToggleQuantumMath,
  onPrevAct,
  onNextAct,
  onJumpToAct,
  onCheckpointComplete,
  onRetakeCheck,
  onEveToggle,
  onEveRateChange,
  onNoiseRateChange,
  onSpeedChange,
  onBatchSizeChange,
  onFireStream,
  onFireStoryBatch,
  onStopStream,
  onStepOne,
  onReset,
  onSelectEvent,
  onCameraPresetChange,
}: ControlHUDProps) {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [copiedKey, setCopiedKey] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const liveStageText = useLiveFlightStage(activeFlight, showEve);

  const isStory = appMode === 'story';
  const showCameraPresets = !isStory || storyAct >= 2 && storyAct <= 4;
  const showBasicMetrics = !isStory || storyAct === 3 || storyAct === 4;
  const showQberMeter = !isStory || storyAct === 4;
  const showLeftControls = !isStory || (storyAct >= 2 && storyAct <= 4);
  const showSiftingMatrix = !isStory || storyAct === 3 || storyAct === 4;
  const showNarrator = !isStory || (storyAct >= 2 && storyAct <= 4);
  const showCheckpointModal = isStory && storyAct === 5 && !storyProgress.checkpointPassed;
  const showEveRowInMatrix = !isStory || storyAct >= 4;

  const cameraOptions = useMemo(
    () =>
      ALL_CAMERA_OPTIONS.filter((opt) => (opt.eveOnly ? showEve : true)),
    [showEve]
  );

  useEffect(() => {
    if (scrollContainerRef.current && events.length > 0 && !selectedEvent) {
      scrollContainerRef.current.scrollLeft = scrollContainerRef.current.scrollWidth;
    }
  }, [events.length, selectedEvent]);

  // Auto-expand the Sifting & Basis Matrix when entering Acts 3 or 4
  useEffect(() => {
    if (appMode === 'story' && (storyAct === 3 || storyAct === 4)) {
      setDrawerOpen(true);
    }
  }, [appMode, storyAct]);

  const handleCopyKey = async () => {
    if (!metrics.siftedKey) return;
    try {
      await navigator.clipboard.writeText(metrics.siftedKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const qberIsHigh = metrics.siftedLength > 0 && metrics.qber >= 11;
  const matchRate =
    metrics.totalSent > 0 ? Math.round((metrics.siftedLength / metrics.totalSent) * 100) : 0;
  const discardedCount = metrics.totalSent - metrics.siftedLength;

  const narratorEvent = selectedEvent ?? lastCompletedEvent;

  // Build cumulative QBER sparkline points across sifted photons (0..35% scale)
  const qberSparkline = useMemo(() => {
    let sifted = 0;
    let errs = 0;
    const pts: number[] = [];
    for (const ev of events) {
      if (ev.basisMatch) {
        sifted++;
        if (ev.isError) errs++;
        pts.push((errs / sifted) * 100);
      }
    }
    if (pts.length === 0) return '';
    const w = 58;
    const h = 22;
    const maxY = 35;
    return pts
      .map((val, idx) => {
        const x = pts.length === 1 ? w : (idx / (pts.length - 1)) * w;
        const y = h - Math.min(1, val / maxY) * h;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [events]);

  const qberBarPercent = Math.min(100, (metrics.qber / 35) * 100);
  const thresholdPercent = (11 / 35) * 100;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* TOP BAR */}
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/78 px-3.5 py-2 backdrop-blur-xl shadow-2xl">
        {/* Brand + Mode Switcher + Camera Presets */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 pr-1">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
              <Radio className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-slate-100 leading-none">
                BB84 QKD Lab
              </h1>
              <p className="mt-0.5 text-[11px] text-slate-400 leading-none">
                Quantum Key Exchange
              </p>
            </div>
          </div>

          {/* Story Mode vs Sandbox Mode Toggle */}
          <div
            className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-slate-900/80 p-0.5"
            role="tablist"
            aria-label="Simulation mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={isStory}
              onClick={() => onModeChange('story')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                isStory
                  ? 'border border-cyan-400/45 bg-cyan-500/20 text-cyan-100 shadow-sm'
                  : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Story Mode (Guided)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isStory}
              onClick={() => onModeChange('sandbox')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                !isStory
                  ? 'border border-emerald-400/45 bg-emerald-500/20 text-emerald-100 shadow-sm'
                  : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Sandbox Mode (Full Lab)</span>
            </button>
          </div>

          {showCameraPresets && (
            <>
              <div className="hidden h-6 w-px bg-white/10 xl:block" />
              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900/70 p-1">
                <Camera className="mx-1.5 h-3.5 w-3.5 text-slate-400 shrink-0" />
                {cameraOptions.map((cam) => {
                  const active = cameraPreset === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onCameraPresetChange(cam.id)}
                      className={`rounded-md px-2 py-1 text-xs font-medium transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 shadow-sm'
                          : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      {cam.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Right Side: Progressive Metrics or Compact Act Indicator */}
        {isStory && storyAct <= 2 ? (
          <div className="flex items-center gap-2 rounded-lg border border-cyan-500/20 bg-cyan-950/25 px-3 py-1.5 text-xs font-medium text-cyan-200">
            <span className="font-mono text-cyan-300">Act {storyAct}/5</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300">
              {storyAct === 1 ? 'The Secret & The Spy' : 'Light with a Twist'}
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            {showBasicMetrics && (
              <>
                <div className="flex flex-col" title="Total single photons sent by Alice">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Photons Sent
                  </span>
                  <span className="font-mono text-base font-semibold tabular-nums text-slate-100">
                    {metrics.totalSent}
                  </span>
                </div>

                <div className="h-7 w-px bg-white/10" />

                <div className="flex flex-col" title="Photons where Alice & Bob guessed the same filter">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Matching Filters
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-base font-semibold tabular-nums text-sky-300">
                      {metrics.siftedLength}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      ({matchRate}%)
                    </span>
                  </div>
                </div>
              </>
            )}

            {showQberMeter && (
              <>
                <div className="h-7 w-px bg-white/10" />
                <div
                  className="flex items-center gap-3"
                  title="Quantum Bit Error Rate — Spy alarm triggers at ≥ 11%"
                >
                  <div className="flex flex-col min-w-[136px]">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                        <TermTip
                          label="Error Rate (QBER)"
                          tip="Quantum Bit Error Rate: the percentage of matching-filter bits that came out wrong — 11% or higher signals a spy."
                          placement="bottom"
                        />
                      </span>
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          qberIsHigh ? 'text-red-400' : 'text-emerald-400'
                        }`}
                      >
                        {metrics.qber.toFixed(1)}%
                      </span>
                    </div>
                    <div className="relative mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          qberIsHigh ? 'bg-red-500' : 'bg-emerald-400'
                        }`}
                        style={{ width: `${qberBarPercent}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-[2px] bg-amber-300/90"
                        style={{ left: `${thresholdPercent}%` }}
                        title="11% Quantum Security Threshold"
                      />
                    </div>
                  </div>

                  {qberSparkline && (
                    <svg
                      width="58"
                      height="22"
                      viewBox="0 0 58 22"
                      className="hidden sm:block shrink-0 rounded border border-white/10 bg-slate-900/70"
                      aria-label="QBER trend sparkline"
                    >
                      <line
                        x1="0"
                        y1={22 - (11 / 35) * 22}
                        x2="58"
                        y2={22 - (11 / 35) * 22}
                        stroke="rgba(251, 191, 36, 0.45)"
                        strokeDasharray="2 2"
                        strokeWidth="1"
                      />
                      <polyline
                        fill="none"
                        stroke={qberIsHigh ? '#f87171' : '#34d399'}
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={qberSparkline}
                      />
                    </svg>
                  )}

                  {metrics.intrusionDetected ? (
                    <div
                      role="status"
                      className="flex items-center gap-1.5 rounded-lg border border-red-500/45 bg-red-500/15 px-2.5 py-1 text-xs font-semibold tracking-wide text-red-300 shadow-[0_0_16px_rgba(239,68,68,0.2)]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                      <span>EAVESDROPPER DETECTED</span>
                    </div>
                  ) : (
                    <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>{metrics.siftedLength > 0 ? 'Channel Secure' : 'Ready'}</span>
                    </div>
                  )}
                </div>
              </>
            )}

            {showBasicMetrics && !isStory && (
              <>
                <div className="hidden h-7 w-px bg-white/10 xl:block" />
                <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-900/75 px-2.5 py-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <div className="flex flex-col">
                    <span className="text-[9px] font-medium uppercase tracking-wider text-slate-400 leading-none">
                      Shared Secret Key
                    </span>
                    <span className="mt-0.5 max-w-[150px] truncate font-mono text-xs text-slate-100 tabular-nums">
                      {metrics.siftedKey.length > 0 ? metrics.siftedKey : '—'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyKey}
                    disabled={!metrics.siftedKey}
                    title="Copy sifted key"
                    className="ml-1 rounded p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100 disabled:opacity-35 cursor-pointer"
                  >
                    {copiedKey ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </header>

      {/* MIDDLE ROW: LEFT COLUMN (Controls + Desktop Story Card) leaving center 3D optical bench completely open */}
      <div className="flex min-h-0 flex-1 items-start justify-start gap-4 py-2">
        {(showLeftControls || (isStory && !showCheckpointModal)) && (
          <div
            className={`flex max-h-full w-full flex-col gap-2.5 overflow-y-auto lab-scroll ${
              isStory ? 'lg:w-[336px]' : 'lg:w-[276px]'
            } ${!showLeftControls && isStory ? 'lg:mt-auto' : ''}`}
          >
            {showLeftControls && (
              <aside className="pointer-events-auto w-full shrink-0 rounded-xl border border-white/10 bg-slate-950/80 backdrop-blur-xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  {isStory ? `Act ${storyAct} Controls` : 'Channel Controls'}
                </span>
              </div>
              {!isStory && (
                <button
                  type="button"
                  onClick={() => setControlsOpen((v) => !v)}
                  aria-label={controlsOpen ? 'Collapse controls' : 'Expand controls'}
                  className="rounded p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100 cursor-pointer"
                >
                  {controlsOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
              )}
            </div>

            {(controlsOpen || isStory) && (
              <div className={isStory ? 'space-y-2.5 p-3' : 'space-y-2 p-2.5'}>
                {/* STORY ACT 2: ONLY "Step 1 Photon" */}
                {isStory && storyAct === 2 && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={Boolean(activeFlight)}
                      onClick={onStepOne}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-3 py-2.5 text-xs font-semibold text-cyan-100 transition-all duration-150 hover:bg-cyan-500/30 active:scale-[0.97] disabled:opacity-50 cursor-pointer shadow-[0_0_20px_rgba(6,182,212,0.18)]"
                    >
                      <StepForward className="h-4 w-4 text-cyan-300" />
                      {activeFlight ? 'Photon in flight...' : 'Step 1 Photon'}
                    </button>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      Fired <strong className="font-mono text-slate-200">{storyProgress.act2PhotonsSent}</strong>{' '}
                      single photon{storyProgress.act2PhotonsSent === 1 ? '' : 's'} so far. Watch Alice&apos;s
                      filter disc tilt each light wave.
                    </p>
                  </div>
                )}

                {/* STORY ACT 3: ONLY "Send 8 Photons" */}
                {isStory && storyAct === 3 && (
                  <div className="space-y-2">
                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={onStopStream}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/20 px-3 py-2.5 text-xs font-semibold text-red-200 transition-all duration-150 hover:bg-red-500/30 active:scale-[0.97] cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                        Stop Batch
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onFireStoryBatch(8)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-3 py-2.5 text-xs font-semibold text-cyan-100 transition-all duration-150 hover:bg-cyan-500/30 active:scale-[0.97] cursor-pointer shadow-[0_0_20px_rgba(6,182,212,0.18)]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Send 8 Photons
                      </button>
                    )}
                    <p className="text-[11px] text-slate-400 leading-snug">
                      Each photon fills a column in the Filter Matching Matrix below so you can compare
                      Alice&apos;s filter to Bob&apos;s guess.
                    </p>
                  </div>
                )}

                {/* STORY ACT 4: Eve Toggle (LOCKED to 100%) + Send 16 Photons */}
                {isStory && storyAct === 4 && (
                  <div className="space-y-2.5">
                    <div
                      className={`space-y-2 rounded-lg border p-2.5 transition-colors ${
                        eveEnabled
                          ? 'border-amber-500/45 bg-amber-950/25'
                          : 'border-white/10 bg-slate-900/55'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Eye
                            className={`h-3.5 w-3.5 ${
                              eveEnabled ? 'text-amber-400' : 'text-slate-400'
                            }`}
                          />
                          <span className="text-xs font-semibold text-slate-100">
                            Eve (Eavesdropper)
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          disabled={isStreaming}
                          aria-checked={eveEnabled}
                          aria-label="Toggle Eve (Eavesdropper) Mode"
                          onClick={() => onEveToggle(!eveEnabled)}
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                            isStreaming ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            eveEnabled
                              ? 'border-amber-400/60 bg-amber-500/35'
                              : 'border-slate-600 bg-slate-800'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                              eveEnabled
                                ? 'translate-x-4.5 bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
                                : 'translate-x-0.5 bg-slate-400'
                            }`}
                          />
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Lock className="h-3 w-3 text-amber-400/80" />
                          Locked for Act 4
                        </span>
                        <span className="font-mono font-semibold text-amber-300">
                          {eveEnabled ? '100% Intercept' : 'OFF (0%)'}
                        </span>
                      </div>
                    </div>

                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={onStopStream}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/20 px-3 py-2.5 text-xs font-semibold text-red-200 transition-all duration-150 hover:bg-red-500/30 active:scale-[0.97] cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                        Stop Batch
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onFireStoryBatch(16)}
                        className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                          eveEnabled
                            ? 'border-amber-400/45 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 shadow-[0_0_20px_rgba(245,158,11,0.18)]'
                            : 'border-cyan-400/40 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        {eveEnabled ? 'Send 16 Photons (Eve ON)' : 'Send 16 Photons (Clean)'}
                      </button>
                    )}
                  </div>
                )}

                {/* FULL SANDBOX MODE CONTROLS */}
                {!isStory && (
                  <>
                    {/* Fire Stream + Batch Size + Step 1 + Reset */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        {isStreaming ? (
                          <button
                            type="button"
                            onClick={onStopStream}
                            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/20 px-3 py-2 text-xs font-semibold text-red-200 transition-all duration-150 hover:bg-red-500/30 active:scale-[0.97] cursor-pointer"
                          >
                            <Square className="h-3.5 w-3.5 fill-current" />
                            Stop Stream
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onFireStream}
                            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-3 py-2 text-xs font-semibold text-cyan-100 transition-all duration-150 hover:bg-cyan-500/30 active:scale-[0.97] cursor-pointer shadow-[0_0_20px_rgba(6,182,212,0.18)]"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            Fire Stream ({batchSize})
                          </button>
                        )}

                        <div className="flex rounded-lg border border-white/10 bg-slate-900/80 p-0.5">
                          {([16, 32] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              disabled={isStreaming}
                              onClick={() => onBatchSizeChange(sz)}
                              className={`rounded-md px-2 py-1.5 font-mono text-[11px] font-medium transition-all cursor-pointer disabled:opacity-50 ${
                                batchSize === sz
                                  ? 'bg-slate-700 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={onStepOne}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 transition-all duration-150 hover:border-white/25 hover:bg-slate-800/80 active:scale-[0.97] disabled:opacity-45 cursor-pointer"
                        >
                          <StepForward className="h-3.5 w-3.5 text-cyan-400" />
                          Step 1 Photon
                        </button>

                        <button
                          type="button"
                          onClick={onReset}
                          title="Reset simulation"
                          className="flex items-center justify-center rounded-lg border border-white/15 bg-slate-900/80 p-2 text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-slate-800/80 hover:text-white active:scale-[0.97] cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Interactive Eve Mode Toggle + Probability Slider */}
                    <div
                      className={`space-y-2 rounded-lg border p-2.5 transition-colors ${
                        eveEnabled
                          ? 'border-amber-500/40 bg-amber-950/20'
                          : 'border-white/10 bg-slate-900/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Eye
                            className={`h-3.5 w-3.5 ${
                              eveEnabled ? 'text-amber-400' : 'text-slate-400'
                            }`}
                          />
                          <span className="text-xs font-semibold text-slate-100">
                            Eve (Eavesdropper) Mode
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          disabled={isStreaming}
                          aria-checked={eveEnabled}
                          aria-label="Toggle Eve (Eavesdropper) Mode"
                          onClick={() => onEveToggle(!eveEnabled)}
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                            isStreaming ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            eveEnabled
                              ? 'border-amber-400/60 bg-amber-500/35'
                              : 'border-slate-600 bg-slate-800'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                              eveEnabled
                                ? 'translate-x-4.5 bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
                                : 'translate-x-0.5 bg-slate-400'
                            }`}
                          />
                        </button>
                      </div>

                      <div
                        className={`space-y-1 transition-opacity ${
                          eveEnabled ? 'opacity-100' : 'opacity-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor="eve-slider"
                            className="text-[11px] font-medium text-slate-300"
                          >
                            Intercept Probability
                          </label>
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums ${
                              eveEnabled ? 'text-amber-300' : 'text-slate-400'
                            }`}
                          >
                            {eveEnabled ? `${eveRate}%` : 'OFF'}
                          </span>
                        </div>
                        <input
                          id="eve-slider"
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={eveEnabled ? eveRate : 0}
                          onChange={(e) => onEveRateChange(Number(e.target.value))}
                          className="lab-slider amber-slider w-full"
                        />
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {!eveEnabled
                            ? 'Eve is offline — photons reach Bob untouched.'
                            : `Eve intercepts ${eveRate}% of photons, scrambling wrong-filter states.`}
                        </p>
                      </div>
                    </div>

                    {/* Channel Noise Slider */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label htmlFor="noise-slider" className="text-xs font-medium text-slate-200">
                          Cable Static (Noise)
                        </label>
                        <span className="font-mono text-xs font-semibold tabular-nums text-sky-300">
                          {noiseRate}%
                        </span>
                      </div>
                      <input
                        id="noise-slider"
                        type="range"
                        min={0}
                        max={10}
                        step={1}
                        value={noiseRate}
                        onChange={(e) => onNoiseRateChange(Number(e.target.value))}
                        className="lab-slider sky-slider w-full"
                      />
                    </div>

                    {/* Playback Speed Selector */}
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-slate-200">Playback Speed</span>
                      <div className="grid grid-cols-4 gap-1 rounded-lg border border-white/10 bg-slate-900/75 p-1">
                        {SPEED_OPTIONS.map((opt) => {
                          const active = speed === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => onSpeedChange(opt)}
                              className={`rounded-md py-1 font-mono text-[11px] font-medium transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                                active
                                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                                  : 'text-slate-400 border border-transparent hover:text-slate-200'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Compact Filter Code Legend + Quantum Math Toggle */}
                    <div className="rounded-lg border border-white/10 bg-slate-900/65 px-2.5 py-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-medium text-slate-300">Basis &amp; Light Tilt</span>
                        <button
                          type="button"
                          onClick={onToggleQuantumMath}
                          aria-pressed={showQuantumMath}
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors cursor-pointer ${
                            showQuantumMath
                              ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                              : 'border-white/15 bg-slate-950/70 text-slate-300 hover:text-white'
                          }`}
                        >
                          {showQuantumMath ? 'Ket |ψ⟩' : 'Plain'}
                        </button>
                      </div>
                      <div className="flex flex-col gap-0.5 font-mono text-[10.5px] text-slate-400">
                        <span title="A filter aligned horizontally (0°) or vertically (90°) to encode 0 or 1.">
                          <strong className="text-cyan-300">+ ○</strong> Straight (Rectilinear): 0=0° (—), 1=90° (|)
                        </span>
                        <span title="A filter tilted at 45° or 135° to encode 0 or 1.">
                          <strong className="text-amber-300">× ◇</strong> Tilted (Diagonal): 0=45° (/), 1=135° (\)
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
              </aside>
            )}

            {/* Desktop Story Card docked cleanly in left/bottom-left column */}
            {isStory && !showCheckpointModal && (
              <div className="hidden lg:block">
                <GuidedTourCard
                  act={storyAct}
                  progress={storyProgress}
                  onPrevAct={onPrevAct}
                  onNextAct={onNextAct}
                  onJumpToAct={onJumpToAct}
                  onOpenSandbox={() => onModeChange('sandbox')}
                  onRetakeCheck={onRetakeCheck}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM SECTION */}
      <div className="flex flex-col gap-2">
        {/* Live Step-by-Step Narrator Pill */}
        {showNarrator && (liveStageText || narratorEvent) && (
          <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-lg border border-cyan-500/25 bg-slate-950/85 px-3.5 py-2 text-xs backdrop-blur-xl shadow-lg">
            <div className="flex items-center gap-2 text-slate-200">
              <Sparkles className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <span className="font-medium text-cyan-200 shrink-0">
                {liveStageText ? 'Live:' : selectedEvent ? 'Selected:' : 'Last Photon:'}
              </span>
              <span className="text-slate-200">
                {liveStageText ?? (narratorEvent ? formatCauseAndEffectStory(narratorEvent) : '')}
              </span>
            </div>
            {selectedEvent && !liveStageText && (
              <button
                type="button"
                onClick={() => onSelectEvent(null)}
                aria-label="Clear qubit selection"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Mobile/Tablet Collapsible Story Card docked at bottom (< lg screens) */}
        {isStory && !showCheckpointModal && (
          <div className="lg:hidden">
            <GuidedTourCard
              act={storyAct}
              progress={storyProgress}
              onPrevAct={onPrevAct}
              onNextAct={onNextAct}
              onJumpToAct={onJumpToAct}
              onOpenSandbox={() => onModeChange('sandbox')}
              onRetakeCheck={onRetakeCheck}
            />
          </div>
        )}

        {/* Collapsible Sifting & Basis Matrix */}
        {showSiftingMatrix && (
          <section className="pointer-events-auto rounded-xl border border-white/10 bg-slate-950/82 backdrop-blur-xl shadow-2xl overflow-hidden">
            <div
              onClick={() => setDrawerOpen((v) => !v)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setDrawerOpen((v) => !v);
                }
              }}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 hover:bg-white/[0.03] transition-colors cursor-pointer select-none"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span
                  title="Alice and Bob compare only which filter shapes they used in public, keeping matches and discarding mismatches."
                  className="text-xs font-semibold uppercase tracking-wider text-slate-200 border-b border-dotted border-slate-500/70 cursor-help"
                >
                  Filter Matching Matrix (Sifting)
                </span>
                <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                    Kept: {metrics.siftedLength - metrics.errorCount}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-400">
                    Discarded: {discardedCount}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 ${
                      metrics.errorCount > 0
                        ? 'bg-red-500/15 text-red-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    Errors: {metrics.errorCount}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="hidden sm:inline">
                  {events.length > 0
                    ? 'Click any photon column to highlight its 3D path & see why it matched or erred'
                    : isStory && storyAct === 3
                      ? 'Click "Send 8 Photons" to fill the filter matching table'
                      : 'Fire a stream or step a photon to populate'}
                </span>
                {drawerOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              </div>
            </div>

            {drawerOpen && (
              <div className="border-t border-white/10">
                {events.length === 0 ? (
                  <div className="flex h-20 items-center justify-center px-4 text-center text-xs text-slate-400">
                    {isStory && storyAct === 3 ? (
                      <>
                        Press <strong className="mx-1 text-cyan-300">Send 8 Photons</strong> on the left to watch Bob guess filters and sift the matching key.
                      </>
                    ) : (
                      <>
                        No photons sent yet — press <strong className="mx-1 text-cyan-300">Fire Stream</strong> to begin.
                      </>
                    )}
                  </div>
                ) : (
                  <div ref={scrollContainerRef} className="lab-scroll overflow-x-auto">
                    <div className="inline-flex min-w-full">
                      {/* Sticky Row Labels Column */}
                      <div className="sticky left-0 z-10 flex flex-col border-r border-white/10 bg-[#060b14] font-medium text-[11px] text-slate-400 shrink-0">
                        <div className="h-7 flex items-center px-3 border-b border-white/5 text-slate-300 font-semibold">
                          Photon #
                        </div>
                        <div className="h-7 flex items-center px-3 border-b border-white/5">
                          Alice Sent
                        </div>
                        {showEveRowInMatrix && (
                          <div className="h-6 flex items-center px-3 border-b border-white/5 text-amber-300/90">
                            Eve Spy Filter
                          </div>
                        )}
                        <div className="h-6 flex items-center px-3 border-b border-white/5">
                          Bob&apos;s Filter
                        </div>
                        <div className="h-6 flex items-center px-3 border-b border-white/5">
                          Bob Read
                        </div>
                        <div className="h-8 flex items-center px-3 font-semibold text-slate-300">
                          Result
                        </div>
                      </div>

                      {/* Photon Columns */}
                      {events.map((ev) => {
                        const isSelected = selectedEvent?.id === ev.id;
                        const isActive = activeFlight?.event.id === ev.id;
                        const isSample =
                          ev.basisMatch &&
                          ((ev.index * 5 + (ev.aliceBit ^ ev.bobBit)) % 7 < 2 || ev.isError);
                        const colTint = isSelected
                          ? 'bg-cyan-500/15 ring-1 ring-inset ring-cyan-400/70'
                          : isActive
                            ? 'bg-sky-500/10'
                            : ev.isError
                              ? 'bg-red-500/[0.06] hover:bg-red-500/12'
                              : ev.basisMatch && isSample
                                ? 'bg-amber-500/[0.04] hover:bg-amber-500/10'
                                : ev.basisMatch
                                  ? 'bg-emerald-500/[0.04] hover:bg-emerald-500/10'
                                  : 'hover:bg-white/[0.04]';

                        const aliceSym = getPolarizationSymbol(ev.aliceAngle);

                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => onSelectEvent(isSelected ? null : ev)}
                            className={`flex flex-col min-w-[168px] border-r border-white/5 font-mono text-[11px] tabular-nums transition-colors cursor-pointer text-center ${colTint}`}
                          >
                            <div className="h-7 w-full flex items-center justify-center border-b border-white/5 text-slate-300 font-semibold">
                              #{ev.index}
                            </div>
                            <div className="h-7 w-full flex items-center justify-center gap-1.5 border-b border-white/5 text-slate-100">
                              <span>{ev.aliceBit}</span>
                              <span
                                className={`font-semibold ${
                                  ev.aliceBasis === '+' ? 'text-cyan-300' : 'text-amber-300'
                                }`}
                              >
                                {ev.aliceBasis}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {showQuantumMath ? `${ev.aliceAngle}°` : aliceSym}
                              </span>
                            </div>
                            {showEveRowInMatrix && (
                              <div
                                className={`h-6 w-full flex items-center justify-center border-b border-white/5 ${
                                  ev.eveCollapsedWrongBasis
                                    ? 'text-red-300 font-semibold'
                                    : ev.eveIntercepted
                                      ? 'text-amber-300'
                                      : 'text-slate-600'
                                }`}
                              >
                                {ev.eveIntercepted
                                  ? ev.eveCollapsedWrongBasis
                                    ? `${ev.eveBasis} (scrambled)`
                                    : `${ev.eveBasis}`
                                  : '—'}
                              </div>
                            )}
                            <div
                              className={`h-6 w-full flex items-center justify-center border-b border-white/5 font-semibold ${
                                ev.bobBasis === '+' ? 'text-cyan-300' : 'text-amber-300'
                              }`}
                            >
                              {ev.bobBasis}
                            </div>
                            <div className="h-6 w-full flex items-center justify-center border-b border-white/5 text-slate-100">
                              {ev.bobBit}
                            </div>
                            <div className="h-8 w-full flex items-center justify-center px-1.5">
                              {ev.isError ? (
                                <span className="animate-pulse inline-flex items-center rounded border border-red-500/60 bg-gradient-to-r from-red-500/25 to-amber-500/20 px-1.5 py-0.5 font-sans text-[10px] font-bold tracking-tight text-red-200 whitespace-nowrap">
                                  SPY ALERT! (Sample Mismatch)
                                </span>
                              ) : ev.basisMatch && isSample ? (
                                <span className="inline-flex items-center rounded border border-amber-400/45 bg-gradient-to-r from-sky-500/18 to-amber-500/18 px-1.5 py-0.5 font-sans text-[10px] font-semibold tracking-tight text-amber-200 whitespace-nowrap">
                                  SAMPLE CHECK (Sacrificed)
                                </span>
                              ) : ev.basisMatch && !isSample ? (
                                <span className="inline-flex items-center rounded border border-emerald-500/40 bg-emerald-500/18 px-1.5 py-0.5 font-sans text-[10px] font-semibold tracking-tight text-emerald-300 whitespace-nowrap">
                                  KEPT (Secret Key)
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 font-sans text-[10px] font-medium tracking-tight text-slate-400 whitespace-nowrap">
                                  DISCARDED (Wrong Filter)
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Act 5: 3-Question Checkpoint Modal */}
      {showCheckpointModal && (
        <CheckpointModal
          onComplete={onCheckpointComplete}
          onBackToAct4={() => onJumpToAct(4)}
        />
      )}
    </div>
  );
}

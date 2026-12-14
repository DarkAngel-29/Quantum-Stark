import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FlaskConical,
  Lock,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';

export type StoryAct = 1 | 2 | 3 | 4 | 5;

export interface StoryProgress {
  act2PhotonsSent: number;
  act3BatchCompleted: boolean;
  act4EveBatchCompleted: boolean;
  act4ErrorsSeen: number;
  eveEnabled: boolean;
  checkpointPassed: boolean;
  siftedCount: number;
  errorCount: number;
  qber: number;
  isStreaming: boolean;
}

export function TermTip({
  label,
  tip,
  placement = 'top',
  className = '',
}: {
  label: string;
  tip: string;
  placement?: 'top' | 'bottom';
  className?: string;
}) {
  const posClass =
    placement === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5';

  return (
    <span
      title={tip}
      className={`group relative inline-flex items-center border-b border-dotted border-slate-400/70 cursor-help ${className}`}
    >
      <span>{label}</span>
      <span
        role="tooltip"
        className={`pointer-events-none ${posClass} left-1/2 z-50 hidden w-56 -translate-x-1/2 rounded-lg border border-cyan-400/35 bg-slate-950/95 px-2.5 py-1.5 text-[11px] font-normal leading-snug text-slate-200 opacity-0 shadow-2xl transition-opacity duration-150 group-hover:opacity-100 lg:block absolute`}
      >
        {tip}
      </span>
    </span>
  );
}

interface GuidedTourCardProps {
  act: StoryAct;
  progress: StoryProgress;
  onPrevAct: () => void;
  onNextAct: () => void;
  onJumpToAct: (act: StoryAct) => void;
  onOpenSandbox: () => void;
  onRetakeCheck: () => void;
}

const ACT_TITLES: Record<StoryAct, string> = {
  1: 'The Secret & The Spy',
  2: 'Light with a Twist',
  3: 'The Guessing Game',
  4: 'Catching Eve',
  5: 'Sandbox Ready',
};

export function GuidedTourCard({
  act,
  progress,
  onPrevAct,
  onNextAct,
  onJumpToAct,
  onOpenSandbox,
  onRetakeCheck,
}: GuidedTourCardProps) {
  const [mobileCollapsed, setMobileCollapsed] = useState(false);

  const canAdvance =
    act === 1 ||
    (act === 2 && progress.act2PhotonsSent >= 2) ||
    (act === 3 && progress.act3BatchCompleted) ||
    (act === 4 && progress.act4EveBatchCompleted);

  return (
    <div className="pointer-events-auto w-full rounded-xl border border-cyan-400/30 bg-slate-950/90 px-4 py-3 backdrop-blur-xl shadow-[0_18px_50px_rgba(0,0,0,0.72)]">
      {/* Header (with mobile collapse toggle) */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-cyan-500/15 text-cyan-300">
            {act === 4 ? (
              <Eye className="h-3 w-3 text-amber-400" />
            ) : (
              <BookOpen className="h-3 w-3" />
            )}
          </div>
          <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
            Act {act} of 5 · {ACT_TITLES[act]}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1">
            {([1, 2, 3, 4, 5] as StoryAct[]).map((idx) => {
              const isActive = idx === act;
              const isUnlocked =
                idx <= act ||
                idx === 2 ||
                (idx === 3 && progress.act2PhotonsSent >= 2) ||
                (idx === 4 && progress.act3BatchCompleted) ||
                (idx === 5 && progress.act4EveBatchCompleted);
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => onJumpToAct(idx)}
                  aria-label={`Act ${idx}: ${ACT_TITLES[idx]}`}
                  className={`h-1.5 rounded-full transition-all ${
                    isActive
                      ? 'w-4 bg-cyan-400'
                      : isUnlocked
                        ? 'w-1.5 bg-slate-500 hover:bg-cyan-300 cursor-pointer'
                        : 'w-1.5 bg-slate-800 cursor-not-allowed'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setMobileCollapsed((v) => !v)}
            aria-label={mobileCollapsed ? 'Expand story card' : 'Collapse story card'}
            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
          >
            {mobileCollapsed ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Body (always visible on desktop lg+, collapsible on < lg) */}
      <div className={mobileCollapsed ? 'hidden lg:block' : 'block'}>
        <div className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-300">
          {act === 1 && (
            <>
              <h2 className="text-sm font-semibold tracking-tight text-slate-100">
                Why normal digital secrets can be copied in silence
              </h2>
              <p>
                Meet <strong className="text-cyan-300">Alice</strong> (left) and{' '}
                <strong className="text-sky-300">Bob</strong> (right). When ordinary{' '}
                <code className="font-mono text-slate-100">0</code>s and{' '}
                <code className="font-mono text-slate-100">1</code>s travel down a cable, a hidden
                spy can siphon off an exact copy without changing the signal.
              </p>
              <p className="text-slate-400">
                The <strong className="text-slate-200">BB84 protocol</strong> sends{' '}
                <strong className="text-cyan-200">one single photon at a time</strong>. Peeking at a
                fragile photon can alter it — leaving tracks Alice and Bob can catch.
              </p>
            </>
          )}

          {act === 2 && (
            <>
              <h2 className="text-sm font-semibold tracking-tight text-slate-100">
                Encoding bits with light angle filters
              </h2>
              <p>
                Alice tilts each photon with one of two filter shapes before it reaches Bob&apos;s{' '}
                <TermTip
                  label="Light Splitter (Polarizing Beam Splitter)"
                  tip="A crystal cube at Bob's receiver that routes each photon to Detector 0 or Detector 1 based on its tilt."
                  className="text-slate-100 font-medium"
                />
                :
              </p>
              <div className="space-y-1.5 font-mono text-[11px]">
                <div className="rounded-lg border border-cyan-500/25 bg-slate-900/80 px-2.5 py-1.5">
                  <div className="font-sans font-semibold text-cyan-300">
                    <TermTip
                      label="Straight Filter + (Rectilinear)"
                      tip="A filter aligned horizontally (0°) or vertically (90°) to encode 0 or 1."
                    />
                  </div>
                  <div className="mt-0.5 text-slate-200">0 = — (flat) · 1 = | (upright)</div>
                </div>
                <div className="rounded-lg border border-amber-500/30 bg-slate-900/80 px-2.5 py-1.5">
                  <div className="font-sans font-semibold text-amber-300">
                    <TermTip
                      label="Tilted Filter × (Diagonal)"
                      tip="A filter tilted at 45° or 135° to encode 0 or 1."
                    />
                  </div>
                  <div className="mt-0.5 text-slate-200">0 = / (right) · 1 = \ (left)</div>
                </div>
              </div>
              <p className="text-slate-400">
                Click <strong className="text-slate-200">Step 1 Photon</strong> above at least{' '}
                <strong className="text-slate-200">2 times</strong> to watch Alice&apos;s filter
                send tilted light to Bob.
              </p>
            </>
          )}

          {act === 3 && (
            <>
              <h2 className="text-sm font-semibold tracking-tight text-slate-100">
                Bob guesses filters — then they compare notes
              </h2>
              <p>
                Bob guesses <code className="font-mono text-cyan-300">+</code> or{' '}
                <code className="font-mono text-amber-300">×</code> randomly. Over the{' '}
                <strong className="text-sky-200">Public Classical Channel</strong>, Alice &amp; Bob
                compare filter shapes for 100% of photons during{' '}
                <TermTip
                  label="Filter Matching (Sifting)"
                  tip="Alice and Bob compare only which filter shapes they used in public, keeping matches and discarding mismatches."
                  className="text-slate-100 font-medium"
                />
                : wrong filters give a 50/50 random guess and are discarded, while sharing filter
                shapes alone reveals nothing about <code className="font-mono">0</code> or{' '}
                <code className="font-mono">1</code>.
              </p>
              {progress.act3BatchCompleted && (
                <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>
                    Kept <strong className="font-mono">{progress.siftedCount}</strong> key bits with{' '}
                    <strong className="font-mono">0</strong> errors!
                  </span>
                </div>
              )}
            </>
          )}

          {act === 4 && (
            <>
              <h2 className="text-sm font-semibold tracking-tight text-slate-100">
                Enter Eve: the eavesdropper trap
              </h2>
              <p>
                Turn <strong className="text-amber-200">Eve Mode</strong> ON and send 16 photons.
                Whenever Eve guesses wrong (50%), measuring collapses the photon to a 50/50 coin
                flip — leaving ~25% errors on matching filters. To catch her without exposing the
                whole key, Alice &amp; Bob publicly check and sacrifice a ~28% sample of matching
                bits on the <strong className="text-sky-200">Public Channel</strong>, keeping
                unrevealed bits secret if{' '}
                <TermTip
                  label="Error Rate (QBER)"
                  tip="Quantum Bit Error Rate: the percentage of sampled matching-filter bits that disagreed — below 11% is safe; 11%+ means a spy was caught."
                  className="text-slate-100 font-medium"
                />{' '}
                &lt; 11%.
              </p>
              {progress.act4EveBatchCompleted && progress.act4ErrorsSeen > 0 && (
                <div className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/12 px-2.5 py-1.5 text-[11px] text-red-200">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-400" />
                  <span>
                    Caught! <strong className="font-mono">{progress.errorCount}</strong> tampered ·{' '}
                    <strong className="font-mono">{progress.qber.toFixed(1)}%</strong> Error Rate (QBER)
                  </span>
                </div>
              )}
              {progress.act4EveBatchCompleted && progress.act4ErrorsSeen === 0 && (
                <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/12 px-2.5 py-1.5 text-[11px] text-amber-200">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>0 errors on that small sample — send one more batch to catch Eve!</span>
                </div>
              )}
            </>
          )}

          {act === 5 && progress.checkpointPassed && (
            <div className="space-y-2.5">
              <h2 className="text-sm font-semibold text-emerald-200 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-emerald-300" />
                Story Complete — Full Lab Unlocked!
              </h2>
              <p className="text-xs text-slate-300">
                Experiment freely with 16/32 photon streams, Eve probability, and cable noise in
                Sandbox Mode.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onRetakeCheck}
                  className="rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                >
                  Retake Check
                </button>
                <button
                  type="button"
                  onClick={onOpenSandbox}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 cursor-pointer"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  Open Sandbox Mode
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {act < 5 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/10">
            <div className="text-[11px] font-medium">
              {act === 1 && <span className="text-slate-400">Ready when you are.</span>}
              {act === 2 && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono ${
                    canAdvance
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-900 text-slate-300 border border-white/10'
                  }`}
                >
                  {canAdvance ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3 text-slate-400" />
                  )}
                  Photons: {Math.min(progress.act2PhotonsSent, 2)}/2
                </span>
              )}
              {act === 3 && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 ${
                    canAdvance
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-900 text-slate-300 border border-white/10'
                  }`}
                >
                  {canAdvance ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3 text-slate-400" />
                  )}
                  {canAdvance ? 'Batch complete' : 'Send 8 photons'}
                </span>
              )}
              {act === 4 && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 ${
                    canAdvance
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-900 text-amber-200 border border-amber-500/30'
                  }`}
                >
                  {canAdvance ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3 text-amber-400" />
                  )}
                  {canAdvance
                    ? 'Ready for Check'
                    : !progress.eveEnabled
                      ? 'Turn Eve ON'
                      : 'Send 16 photons'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {act > 1 && (
                <button
                  type="button"
                  onClick={onPrevAct}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Back
                </button>
              )}
              <button
                type="button"
                disabled={!canAdvance}
                onClick={onNextAct}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all duration-150 ${
                  canAdvance
                    ? 'border-cyan-400/50 bg-cyan-500/25 text-cyan-100 hover:bg-cyan-500/35 active:scale-[0.97] shadow-[0_0_16px_rgba(34,211,238,0.22)] cursor-pointer'
                    : 'border-white/10 bg-slate-900/70 text-slate-500 cursor-not-allowed'
                }`}
              >
                <span>{act === 4 ? 'Quick Check' : 'Next'}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

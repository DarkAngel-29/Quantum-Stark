import { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  HelpCircle,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';

interface QuizQuestion {
  id: string;
  topic: string;
  prompt: string;
  options: { id: string; label: string }[];
  correctId: string;
  correctExplanation: string;
  wrongHint: string;
}

const CHECKPOINT_QUESTIONS: QuizQuestion[] = [
  {
    id: 'polarization',
    topic: 'Polarization (+ vs ×)',
    prompt: 'How does Alice encode each 0 or 1 onto a photon before sending it to Bob?',
    options: [
      {
        id: 'brightness',
        label: 'By switching the laser between dim (0) and bright (1) flashes.',
      },
      {
        id: 'tilt',
        label:
          'By tilting the photon’s light angle using either a straight (+) or diagonal (×) filter.',
      },
      {
        id: 'speed',
        label: 'By sending 1s faster than 0s through the optical fiber.',
      },
    ],
    correctId: 'tilt',
    correctExplanation:
      'Correct — straight (+) uses 0°/90° and diagonal (×) uses 45°/135° light tilts.',
    wrongHint:
      'Not quite. Remember Alice’s rotating polarizer disc sets the light’s tilt angle using + or × filters.',
  },
  {
    id: 'sifting',
    topic: 'Filter Matching (Basis Sifting)',
    prompt: 'Why do Alice and Bob publicly throw away roughly half of their photons?',
    options: [
      {
        id: 'random-guess',
        label:
          'Because Bob randomly picked the wrong filter shape (+ vs ×) on those photons, giving random readings.',
      },
      {
        id: 'eve-delete',
        label: 'Because Eve steals and deletes every second photon.',
      },
      {
        id: 'battery',
        label: 'To save power in Bob’s single-photon detectors.',
      },
    ],
    correctId: 'random-guess',
    correctExplanation:
      'Spot on — they compare only filter shapes in public, keeping matching ones as their shared key.',
    wrongHint:
      'Try again. Think about what happened in Act 3 when Bob’s filter didn’t match Alice’s.',
  },
  {
    id: 'eve-errors',
    topic: 'Catching Eve',
    prompt: 'Why does Eve spying on the fiber cause the error rate (QBER) to spike?',
    options: [
      {
        id: 'power-drop',
        label: 'Her prism dims the laser so Bob’s detectors stop clicking.',
      },
      {
        id: 'key-leak',
        label: 'Alice automatically flips her bits whenever someone is online.',
      },
      {
        id: 'scramble',
        label:
          'She has to guess a filter too — whenever she guesses wrong, measuring scrambles the photon’s tilt before Bob sees it.',
      },
    ],
    correctId: 'scramble',
    correctExplanation:
      'Exactly! Wrong guesses by Eve leave ~25% errors on matching filters, exposing her above the 11% alarm line.',
    wrongHint:
      'Close, think about what happens when Eve’s filter disagrees with Alice’s in Act 4.',
  },
];

interface CheckpointModalProps {
  onComplete: () => void;
  onBackToAct4: () => void;
}

export function CheckpointModal({ onComplete, onBackToAct4 }: CheckpointModalProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const allCorrect = CHECKPOINT_QUESTIONS.every(
    (q) => answers[q.id] === q.correctId
  );
  const correctCount = CHECKPOINT_QUESTIONS.filter(
    (q) => answers[q.id] === q.correctId
  ).length;

  const handleSelect = (questionId: string, optionId: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optionId }));
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkpoint-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-cyan-400/35 bg-slate-950/95 shadow-[0_28px_90px_rgba(0,0,0,0.85)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-300">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Act 5 of 5 · Quick Check
              </div>
              <h2
                id="checkpoint-title"
                className="mt-0.5 text-lg font-semibold tracking-tight text-slate-100"
              >
                Unlock the Full Sandbox Lab
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Answer 3 quick questions to unlock 16/32-photon streams, the Eve probability slider, and cable noise controls.
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-white/10 bg-slate-900 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-cyan-200">
            {correctCount} / {CHECKPOINT_QUESTIONS.length}
          </span>
        </div>

        {/* Questions */}
        <div className="lab-scroll space-y-5 overflow-y-auto px-6 py-5">
          {CHECKPOINT_QUESTIONS.map((q, qIdx) => {
            const picked = answers[q.id];
            const isCorrect = picked === q.correctId;
            const isWrong = Boolean(picked) && !isCorrect;

            return (
              <div
                key={q.id}
                className={`rounded-xl border p-4 transition-colors ${
                  isCorrect
                    ? 'border-emerald-500/40 bg-emerald-950/20'
                    : isWrong
                      ? 'border-amber-500/40 bg-amber-950/15'
                      : 'border-white/10 bg-slate-900/55'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Q{qIdx + 1} · {q.topic}
                  </span>
                  {isCorrect && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-sm font-medium text-slate-100">{q.prompt}</p>

                <div className="mt-3 space-y-2">
                  {q.options.map((opt) => {
                    const selected = picked === opt.id;
                    const optIsRight = selected && opt.id === q.correctId;
                    const optIsWrong = selected && opt.id !== q.correctId;

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelect(q.id, opt.id)}
                        className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-xs leading-relaxed transition-all duration-150 active:scale-[0.99] cursor-pointer ${
                          optIsRight
                            ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
                            : optIsWrong
                              ? 'border-red-400/55 bg-red-500/15 text-red-100'
                              : 'border-white/10 bg-slate-950/60 text-slate-300 hover:border-cyan-400/40 hover:bg-slate-900'
                        }`}
                      >
                        <span className="mt-0.5 shrink-0">
                          {optIsRight ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          ) : optIsWrong ? (
                            <XCircle className="h-3.5 w-3.5 text-red-400" />
                          ) : (
                            <span className="block h-3.5 w-3.5 rounded-full border border-slate-500" />
                          )}
                        </span>
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {picked && (
                  <p
                    className={`mt-2.5 text-xs ${
                      isCorrect ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {isCorrect ? q.correctExplanation : q.wrongHint}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-slate-950/90 px-6 py-4">
          <button
            type="button"
            onClick={onBackToAct4}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Back to Act 4
          </button>

          <button
            type="button"
            disabled={!allCorrect}
            onClick={onComplete}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-all duration-150 ${
              allCorrect
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100 shadow-[0_0_24px_rgba(16,185,129,0.28)] hover:bg-emerald-500/30 active:scale-[0.98] cursor-pointer'
                : 'border-white/10 bg-slate-900 text-slate-500 cursor-not-allowed'
            }`}
          >
            {allCorrect ? (
              <Sparkles className="h-4 w-4 text-emerald-300" />
            ) : (
              <FlaskConical className="h-4 w-4" />
            )}
            <span>
              {allCorrect
                ? 'Unlock Full Lab (Sandbox Mode)'
                : `Answer all 3 correctly (${correctCount}/3)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

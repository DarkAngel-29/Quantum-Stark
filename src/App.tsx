import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  calculateMetrics,
  simulateBatch,
  simulateSinglePhoton,
  type PhotonEvent,
} from './engine/bb84Engine';
import {
  OpticalBench3D,
  type ActiveClassicalExchange,
  type ActivePhotonFlight,
  type CameraPreset,
} from './components/OpticalBench3D';
import {
  ControlHUD,
  type AppMode,
  type PlaybackSpeed,
} from './components/ControlHUD';
import type { StoryAct, StoryProgress } from './components/GuidedTourCard';

const SPEED_DURATION_MS: Record<Exclude<PlaybackSpeed, 'Instant'>, number> = {
  '0.5x': 2200,
  '1x': 1100,
  '2x': 520,
};

const STORY_SPEED_MULTIPLIER: Record<Exclude<PlaybackSpeed, 'Instant'>, number> = {
  '0.5x': 2,
  '1x': 1,
  '2x': 0.5,
};

type StoryBatchTag = 'act2-step' | 'act3' | 'act4-eve' | 'act4-clean' | null;

function isSamplePhoton(ev: PhotonEvent, forceSample = false): boolean {
  if (!ev.basisMatch) return false;
  if (forceSample) return true;
  return (ev.index * 5 + (ev.aliceBit ^ ev.bobBit)) % 7 < 2;
}

export function App() {
  const [appMode, setAppMode] = useState<AppMode>('story');
  const [storyAct, setStoryAct] = useState<StoryAct>(1);

  const [act2PhotonsSent, setAct2PhotonsSent] = useState(0);
  const [act3BatchCompleted, setAct3BatchCompleted] = useState(false);
  const [act4EveBatchCompleted, setAct4EveBatchCompleted] = useState(false);
  const [act4ErrorsSeen, setAct4ErrorsSeen] = useState(0);
  const [checkpointPassed, setCheckpointPassed] = useState(false);

  const [events, setEvents] = useState<PhotonEvent[]>([]);
  const [eveEnabled, setEveEnabled] = useState(false);
  const [eveRate, setEveRate] = useState(100);
  const [noiseRate, setNoiseRate] = useState(0);
  const [speed, setSpeed] = useState<PlaybackSpeed>('1x');
  const [batchSize, setBatchSize] = useState<16 | 32>(16);
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeFlight, setActiveFlight] = useState<ActivePhotonFlight | null>(null);
  const [classicalExchange, setClassicalExchange] = useState<ActiveClassicalExchange | null>(null);
  const [lastCompletedEvent, setLastCompletedEvent] = useState<PhotonEvent | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<PhotonEvent | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [showQuantumMath, setShowQuantumMath] = useState(false);

  const showEve = appMode === 'sandbox' || storyAct >= 4;
  const showPublicChannel = appMode === 'sandbox' || storyAct >= 3;
  const effectiveEveRate =
    appMode === 'story'
      ? storyAct >= 4 && eveEnabled
        ? 100
        : 0
      : eveEnabled
        ? eveRate
        : 0;
  const effectiveNoiseRate = appMode === 'story' ? 0 : noiseRate;

  const nextIndexRef = useRef(1);
  const remainingRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const effectiveEveRateRef = useRef(effectiveEveRate);
  const effectiveNoiseRateRef = useRef(effectiveNoiseRate);
  const speedRef = useRef(speed);
  const storyBaseDurationMsRef = useRef<number | null>(null);
  const storyBatchTagRef = useRef<StoryBatchTag>(null);
  const storyBatchEventsRef = useRef<PhotonEvent[]>([]);
  const showPublicChannelRef = useRef(showPublicChannel);

  effectiveEveRateRef.current = effectiveEveRate;
  effectiveNoiseRateRef.current = effectiveNoiseRate;
  speedRef.current = speed;
  showPublicChannelRef.current = showPublicChannel;

  const triggerClassicalExchange = useCallback(
    (
      ev: PhotonEvent,
      photonDuration: number | 'instant',
      isMidStream: boolean,
      forceSample = false
    ) => {
      if (!showPublicChannelRef.current) return;
      const isSampleCheck = isSamplePhoton(ev, forceSample);
      const durationMs =
        photonDuration === 'instant'
          ? ev.isError
            ? 1600
            : ev.basisMatch
              ? 1200
              : 520
          : isMidStream
            ? Math.max(200, Math.round(photonDuration * 0.85))
            : ev.isError
              ? Math.max(2400, Math.round(photonDuration * 1.4))
              : ev.basisMatch
                ? Math.max(1850, Math.round(photonDuration * 1.15))
                : Math.min(1500, Math.max(700, Math.round(photonDuration * 0.85)));

      setClassicalExchange({
        id: ev.id,
        aliceBasis: ev.aliceBasis,
        bobBasis: ev.bobBasis,
        aliceBit: ev.aliceBit,
        bobBit: ev.bobBit,
        basisMatch: ev.basisMatch,
        isError: ev.isError,
        isSampleCheck,
        startedAt: performance.now(),
        durationMs,
      });
    },
    []
  );

  const clearFlightTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearFlightTimer();
  }, [clearFlightTimer]);

  const cancelAllPlayback = useCallback(() => {
    clearFlightTimer();
    remainingRef.current = 0;
    storyBaseDurationMsRef.current = null;
    storyBatchTagRef.current = null;
    storyBatchEventsRef.current = [];
    setActiveFlight(null);
    setClassicalExchange(null);
    setIsStreaming(false);
  }, [clearFlightTimer]);

  const finalizeCompletedBatch = useCallback(
    (lastEv: PhotonEvent | null, isInstant: boolean) => {
      const tag = storyBatchTagRef.current;
      const completedBatch = storyBatchEventsRef.current;
      storyBatchTagRef.current = null;
      storyBatchEventsRef.current = [];
      storyBaseDurationMsRef.current = null;
      setActiveFlight(null);
      setIsStreaming(false);

      let handledClassical = false;
      if (tag === 'act3') {
        setAct3BatchCompleted(true);
      } else if (tag === 'act4-eve') {
        const errPhoton = completedBatch.find((p) => p.isError) ?? null;
        const errCount = completedBatch.filter((p) => p.isError).length;
        setAct4EveBatchCompleted(true);
        setAct4ErrorsSeen((n) => n + errCount);
        if (errPhoton) {
          setSelectedEvent(errPhoton);
          triggerClassicalExchange(errPhoton, 1600, false, true);
          handledClassical = true;
        }
      }

      if (isInstant && !handledClassical && lastEv) {
        triggerClassicalExchange(lastEv, 'instant', false);
      }
    },
    [triggerClassicalExchange]
  );

  const launchNext = useCallback(() => {
    clearFlightTimer();

    if (remainingRef.current <= 0) {
      setActiveFlight(null);
      setIsStreaming(false);
      return;
    }

    const currentSpeed = speedRef.current;
    const config = {
      eveInterceptionRate: effectiveEveRateRef.current,
      channelNoiseRate: effectiveNoiseRateRef.current,
    };

    if (currentSpeed === 'Instant') {
      const count = remainingRef.current;
      remainingRef.current = 0;
      const batch = simulateBatch(count, nextIndexRef.current, config);
      nextIndexRef.current += count;
      storyBatchEventsRef.current.push(...batch);
      const lastEv = batch[batch.length - 1] ?? null;
      setEvents((prev) => [...prev, ...batch]);
      setLastCompletedEvent(lastEv);
      if (storyBatchTagRef.current === 'act2-step') {
        setAct2PhotonsSent((n) => n + count);
      }
      finalizeCompletedBatch(lastEv, true);
      return;
    }

    remainingRef.current -= 1;
    const ev = simulateSinglePhoton(nextIndexRef.current++, config);
    const durationMs =
      storyBaseDurationMsRef.current !== null
        ? Math.round(storyBaseDurationMsRef.current * STORY_SPEED_MULTIPLIER[currentSpeed])
        : SPEED_DURATION_MS[currentSpeed];

    storyBatchEventsRef.current.push(ev);

    setActiveFlight({
      event: ev,
      startedAt: performance.now(),
      durationMs,
    });

    timerRef.current = window.setTimeout(() => {
      setEvents((prev) => [...prev, ev]);
      setLastCompletedEvent(ev);
      const hasMore = remainingRef.current > 0;
      triggerClassicalExchange(ev, durationMs, hasMore);

      if (storyBatchTagRef.current === 'act2-step') {
        setAct2PhotonsSent((n) => n + 1);
      }

      if (hasMore) {
        launchNext();
      } else {
        finalizeCompletedBatch(ev, false);
      }
    }, durationMs);
  }, [clearFlightTimer, finalizeCompletedBatch, triggerClassicalExchange]);

  const handleFireStream = useCallback(() => {
    storyBaseDurationMsRef.current = null;
    storyBatchTagRef.current = null;
    storyBatchEventsRef.current = [];

    setSelectedEvent(null);
    if (speedRef.current === 'Instant') {
      clearFlightTimer();
      remainingRef.current = 0;
      const batch = simulateBatch(batchSize, nextIndexRef.current, {
        eveInterceptionRate: effectiveEveRateRef.current,
        channelNoiseRate: effectiveNoiseRateRef.current,
      });
      nextIndexRef.current += batchSize;
      const lastEv = batch[batch.length - 1] ?? null;
      setEvents((prev) => [...prev, ...batch]);
      setLastCompletedEvent(lastEv);
      setActiveFlight(null);
      setIsStreaming(false);
      if (lastEv) {
        triggerClassicalExchange(lastEv, 'instant', false);
      }
      return;
    }

    remainingRef.current = batchSize;
    setIsStreaming(true);
    launchNext();
  }, [batchSize, clearFlightTimer, launchNext, triggerClassicalExchange]);

  const handleFireStoryBatch = useCallback(
    (count: number) => {
      cancelAllPlayback();
      setSelectedEvent(null);

      if (storyAct === 3) {
        // Fresh 8-photon run in Act 3 so the sifting matrix shows #1..#8 cleanly
        nextIndexRef.current = 1;
        setEvents([]);
        setLastCompletedEvent(null);
        effectiveEveRateRef.current = 0;
        effectiveNoiseRateRef.current = 0;
        storyBaseDurationMsRef.current = 420;
        storyBatchTagRef.current = 'act3';
      } else if (storyAct === 4) {
        storyBaseDurationMsRef.current = 260;
        storyBatchTagRef.current = eveEnabled ? 'act4-eve' : 'act4-clean';
      }

      remainingRef.current = count;
      setIsStreaming(true);
      launchNext();
    },
    [cancelAllPlayback, eveEnabled, launchNext, storyAct]
  );

  const handleStopStream = useCallback(() => {
    cancelAllPlayback();
  }, [cancelAllPlayback]);

  const handleStepOne = useCallback(() => {
    if (isStreaming) return;
    if (appMode === 'story' && storyAct === 2) {
      if (activeFlight) return;
      setSelectedEvent(null);
      storyBaseDurationMsRef.current = 1050;
      storyBatchTagRef.current = 'act2-step';
      storyBatchEventsRef.current = [];
      remainingRef.current = 1;
      launchNext();
      return;
    }

    storyBaseDurationMsRef.current = null;
    storyBatchTagRef.current = null;
    storyBatchEventsRef.current = [];

    setSelectedEvent(null);
    if (speedRef.current === 'Instant') {
      const ev = simulateSinglePhoton(nextIndexRef.current++, {
        eveInterceptionRate: effectiveEveRateRef.current,
        channelNoiseRate: effectiveNoiseRateRef.current,
      });
      setEvents((prev) => [...prev, ev]);
      setLastCompletedEvent(ev);
      triggerClassicalExchange(ev, 'instant', false);
      return;
    }

    remainingRef.current = 1;
    setIsStreaming(false);
    launchNext();
  }, [activeFlight, appMode, isStreaming, launchNext, storyAct, triggerClassicalExchange]);

  const handleReset = useCallback(() => {
    cancelAllPlayback();
    nextIndexRef.current = 1;
    setEvents([]);
    setSelectedEvent(null);
    setLastCompletedEvent(null);
  }, [cancelAllPlayback]);

  const handleEveToggle = useCallback(
    (nextEnabled: boolean) => {
      setEveEnabled(nextEnabled);
      if (nextEnabled && eveRate === 0) {
        setEveRate(100);
      }
    },
    [eveRate]
  );

  const handleEveRateChange = useCallback((val: number) => {
    setEveRate(val);
    setEveEnabled(val > 0);
  }, []);

  const handleSelectEvent = useCallback(
    (ev: PhotonEvent | null) => {
      setSelectedEvent(ev);
      if (ev && !isStreaming && !activeFlight) {
        triggerClassicalExchange(ev, 1600, false, ev.isError);
      }
    },
    [activeFlight, isStreaming, triggerClassicalExchange]
  );

  const handleCameraPresetChange = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    setPresetTrigger((n) => n + 1);
  }, []);

  const enterAct = useCallback(
    (targetAct: StoryAct) => {
      cancelAllPlayback();
      setSelectedEvent(null);
      setStoryAct(targetAct);

      if (targetAct === 1) {
        setEveEnabled(false);
        setCameraPreset('overview');
        setPresetTrigger((n) => n + 1);
      } else if (targetAct === 2) {
        setEveEnabled(false);
        if (act2PhotonsSent === 0) {
          nextIndexRef.current = 1;
          setEvents([]);
          setLastCompletedEvent(null);
        }
        if (cameraPreset === 'eve') {
          setCameraPreset('overview');
          setPresetTrigger((n) => n + 1);
        }
      } else if (targetAct === 3) {
        setEveEnabled(false);
        if (!act3BatchCompleted) {
          nextIndexRef.current = 1;
          setEvents([]);
          setLastCompletedEvent(null);
        }
        if (cameraPreset === 'eve') {
          setCameraPreset('overview');
          setPresetTrigger((n) => n + 1);
        }
      } else if (targetAct === 4) {
        // Keep Act 3's clean baseline so toggling Eve ON visibly spikes the QBER sparkline!
        setEveEnabled(false);
      }
    },
    [act2PhotonsSent, act3BatchCompleted, cameraPreset, cancelAllPlayback]
  );

  const handleModeChange = useCallback(
    (nextMode: AppMode) => {
      cancelAllPlayback();
      setAppMode(nextMode);
      if (nextMode === 'story' && storyAct < 4 && cameraPreset === 'eve') {
        setCameraPreset('overview');
        setPresetTrigger((n) => n + 1);
      }
    },
    [cameraPreset, cancelAllPlayback, storyAct]
  );

  const handleCheckpointComplete = useCallback(() => {
    setCheckpointPassed(true);
    setAppMode('sandbox');
  }, []);

  const handleRetakeCheck = useCallback(() => {
    setCheckpointPassed(false);
  }, []);

  const metrics = useMemo(() => calculateMetrics(events), [events]);

  const storyProgress: StoryProgress = useMemo(
    () => ({
      act2PhotonsSent,
      act3BatchCompleted,
      act4EveBatchCompleted,
      act4ErrorsSeen,
      eveEnabled,
      checkpointPassed,
      siftedCount: metrics.siftedLength,
      errorCount: metrics.errorCount,
      qber: metrics.qber,
      isStreaming,
    }),
    [
      act2PhotonsSent,
      act3BatchCompleted,
      act4ErrorsSeen,
      act4EveBatchCompleted,
      checkpointPassed,
      eveEnabled,
      isStreaming,
      metrics.errorCount,
      metrics.qber,
      metrics.siftedLength,
    ]
  );

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#04070d]">
      <OpticalBench3D
        activeFlight={activeFlight}
        activeClassicalExchange={classicalExchange}
        selectedEvent={selectedEvent}
        lastCompletedEvent={lastCompletedEvent}
        eveInterceptionRate={effectiveEveRate}
        showEve={showEve}
        showPublicChannel={showPublicChannel}
        showQuantumMath={showQuantumMath}
        cameraPreset={cameraPreset}
        presetTrigger={presetTrigger}
      />
      <ControlHUD
        appMode={appMode}
        storyAct={storyAct}
        storyProgress={storyProgress}
        events={events}
        metrics={metrics}
        eveEnabled={eveEnabled}
        eveRate={eveRate}
        noiseRate={noiseRate}
        speed={speed}
        batchSize={batchSize}
        isStreaming={isStreaming}
        activeFlight={activeFlight}
        lastCompletedEvent={lastCompletedEvent}
        selectedEvent={selectedEvent}
        cameraPreset={cameraPreset}
        showEve={showEve}
        showQuantumMath={showQuantumMath}
        onModeChange={handleModeChange}
        onToggleQuantumMath={() => setShowQuantumMath((v) => !v)}
        onPrevAct={() => enterAct(Math.max(1, storyAct - 1) as StoryAct)}
        onNextAct={() => enterAct(Math.min(5, storyAct + 1) as StoryAct)}
        onJumpToAct={enterAct}
        onCheckpointComplete={handleCheckpointComplete}
        onRetakeCheck={handleRetakeCheck}
        onEveToggle={handleEveToggle}
        onEveRateChange={handleEveRateChange}
        onNoiseRateChange={setNoiseRate}
        onSpeedChange={setSpeed}
        onBatchSizeChange={setBatchSize}
        onFireStream={handleFireStream}
        onFireStoryBatch={handleFireStoryBatch}
        onStopStream={handleStopStream}
        onStepOne={handleStepOne}
        onReset={handleReset}
        onSelectEvent={handleSelectEvent}
        onCameraPresetChange={handleCameraPresetChange}
      />
    </main>
  );
}

export default App;

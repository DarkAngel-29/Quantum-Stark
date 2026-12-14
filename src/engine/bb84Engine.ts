export type Bit = 0 | 1;
export type Basis = '+' | '×';
export type PolarizationAngle = 0 | 90 | 45 | 135;

export interface SimulationConfig {
  /** Probability (0–100) that Eve intercepts, measures, and resends each photon */
  eveInterceptionRate: number;
  /** Probability (0–100) of orthogonal depolarization noise in the optical fiber */
  channelNoiseRate: number;
}

export type PhotonOutcomeStatus = 'MATCH' | 'DISCARDED' | 'ERROR';

export interface PhotonEvent {
  id: string;
  index: number;
  aliceBit: Bit;
  aliceBasis: Basis;
  aliceAngle: PolarizationAngle;
  eveIntercepted: boolean;
  eveBasis: Basis | null;
  eveBit: Bit | null;
  eveAngle: PolarizationAngle | null;
  eveCollapsedWrongBasis: boolean;
  noiseOccurred: boolean;
  postNoiseAngle: PolarizationAngle;
  bobBasis: Basis;
  bobBit: Bit;
  bobAngle: PolarizationAngle;
  basisMatch: boolean;
  isError: boolean;
  status: PhotonOutcomeStatus;
  explanation: string;
}

export interface BB84Metrics {
  totalSent: number;
  siftedLength: number;
  errorCount: number;
  qber: number; // Percentage 0–100
  intrusionDetected: boolean;
  siftedKey: string; // Binary string of Alice's sifted bits (or Bob's — let's expose both or Bob's received key + match)
  aliceSiftedKey: string;
  bobSiftedKey: string;
  eveInterceptCount: number;
}

export const QBER_THRESHOLD_PERCENT = 11;

/** Maps a (Basis, Bit) pair to its optical polarization angle in degrees. */
export function encodePolarization(basis: Basis, bit: Bit): PolarizationAngle {
  if (basis === '+') {
    return bit === 0 ? 0 : 90;
  }
  return bit === 0 ? 45 : 135;
}

/** Returns a directional symbol representing a polarization angle. */
export function getPolarizationSymbol(angle: PolarizationAngle): string {
  switch (angle) {
    case 0:
      return '—';
    case 90:
      return '|';
    case 45:
      return '/';
    case 135:
      return '\\';
  }
}

/** Returns a beginner-friendly label for a basis. */
export function getBasisName(basis: Basis): string {
  return basis === '+' ? 'Straight (+)' : 'Diagonal (×)';
}

/** Returns a human-readable symbol/state label for a polarization angle. */
export function formatPolarizationLabel(angle: PolarizationAngle): string {
  switch (angle) {
    case 0:
      return '0° ↔';
    case 90:
      return '90° ↕';
    case 45:
      return '45° ↗';
    case 135:
      return '135° ↖';
  }
}

function randomBit(rng: () => number): Bit {
  return rng() < 0.5 ? 0 : 1;
}

function randomBasis(rng: () => number): Basis {
  return rng() < 0.5 ? '+' : '×';
}

function clampPercent(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Simulates the transmission of a single qubit from Alice → (optional Eve) → (optional Noise) → Bob
 * following the BB84 quantum key distribution protocol.
 */
export function simulateSinglePhoton(
  index: number,
  config: SimulationConfig,
  rng: () => number = Math.random
): PhotonEvent {
  const eveProb = clampPercent(config.eveInterceptionRate, 0, 100) / 100;
  const noiseProb = clampPercent(config.channelNoiseRate, 0, 100) / 100;

  // 1. Alice prepares a random bit in a random basis
  const aliceBit = randomBit(rng);
  const aliceBasis = randomBasis(rng);
  const aliceAngle = encodePolarization(aliceBasis, aliceBit);

  // Active state traveling through the fiber
  let transitBit: Bit = aliceBit;
  let transitBasis: Basis = aliceBasis;
  let transitAngle: PolarizationAngle = aliceAngle;

  // 2. Eve's probabilistic intercept-resend attack
  const eveIntercepted = rng() < eveProb;
  let eveBasis: Basis | null = null;
  let eveBit: Bit | null = null;
  let eveAngle: PolarizationAngle | null = null;
  let eveCollapsedWrongBasis = false;

  if (eveIntercepted) {
    eveBasis = randomBasis(rng);
    if (eveBasis === transitBasis) {
      // Matching basis: Eve reads the exact bit without disturbing the state
      eveBit = transitBit;
    } else {
      // Mismatched basis: wavefunction collapses randomly (50/50) into Eve's basis
      eveCollapsedWrongBasis = true;
      eveBit = randomBit(rng);
    }
    eveAngle = encodePolarization(eveBasis, eveBit);
    transitBit = eveBit;
    transitBasis = eveBasis;
    transitAngle = eveAngle;
  }

  // 3. Optional optical fiber depolarization noise (rotates polarization orthogonally)
  const noiseOccurred = rng() < noiseProb;
  if (noiseOccurred) {
    transitBit = transitBit === 0 ? 1 : 0;
    transitAngle = encodePolarization(transitBasis, transitBit);
  }
  const postNoiseAngle = transitAngle;

  // 4. Bob chooses a random analyzer basis and measures the arriving photon
  const bobBasis = randomBasis(rng);
  let bobBit: Bit;
  if (bobBasis === transitBasis) {
    bobBit = transitBit;
  } else {
    // Mismatched measurement basis collapses to a random outcome
    bobBit = randomBit(rng);
  }
  const bobAngle = encodePolarization(bobBasis, bobBit);

  // 5. Classical sifting comparison (Alice & Bob publicly compare bases)
  const basisMatch = aliceBasis === bobBasis;
  const isError = basisMatch && bobBit !== aliceBit;

  const status: PhotonOutcomeStatus = !basisMatch
    ? 'DISCARDED'
    : isError
      ? 'ERROR'
      : 'MATCH';

  const explanation = buildExplanation({
    index,
    aliceBit,
    aliceBasis,
    aliceAngle,
    eveIntercepted,
    eveBasis,
    eveBit,
    eveAngle,
    eveCollapsedWrongBasis,
    noiseOccurred,
    bobBasis,
    bobBit,
    basisMatch,
    isError,
  });

  return {
    id: `q-${index}-${Math.floor(rng() * 1e9).toString(36)}`,
    index,
    aliceBit,
    aliceBasis,
    aliceAngle,
    eveIntercepted,
    eveBasis,
    eveBit,
    eveAngle,
    eveCollapsedWrongBasis,
    noiseOccurred,
    postNoiseAngle,
    bobBasis,
    bobBit,
    bobAngle,
    basisMatch,
    isError,
    status,
    explanation,
  };
}

/** Simulates a sequential batch of photons starting at `startIndex`. */
export function simulateBatch(
  count: number,
  startIndex: number,
  config: SimulationConfig,
  rng: () => number = Math.random
): PhotonEvent[] {
  const events: PhotonEvent[] = [];
  for (let i = 0; i < count; i++) {
    events.push(simulateSinglePhoton(startIndex + i, config, rng));
  }
  return events;
}

/** Computes aggregate sifted key metrics, QBER %, and security threshold status. */
export function calculateMetrics(events: PhotonEvent[]): BB84Metrics {
  let siftedLength = 0;
  let errorCount = 0;
  let eveInterceptCount = 0;
  let aliceSiftedKey = '';
  let bobSiftedKey = '';

  for (const ev of events) {
    if (ev.eveIntercepted) {
      eveInterceptCount++;
    }
    if (ev.basisMatch) {
      siftedLength++;
      aliceSiftedKey += String(ev.aliceBit);
      bobSiftedKey += String(ev.bobBit);
      if (ev.isError) {
        errorCount++;
      }
    }
  }

  const qber = siftedLength > 0 ? (errorCount / siftedLength) * 100 : 0;
  const intrusionDetected = siftedLength > 0 && qber >= QBER_THRESHOLD_PERCENT;

  return {
    totalSent: events.length,
    siftedLength,
    errorCount,
    qber,
    intrusionDetected,
    siftedKey: bobSiftedKey,
    aliceSiftedKey,
    bobSiftedKey,
    eveInterceptCount,
  };
}

function buildExplanation(params: {
  index: number;
  aliceBit: Bit;
  aliceBasis: Basis;
  aliceAngle: PolarizationAngle;
  eveIntercepted: boolean;
  eveBasis: Basis | null;
  eveBit: Bit | null;
  eveAngle: PolarizationAngle | null;
  eveCollapsedWrongBasis: boolean;
  noiseOccurred: boolean;
  bobBasis: Basis;
  bobBit: Bit;
  basisMatch: boolean;
  isError: boolean;
}): string {
  const {
    index,
    aliceBit,
    aliceBasis,
    aliceAngle,
    eveIntercepted,
    eveBasis,
    eveBit,
    eveAngle,
    eveCollapsedWrongBasis,
    noiseOccurred,
    bobBasis,
    bobBit,
    basisMatch,
    isError,
  } = params;

  const aliceSym = getPolarizationSymbol(aliceAngle);
  const aliceBName = getBasisName(aliceBasis);
  const bobBName = getBasisName(bobBasis);
  const prefix = `Photon #${index}: Alice wanted to send bit ${aliceBit}, so she tilted it ${aliceAngle}° (${aliceSym}) using the ${aliceBName} filter.`;

  if (!basisMatch) {
    const eveNote = eveIntercepted
      ? eveCollapsedWrongBasis
        ? ` Eve spied with the wrong ${eveBasis} filter and scrambled it to ${eveAngle}°. `
        : ` Eve spied with the matching ${eveBasis} filter without changing it. `
      : ' ';
    return `${prefix}${eveNote}Bob guessed the wrong ${bobBName} filter, so his measurement (${bobBit}) was random — Alice & Bob discard this bit when comparing filters.`;
  }

  if (isError) {
    if (eveCollapsedWrongBasis && noiseOccurred) {
      return `${prefix} Eve spied with the wrong ${eveBasis} filter (scrambling it to ${eveAngle}°), and cable noise flipped it. Bob used the matching ${bobBName} filter and got ${bobBit} instead of ${aliceBit} — ERROR!`;
    }
    if (eveCollapsedWrongBasis) {
      return `${prefix} Eve spied with the wrong ${eveBasis} filter, scrambling the photon's tilt to ${eveAngle}° (bit ${eveBit}). Bob used the matching ${bobBName} filter and got ${bobBit} ≠ ${aliceBit} — Eve's spying left a detectable error!`;
    }
    if (noiseOccurred) {
      return `${prefix} Natural cable static flipped the photon's tilt. Bob used the matching ${bobBName} filter and got ${bobBit} ≠ ${aliceBit} — channel noise error.`;
    }
    return `${prefix} Bob used the matching ${bobBName} filter and got ${bobBit} ≠ ${aliceBit} — error.`;
  }

  // Matched and bit agreed
  if (eveCollapsedWrongBasis && noiseOccurred) {
    return `${prefix} Eve spied with the wrong ${eveBasis} filter (${eveAngle}°), and cable static flipped it back so Bob's matching ${bobBName} filter read ${bobBit}. Kept in secret key.`;
  }
  if (eveCollapsedWrongBasis) {
    return `${prefix} Eve spied with the wrong ${eveBasis} filter (${eveAngle}°), scrambling it — by a 50/50 coin flip, Bob's matching ${bobBName} filter still read ${bobBit}. Kept in secret key.`;
  }
  if (eveIntercepted) {
    return `${prefix} Eve happened to guess the matching ${eveBasis} filter, so she copied bit ${bobBit} without scrambling it. Bob read ${bobBit} — kept in secret key.`;
  }
  if (noiseOccurred) {
    return `${prefix} Cable static occurred, leaving Bob's ${bobBName} reading at ${bobBit}. Kept in secret key.`;
  }
  return `${prefix} Undisturbed transit! Bob guessed the matching ${bobBName} filter and reliably measured bit ${bobBit} — kept in the shared secret key.`;
}

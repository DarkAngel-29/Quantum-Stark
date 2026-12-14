import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  getPolarizationSymbol,
  type Basis,
  type Bit,
  type PhotonEvent,
  type PolarizationAngle,
} from '../engine/bb84Engine';

export type CameraPreset = 'overview' | 'alice' | 'eve' | 'bob';

export interface ActivePhotonFlight {
  event: PhotonEvent;
  startedAt: number;
  durationMs: number;
}

export interface ActiveClassicalExchange {
  id: string;
  aliceBasis: Basis;
  bobBasis: Basis;
  aliceBit: Bit;
  bobBit: Bit;
  basisMatch: boolean;
  isError: boolean;
  isSampleCheck: boolean;
  startedAt: number;
  durationMs: number;
}

interface OpticalBench3DProps {
  activeFlight: ActivePhotonFlight | null;
  activeClassicalExchange?: ActiveClassicalExchange | null;
  selectedEvent: PhotonEvent | null;
  lastCompletedEvent: PhotonEvent | null;
  eveInterceptionRate: number;
  showEve?: boolean;
  showPublicChannel?: boolean;
  showQuantumMath?: boolean;
  cameraPreset: CameraPreset;
  presetTrigger: number;
  onUserOrbitStart?: () => void;
}

const BEAM_Y = 1.28;
const ALICE_X = -4.65;
const ALICE_POL_X = -3.7;
const EVE_X = 0;
const BOB_POL_X = 3.7;
const BOB_PBS_X = 4.4;
const BOB_DET_X = 5.4;
const BOB_DET_Z = 0.78;

const RECT_COLOR = '#22d3ee'; // Bright Cyan for Rectilinear (+)
const DIAG_COLOR = '#f59e0b'; // Amber/Gold for Diagonal (×)
const COLLAPSE_FLASH_COLOR = '#ef4444';
const COLLAPSE_DURATION_MS = 250;

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [-1.2, 4.9, 14.6], target: [-1.1, 0.72, 0] },
  alice: { pos: [-4.2, 2.5, 4.4], target: [-4.1, 1.2, 0] },
  eve: { pos: [0, 2.5, 4.3], target: [0, 1.2, 0] },
  bob: { pos: [4.6, 2.7, 4.6], target: [4.5, 1.2, 0] },
};

function getBasisColor(basis: Basis): string {
  return basis === '+' ? RECT_COLOR : DIAG_COLOR;
}

function getAngleBasis(angle: PolarizationAngle): Basis {
  return angle === 0 || angle === 90 ? '+' : '×';
}

function getAngleBit(angle: PolarizationAngle): Bit {
  return angle === 0 || angle === 45 ? 0 : 1;
}

function getKetNotation(angle: PolarizationAngle): string {
  switch (angle) {
    case 0:
      return '|H⟩';
    case 90:
      return '|V⟩';
    case 45:
      return '|+⟩';
    case 135:
      return '|-⟩';
  }
}

/** Converts BB84 polarization angle (0, 90, 45, 135) to rotation around X axis (beam axis). */
function angleDegToRotX(angle: PolarizationAngle): number {
  return ((90 - angle) * Math.PI) / 180;
}

/** Shortest angular interpolation helper */
function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/** Procedural crisp 3D CanvasTexture placard (avoids DOM portal/StrictMode issues) */
function StationPlacard({
  position,
  title,
  subtitle,
  accentColor,
  borderColor,
  width = 1.9,
  height = 0.56,
}: {
  position: [number, number, number];
  title: string;
  subtitle: string;
  accentColor: string;
  borderColor: string;
  width?: number;
  height?: number;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 580;
    canvas.height = 172;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const r = 24;
      ctx.fillStyle = 'rgba(6, 12, 24, 0.88)';
      ctx.beginPath();
      ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, r);
      ctx.fill();

      ctx.lineWidth = 3;
      ctx.strokeStyle = borderColor;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = accentColor;
      ctx.font = '600 30px Inter, system-ui, sans-serif';
      ctx.fillText(title.toUpperCase(), canvas.width / 2, 56);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 32px "JetBrains Mono", monospace';
      ctx.fillText(subtitle, canvas.width / 2, 116);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [title, subtitle, accentColor, borderColor]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <sprite position={position} scale={[width, height, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} />
    </sprite>
  );
}

interface CameraRigProps {
  preset: CameraPreset;
  presetTrigger: number;
  onUserOrbitStart?: () => void;
}

function CameraRig({ preset, presetTrigger, onUserOrbitStart }: CameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera } = useThree();
  const animatingRef = useRef(false);
  const goalPosRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.overview.pos));
  const goalTargetRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.overview.target));

  useEffect(() => {
    const cfg = CAMERA_PRESETS[preset];
    goalPosRef.current.set(...cfg.pos);
    goalTargetRef.current.set(...cfg.target);
    animatingRef.current = true;
  }, [preset, presetTrigger]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const alpha = 1 - Math.exp(-5.5 * Math.min(delta, 0.05));
    camera.position.lerp(goalPosRef.current, alpha);
    controlsRef.current.target.lerp(goalTargetRef.current, alpha);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(goalPosRef.current) < 0.02 &&
      controlsRef.current.target.distanceTo(goalTargetRef.current) < 0.02
    ) {
      camera.position.copy(goalPosRef.current);
      controlsRef.current.target.copy(goalTargetRef.current);
      controlsRef.current.update();
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.06}
      minDistance={3.2}
      maxDistance={22}
      maxPolarAngle={Math.PI / 2 - 0.06}
      minPolarAngle={0.18}
      onStart={() => {
        animatingRef.current = false;
        onUserOrbitStart?.();
      }}
    />
  );
}

/** Procedural optical breadboard table and mounting rail */
function OpticalTable() {
  const holePositions = useMemo(() => {
    const coords: [number, number][] = [];
    for (let x = -6.0; x <= 6.0; x += 0.75) {
      for (let z = -1.8; z <= 1.8; z += 0.75) {
        coords.push([x, z]);
      }
    }
    return coords;
  }, []);

  return (
    <group>
      <mesh position={[0.25, -0.18, 0]} receiveShadow>
        <boxGeometry args={[13.6, 0.36, 4.8]} />
        <meshStandardMaterial color="#141e2e" metalness={0.62} roughness={0.42} />
      </mesh>

      <mesh position={[0.25, -0.01, 0]}>
        <boxGeometry args={[13.68, 0.04, 4.88]} />
        <meshStandardMaterial color="#334155" metalness={0.82} roughness={0.3} />
      </mesh>

      {[
        [-5.6, -1.6, -1.7],
        [6.1, -1.6, -1.7],
        [-5.6, -1.6, 1.7],
        [6.1, -1.6, 1.7],
      ].map(([x, y, z], idx) => (
        <mesh key={idx} position={[x, y, z]}>
          <cylinderGeometry args={[0.22, 0.26, 2.6, 20]} />
          <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.38} />
        </mesh>
      ))}

      {holePositions.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.012, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.025, 0.048, 12]} />
          <meshBasicMaterial color="#334155" />
        </mesh>
      ))}

      <mesh position={[0.2, 0.06, 0]} receiveShadow castShadow>
        <boxGeometry args={[12.2, 0.12, 0.44]} />
        <meshStandardMaterial color="#253449" metalness={0.78} roughness={0.3} />
      </mesh>

      <Grid
        position={[0, -2.9, 0]}
        args={[48, 48]}
        cellSize={1}
        cellThickness={0.55}
        cellColor="#132238"
        sectionSize={4}
        sectionThickness={1}
        sectionColor="#1e3a5f"
        fadeDistance={34}
        fadeStrength={1.5}
      />
    </group>
  );
}

/** Shared optical post mount */
function OpticalPost({ x, z = 0, height = BEAM_Y }: { x: number; z?: number; height?: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.15, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.24, 0.14, 24]} />
        <meshStandardMaterial color="#334155" metalness={0.82} roughness={0.28} />
      </mesh>
      <mesh position={[0, height * 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.075, 0.075, height - 0.15, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.88} roughness={0.22} />
      </mesh>
    </group>
  );
}

/** Alice's Laser Emitter + Basis Color-Coded Rotating Half-Wave Polarizer Disc */
function AliceTransmitter({
  targetAngle,
  isFiring,
  activeBasis,
  activeBit,
  showQuantumMath,
}: {
  targetAngle: PolarizationAngle;
  isFiring: boolean;
  activeBasis: Basis;
  activeBit: Bit;
  showQuantumMath: boolean;
}) {
  const discRef = useRef<THREE.Group>(null);
  const pulseMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const targetRotX = angleDegToRotX(targetAngle);
  const basisColor = getBasisColor(activeBasis);
  const accentHex = activeBasis === '+' ? '#67e8f9' : '#fcd34d';
  const borderRgba =
    activeBasis === '+' ? 'rgba(34, 211, 238, 0.55)' : 'rgba(245, 158, 11, 0.55)';

  useFrame((_, delta) => {
    if (discRef.current) {
      const alpha = 1 - Math.exp(-14 * Math.min(delta, 0.05));
      discRef.current.rotation.x = lerpAngle(discRef.current.rotation.x, targetRotX, alpha);
    }
    if (pulseMatRef.current) {
      const targetIntensity = isFiring ? 3.2 : 1.3;
      pulseMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        pulseMatRef.current.emissiveIntensity,
        targetIntensity,
        0.2
      );
    }
  });

  const subtitle = showQuantumMath
    ? `${activeBasis} | ${targetAngle}° ${getKetNotation(targetAngle)}`
    : `${activeBasis} Basis | Bit ${activeBit} ${getPolarizationSymbol(targetAngle)}`;

  return (
    <group>
      <OpticalPost x={ALICE_X} height={BEAM_Y} />
      <OpticalPost x={ALICE_POL_X} height={BEAM_Y} />

      {/* Metallic laser housing */}
      <group position={[ALICE_X, BEAM_Y, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.28, 0.32, 1.15, 28]} />
          <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.24} />
        </mesh>
        {[-0.34, -0.17, 0, 0.17].map((offset, idx) => (
          <mesh key={idx} position={[offset, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.34, 0.34, 0.05, 28]} />
            <meshStandardMaterial color="#475569" metalness={0.88} roughness={0.2} />
          </mesh>
        ))}
        <mesh position={[0.62, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.13, 0.19, 0.18, 24]} />
          <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[0.72, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.09, 0.09, 0.04, 20]} />
          <meshStandardMaterial
            ref={pulseMatRef}
            color={basisColor}
            emissive={basisColor}
            emissiveIntensity={1.4}
          />
        </mesh>
      </group>

      {/* Calibrated Half-Wave Polarizer Goniometer Mount (basis color-coded ring) */}
      <group position={[ALICE_POL_X, BEAM_Y, 0]}>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.48, 0.044, 16, 40]} />
          <meshStandardMaterial
            color={basisColor}
            emissive={basisColor}
            emissiveIntensity={0.45}
            metalness={0.6}
            roughness={0.25}
          />
        </mesh>

        {/* Rotating half-wave plate & polarization axis indicator */}
        <group ref={discRef}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.43, 0.43, 0.04, 32]} />
            <meshPhysicalMaterial
              color={basisColor}
              transparent
              opacity={0.32}
              roughness={0.1}
              metalness={0.1}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[0.06, 0.82, 0.045]} />
            <meshStandardMaterial
              color={accentHex}
              emissive={basisColor}
              emissiveIntensity={1.8}
            />
          </mesh>
          {[-0.2, -0.1, 0.1, 0.2].map((zOff, idx) => (
            <mesh key={idx} position={[0, 0, zOff]}>
              <boxGeometry args={[0.045, 0.66, 0.01]} />
              <meshBasicMaterial color={basisColor} transparent opacity={0.45} />
            </mesh>
          ))}
        </group>
      </group>

      <StationPlacard
        position={[ALICE_X + 0.45, BEAM_Y + 0.92, 0]}
        title="Alice · Sender"
        subtitle={subtitle}
        accentColor={accentHex}
        borderColor={borderRgba}
      />
    </group>
  );
}

/** Eve Intercept Module positioned midway along the quantum channel */
function EveInterceptor({
  eveRate,
  flashSignalRef,
  collapseSignalRef,
}: {
  eveRate: number;
  flashSignalRef: React.MutableRefObject<number>;
  collapseSignalRef: React.MutableRefObject<number>;
}) {
  const coreRef = useRef<THREE.MeshStandardMaterial>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const shockwaveRef = useRef<THREE.Mesh>(null);
  const shockMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const eveLightRef = useRef<THREE.PointLight>(null);

  const isActive = eveRate > 0;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    flashSignalRef.current = Math.max(0, flashSignalRef.current - dt * 2.8);
    collapseSignalRef.current = Math.max(0, collapseSignalRef.current - dt * 4.0);

    const baseGlow = isActive ? 0.65 + (eveRate / 100) * 1.25 : 0.12;
    const flashBoost = flashSignalRef.current * 4.5;

    if (coreRef.current) {
      coreRef.current.emissiveIntensity = baseGlow + flashBoost;
    }
    if (eveLightRef.current) {
      eveLightRef.current.intensity = (isActive ? 0.8 : 0) + flashSignalRef.current * 4.2;
    }
    if (ringRef.current && isActive) {
      ringRef.current.rotation.x += dt * (0.6 + (eveRate / 100) * 1.6);
    }
    if (shockwaveRef.current && shockMatRef.current) {
      const c = collapseSignalRef.current;
      if (c > 0.01) {
        shockwaveRef.current.visible = true;
        const scale = 1 + (1 - c) * 2.6;
        shockwaveRef.current.scale.set(scale, scale, scale);
        shockMatRef.current.opacity = c * 0.95;
      } else {
        shockwaveRef.current.visible = false;
      }
    }
  });

  return (
    <group>
      <OpticalPost x={EVE_X} height={BEAM_Y} />
      <group position={[EVE_X, BEAM_Y, 0]}>
        <mesh rotation={[0, Math.PI / 4, 0]} castShadow>
          <boxGeometry args={[0.68, 0.68, 0.68]} />
          <meshPhysicalMaterial
            color={isActive ? '#78350f' : '#1e293b'}
            transparent
            opacity={isActive ? 0.72 : 0.56}
            metalness={0.35}
            roughness={0.18}
          />
        </mesh>

        <mesh position={[0, -0.42, 0]}>
          <boxGeometry args={[0.84, 0.14, 0.84]} />
          <meshStandardMaterial color="#334155" metalness={0.82} roughness={0.28} />
        </mesh>

        <mesh ref={ringRef} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.52, 0.036, 14, 36]} />
          <meshStandardMaterial
            ref={coreRef}
            color={isActive ? DIAG_COLOR : '#475569'}
            emissive={isActive ? DIAG_COLOR : '#1e293b'}
            emissiveIntensity={0.25}
          />
        </mesh>

        <mesh ref={shockwaveRef} rotation={[0, Math.PI / 2, 0]} visible={false}>
          <ringGeometry args={[0.4, 0.54, 36]} />
          <meshBasicMaterial
            ref={shockMatRef}
            color={COLLAPSE_FLASH_COLOR}
            transparent
            opacity={0}
            side={THREE.DoubleSide}
          />
        </mesh>

        <pointLight ref={eveLightRef} color={DIAG_COLOR} distance={4.5} intensity={0} />
      </group>

      <StationPlacard
        position={[EVE_X, BEAM_Y + 0.92, 0]}
        title="Eve · Spy"
        subtitle={isActive ? `Spying · ${eveRate}%` : 'No Spy (0%)'}
        accentColor={isActive ? '#fcd34d' : '#94a3b8'}
        borderColor={isActive ? 'rgba(245, 158, 11, 0.55)' : 'rgba(100, 116, 139, 0.45)'}
        width={1.65}
      />
    </group>
  );
}

/** Bob's Basis Color-Coded Rotating Analyzer Disc + PBS Splitter + Dual Single-Photon Detector Pods */
function BobReceiver({
  bobBasis,
  showQuantumMath,
  analyzerMismatchFlashRef,
  pod0FlashRef,
  pod1FlashRef,
  pod0ColorRef,
  pod1ColorRef,
}: {
  bobBasis: Basis;
  showQuantumMath: boolean;
  analyzerMismatchFlashRef: React.MutableRefObject<number>;
  pod0FlashRef: React.MutableRefObject<number>;
  pod1FlashRef: React.MutableRefObject<number>;
  pod0ColorRef: React.MutableRefObject<string>;
  pod1ColorRef: React.MutableRefObject<string>;
}) {
  const analyzerRef = useRef<THREE.Group>(null);
  const mountRingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const mismatchRingRef = useRef<THREE.Mesh>(null);
  const mismatchRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const pod0MatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pod1MatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pod0LightRef = useRef<THREE.PointLight>(null);
  const pod1LightRef = useRef<THREE.PointLight>(null);

  const targetRotX = bobBasis === '+' ? 0 : Math.PI / 4;
  const basisColor = getBasisColor(bobBasis);
  const accentHex = bobBasis === '+' ? '#67e8f9' : '#fcd34d';
  const borderRgba =
    bobBasis === '+' ? 'rgba(34, 211, 238, 0.55)' : 'rgba(245, 158, 11, 0.55)';

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (analyzerRef.current) {
      const alpha = 1 - Math.exp(-14 * dt);
      analyzerRef.current.rotation.x = lerpAngle(analyzerRef.current.rotation.x, targetRotX, alpha);
    }

    // 250ms mismatch collapse flash decay at Bob's analyzer
    analyzerMismatchFlashRef.current = Math.max(0, analyzerMismatchFlashRef.current - dt * 4.0);
    const mf = analyzerMismatchFlashRef.current;

    if (mountRingMatRef.current) {
      if (mf > 0.02) {
        mountRingMatRef.current.color.set(COLLAPSE_FLASH_COLOR);
        mountRingMatRef.current.emissive.set(COLLAPSE_FLASH_COLOR);
        mountRingMatRef.current.emissiveIntensity = 0.6 + mf * 3.0;
      } else {
        mountRingMatRef.current.color.set(basisColor);
        mountRingMatRef.current.emissive.set(basisColor);
        mountRingMatRef.current.emissiveIntensity = 0.45;
      }
    }

    if (mismatchRingRef.current && mismatchRingMatRef.current) {
      if (mf > 0.01) {
        mismatchRingRef.current.visible = true;
        const s = 1 + (1 - mf) * 1.45;
        mismatchRingRef.current.scale.set(s, s, s);
        mismatchRingMatRef.current.opacity = mf * 0.9;
      } else {
        mismatchRingRef.current.visible = false;
      }
    }

    pod0FlashRef.current = Math.max(0, pod0FlashRef.current - dt * 2.2);
    pod1FlashRef.current = Math.max(0, pod1FlashRef.current - dt * 2.2);

    if (pod0MatRef.current && pod0LightRef.current) {
      const col = pod0ColorRef.current;
      pod0MatRef.current.emissive.set(col);
      pod0MatRef.current.emissiveIntensity = 0.32 + pod0FlashRef.current * 4.2;
      pod0LightRef.current.color.set(col);
      pod0LightRef.current.intensity = pod0FlashRef.current * 3.5;
    }

    if (pod1MatRef.current && pod1LightRef.current) {
      const col = pod1ColorRef.current;
      pod1MatRef.current.emissive.set(col);
      pod1MatRef.current.emissiveIntensity = 0.32 + pod1FlashRef.current * 4.2;
      pod1LightRef.current.color.set(col);
      pod1LightRef.current.intensity = pod1FlashRef.current * 3.5;
    }
  });

  const branchLength = Math.hypot(BOB_DET_X - BOB_PBS_X, BOB_DET_Z);
  const branchAngle = Math.atan2(BOB_DET_Z, BOB_DET_X - BOB_PBS_X);
  const branchMidX = (BOB_PBS_X + BOB_DET_X) / 2;

  const bobSubtitle = showQuantumMath
    ? `Basis ${bobBasis} (${bobBasis === '+' ? '0°/90°' : '45°/135°'})`
    : bobBasis === '+'
      ? 'Straight (+) Filter'
      : 'Tilted (×) Filter';

  return (
    <group>
      <OpticalPost x={BOB_POL_X} height={BEAM_Y} />
      <OpticalPost x={BOB_PBS_X} height={BEAM_Y} />
      <OpticalPost x={BOB_DET_X} z={-BOB_DET_Z} height={BEAM_Y} />
      <OpticalPost x={BOB_DET_X} z={BOB_DET_Z} height={BEAM_Y} />

      {/* Rotating Analyzer Polarizer Disc (basis color-coded ring + mismatch ring flash) */}
      <group position={[BOB_POL_X, BEAM_Y, 0]}>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.48, 0.044, 16, 40]} />
          <meshStandardMaterial
            ref={mountRingMatRef}
            color={basisColor}
            emissive={basisColor}
            emissiveIntensity={0.45}
            metalness={0.6}
            roughness={0.25}
          />
        </mesh>

        {/* Mismatch collapse shockwave ring at Bob's analyzer */}
        <mesh ref={mismatchRingRef} rotation={[0, Math.PI / 2, 0]} visible={false}>
          <ringGeometry args={[0.42, 0.56, 36]} />
          <meshBasicMaterial
            ref={mismatchRingMatRef}
            color={COLLAPSE_FLASH_COLOR}
            transparent
            opacity={0}
            side={THREE.DoubleSide}
          />
        </mesh>

        <group ref={analyzerRef}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.43, 0.43, 0.04, 32]} />
            <meshPhysicalMaterial
              color={basisColor}
              transparent
              opacity={0.3}
              roughness={0.1}
              metalness={0.1}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[0.055, 0.8, 0.04]} />
            <meshStandardMaterial color={accentHex} emissive={basisColor} emissiveIntensity={1.6} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.055, 0.04, 0.8]} />
            <meshStandardMaterial color={accentHex} emissive={basisColor} emissiveIntensity={1.6} />
          </mesh>
        </group>
      </group>

      {/* Polarizing Beam Splitter (PBS) Cube */}
      <group position={[BOB_PBS_X, BEAM_Y, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.5, 0.5, 0.5]} />
          <meshPhysicalMaterial
            color={basisColor}
            transparent
            opacity={0.42}
            roughness={0.08}
            metalness={0.15}
          />
        </mesh>
        <mesh rotation={[0, Math.PI / 4, 0]}>
          <planeGeometry args={[0.66, 0.46]} />
          <meshBasicMaterial color={accentHex} transparent opacity={0.38} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* Split waveguide conduits to Pod 0 (-Z) and Pod 1 (+Z) */}
      <mesh
        position={[branchMidX, BEAM_Y, -BOB_DET_Z / 2]}
        rotation={[0, branchAngle, Math.PI / 2]}
      >
        <cylinderGeometry args={[0.032, 0.032, branchLength, 12]} />
        <meshBasicMaterial color={basisColor} transparent opacity={0.45} />
      </mesh>
      <mesh
        position={[branchMidX, BEAM_Y, BOB_DET_Z / 2]}
        rotation={[0, -branchAngle, Math.PI / 2]}
      >
        <cylinderGeometry args={[0.032, 0.032, branchLength, 12]} />
        <meshBasicMaterial color={basisColor} transparent opacity={0.45} />
      </mesh>

      {/* Single-Photon Detector Pod 0 */}
      <group position={[BOB_DET_X, BEAM_Y, -BOB_DET_Z]} rotation={[0, branchAngle, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.22, 0.26, 0.56, 24]} />
          <meshStandardMaterial color="#334155" metalness={0.82} roughness={0.25} />
        </mesh>
        <mesh position={[-0.29, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.15, 0.15, 0.06, 20]} />
          <meshStandardMaterial
            ref={pod0MatRef}
            color="#0f172a"
            emissive="#10b981"
            emissiveIntensity={0.32}
          />
        </mesh>
        <pointLight ref={pod0LightRef} distance={3.2} intensity={0} />
      </group>

      {/* Single-Photon Detector Pod 1 */}
      <group position={[BOB_DET_X, BEAM_Y, BOB_DET_Z]} rotation={[0, -branchAngle, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.22, 0.26, 0.56, 24]} />
          <meshStandardMaterial color="#334155" metalness={0.82} roughness={0.25} />
        </mesh>
        <mesh position={[-0.29, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.15, 0.15, 0.06, 20]} />
          <meshStandardMaterial
            ref={pod1MatRef}
            color="#0f172a"
            emissive="#10b981"
            emissiveIntensity={0.32}
          />
        </mesh>
        <pointLight ref={pod1LightRef} distance={3.2} intensity={0} />
      </group>

      <StationPlacard
        position={[BOB_DET_X + 0.38, BEAM_Y + 0.46, -BOB_DET_Z * 1.18]}
        title="Detector"
        subtitle="Bit 0"
        accentColor="#94a3b8"
        borderColor="rgba(148, 163, 184, 0.4)"
        width={0.95}
        height={0.38}
      />
      <StationPlacard
        position={[BOB_DET_X + 0.38, BEAM_Y + 0.46, BOB_DET_Z * 1.18]}
        title="Detector"
        subtitle="Bit 1"
        accentColor="#94a3b8"
        borderColor="rgba(148, 163, 184, 0.4)"
        width={0.95}
        height={0.38}
      />
      <StationPlacard
        position={[BOB_POL_X - 0.1, BEAM_Y + 0.92, 0]}
        title="Bob · Receiver"
        subtitle={bobSubtitle}
        accentColor={accentHex}
        borderColor={borderRgba}
      />
    </group>
  );
}

function buildClassicalLabelTexture(
  text: string,
  textColor: string,
  borderColor: string,
  bgColor = 'rgba(6, 12, 24, 0.9)',
  canvasWidth = 640,
  fontSize = 28
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = 84;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 18);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildBasisPacketTexture(basis: Basis): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const isRect = basis === '+';
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(6, 12, 24, 0.94)';
    ctx.beginPath();
    ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 22);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = isRect ? 'rgba(34, 211, 238, 0.85)' : 'rgba(245, 158, 11, 0.85)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isRect ? '#67e8f9' : '#fcd34d';
    ctx.font = '700 54px "JetBrains Mono", monospace';
    ctx.fillText(basis, canvas.width / 2, canvas.height / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Overhead dashed Public Classical Channel connecting Alice and Bob.
 * Dimmed until a photon finishes at Bob, then animates both filter-shape packets
 * (never bit values) meeting at the apex with a Match/Mismatch badge pulse.
 */
function PublicClassicalChannel({
  exchange,
}: {
  exchange: ActiveClassicalExchange | null;
}) {
  const dashMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const headerMatRef = useRef<THREE.SpriteMaterial>(null);
  const alicePktRef = useRef<THREE.Group>(null);
  const bobPktRef = useRef<THREE.Group>(null);
  const aliceSphereMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const bobSphereMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const aliceSpriteMatRef = useRef<THREE.SpriteMaterial>(null);
  const bobSpriteMatRef = useRef<THREE.SpriteMaterial>(null);
  const meetPulseRef = useRef<THREE.Mesh>(null);
  const meetPulseMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const badgeSpriteRef = useRef<THREE.Sprite>(null);
  const badgeMatRef = useRef<THREE.SpriteMaterial>(null);

  const curve = useMemo(() => {
    const start = new THREE.Vector3(ALICE_X + 0.45, BEAM_Y + 0.35, 0);
    const control = new THREE.Vector3((ALICE_X + BOB_POL_X) / 2 + 0.15, BEAM_Y + 3.8, 0);
    const end = new THREE.Vector3(BOB_POL_X + 0.45, BEAM_Y + 0.35, 0);
    return new THREE.QuadraticBezierCurve3(start, control, end);
  }, []);

  const dashes = useMemo(() => {
    const count = 26;
    const up = new THREE.Vector3(0, 1, 0);
    return Array.from({ length: count }, (_, i) => {
      const t0 = (i + 0.15) / count;
      const t1 = (i + 0.72) / count;
      const p0 = curve.getPoint(t0);
      const p1 = curve.getPoint(t1);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const dir = p1.clone().sub(p0);
      const len = dir.length();
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize());
      return { pos: mid, quat, len };
    });
  }, [curve]);

  const apexPos = useMemo(() => curve.getPoint(0.5), [curve]);

  const textures = useMemo(() => {
    const header = buildClassicalLabelTexture(
      'Public Classical Channel (Sifting & Error Spot-Check)',
      '#cbd5e1',
      'rgba(148, 163, 184, 0.45)',
      'rgba(6, 12, 24, 0.85)',
      920,
      25
    );
    const matchCheckingBadge = buildClassicalLabelTexture(
      '✓ FILTER MATCH — SPOT-CHECKING SAMPLE BIT...',
      '#6ee7b7',
      'rgba(16, 185, 129, 0.85)',
      'rgba(6, 36, 28, 0.94)',
      860,
      25
    );
    const matchVerifiedBadge = buildClassicalLabelTexture(
      '✓ SAMPLE BIT MATCHED (BIT SACRIFICED)',
      '#6ee7b7',
      'rgba(16, 185, 129, 0.9)',
      'rgba(6, 42, 32, 0.95)',
      840,
      25
    );
    const unrevealedKeyBadge = buildClassicalLabelTexture(
      '🔒 UNREVEALED — KEPT AS SECRET KEY',
      '#67e8f9',
      'rgba(34, 211, 238, 0.85)',
      'rgba(6, 28, 42, 0.95)',
      820,
      25
    );
    const mismatchBadge = buildClassicalLabelTexture(
      '✕ DIFFERENT FILTER — BIT DISCARDED',
      '#cbd5e1',
      'rgba(100, 116, 139, 0.75)',
      'rgba(15, 23, 42, 0.94)',
      720,
      26
    );
    const bitMismatch01Badge = buildClassicalLabelTexture(
      '! SAMPLE BIT MISMATCH (0 ≠ 1) — SPY DETECTED!',
      '#fecaca',
      'rgba(239, 68, 68, 0.95)',
      'rgba(69, 10, 10, 0.96)',
      920,
      25
    );
    const bitMismatch10Badge = buildClassicalLabelTexture(
      '! SAMPLE BIT MISMATCH (1 ≠ 0) — SPY DETECTED!',
      '#fecaca',
      'rgba(239, 68, 68, 0.95)',
      'rgba(69, 10, 10, 0.96)',
      920,
      25
    );
    const plusPkt = buildBasisPacketTexture('+');
    const crossPkt = buildBasisPacketTexture('×');
    return {
      header,
      matchCheckingBadge,
      matchVerifiedBadge,
      unrevealedKeyBadge,
      mismatchBadge,
      bitMismatch01Badge,
      bitMismatch10Badge,
      plusPkt,
      crossPkt,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((t) => t.dispose());
    };
  }, [textures]);

  useFrame(() => {
    const now = performance.now();
    const isActive =
      exchange !== null && now - exchange.startedAt < exchange.durationMs;

    const p =
      isActive && exchange
        ? Math.min(1, Math.max(0, (now - exchange.startedAt) / exchange.durationMs))
        : 0;

    // Two-stage split when bases match and selected as public sample; otherwise single post-packet badge
    const packetSplit = exchange?.basisMatch && exchange.isSampleCheck ? 0.36 : 0.5;
    const isSpotCheckPhase = Boolean(
      isActive && exchange?.basisMatch && exchange.isSampleCheck && p >= 0.66
    );
    const spotT = isSpotCheckPhase ? (p - 0.66) / 0.34 : 0;

    // Dimmed link when idle, cyan for unrevealed secret key, emerald during sample check, pulsing red/amber on mismatch
    let linkOpacity = isActive ? 0.76 : 0.16;
    let linkColor = '#38bdf8';
    if (isActive && exchange) {
      if (!exchange.basisMatch) {
        linkColor = '#94a3b8';
      } else if (!exchange.isSampleCheck) {
        linkColor = p >= packetSplit ? '#22d3ee' : '#34d399';
      } else if (isSpotCheckPhase && exchange.isError) {
        const pulseWave = Math.sin(spotT * Math.PI * 5);
        linkColor = pulseWave >= 0 ? '#ef4444' : '#f59e0b';
        const fadeEnd = spotT > 0.78 ? 1 - (spotT - 0.78) / 0.22 : 1;
        linkOpacity = (0.82 + 0.18 * Math.abs(pulseWave)) * Math.max(0, fadeEnd);
      } else {
        linkColor = '#34d399';
      }
    }

    for (const mat of dashMatRefs.current) {
      if (mat) {
        mat.opacity = linkOpacity;
        mat.color.set(linkColor);
      }
    }
    if (headerMatRef.current) {
      headerMatRef.current.opacity = isActive ? 0.98 : 0.48;
    }

    if (!isActive || !exchange) {
      if (alicePktRef.current) alicePktRef.current.visible = false;
      if (bobPktRef.current) bobPktRef.current.visible = false;
      if (meetPulseRef.current) meetPulseRef.current.visible = false;
      if (badgeSpriteRef.current) badgeSpriteRef.current.visible = false;
      return;
    }

    // Phase 1: Alice & Bob send their filter shapes (+ or × only, never bits) toward center apex
    if (p < packetSplit) {
      const moveT = p / packetSplit;
      const eased = 1 - Math.pow(1 - moveT, 2);
      const aPos = curve.getPoint(THREE.MathUtils.lerp(0.03, 0.5, eased));
      const bPos = curve.getPoint(THREE.MathUtils.lerp(0.97, 0.5, eased));

      if (alicePktRef.current) {
        alicePktRef.current.visible = true;
        alicePktRef.current.position.copy(aPos);
      }
      if (bobPktRef.current) {
        bobPktRef.current.visible = true;
        bobPktRef.current.position.copy(bPos);
      }
      if (aliceSphereMatRef.current) {
        aliceSphereMatRef.current.color.set(getBasisColor(exchange.aliceBasis));
      }
      if (bobSphereMatRef.current) {
        bobSphereMatRef.current.color.set(getBasisColor(exchange.bobBasis));
      }
      if (aliceSpriteMatRef.current) {
        const aTex = exchange.aliceBasis === '+' ? textures.plusPkt : textures.crossPkt;
        if (aliceSpriteMatRef.current.map !== aTex) {
          aliceSpriteMatRef.current.map = aTex;
          aliceSpriteMatRef.current.needsUpdate = true;
        }
      }
      if (bobSpriteMatRef.current) {
        const bTex = exchange.bobBasis === '+' ? textures.plusPkt : textures.crossPkt;
        if (bobSpriteMatRef.current.map !== bTex) {
          bobSpriteMatRef.current.map = bTex;
          bobSpriteMatRef.current.needsUpdate = true;
        }
      }
      if (meetPulseRef.current) meetPulseRef.current.visible = false;
      if (badgeSpriteRef.current) badgeSpriteRef.current.visible = false;
    } else {
      // Phase 2: Filter match/mismatch badge + optional Stage 2 spot-check pulse
      if (alicePktRef.current) alicePktRef.current.visible = false;
      if (bobPktRef.current) bobPktRef.current.visible = false;

      let targetTex = textures.mismatchBadge;
      let baseWidth = 3.51;
      let fadeOut = 1;
      let pop = 1;

      if (!exchange.basisMatch) {
        const badgeT = (p - packetSplit) / (1 - packetSplit);
        fadeOut = badgeT > 0.72 ? 1 - (badgeT - 0.72) / 0.28 : 1;
        pop = badgeT < 0.18 ? 0.86 + (badgeT / 0.18) * 0.18 : 1;
        targetTex = textures.mismatchBadge;
        baseWidth = 3.51;

        if (meetPulseRef.current && meetPulseMatRef.current) {
          meetPulseRef.current.visible = badgeT < 0.65;
          const rScale = 0.6 + badgeT * 2.4;
          meetPulseRef.current.scale.set(rScale, rScale, rScale);
          meetPulseMatRef.current.color.set('#94a3b8');
          meetPulseMatRef.current.opacity = Math.max(0, (1 - badgeT / 0.65) * 0.9);
        }
      } else if (!exchange.isSampleCheck) {
        // Non-sample match: skip bit check so secret bit stays unrevealed in public
        const badgeT = (p - packetSplit) / (1 - packetSplit);
        fadeOut = badgeT > 0.72 ? 1 - (badgeT - 0.72) / 0.28 : 1;
        pop = badgeT < 0.18 ? 0.86 + (badgeT / 0.18) * 0.18 : 1;
        targetTex = textures.unrevealedKeyBadge;
        baseWidth = 4.15;

        if (meetPulseRef.current && meetPulseMatRef.current) {
          meetPulseRef.current.visible = badgeT < 0.65;
          const rScale = 0.6 + badgeT * 2.4;
          meetPulseRef.current.scale.set(rScale, rScale, rScale);
          meetPulseMatRef.current.color.set('#22d3ee');
          meetPulseMatRef.current.opacity = Math.max(0, (1 - badgeT / 0.65) * 0.9);
        }
      } else if (!isSpotCheckPhase) {
        // Stage 2a (0.36 -> 0.66): Filter match confirmed, spot-checking sample bit...
        const stageT = (p - 0.36) / 0.3;
        pop = stageT < 0.2 ? 0.86 + (stageT / 0.2) * 0.18 : 1;
        targetTex = textures.matchCheckingBadge;
        baseWidth = 4.2;

        if (meetPulseRef.current && meetPulseMatRef.current) {
          meetPulseRef.current.visible = stageT < 0.75;
          const rScale = 0.6 + stageT * 2.2;
          meetPulseRef.current.scale.set(rScale, rScale, rScale);
          meetPulseMatRef.current.color.set('#10b981');
          meetPulseMatRef.current.opacity = Math.max(0, (1 - stageT / 0.75) * 0.9);
        }
      } else if (exchange.isError) {
        // Stage 2b (0.66 -> 1.0): Tampered sample bit spot-check triggers red/amber SPY DETECTED! pulse
        fadeOut = spotT > 0.76 ? 1 - (spotT - 0.76) / 0.24 : 1;
        pop = spotT < 0.2 ? 0.92 + (spotT / 0.2) * 0.14 : 1.02;
        targetTex =
          exchange.aliceBit === 0 && exchange.bobBit === 1
            ? textures.bitMismatch01Badge
            : textures.bitMismatch10Badge;
        baseWidth = 4.49;

        if (meetPulseRef.current && meetPulseMatRef.current) {
          meetPulseRef.current.visible = spotT < 0.82;
          const rScale = 0.65 + spotT * 3.1;
          meetPulseRef.current.scale.set(rScale, rScale, rScale);
          meetPulseMatRef.current.color.set(
            Math.sin(spotT * Math.PI * 5) >= 0 ? '#ef4444' : '#f59e0b'
          );
          meetPulseMatRef.current.opacity = Math.max(0, (1 - spotT / 0.82) * 0.95);
        }
      } else {
        // Stage 2b (0.66 -> 1.0): Clean sample bit matched and sacrificed
        fadeOut = spotT > 0.72 ? 1 - (spotT - 0.72) / 0.28 : 1;
        pop = spotT < 0.18 ? 0.92 + (spotT / 0.18) * 0.1 : 1;
        targetTex = textures.matchVerifiedBadge;
        baseWidth = 4.1;

        if (meetPulseRef.current && meetPulseMatRef.current) {
          meetPulseRef.current.visible = false;
        }
      }

      if (badgeSpriteRef.current && badgeMatRef.current) {
        badgeSpriteRef.current.visible = true;
        if (badgeMatRef.current.map !== targetTex) {
          badgeMatRef.current.map = targetTex;
          badgeMatRef.current.needsUpdate = true;
        }
        badgeMatRef.current.opacity = Math.max(0, fadeOut);
        badgeSpriteRef.current.scale.set(baseWidth * pop, 0.41 * pop, 1);
      }
    }
  });

  return (
    <group>
      {/* Dashed overhead arc */}
      {dashes.map((d, idx) => (
        <mesh key={idx} position={d.pos} quaternion={d.quat}>
          <cylinderGeometry args={[0.018, 0.018, d.len, 8]} />
          <meshBasicMaterial
            ref={(el) => {
              dashMatRefs.current[idx] = el;
            }}
            color="#38bdf8"
            transparent
            opacity={0.16}
          />
        </mesh>
      ))}

      {/* Overhead Public Channel Label */}
      <sprite position={[apexPos.x, apexPos.y + 0.56, 0]} scale={[4.16, 0.38, 1]}>
        <spriteMaterial
          ref={headerMatRef}
          map={textures.header}
          transparent
          opacity={0.48}
          depthWrite={false}
        />
      </sprite>

      {/* Alice -> Bob basis packet (+ or × only) */}
      <group ref={alicePktRef} visible={false}>
        <mesh>
          <sphereGeometry args={[0.085, 16, 16]} />
          <meshBasicMaterial ref={aliceSphereMatRef} color={RECT_COLOR} />
        </mesh>
        <sprite position={[0, 0.28, 0]} scale={[0.48, 0.34, 1]}>
          <spriteMaterial
            ref={aliceSpriteMatRef}
            map={textures.plusPkt}
            transparent
            depthWrite={false}
          />
        </sprite>
      </group>

      {/* Bob -> Alice basis packet (+ or × only) */}
      <group ref={bobPktRef} visible={false}>
        <mesh>
          <sphereGeometry args={[0.085, 16, 16]} />
          <meshBasicMaterial ref={bobSphereMatRef} color={DIAG_COLOR} />
        </mesh>
        <sprite position={[0, 0.28, 0]} scale={[0.48, 0.34, 1]}>
          <spriteMaterial
            ref={bobSpriteMatRef}
            map={textures.crossPkt}
            transparent
            depthWrite={false}
          />
        </sprite>
      </group>

      {/* Center collision pulse ring */}
      <mesh ref={meetPulseRef} position={[apexPos.x, apexPos.y, 0]} visible={false}>
        <ringGeometry args={[0.18, 0.28, 28]} />
        <meshBasicMaterial
          ref={meetPulseMatRef}
          color="#10b981"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Match / Mismatch 3D Badge */}
      <sprite
        ref={badgeSpriteRef}
        position={[apexPos.x, apexPos.y - 0.34, 0]}
        scale={[3.2, 0.41, 1]}
        visible={false}
      >
        <spriteMaterial
          ref={badgeMatRef}
          map={textures.matchCheckingBadge}
          transparent
          opacity={0}
          depthWrite={false}
        />
      </sprite>
    </group>
  );
}

/** Translucent optical fiber channel + optional selected qubit path highlight */
function QuantumFiberChannel({ selectedEvent }: { selectedEvent: PhotonEvent | null }) {
  const seg1Len = EVE_X - ALICE_POL_X;
  const seg2Len = BOB_POL_X - EVE_X;
  const fullLen = BOB_POL_X - ALICE_POL_X;

  const seg1Color = selectedEvent ? getBasisColor(selectedEvent.aliceBasis) : RECT_COLOR;
  const seg2HighlightColor = selectedEvent
    ? selectedEvent.isError
      ? COLLAPSE_FLASH_COLOR
      : selectedEvent.eveCollapsedWrongBasis
        ? DIAG_COLOR
        : selectedEvent.basisMatch
          ? '#10b981'
          : '#94a3b8'
    : RECT_COLOR;

  return (
    <group position={[0, BEAM_Y, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.105, 0.105, fullLen, 24]} />
        <meshPhysicalMaterial
          color="#0e7490"
          transparent
          opacity={0.22}
          roughness={0.15}
          metalness={0.1}
        />
      </mesh>

      <mesh position={[ALICE_POL_X + seg1Len / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry
          args={[selectedEvent ? 0.048 : 0.026, selectedEvent ? 0.048 : 0.026, seg1Len, 16]}
        />
        <meshBasicMaterial
          color={seg1Color}
          transparent
          opacity={selectedEvent ? 0.95 : 0.5}
        />
      </mesh>

      <mesh position={[EVE_X + seg2Len / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry
          args={[selectedEvent ? 0.048 : 0.026, selectedEvent ? 0.048 : 0.026, seg2Len, 16]}
        />
        <meshBasicMaterial
          color={seg2HighlightColor}
          transparent
          opacity={selectedEvent ? 0.95 : 0.5}
        />
      </mesh>
    </group>
  );
}

function buildPhotonTagTexture(label: string, accent: string, border: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 450;
  canvas.height = 88;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(6, 12, 24, 0.92)';
    ctx.beginPath();
    ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 18);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = border;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Traveling Photon Wave Packet + Basis Color-Coded Ring + 250ms Collapse Animation + Floating State Tag */
function TravelingPhoton({
  activeFlight,
  selectedEvent,
  showQuantumMath,
  eveFlashRef,
  eveCollapseRef,
  bobMismatchFlashRef,
  pod0FlashRef,
  pod1FlashRef,
  pod0ColorRef,
  pod1ColorRef,
}: {
  activeFlight: ActivePhotonFlight | null;
  selectedEvent: PhotonEvent | null;
  showQuantumMath: boolean;
  eveFlashRef: React.MutableRefObject<number>;
  eveCollapseRef: React.MutableRefObject<number>;
  bobMismatchFlashRef: React.MutableRefObject<number>;
  pod0FlashRef: React.MutableRefObject<number>;
  pod1FlashRef: React.MutableRefObject<number>;
  pod0ColorRef: React.MutableRefObject<string>;
  pod1ColorRef: React.MutableRefObject<string>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const polGroupRef = useRef<THREE.Group>(null);
  const coreMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rectRingRef = useRef<THREE.Mesh>(null);
  const diagRingRef = useRef<THREE.Mesh>(null);
  const collapseRingRef = useRef<THREE.Mesh>(null);
  const collapseRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const tagMatRef = useRef<THREE.SpriteMaterial>(null);

  const lastFlightEventIdRef = useRef<string | null>(null);
  const triggeredEveIdRef = useRef<string | null>(null);
  const triggeredBobCollapseIdRef = useRef<string | null>(null);
  const triggeredBobDetIdRef = useRef<string | null>(null);
  const collapseAnimStartRef = useRef<number | null>(null);

  // Pre-bake all state tag textures once (plain-English vs technical ket notation)
  const tagTextures = useMemo(() => {
    const angles: PolarizationAngle[] = [0, 90, 45, 135];
    const map: Record<string, THREE.CanvasTexture> = {};
    for (const angle of angles) {
      const basis = getAngleBasis(angle);
      const bit = getAngleBit(angle);
      const sym = getPolarizationSymbol(angle);
      const ket = getKetNotation(angle);
      const basisAccent = basis === '+' ? '#67e8f9' : '#fcd34d';
      const basisBorder =
        basis === '+' ? 'rgba(34, 211, 238, 0.7)' : 'rgba(245, 158, 11, 0.75)';

      map[`${angle}_normal_plain`] = buildPhotonTagTexture(
        `${basis} Basis | Bit ${bit} ${sym}`,
        basisAccent,
        basisBorder
      );
      map[`${angle}_collapsed_plain`] = buildPhotonTagTexture(
        `Scrambled -> ${basis} | Bit ${bit}`,
        '#fca5a5',
        'rgba(239, 68, 68, 0.88)'
      );
      map[`${angle}_normal_math`] = buildPhotonTagTexture(
        `${basis} | ${angle}° ${ket}`,
        basisAccent,
        basisBorder
      );
      map[`${angle}_collapsed_math`] = buildPhotonTagTexture(
        `! ${basis} | ${angle}° ${ket}`,
        '#fca5a5',
        'rgba(239, 68, 68, 0.88)'
      );
    }
    return map;
  }, []);

  useEffect(() => {
    return () => {
      Object.values(tagTextures).forEach((t) => t.dispose());
    };
  }, [tagTextures]);

  const applyVisualState = (
    angle: PolarizationAngle,
    collapsed: boolean,
    coreColor?: string
  ) => {
    const basis = getAngleBasis(angle);
    const basisColor = getBasisColor(basis);
    const activeCoreColor = coreColor ?? basisColor;

    if (rectRingRef.current) rectRingRef.current.visible = basis === '+';
    if (diagRingRef.current) diagRingRef.current.visible = basis === '×';

    if (tagMatRef.current) {
      const modeKey = showQuantumMath ? 'math' : 'plain';
      const stateKey = collapsed ? 'collapsed' : 'normal';
      const tex = tagTextures[`${angle}_${stateKey}_${modeKey}`];
      if (tex && tagMatRef.current.map !== tex) {
        tagMatRef.current.map = tex;
        tagMatRef.current.needsUpdate = true;
      }
    }

    if (coreMatRef.current) {
      coreMatRef.current.color.set(activeCoreColor);
      coreMatRef.current.emissive.set(activeCoreColor);
    }
    if (haloMatRef.current) {
      haloMatRef.current.color.set(activeCoreColor);
    }
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = performance.now();
    const group = groupRef.current;
    const polGroup = polGroupRef.current;
    if (!group || !polGroup) return;

    // 250ms scale pulse + ring flash when forced into a new angle at Eve or Bob
    let pulseScale = 1;
    if (collapseAnimStartRef.current !== null) {
      const elapsedCollapse = now - collapseAnimStartRef.current;
      if (elapsedCollapse < COLLAPSE_DURATION_MS) {
        const p = elapsedCollapse / COLLAPSE_DURATION_MS;
        pulseScale = 1 + Math.sin(p * Math.PI) * 0.65;
        if (collapseRingRef.current && collapseRingMatRef.current) {
          collapseRingRef.current.visible = true;
          const rScale = 0.75 + p * 1.85;
          collapseRingRef.current.scale.set(rScale, rScale, rScale);
          collapseRingMatRef.current.opacity = (1 - p) * 0.95;
        }
      } else {
        collapseAnimStartRef.current = null;
        if (collapseRingRef.current) collapseRingRef.current.visible = false;
      }
    } else if (collapseRingRef.current) {
      collapseRingRef.current.visible = false;
    }

    if (!activeFlight) {
      group.scale.set(1, 1, 1);
      if (selectedEvent) {
        group.visible = true;
        group.position.set(1.85, BEAM_Y, 0);
        const targetRot = angleDegToRotX(selectedEvent.postNoiseAngle);
        polGroup.rotation.x = lerpAngle(polGroup.rotation.x, targetRot, 1 - Math.exp(-12 * dt));
        const col = selectedEvent.isError
          ? COLLAPSE_FLASH_COLOR
          : getBasisColor(getAngleBasis(selectedEvent.postNoiseAngle));
        applyVisualState(
          selectedEvent.postNoiseAngle,
          selectedEvent.eveCollapsedWrongBasis,
          col
        );
        if (haloMatRef.current) haloMatRef.current.opacity = 0.28;
      } else {
        group.visible = false;
      }
      return;
    }

    const { event, startedAt, durationMs } = activeFlight;
    if (lastFlightEventIdRef.current !== event.id) {
      lastFlightEventIdRef.current = event.id;
      collapseAnimStartRef.current = null;
    }
    const elapsed = now - startedAt;
    const t = Math.min(1, Math.max(0, elapsed / durationMs));
    const preColor = getBasisColor(event.aliceBasis);

    group.scale.set(pulseScale, pulseScale, pulseScale);

    if (t < 0.1) {
      group.visible = true;
      group.position.set(ALICE_X + 0.75, BEAM_Y, 0);
      polGroup.rotation.x = angleDegToRotX(event.aliceAngle);
      applyVisualState(event.aliceAngle, false, preColor);
    } else if (t < 0.5) {
      group.visible = true;
      const segT = (t - 0.1) / 0.4;
      const x = THREE.MathUtils.lerp(ALICE_POL_X, EVE_X, segT);
      group.position.set(x, BEAM_Y, 0);
      polGroup.rotation.x = angleDegToRotX(event.aliceAngle);
      applyVisualState(event.aliceAngle, false, preColor);
      if (haloMatRef.current) haloMatRef.current.opacity = 0.34;
    } else if (t < 0.86) {
      group.visible = true;
      if (triggeredEveIdRef.current !== event.id) {
        triggeredEveIdRef.current = event.id;
        if (event.eveIntercepted) {
          eveFlashRef.current = 1;
          if (event.eveCollapsedWrongBasis) {
            eveCollapseRef.current = 1;
            collapseAnimStartRef.current = now;
          }
        }
      }

      const segT = (t - 0.5) / 0.36;
      const x = THREE.MathUtils.lerp(EVE_X, BOB_POL_X, segT);
      group.position.set(x, BEAM_Y, 0);

      const postAngle = segT > 0.45 ? event.postNoiseAngle : (event.eveAngle ?? event.aliceAngle);
      const targetRot = angleDegToRotX(postAngle);
      polGroup.rotation.x = lerpAngle(polGroup.rotation.x, targetRot, 1 - Math.exp(-28 * dt));

      const postColor = event.noiseOccurred
        ? '#fb7185'
        : getBasisColor(getAngleBasis(postAngle));
      applyVisualState(postAngle, event.eveCollapsedWrongBasis, postColor);
      if (haloMatRef.current) haloMatRef.current.opacity = 0.36;
    } else {
      const segT = (t - 0.86) / 0.14;
      const x = THREE.MathUtils.lerp(BOB_POL_X, BOB_DET_X - 0.25, segT);
      const splitProgress = Math.max(0, (x - BOB_PBS_X) / (BOB_DET_X - 0.25 - BOB_PBS_X));
      const targetZ = event.bobBit === 0 ? -BOB_DET_Z : BOB_DET_Z;
      const z = THREE.MathUtils.lerp(0, targetZ, splitProgress);
      group.position.set(x, BEAM_Y, z);
      group.visible = t < 0.985;

      // Trigger 250ms collapse/scramble feedback if Bob's analyzer mismatched the incoming photon basis
      const incomingToBobBasis: Basis =
        event.eveIntercepted && event.eveBasis ? event.eveBasis : event.aliceBasis;
      const bobMismatched = event.bobBasis !== incomingToBobBasis;

      if (bobMismatched && triggeredBobCollapseIdRef.current !== event.id) {
        triggeredBobCollapseIdRef.current = event.id;
        bobMismatchFlashRef.current = 1;
        collapseAnimStartRef.current = now;
      }

      const displayedAngle = bobMismatched ? event.bobAngle : event.postNoiseAngle;
      polGroup.rotation.x = lerpAngle(
        polGroup.rotation.x,
        angleDegToRotX(displayedAngle),
        1 - Math.exp(-30 * dt)
      );

      const detColor = event.isError
        ? COLLAPSE_FLASH_COLOR
        : event.basisMatch
          ? '#10b981'
          : getBasisColor(event.bobBasis);
      applyVisualState(displayedAngle, event.eveCollapsedWrongBasis || bobMismatched, detColor);

      if (t >= 0.94 && triggeredBobDetIdRef.current !== event.id) {
        triggeredBobDetIdRef.current = event.id;
        if (event.bobBit === 0) {
          pod0ColorRef.current = event.isError
            ? COLLAPSE_FLASH_COLOR
            : event.basisMatch
              ? '#10b981'
              : '#94a3b8';
          pod0FlashRef.current = 1;
        } else {
          pod1ColorRef.current = event.isError
            ? COLLAPSE_FLASH_COLOR
            : event.basisMatch
              ? '#10b981'
              : '#94a3b8';
          pod1FlashRef.current = 1;
        }
      }
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <sprite position={[0, 0.72, 0]} scale={[1.82, 0.37, 1]}>
        <spriteMaterial
          ref={tagMatRef}
          map={tagTextures['0_normal_plain']}
          transparent
          depthWrite={false}
        />
      </sprite>

      <mesh>
        <sphereGeometry args={[0.13, 24, 24]} />
        <meshStandardMaterial
          ref={coreMatRef}
          color={RECT_COLOR}
          emissive={RECT_COLOR}
          emissiveIntensity={3.0}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.25, 20, 20]} />
        <meshBasicMaterial ref={haloMatRef} color={RECT_COLOR} transparent opacity={0.32} />
      </mesh>

      {/* Brief 250ms scramble/collapse pulse ring */}
      <mesh ref={collapseRingRef} rotation={[0, Math.PI / 2, 0]} visible={false}>
        <ringGeometry args={[0.38, 0.5, 32]} />
        <meshBasicMaterial
          ref={collapseRingMatRef}
          color={COLLAPSE_FLASH_COLOR}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group ref={polGroupRef}>
        {/* Circular Cyan ring for Rectilinear (+) basis */}
        <mesh ref={rectRingRef} rotation={[0, Math.PI / 2, 0]}>
          <ringGeometry args={[0.36, 0.4, 32]} />
          <meshBasicMaterial color={RECT_COLOR} transparent opacity={0.78} side={THREE.DoubleSide} />
        </mesh>
        {/* Diamond Amber/Gold frame for Diagonal (×) basis */}
        <mesh ref={diagRingRef} rotation={[0, Math.PI / 2, 0]} visible={false}>
          <ringGeometry args={[0.36, 0.41, 4]} />
          <meshBasicMaterial color={DIAG_COLOR} transparent opacity={0.85} side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.022, 0.022, 0.72, 12]} />
          <meshBasicMaterial color="#f8fafc" />
        </mesh>
        <mesh position={[0, 0.4, 0]}>
          <coneGeometry args={[0.065, 0.16, 14]} />
          <meshBasicMaterial color="#f8fafc" />
        </mesh>
        <mesh position={[0, -0.4, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.065, 0.16, 14]} />
          <meshBasicMaterial color="#f8fafc" />
        </mesh>
      </group>
    </group>
  );
}

export function OpticalBench3D({
  activeFlight,
  activeClassicalExchange = null,
  selectedEvent,
  lastCompletedEvent,
  eveInterceptionRate,
  showEve = true,
  showPublicChannel = true,
  showQuantumMath = false,
  cameraPreset,
  presetTrigger,
  onUserOrbitStart,
}: OpticalBench3DProps) {
  const eveFlashRef = useRef(0);
  const eveCollapseRef = useRef(0);
  const bobMismatchFlashRef = useRef(0);
  const pod0FlashRef = useRef(0);
  const pod1FlashRef = useRef(0);
  const pod0ColorRef = useRef('#10b981');
  const pod1ColorRef = useRef('#10b981');

  const displayEvent = activeFlight?.event ?? selectedEvent ?? lastCompletedEvent;
  const aliceAngle: PolarizationAngle = displayEvent?.aliceAngle ?? 0;
  const aliceBasis: Basis = displayEvent?.aliceBasis ?? '+';
  const aliceBit: Bit = displayEvent?.aliceBit ?? 0;
  const bobBasis: Basis = displayEvent?.bobBasis ?? '+';

  return (
    <div className="relative h-full w-full bg-[#04070d]">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: CAMERA_PRESETS.overview.pos, fov: 44, near: 0.1, far: 100 }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.2,
        }}
      >
        <color attach="background" args={['#04070d']} />
        <fog attach="fog" args={['#04070d', 20, 44]} />

        {/* Studio optical lab lighting */}
        <hemisphereLight args={['#93c5fd', '#0f172a', 0.95]} />
        <ambientLight intensity={0.65} color="#cbd5e1" />
        <directionalLight
          position={[4, 11, 8]}
          intensity={1.7}
          color="#f8fafc"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <directionalLight position={[-6, 7, -6]} intensity={0.8} color="#38bdf8" />
        <pointLight position={[-4.5, 3.2, 2.5]} intensity={1.1} color="#22d3ee" distance={10} />
        <pointLight position={[4.5, 3.2, 2.5]} intensity={1.1} color="#38bdf8" distance={10} />

        <CameraRig
          preset={cameraPreset}
          presetTrigger={presetTrigger}
          onUserOrbitStart={onUserOrbitStart}
        />

        <OpticalTable />
        <QuantumFiberChannel selectedEvent={selectedEvent} />
        {showPublicChannel && (
          <PublicClassicalChannel exchange={activeClassicalExchange} />
        )}
        <AliceTransmitter
          targetAngle={aliceAngle}
          isFiring={Boolean(activeFlight)}
          activeBasis={aliceBasis}
          activeBit={aliceBit}
          showQuantumMath={showQuantumMath}
        />
        {showEve && (
          <EveInterceptor
            eveRate={eveInterceptionRate}
            flashSignalRef={eveFlashRef}
            collapseSignalRef={eveCollapseRef}
          />
        )}
        <BobReceiver
          bobBasis={bobBasis}
          showQuantumMath={showQuantumMath}
          analyzerMismatchFlashRef={bobMismatchFlashRef}
          pod0FlashRef={pod0FlashRef}
          pod1FlashRef={pod1FlashRef}
          pod0ColorRef={pod0ColorRef}
          pod1ColorRef={pod1ColorRef}
        />
        <TravelingPhoton
          activeFlight={activeFlight}
          selectedEvent={selectedEvent}
          showQuantumMath={showQuantumMath}
          eveFlashRef={eveFlashRef}
          eveCollapseRef={eveCollapseRef}
          bobMismatchFlashRef={bobMismatchFlashRef}
          pod0FlashRef={pod0FlashRef}
          pod1FlashRef={pod1FlashRef}
          pod0ColorRef={pod0ColorRef}
          pod1ColorRef={pod1ColorRef}
        />
      </Canvas>
    </div>
  );
}

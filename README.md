# Quantum-Stark — 3D BB84 Quantum Key Distribution Simulator

An interactive 3D Quantum Key Distribution (QKD) optical bench simulator implementing the **BB84 protocol**, built with React, TypeScript, Tailwind CSS, and Three.js (`@react-three/fiber` + `@react-three/drei`).

## Live Vercel Deployed 

[Click Here](https://quantumstark.vercel.app/)
 OR Search for 
`https://QuantumStark.vercel.app/`

## How BB84 Works (At a Glance)

1. **Polarization Encoding (Alice):** Alice generates random bits (`0` or `1`) and encodes each onto a single photon using one of two polarization bases:
   - **Rectilinear (`+`)**: `0` → `0°` (`—`), `1` → `90°` (`|`)
   - **Diagonal (`×`)**: `0` → `45°` (`/`), `1` → `135°` (`\`)
2. **Quantum Channel & Eavesdropping (Eve):** Photons travel across an optical fiber. When **Eve (Eavesdropper) Mode** is active, Eve intercepts photons with a chosen probability and measures them in a random basis. Guessing the wrong basis collapses and resends the photon in Eve's basis, introducing detectable disturbance.
3. **Measurement & Basis Sifting (Bob):** Bob randomly selects `+` or `×` on his analyzer before routing photons through a polarizing beam splitter (PBS) into `Bit 0` or `Bit 1` single-photon detectors. Alice and Bob publicly compare only their bases, keeping matching measurements (`✓`) as their shared secret key.
4. **Intrusion Detection (QBER):** Comparing a sample of sifted bits yields the **Quantum Bit Error Rate (QBER)**. Without eavesdropping or noise, QBER is `0%`. Full (`100%`) intercept-and-resend spying produces a theoretical `~25%` QBER, crossing the `11%` threshold and triggering an `EAVESDROPPER DETECTED` alert.

## Features

- **Procedural 3D Quantum Optics Bench (`OpticalBench3D.tsx`)**
  - **Alice's Transmitter:** Metallic laser housing with a rotating half-wave polarizer disc that aligns to `0°`, `90°`, `45°`, or `135°` before each emission.
  - **Polarization Visualization in Flight:** Rectilinear (`+`) photons travel with a cyan circular ring (`○`), diagonal (`×`) photons with an ice-blue diamond frame (`◇`), and each photon carries a floating state tag (`+ 0° —`, `× 45° /`, etc.) that snaps to an amber warning state (`! × 135° \`) when scrambled by Eve.
  - **Eve Intercept Module:** Midway prism housing that illuminates when Eve Mode is active, flashes on interception, and emits a collapse shockwave ring on basis mismatch.
  - **Bob's Receiver:** Rotating analyzer disc (`+` vs `×`), polarizing beam splitter cube, and dual `Bit 0` / `Bit 1` detector pods.
  - **Camera Controls:** Damped `OrbitControls` with smooth transitions between `Overview`, `Alice Emitter`, `Eve Interceptor`, and `Bob Detector` presets.
- **Interactive HUD & Analytics (`ControlHUD.tsx`)**
  - **Eve (Eavesdropper) Mode Toggle + Probability Slider (`0%–100%`)** and **Cable Static Noise Slider (`0%–10%`)**.
  - **Stream & Step Playback:** `Fire Stream` (`16` or `32` photons), `Step 1 Photon`, `Stop Stream`, `Reset`, and speed controls (`0.5x`, `1x`, `2x`, `Instant`).
  - **Live QBER Meter & Trend Sparkline:** Real-time QBER readout, `0%–35%` progress gauge with an `11%` threshold marker, cumulative sparkline chart, shared secret key preview with copy button, and intrusion warning badge.
  - **Collapsible Sifting & Basis Matrix:** Per-photon aligned columns; clicking any column highlights its 3D optical path and shows a plain-English explanation in the live narrator bar.
- **Interactive 4-Step Guided Tour (`GuidedTourCard.tsx`)**
  - Toggleable **How It Works** walkthrough with one-click demos for clean transmission, slow-motion single-photon stepping, and a 100% spy attack simulation.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6
- **Styling:** Tailwind CSS v4, Lucide Icons
- **3D Rendering:** Three.js, `@react-three/fiber`, `@react-three/drei`

## Project Structure

```text
src/
├── engine/
│   └── bb84Engine.ts          # Pure TypeScript BB84 protocol & QBER engine
├── components/
│   ├── OpticalBench3D.tsx     # Three.js / React Three Fiber 3D optical lab scene
│   ├── ControlHUD.tsx         # Glassmorphic HUD, QBER meter/sparkline & sifting matrix
│   └── GuidedTourCard.tsx     # 4-step interactive walkthrough overlay
├── App.tsx                    # Simulation queue, playback & state coordination
├── index.css                  # Tailwind CSS v4 & custom control styles
└── main.tsx                   # Application entry point
```

## Getting Started

```bash
# Install dependencies
npm install

# Start the development server
npm run dev

# Type-check and build for production
npm run build

# Preview the production build locally
npm run preview
```

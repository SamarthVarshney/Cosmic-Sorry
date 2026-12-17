import * as THREE from 'three';

export type PhaseId = 'moon' | 'core' | 'galaxy' | 'quote';

export interface PhaseInfo {
  id: PhaseId;
  label: string;
  startSec: number;
}

export const TOTAL_DURATION = 24.0;

export const PHASES: PhaseInfo[] = [
  { id: 'moon', label: 'moon', startSec: 0.0 },
  { id: 'core', label: 'core', startSec: 3.4 },
  { id: 'galaxy', label: 'galaxy', startSec: 6.0 },
  { id: 'quote', label: 'quote', startSec: 22.5 },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function quintic(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

interface CameraKeyframe {
  time: number;
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

// Moon sits in front around (0, 0.2, 2.3); Galaxy spins behind around (0.25, -0.35, -4.4)
const CAMERA_KEYFRAMES: CameraKeyframe[] = [
  // Act 1: moon birth (0 -> 4s) - frontal cosmic view watching stardust gather into the glowing crescent
  { time: 0.0, pos: new THREE.Vector3(0.0, 0.4, 9.6), target: new THREE.Vector3(0.0, 0.15, 1.8) },
  { time: 2.3, pos: new THREE.Vector3(-0.4, 0.35, 7.6), target: new THREE.Vector3(0.0, 0.18, 2.1) },
  { time: 3.9, pos: new THREE.Vector3(-1.35, 0.75, 7.2), target: new THREE.Vector3(0.0, 0.05, 0.6) },

  // Act 2: core ignition & orbital reveal (4s -> 6.5s) - reveals the galaxy awakening behind the crescent
  { time: 6.2, pos: new THREE.Vector3(2.85, 2.15, 8.2), target: new THREE.Vector3(0.05, -0.05, -0.8) },

  // Act 3a: galaxy spiral unfurl (6.5s -> 10.5s) - high sweeping 3/4 view showing both moon in front + full spinning galaxy behind
  { time: 10.2, pos: new THREE.Vector3(3.45, 3.25, 8.6), target: new THREE.Vector3(0.1, -0.15, -1.6) },

  // Act 3b: glide past moon's luminous horn into the vibrant spiral arms (10.5s -> 14.5s)
  { time: 12.6, pos: new THREE.Vector3(-2.15, 1.55, 4.35), target: new THREE.Vector3(0.05, 0.15, 0.2) },
  { time: 14.6, pos: new THREE.Vector3(-2.75, 1.15, 0.95), target: new THREE.Vector3(0.25, -0.25, -4.1) },

  // Act 3c: sweep across the galaxy's multi-colored arms looking back toward the moon silhouette & core (14.5s -> 17.5s)
  { time: 17.2, pos: new THREE.Vector3(2.95, 1.45, 5.95), target: new THREE.Vector3(0.0, 0.05, -0.4) },

  // Act 3d / Hero settle: iconic frontal-3/4 framing with shining crescent moon centered in front of the full spinning galaxy
  { time: 20.0, pos: new THREE.Vector3(0.35, 0.95, 9.85), target: new THREE.Vector3(0.0, -0.05, 0.0) },
  { time: 24.0, pos: new THREE.Vector3(0.0, 0.85, 10.15), target: new THREE.Vector3(0.0, -0.05, 0.0) },
];

const posCurve = new THREE.CatmullRomCurve3(
  CAMERA_KEYFRAMES.map((k) => k.pos),
  false,
  'catmullrom',
  0.42
);

const targetCurve = new THREE.CatmullRomCurve3(
  CAMERA_KEYFRAMES.map((k) => k.target),
  false,
  'catmullrom',
  0.42
);

function timeToCurveU(elapsed: number): number {
  const t = clamp(elapsed, 0, TOTAL_DURATION);
  const n = CAMERA_KEYFRAMES.length;
  for (let i = 0; i < n - 1; i++) {
    const k0 = CAMERA_KEYFRAMES[i];
    const k1 = CAMERA_KEYFRAMES[i + 1];
    if (t <= k1.time) {
      const local = (t - k0.time) / Math.max(0.0001, k1.time - k0.time);
      const u0 = i / (n - 1);
      const u1 = (i + 1) / (n - 1);
      return u0 + (u1 - u0) * local;
    }
  }
  return 1.0;
}

export interface TimelineSnapshot {
  elapsed: number;
  progress: number;
  activePhase: PhaseId;
  moonGather: number;
  galaxyGather: number;
  galaxyUnfold: number;
  macroDim: number;
  sentenceCount: number;
  languageCount: number;
  isComplete: boolean;
}

export function evaluateTimeline(elapsedRaw: number): TimelineSnapshot {
  const elapsed = clamp(elapsedRaw, 0, TOTAL_DURATION);
  const progress = elapsed / TOTAL_DURATION;

  let activePhase: PhaseId = 'moon';
  if (elapsed >= 22.5) activePhase = 'quote';
  else if (elapsed >= 6.0) activePhase = 'galaxy';
  else if (elapsed >= 3.4) activePhase = 'core';

  // Act 1 (0 -> 4.4s): foreground crescent moon gathers and shines
  const moonGather = 0.10 + 0.90 * quintic(elapsed / 4.4);

  // Act 2 (2.8 -> 7.2s): galactic core and outer words condense behind the moon
  const galaxyGather = quintic((elapsed - 2.6) / 4.6);

  // Act 3 (5.6 -> 11.8s): multi-colored spiral arms unfurl across the cosmos
  const galaxyUnfold = quintic((elapsed - 5.5) / 6.3);

  // Macro depth separation during close fly-by (11.5 -> 16.0s)
  const macroIn = smoothstep(11.2, 12.4, elapsed);
  const macroOut = 1.0 - smoothstep(15.2, 16.8, elapsed);
  const macroDim = macroIn * macroOut;

  // Phrase counter: climbs smoothly to 23,400 by 8.2s
  let sentenceCount = 0;
  if (elapsed <= 4.2) {
    sentenceCount = Math.round(5400 * Math.pow(smoothstep(0.0, 4.2, elapsed), 0.8));
  } else if (elapsed <= 8.2) {
    sentenceCount = Math.round(5400 + (23400 - 5400) * smoothstep(4.2, 8.2, elapsed));
  } else {
    sentenceCount = 23400;
  }

  const languageCount =
    elapsed <= 0.05 ? 1 : Math.min(117, Math.round(1 + 116 * smoothstep(0.05, 3.0, elapsed)));

  return {
    elapsed,
    progress,
    activePhase,
    moonGather,
    galaxyGather,
    galaxyUnfold,
    macroDim,
    sentenceCount,
    languageCount,
    isComplete: elapsed >= TOTAL_DURATION,
  };
}

export function sampleCameraCurve(
  elapsed: number,
  outPos: THREE.Vector3,
  outTarget: THREE.Vector3
): void {
  const u = timeToCurveU(elapsed);
  posCurve.getPointAt(u, outPos);
  targetCurve.getPointAt(u, outTarget);
}

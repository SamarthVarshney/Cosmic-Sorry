import * as THREE from 'three';
import type { PhraseAtlasEntry } from './textAtlas';

export const MOON_INSTANCES = 5400;
export const CORE_INSTANCES = 3400;
export const ARM_INSTANCES = 12200;
export const HALO_INSTANCES = 2400;
export const GALAXY_INSTANCES = CORE_INSTANCES + ARM_INSTANCES + HALO_INSTANCES; // 18,000
export const TOTAL_INSTANCES = MOON_INSTANCES + GALAXY_INSTANCES; // 23,400

export const PART_MOON = 0.0;
export const PART_CORE = 1.0;
export const PART_ARM = 2.0;
export const PART_HALO = 3.0;

export interface CosmicInstanceMetadata {
  languageIndex: number;
  partType: number;
  localPos: THREE.Vector3;
  normal: THREE.Vector3;
  quadScale: number;
  aspect: number;
}

export interface PackedAttributeBuffers {
  count: number;
  uvRect: Float32Array;           // vec4: u0, v0, u1, v1
  scatterPosScale: Float32Array;  // vec4: scatterPos.xyz, quadScale
  stage1PosAspect: Float32Array;  // vec4: stage1Pos.xyz, aspect
  stage1Rot: Float32Array;        // vec4: quaternion (x,y,z,w)
  finalPosLayer: Float32Array;    // vec4: finalPos.xyz, layerNorm
  finalRot: Float32Array;         // vec4: quaternion (x,y,z,w)
  colorPart: Float32Array;        // vec4: color.rgb, partType
  earlyColorSeed: Float32Array;   // vec4: earlyColor.rgb, seed
  timing: Float32Array;           // vec2: gatherDelay, unfoldDelay
}

export interface CosmicGeometryData {
  moon: PackedAttributeBuffers;
  galaxy: PackedAttributeBuffers;
  moonMeta: CosmicInstanceMetadata[];
  galaxyMeta: CosmicInstanceMetadata[];
}

function createBufferSet(count: number): PackedAttributeBuffers {
  return {
    count,
    uvRect: new Float32Array(count * 4),
    scatterPosScale: new Float32Array(count * 4),
    stage1PosAspect: new Float32Array(count * 4),
    stage1Rot: new Float32Array(count * 4),
    finalPosLayer: new Float32Array(count * 4),
    finalRot: new Float32Array(count * 4),
    colorPart: new Float32Array(count * 4),
    earlyColorSeed: new Float32Array(count * 4),
    timing: new Float32Array(count * 2),
  };
}

function createRng(seed = 20261217) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Luminous crescent moon palette
const C_MOON_PURE = new THREE.Color('#ffffff');
const C_MOON_IVORY = new THREE.Color('#fff6dc');
const C_MOON_SILVER = new THREE.Color('#e2eeff');
const C_MOON_ICE = new THREE.Color('#bdd7ff');
const C_MOON_TERMINATOR = new THREE.Color('#8cb2f0');

// Multi-color spiral galaxy palette
const C_GAL_WHITE = new THREE.Color('#fff8eb');
const C_GAL_GOLD = new THREE.Color('#ffd166');
const C_GAL_CORAL = new THREE.Color('#ff6b8b');
const C_GAL_MAGENTA = new THREE.Color('#ff3b9a');
const C_GAL_ORCHID = new THREE.Color('#d946ef');
const C_GAL_VIOLET = new THREE.Color('#8b5cf6');
const C_GAL_SAPPHIRE = new THREE.Color('#3b82f6');
const C_GAL_CYAN = new THREE.Color('#22d3ee');
const C_GAL_TEAL = new THREE.Color('#2dd4bf');
const C_GAL_LAVENDER = new THREE.Color('#e9d5ff');

const MOON_RADIUS = 1.66;
const MOON_CUT_OFFSET = 1.46;
const MOON_CUT_RADIUS = 1.54;
const MOON_TIP_Y = Math.sqrt(
  MOON_RADIUS * MOON_RADIUS -
    Math.pow((MOON_RADIUS * MOON_RADIUS - MOON_CUT_RADIUS * MOON_CUT_RADIUS + MOON_CUT_OFFSET * MOON_CUT_OFFSET) / (2 * MOON_CUT_OFFSET), 2)
);
const MOON_THICKNESS = 0.54;

function moonChordBounds(y: number): [number, number] {
  const cy = clamp(y, -MOON_RADIUS * 0.999, MOON_RADIUS * 0.999);
  const outerX = Math.sqrt(Math.max(0, MOON_RADIUS * MOON_RADIUS - cy * cy));
  const xLeft = -outerX;
  let xRight = outerX;
  if (Math.abs(cy) <= MOON_TIP_Y) {
    const cutX = MOON_CUT_OFFSET - Math.sqrt(Math.max(0, MOON_CUT_RADIUS * MOON_CUT_RADIUS - cy * cy));
    xRight = Math.min(outerX, cutX);
  }
  return [xLeft, Math.max(xLeft + 0.004, xRight)];
}

function evalMoonSurface(
  u: number, // 0 (outer circular sunlit limb) -> 1 (inner concave edge / right rim)
  v: number, // -1 (bottom circular pole) -> +1 (top circular pole)
  side: 1 | -1, // +1 front hemisphere, -1 back hemisphere
  outPos: THREE.Vector3
): THREE.Vector3 {
  const y = clamp(v, -0.995, 0.995) * MOON_RADIUS;
  const [xLeft, xRight] = moonChordBounds(y);
  const x = lerp(xLeft, xRight, clamp(u, 0, 1));

  // True 3D spherical lunar curvature softened cleanly toward the inner crescent edge
  const sphereR2 = Math.max(0, MOON_RADIUS * MOON_RADIUS - x * x - y * y);
  const zSphere = Math.sqrt(sphereR2);
  const edgeTaper =
    Math.abs(y) <= MOON_TIP_Y
      ? Math.pow(Math.sin(Math.PI * clamp(u, 0.002, 0.998)), 0.52)
      : Math.pow(Math.sin(Math.PI * clamp(u, 0.002, 0.998)), 0.35);
  const z = side * (MOON_THICKNESS / MOON_RADIUS) * zSphere * edgeTaper;

  outPos.set(x + 0.24, y, z);
  return outPos;
}

function computeMoonFrame(
  u: number,
  v: number,
  side: 1 | -1,
  outPos: THREE.Vector3,
  outQuat: THREE.Quaternion,
  outNormal: THREE.Vector3,
  jitterAngle: number
): void {
  const epsU = 0.008;
  const epsV = 0.008;
  const p = evalMoonSurface(u, v, side, outPos);
  const pU1 = evalMoonSurface(clamp(u + epsU, 0, 1), v, side, new THREE.Vector3());
  const pU0 = evalMoonSurface(clamp(u - epsU, 0, 1), v, side, new THREE.Vector3());
  const pV1 = evalMoonSurface(u, clamp(v + epsV, -1, 1), side, new THREE.Vector3());
  const pV0 = evalMoonSurface(u, clamp(v - epsV, -1, 1), side, new THREE.Vector3());

  const dU = pU1.sub(pU0);
  const dV = pV1.sub(pV0);

  if (side < 0) dU.negate();
  if (dU.lengthSq() < 1e-8) dU.set(side, 0, 0);
  if (dV.lengthSq() < 1e-8) dV.set(0, 1, 0);
  dU.normalize();
  dV.normalize();

  const normal = new THREE.Vector3().crossVectors(dU, dV).normalize();
  if (normal.lengthSq() < 1e-8) normal.set(0, 0, side);
  if (side > 0 && normal.z < 0) normal.negate();
  if (side < 0 && normal.z > 0) normal.negate();

  // Keep lunar phrases cleanly horizontal across the entire circular crescent (matching the lunar dome)
  const worldUp = new THREE.Vector3(0, 1, 0);
  const up = worldUp.clone().addScaledVector(normal, -worldUp.dot(normal));
  if (up.lengthSq() < 1e-5) up.set(0, 1, 0);
  up.normalize();
  const right = new THREE.Vector3().crossVectors(up, normal).normalize();

  if (Math.abs(jitterAngle) > 1e-4) {
    const c = Math.cos(jitterAngle);
    const s = Math.sin(jitterAngle);
    const r2 = right.clone().multiplyScalar(c).addScaledVector(up, s);
    const u2 = up.clone().multiplyScalar(c).addScaledVector(right, -s);
    right.copy(r2);
    up.copy(u2);
  }

  const mat = new THREE.Matrix4().makeBasis(right, up, normal);
  outQuat.setFromRotationMatrix(mat);
  outNormal.copy(normal);
  outPos.copy(p);
}

export function buildCosmicGeometryBuffers(entries: PhraseAtlasEntry[]): CosmicGeometryData {
  const rand = createRng(20261217);
  const moon = createBufferSet(MOON_INSTANCES);
  const galaxy = createBufferSet(GALAXY_INSTANCES);
  const moonMeta: CosmicInstanceMetadata[] = new Array(MOON_INSTANCES);
  const galaxyMeta: CosmicInstanceMetadata[] = new Array(GALAXY_INSTANCES);

  const entryCount = entries.length;
  const pickLanguage = (idx: number): PhraseAtlasEntry => {
    const langIdx = (idx * 7 + Math.floor(rand() * 3)) % entryCount;
    return entries[langIdx];
  };

  const writeToSet = (
    set: PackedAttributeBuffers,
    metaArr: CosmicInstanceMetadata[],
    idx: number,
    entry: PhraseAtlasEntry,
    quadScale: number,
    scatterPos: THREE.Vector3,
    stage1Pos: THREE.Vector3,
    stage1Quat: THREE.Quaternion,
    finalPos: THREE.Vector3,
    finalQuat: THREE.Quaternion,
    normal: THREE.Vector3,
    color: THREE.Color,
    earlyColor: THREE.Color,
    layerNorm: number,
    gatherDelay: number,
    unfoldDelay: number,
    partType: number
  ) => {
    const i4 = idx * 4;
    const i2 = idx * 2;

    set.uvRect[i4] = entry.uvRect[0];
    set.uvRect[i4 + 1] = entry.uvRect[1];
    set.uvRect[i4 + 2] = entry.uvRect[2];
    set.uvRect[i4 + 3] = entry.uvRect[3];

    set.scatterPosScale[i4] = scatterPos.x;
    set.scatterPosScale[i4 + 1] = scatterPos.y;
    set.scatterPosScale[i4 + 2] = scatterPos.z;
    set.scatterPosScale[i4 + 3] = quadScale;

    set.stage1PosAspect[i4] = stage1Pos.x;
    set.stage1PosAspect[i4 + 1] = stage1Pos.y;
    set.stage1PosAspect[i4 + 2] = stage1Pos.z;
    set.stage1PosAspect[i4 + 3] = entry.aspect;

    set.stage1Rot[i4] = stage1Quat.x;
    set.stage1Rot[i4 + 1] = stage1Quat.y;
    set.stage1Rot[i4 + 2] = stage1Quat.z;
    set.stage1Rot[i4 + 3] = stage1Quat.w;

    set.finalPosLayer[i4] = finalPos.x;
    set.finalPosLayer[i4 + 1] = finalPos.y;
    set.finalPosLayer[i4 + 2] = finalPos.z;
    set.finalPosLayer[i4 + 3] = layerNorm;

    set.finalRot[i4] = finalQuat.x;
    set.finalRot[i4 + 1] = finalQuat.y;
    set.finalRot[i4 + 2] = finalQuat.z;
    set.finalRot[i4 + 3] = finalQuat.w;

    set.colorPart[i4] = color.r;
    set.colorPart[i4 + 1] = color.g;
    set.colorPart[i4 + 2] = color.b;
    set.colorPart[i4 + 3] = partType;

    set.earlyColorSeed[i4] = earlyColor.r;
    set.earlyColorSeed[i4 + 1] = earlyColor.g;
    set.earlyColorSeed[i4 + 2] = earlyColor.b;
    set.earlyColorSeed[i4 + 3] = rand();

    set.timing[i2] = gatherDelay;
    set.timing[i2 + 1] = unfoldDelay;

    metaArr[idx] = {
      languageIndex: entry.index,
      partType,
      localPos: finalPos.clone(),
      normal: normal.clone(),
      quadScale,
      aspect: entry.aspect,
    };
  };

  const tmpScatter = new THREE.Vector3();
  const tmpStage1 = new THREE.Vector3();
  const tmpStage1Q = new THREE.Quaternion();
  const tmpFinal = new THREE.Vector3();
  const tmpFinalQ = new THREE.Quaternion();
  const tmpNorm = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const tmpEarly = new THREE.Color();

  // =========================================================================
  // 1. LUMINOUS 3D CIRCULAR CRESCENT MOON (5,400 instances)
  // =========================================================================
  // Build area-proportional CDF across y so text density is uniform over the entire circular crescent
  const cdfSteps = 256;
  const yCdf = new Float32Array(cdfSteps);
  let ySum = 0;
  for (let s = 0; s < cdfSteps; s++) {
    const vv = ((s + 0.5) / cdfSteps) * 1.98 - 0.99;
    const [xl, xr] = moonChordBounds(vv * MOON_RADIUS);
    ySum += Math.max(0.02, xr - xl);
    yCdf[s] = ySum;
  }
  for (let s = 0; s < cdfSteps; s++) yCdf[s] /= ySum;

  const sampleUniformV = (t: number): number => {
    const target = clamp(t, 0.0005, 0.9995);
    let lo = 0;
    let hi = cdfSteps - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (yCdf[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return ((lo + 0.5) / cdfSteps) * 1.98 - 0.99;
  };

  const rimCount = 720;
  const frontCount = 3480;
  const backCount = MOON_INSTANCES - rimCount - frontCount; // 1,200

  for (let i = 0; i < MOON_INSTANCES; i++) {
    const entry = pickLanguage(i);
    let u = 0.5;
    let v = 0;
    let side: 1 | -1 = 1;
    let isRim = false;

    if (i < rimCount) {
      isRim = true;
      const isOuter = i % 3 !== 0;
      u = isOuter ? lerp(0.01, 0.075, rand()) : lerp(0.92, 0.99, rand());
      v = clamp(sampleUniformV((i + rand() * 0.65) / rimCount) + (rand() - 0.5) * 0.02, -0.985, 0.985);
      side = rand() < 0.78 ? 1 : -1;
    } else if (i < rimCount + frontCount) {
      const idx = i - rimCount;
      v = clamp(sampleUniformV((idx + 0.5) / frontCount) + (rand() - 0.5) * 0.022, -0.98, 0.98);
      u = clamp(Math.pow(rand(), 0.92) * 0.94 + 0.03 + (rand() - 0.5) * 0.03, 0.015, 0.985);
      side = 1;
    } else {
      const idx = i - rimCount - frontCount;
      v = clamp(sampleUniformV((idx + 0.5) / backCount) + (rand() - 0.5) * 0.03, -0.975, 0.975);
      u = clamp(rand() * 0.92 + 0.04, 0.025, 0.975);
      side = -1;
    }

    const jitter = (rand() - 0.5) * 0.12;
    computeMoonFrame(u, v, side, tmpFinal, tmpFinalQ, tmpNorm, jitter);

    // Stage 1: slightly compact glowing celestial ring/nebula seed
    const sAngle = v * Math.PI * 0.78 + (rand() - 0.5) * 0.45;
    const sRad = lerp(0.85, 1.38, u) * (0.9 + 0.2 * rand());
    tmpStage1.set(-Math.cos(sAngle) * sRad * 0.72 + 0.15, Math.sin(sAngle) * sRad, (rand() - 0.5) * 0.45);
    tmpStage1Q.copy(tmpFinalQ);

    // Initial deep-space scatter around the moon
    const scAng = rand() * Math.PI * 2;
    const scElev = (rand() - 0.5) * 5.2;
    const scRad = 2.6 + rand() * 5.8;
    tmpScatter.set(Math.cos(scAng) * scRad, scElev, Math.sin(scAng) * scRad * 0.75);

    // Lunar crater/mare subtle luminance modulation
    const mare =
      0.5 +
      0.5 *
        Math.sin(tmpFinal.x * 3.8 + tmpFinal.y * 2.1) *
        Math.cos(tmpFinal.y * 4.2 - tmpFinal.z * 2.6);

    // Brighter sunlit outer limb -> soft silver belly -> cool twilight terminator
    tmpColor.copy(C_MOON_PURE);
    if (u < 0.22) {
      tmpColor.lerp(C_MOON_IVORY, 0.45 * (1.0 - u / 0.22));
    } else if (u < 0.65) {
      tmpColor.lerp(C_MOON_SILVER, smoothstep(0.2, 0.65, u) * 0.85);
    } else {
      tmpColor.copy(C_MOON_ICE).lerp(C_MOON_TERMINATOR, smoothstep(0.65, 1.0, u) * 0.68);
    }

    // Back hemisphere slightly cooler moonlight so front glows brightest
    if (side < 0) {
      tmpColor.lerp(C_MOON_ICE, 0.4);
    }
    const mareShade = lerp(0.86, 1.08, mare);
    tmpColor.multiplyScalar(mareShade);

    tmpEarly.copy(C_MOON_ICE).lerp(C_MOON_PURE, 0.5 + 0.5 * rand());

    const hornShrink = smoothstep(0.99, 0.62, Math.abs(v));
    const scaleBase = isRim ? lerp(0.022, 0.030, hornShrink) : lerp(0.025, 0.036, hornShrink);
    const quadScale = scaleBase * (0.86 + 0.26 * rand());

    const layerNorm = clamp(1.0 - u, 0, 1); // 1 on sunlit outer limb, 0 on inner terminator
    const gatherDelay = clamp(Math.abs(v) * 0.45 + u * 0.25 + rand() * 0.22, 0.02, 0.92);
    const unfoldDelay = clamp(u * 0.45 + (1.0 - hornShrink) * 0.25 + rand() * 0.15, 0.0, 0.85);

    writeToSet(
      moon,
      moonMeta,
      i,
      entry,
      quadScale,
      tmpScatter,
      tmpStage1,
      tmpStage1Q,
      tmpFinal,
      tmpFinalQ,
      tmpNorm,
      tmpColor,
      tmpEarly,
      layerNorm,
      gatherDelay,
      unfoldDelay,
      PART_MOON
    );
  }

  // =========================================================================
  // 2. MOVING MULTI-COLORED GALAXY (18,000 instances)
  // =========================================================================
  let gPtr = 0;

  // Helper to build a natural tangent/billboard-friendly disk orientation
  const makeDiskQuat = (angle: number, tiltX: number, tiltZ: number, outQ: THREE.Quaternion, outN: THREE.Vector3) => {
    const e = new THREE.Euler(tiltX, angle, tiltZ, 'YXZ');
    outQ.setFromEuler(e);
    outN.set(0, 0, 1).applyQuaternion(outQ).normalize();
  };

  // 2a. Galactic Core Bulge (3,400 instances)
  for (let i = 0; i < CORE_INSTANCES; i++) {
    const entry = pickLanguage(MOON_INSTANCES + gPtr);
    const r = 1.95 * Math.pow(rand(), 1.45);
    const ang = rand() * Math.PI * 2;
    const heightScale = 0.72 * Math.exp(-r * 0.78);
    const y = (rand() + rand() - 1.0) * heightScale;

    tmpFinal.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
    tmpStage1.copy(tmpFinal).multiplyScalar(0.18);

    const scAng = ang + (rand() - 0.5) * 1.4;
    const scRad = 1.5 + rand() * 5.0;
    tmpScatter.set(Math.cos(scAng) * scRad, (rand() - 0.5) * 4.5, Math.sin(scAng) * scRad);

    makeDiskQuat(-ang + Math.PI * 0.5 + (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.55, (rand() - 0.5) * 0.28, tmpFinalQ, tmpNorm);
    tmpStage1Q.copy(tmpFinalQ);

    const rNorm = clamp(r / 1.95, 0, 1);
    tmpColor
      .copy(C_GAL_WHITE)
      .lerp(C_GAL_GOLD, smoothstep(0.08, 0.65, rNorm))
      .lerp(C_GAL_CORAL, smoothstep(0.55, 1.0, rNorm) * 0.65);
    if (rand() < 0.16) tmpColor.lerp(C_GAL_MAGENTA, 0.45);

    tmpEarly.copy(C_GAL_WHITE).lerp(C_GAL_GOLD, 0.55);

    const quadScale = lerp(0.068, 0.052, rNorm) * (0.85 + 0.35 * rand());
    writeToSet(
      galaxy,
      galaxyMeta,
      gPtr++,
      entry,
      quadScale,
      tmpScatter,
      tmpStage1,
      tmpStage1Q,
      tmpFinal,
      tmpFinalQ,
      tmpNorm,
      tmpColor,
      tmpEarly,
      clamp(1.0 - rNorm * 0.7, 0.2, 1.0),
      clamp(rNorm * 0.35 + rand() * 0.18, 0.02, 0.58),
      clamp(rNorm * 0.24, 0.0, 0.32),
      PART_CORE
    );
  }

  // 2b. Four Logarithmic Multi-Color Spiral Arms (12,200 instances)
  const numArms = 4;
  const maxArmR = 9.4;
  for (let i = 0; i < ARM_INSTANCES; i++) {
    const entry = pickLanguage(MOON_INSTANCES + gPtr);
    const arm = i % numArms;
    const armBase = (arm / numArms) * Math.PI * 2;

    const rFrac = Math.pow(rand(), 0.82);
    const r = lerp(0.85, maxArmR, rFrac);
    const rNorm = clamp((r - 0.85) / (maxArmR - 0.85), 0, 1);

    // Cohesive logarithmic spiral curve with organic Gaussian-like arm width + bright knots
    const wind = 2.45 * Math.log(1.0 + r * 0.78);
    const g1 = (rand() + rand() + rand()) / 3 - 0.5;
    const armWidth = lerp(0.24, 0.68, rNorm);
    const isDustScatter = rand() < 0.18;
    const angOffset = isDustScatter ? (rand() - 0.5) * 1.45 : g1 * armWidth * 2.2;
    const ang = armBase + wind + angOffset;

    const radialPerturb = (rand() - 0.5) * lerp(0.18, 0.65, rNorm);
    const rr = Math.max(0.55, r + radialPerturb);
    const diskThick = lerp(0.32, 0.16, rNorm) * (isDustScatter ? 1.7 : 1.0);
    const y = ((rand() + rand()) * 0.5 - 0.5) * diskThick * 2.0;

    tmpFinal.set(Math.cos(ang) * rr, y, Math.sin(ang) * rr);
    tmpStage1.set(Math.cos(ang) * rr * 0.16, y * 0.25, Math.sin(ang) * rr * 0.16);

    const scAng = ang + (rand() - 0.5) * 1.8;
    const scRad = rr * 0.8 + 2.5 + rand() * 4.5;
    tmpScatter.set(Math.cos(scAng) * scRad, (rand() - 0.5) * 6.0, Math.sin(scAng) * scRad);

    // Orient quads gently along the spiral tangent and tilted slightly upward toward camera
    makeDiskQuat(-ang + Math.PI * 0.5 + (rand() - 0.5) * 0.5, -0.35 + (rand() - 0.5) * 0.55, (rand() - 0.5) * 0.25, tmpFinalQ, tmpNorm);
    tmpStage1Q.copy(tmpFinalQ);

    // Multi-colored palette varying by radius AND arm family
    const colorPhase = arm % 2;
    if (colorPhase === 0) {
      // Gold -> Coral Rose -> Neon Magenta -> Amethyst Violet -> Electric Cyan / Lavender
      if (rNorm < 0.24) {
        tmpColor.copy(C_GAL_GOLD).lerp(C_GAL_CORAL, rNorm / 0.24);
      } else if (rNorm < 0.52) {
        tmpColor.copy(C_GAL_CORAL).lerp(C_GAL_MAGENTA, (rNorm - 0.24) / 0.28);
      } else if (rNorm < 0.78) {
        tmpColor.copy(C_GAL_MAGENTA).lerp(C_GAL_VIOLET, (rNorm - 0.52) / 0.26);
      } else {
        tmpColor.copy(C_GAL_VIOLET).lerp(C_GAL_CYAN, (rNorm - 0.78) / 0.22);
      }
    } else {
      // Warm Peach/Coral -> Orchid -> Sapphire Blue -> Aurora Teal -> Lavender
      if (rNorm < 0.22) {
        tmpColor.copy(C_GAL_GOLD).lerp(C_GAL_ORCHID, rNorm / 0.22);
      } else if (rNorm < 0.50) {
        tmpColor.copy(C_GAL_ORCHID).lerp(C_GAL_SAPPHIRE, (rNorm - 0.22) / 0.28);
      } else if (rNorm < 0.78) {
        tmpColor.copy(C_GAL_SAPPHIRE).lerp(C_GAL_TEAL, (rNorm - 0.50) / 0.28);
      } else {
        tmpColor.copy(C_GAL_TEAL).lerp(C_GAL_LAVENDER, (rNorm - 0.78) / 0.22);
      }
    }

    // Bright star-knot highlights scattered inside the arms
    const knotRoll = rand();
    if (knotRoll < 0.10) {
      tmpColor.lerp(C_GAL_WHITE, 0.72);
    } else if (knotRoll < 0.18) {
      tmpColor.lerp(C_GAL_CYAN, 0.55);
    } else if (knotRoll < 0.25) {
      tmpColor.lerp(C_GAL_MAGENTA, 0.5);
    }

    tmpEarly.copy(tmpColor).lerp(C_GAL_WHITE, 0.35);

    const quadScale = lerp(0.064, 0.088, rNorm) * (knotRoll < 0.10 ? 1.24 : 0.85 + 0.35 * rand());
    writeToSet(
      galaxy,
      galaxyMeta,
      gPtr++,
      entry,
      quadScale,
      tmpScatter,
      tmpStage1,
      tmpStage1Q,
      tmpFinal,
      tmpFinalQ,
      tmpNorm,
      tmpColor,
      tmpEarly,
      clamp(1.0 - rNorm * 0.6, 0.25, 1.0),
      clamp(0.18 + rNorm * 0.62 + rand() * 0.16, 0.1, 0.96),
      clamp(0.08 + rNorm * 0.74 + (arm / numArms) * 0.08, 0.05, 0.92),
      PART_ARM
    );
  }

  // 2c. Outer Stardust Halo & Background Constellation Stars (2,400 instances)
  for (let i = 0; i < HALO_INSTANCES; i++) {
    const entry = pickLanguage(MOON_INSTANCES + gPtr);
    const u = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const r = lerp(4.2, 13.8, Math.pow(rand(), 0.72));

    tmpFinal.set(
      Math.cos(phi) * s * r * 1.15,
      u * r * 0.52,
      Math.sin(phi) * s * r * 0.95
    );
    tmpStage1.copy(tmpFinal).multiplyScalar(0.35);
    tmpScatter.copy(tmpFinal).multiplyScalar(1.25);

    makeDiskQuat((rand() - 0.5) * 0.8, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.35, tmpFinalQ, tmpNorm);
    tmpStage1Q.copy(tmpFinalQ);

    const palettePick = rand();
    if (palettePick < 0.25) tmpColor.copy(C_GAL_CYAN);
    else if (palettePick < 0.50) tmpColor.copy(C_GAL_LAVENDER);
    else if (palettePick < 0.72) tmpColor.copy(C_GAL_MAGENTA);
    else if (palettePick < 0.88) tmpColor.copy(C_GAL_GOLD);
    else tmpColor.copy(C_GAL_WHITE);

    tmpColor.lerp(C_GAL_WHITE, 0.28);
    tmpEarly.copy(tmpColor);

    const quadScale = lerp(0.058, 0.095, rand());
    writeToSet(
      galaxy,
      galaxyMeta,
      gPtr++,
      entry,
      quadScale,
      tmpScatter,
      tmpStage1,
      tmpStage1Q,
      tmpFinal,
      tmpFinalQ,
      tmpNorm,
      tmpColor,
      tmpEarly,
      0.35 + 0.65 * rand(),
      clamp(0.45 + rand() * 0.5, 0.4, 0.98),
      clamp(0.3 + rand() * 0.6, 0.25, 0.95),
      PART_HALO
    );
  }

  return {
    moon,
    galaxy,
    moonMeta,
    galaxyMeta,
  };
}

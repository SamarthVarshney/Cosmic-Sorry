import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "./style.css";

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

import { LANGUAGES } from "./cosmic/data/languages";
import { createLanguageTextAtlas } from "./cosmic/graphics/textAtlas";
import {
  buildCosmicGeometryBuffers,
  PART_MOON,
  PART_ARM,
} from "./cosmic/graphics/cosmicGeometry";
import { createCosmicMaterial } from "./cosmic/graphics/cosmicShaders";
import { evaluateTimeline, sampleCameraCurve } from "./cosmic/graphics/timeline";
import { updateUI, buildLog } from "./ui.js";

// ---------------------------------------------------------------- timeline
// 0 -> 20s    crescent moon forms in front, multi-color galaxy unfurls & spins behind
// 20 -> 29.5  "read": camera zooms onto real phrases across moon and galaxy
// 29.5 -> 35  hero reveal: glowing crescent moon floating in front of spinning galaxy + quote
// then (live site) explore mode: orbit, pinch/scroll zoom, search any of 117 languages
const SPOT_LANGS = ["Tamil", "Hindi", "Korean", "Arabic", "French"];
const SPOT_START = 20.2;
const SPOT_DUR = 1.9;
const SPOT_END = SPOT_START + SPOT_LANGS.length * SPOT_DUR;
const COSMOS_END = 20.0;
const DURATION = 35.0;

const QS = new URLSearchParams(location.search);
const RENDER_MODE = QS.has("render");
const FULL = !RENDER_MODE && !QS.has("reel");
if (RENDER_MODE) document.body.classList.add("render");
if (FULL) document.body.classList.add("full");

const isCoarsePointer =
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(pointer: coarse)").matches;

if (!document.fullscreenEnabled) {
  document.body.classList.add("no-fs");
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

// ---------------------------------------------------------------- spotlight phrases
function phraseTexture(lang, glowHex) {
  const fs = 150;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  ctx.font = `500 ${fs}px ${lang.fontFamily}`;
  const textW = Math.ceil(ctx.measureText(lang.phrase).width);
  const padX = 260;
  const H = Math.round(fs * 3.0);
  c.width = textW + padX * 2;
  c.height = H;

  ctx.filter = "blur(42px)";
  ctx.fillStyle = "rgba(3, 5, 14, 0.96)";
  ctx.fillRect(padX * 0.45, H * 0.16, c.width - padX * 0.9, H * 0.68);
  ctx.filter = "none";

  ctx.font = `500 ${fs}px ${lang.fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = lang.rtl ? "rtl" : "ltr";
  ctx.shadowColor = glowHex;
  ctx.shadowBlur = 34;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(lang.phrase, c.width / 2, H * 0.53);
  ctx.shadowBlur = 0;
  ctx.fillText(lang.phrase, c.width / 2, H * 0.53);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return {
    tex,
    aspect: c.width / H,
    textFrac: textW / c.width,
    textH: (fs * 1.25) / H,
  };
}

function createSpotForInstance(chosen, onMoon, moonGroup, galaxySpinGroup) {
  const langIndex = chosen.languageIndex;
  const lang = LANGUAGES[langIndex];
  const parentGroup = onMoon ? moonGroup : galaxySpinGroup;
  const glowHex = onMoon ? "rgba(155, 196, 255, 1)" : "rgba(56, 189, 248, 1)";
  const tintHex = onMoon ? "#edf4ff" : "#e3f6ff";
  const { tex, aspect, textFrac, textH } = phraseTexture(lang, glowHex);

  let tw = onMoon ? 0.62 : 0.92;
  const th = (tw / textFrac / aspect) * textH;
  const maxH = onMoon ? 0.19 : 0.26;
  if (th > maxH) tw *= maxH / th;
  const w = tw / textFrac;
  const h = w / aspect;
  const frame = tw / 0.42;

  const localNormal = onMoon
    ? chosen.normal.clone().normalize()
    : new THREE.Vector3(0, 0.45, 0.88).normalize();

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      color: new THREE.Color(tintHex),
      opacity: 0,
    })
  );
  mesh.position.copy(chosen.localPos).addScaledVector(localNormal, 0.06);
  mesh.lookAt(mesh.position.clone().add(localNormal));
  mesh.renderOrder = 10;
  mesh.visible = false;
  parentGroup.add(mesh);

  return { lang, langIndex, mesh, localNormal, frame, parentGroup, onMoon };
}

function makeSpot(
  moonMeta,
  galaxyMeta,
  moonGroup,
  galaxySpinGroup,
  langIndex,
  preferMoon,
  wantAz
) {
  const pickFrom = (meta, onMoon) => {
    let best = null;
    let bestScore = -Infinity;
    for (const m of meta) {
      if (m.languageIndex !== langIndex) continue;
      if (!onMoon && m.partType !== PART_ARM) continue;
      const p = m.localPos;
      if (onMoon) {
        if (m.normal.z < 0.25) continue;
        const score = m.normal.z * 1.5 - Math.abs(p.y) * 0.2;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      } else {
        const rh = Math.hypot(p.x, p.z);
        if (rh < 1.8 || rh > 6.8) continue;
        let d = Math.abs(Math.atan2(p.z, p.x) - wantAz) % (Math.PI * 2);
        if (d > Math.PI) d = Math.PI * 2 - d;
        const score = 1.0 - d * 0.8 - Math.abs(rh - 3.8) * 0.15;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
    }
    return best;
  };

  let chosen = preferMoon ? pickFrom(moonMeta, true) : pickFrom(galaxyMeta, false);
  let onMoon = preferMoon;
  if (!chosen) {
    chosen = preferMoon ? pickFrom(galaxyMeta, false) : pickFrom(moonMeta, true);
    onMoon = !preferMoon;
  }
  if (!chosen) {
    chosen = moonMeta.find((m) => m.languageIndex === langIndex) || moonMeta[0];
    onMoon = true;
  }

  return createSpotForInstance(chosen, onMoon, moonGroup, galaxySpinGroup);
}

// ---------------------------------------------------------------- scene
async function init() {
  const vp = document.getElementById("viewport");
  const size = () => [Math.max(1, vp.clientWidth), Math.max(1, vp.clientHeight)];
  let [W, H] = size();
  const canvas = document.getElementById("gl");

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#030308");
  const camera = new THREE.PerspectiveCamera(42, W / H, 0.02, 250);

  const maxDpr = isCoarsePointer ? 1.5 : 2;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: RENDER_MODE,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(W, H, false);
  renderer.setClearColor(new THREE.Color("#030308"), 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(W, H), 0.28, 0.5, 0.68);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  // Foreground Crescent Moon Group (shining in front, cradling the golden core)
  const moonGroup = new THREE.Group();
  moonGroup.position.set(-0.22, 0.28, 2.35);
  moonGroup.rotation.z = -0.08;
  scene.add(moonGroup);

  // Background Galaxy Group (tilted behind the crescent moon + spinning disk inside)
  const galaxyTiltGroup = new THREE.Group();
  galaxyTiltGroup.position.set(0.42, -0.32, -4.6);
  galaxyTiltGroup.rotation.set(0.58, 0.0, -0.22);
  scene.add(galaxyTiltGroup);

  const galaxySpinGroup = new THREE.Group();
  galaxyTiltGroup.add(galaxySpinGroup);

  const atlas = await createLanguageTextAtlas(renderer);
  const data = buildCosmicGeometryBuffers(atlas.entries);

  const plane = new THREE.PlaneGeometry(1, 1);
  const mkGeom = (buf) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute("position", plane.getAttribute("position"));
    g.setAttribute("uv", plane.getAttribute("uv"));
    g.instanceCount = buf.count;
    const set = (n, a, k) => g.setAttribute(n, new THREE.InstancedBufferAttribute(a, k));
    set("aUvRect", buf.uvRect, 4);
    set("aScatterPosScale", buf.scatterPosScale, 4);
    set("aStage1PosAspect", buf.stage1PosAspect, 4);
    set("aStage1Rot", buf.stage1Rot, 4);
    set("aFinalPosLayer", buf.finalPosLayer, 4);
    set("aFinalRot", buf.finalRot, 4);
    set("aColorPart", buf.colorPart, 4);
    set("aEarlyColorSeed", buf.earlyColorSeed, 4);
    set("aTiming", buf.timing, 2);
    return g;
  };

  const material = createCosmicMaterial(atlas.texture);
  const galaxyMesh = new THREE.Mesh(mkGeom(data.galaxy), material);
  const moonMesh = new THREE.Mesh(mkGeom(data.moon), material);
  galaxyMesh.frustumCulled = false;
  moonMesh.frustumCulled = false;
  galaxyMesh.renderOrder = 0;
  moonMesh.renderOrder = 1;

  galaxySpinGroup.add(galaxyMesh);
  moonGroup.add(moonMesh);

  const spots = SPOT_LANGS.map((name, i) => {
    const langIndex = LANGUAGES.findIndex((l) => l.name === name);
    const preferMoon = i % 2 === 0; // alternate between glowing moon and colorful galaxy arms
    const s = makeSpot(
      data.moonMeta,
      data.galaxyMeta,
      moonGroup,
      galaxySpinGroup,
      langIndex,
      preferMoon,
      0.8 + i * 1.15
    );
    s.start = SPOT_START + i * SPOT_DUR;
    return s;
  });
  buildLog(spots.map((s) => s.lang), SPOT_START, SPOT_DUR, SPOT_END + 0.3);

  const desiredPos = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const wp = new THREE.Vector3();
  const wn = new THREE.Vector3();
  let lastT = null;

  // Responsive FOV compensation so portrait phones & narrow screens never crop the crescent or spiral arms
  const setFov = (baseFov) => {
    const aspect = W / Math.max(1, H);
    let targetFov = baseFov;
    if (aspect < 0.85) {
      const rad = THREE.MathUtils.degToRad(baseFov * 0.5);
      const scale = Math.max(0.55, aspect / 0.85);
      const adj = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(rad) / scale));
      targetFov = Math.min(68, adj);
    }
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
  };

  const fovAt = (t) =>
    36 + 10 * smooth(4.5, 9.0, t) - 6 * smooth(SPOT_END, SPOT_END + 2.5, t) + (FULL ? 3 : 0);

  // Continuous living motion for both the Crescent Moon and the Spiral Galaxy
  function updateCosmicMotion(t) {
    // Moon gently levitates, sways, and tilts like a living celestial jewel
    moonGroup.position.y = 0.28 + Math.sin(t * 0.72) * 0.075;
    moonGroup.position.x = -0.22 + Math.sin(t * 0.42) * 0.05;
    moonGroup.rotation.y = Math.sin(t * 0.48) * 0.14;
    moonGroup.rotation.z = -0.08 + Math.cos(t * 0.38) * 0.035;

    // Galaxy spins continuously behind the moon
    galaxySpinGroup.rotation.y = t * 0.13;
    galaxyTiltGroup.rotation.x = 0.58 + Math.sin(t * 0.22) * 0.03;

    moonGroup.updateMatrixWorld(true);
    galaxyTiltGroup.updateMatrixWorld(true);
  }

  function setUniforms(t, snap) {
    const u = material.uniforms;
    u.uTime.value = t;
    u.uMoonGather.value = snap.moonGather;
    u.uGalaxyGather.value = snap.galaxyGather;
    u.uGalaxyUnfold.value = snap.galaxyUnfold;
    u.uMacroDim.value = snap.macroDim;
  }

  function renderAt(t) {
    const snap = evaluateTimeline(Math.min(t, COSMOS_END));
    setUniforms(t, snap);
    updateCosmicMotion(t);

    let follow = 5.5;
    let spotInfo = null;
    if (t < COSMOS_END) {
      sampleCameraCurve(t, desiredPos, desiredTarget);
    } else if (t < SPOT_END) {
      const i = Math.min(spots.length - 1, Math.floor((t - SPOT_START) / SPOT_DUR));
      const s = spots[Math.max(0, i)];
      const local = clamp01((t - s.start) / SPOT_DUR);
      s.mesh.getWorldPosition(wp);
      wn.copy(s.localNormal).transformDirection(s.parentGroup.matrixWorld).normalize();
      const dist = s.frame * (1.14 - 0.18 * smooth(0, 1, local));
      desiredPos.copy(wp).addScaledVector(wn, dist).add(new THREE.Vector3(0, 0.04, 0));
      desiredTarget.copy(wp);
      follow = 3.8;
    } else {
      sampleCameraCurve(24, desiredPos, desiredTarget);
      follow = 1.8;
    }

    for (const s of spots) {
      const a =
        smooth(s.start - 0.15, s.start + 0.45, t) *
        (1 - smooth(s.start + SPOT_DUR - 0.35, s.start + SPOT_DUR + 0.05, t));
      s.mesh.visible = a > 0.001;
      s.mesh.material.opacity = a;
      s.mesh.scale.setScalar(0.85 + 0.15 * a);
      if (a > 0.001 && (!spotInfo || a > spotInfo.alpha)) {
        spotInfo = { ...s.lang, alpha: a };
      }
    }

    const dt = lastT === null ? -1 : t - lastT;
    if (dt <= 0 || dt > 0.25) {
      camera.position.copy(desiredPos);
      lookAt.copy(desiredTarget);
    } else {
      const k = 1.0 - Math.exp(-dt * follow);
      camera.position.lerp(desiredPos, k);
      lookAt.lerp(desiredTarget, k);
    }
    lastT = t;
    setFov(fovAt(t));
    camera.lookAt(lookAt);

    composer.render();
    updateUI(t, snap, DURATION, {
      spot: spotInfo,
      quote: smooth(SPOT_END + 1.0, SPOT_END + 2.4, t),
    });
  }

  window.renderAt = renderAt;
  window.DURATION = DURATION;

  if (RENDER_MODE) {
    renderAt(0);
    window.__ready = true;
    return;
  }

  // ================================================================ live responsive web app
  const fit = () => {
    if (FULL) {
      [W, H] = size();
      camera.aspect = W / H;
      setFov(fovAt(mode === "explore" ? DURATION : (performance.now() - start) / 1000));
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      renderer.setSize(W, H, false);
      composer.setSize(W, H);
      bloomPass.setSize(W, H);
    } else {
      const s = Math.min(window.innerWidth / 720, window.innerHeight / 1280);
      document.getElementById("stage").style.transform = `scale(${s})`;
    }
  };

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 0.04;
  controls.maxDistance = 60;
  controls.zoomSpeed = 1.6;
  controls.zoomToCursor = true;
  controls.rotateSpeed = 0.92;
  controls.panSpeed = 0.95;
  controls.screenSpacePanning = true;
  controls.enabled = false;

  let mode = "intro"; // intro | explore
  let start = performance.now();
  let quoteFade = 1;
  const settledSnap = evaluateTimeline(COSMOS_END);
  let focus = null;
  let flying = false;
  let hasPrevFocusPos = false;
  const prevFocusPos = new THREE.Vector3();
  const focusDelta = new THREE.Vector3();
  const flyPos = new THREE.Vector3();
  const flyTarget = new THREE.Vector3();
  const searchCache = new Map();

  const ui = {
    skip: document.getElementById("skip"),
    replay: document.getElementById("replay"),
    fs: document.getElementById("fs"),
    overview: document.getElementById("overview"),
    explore: document.getElementById("explore"),
    searchBox: document.getElementById("searchBox"),
    clearSearch: document.getElementById("clearSearch"),
    q: document.getElementById("q"),
    results: document.getElementById("results"),
    hint: document.getElementById("hint"),
  };

  const syncClearState = () => {
    if (!ui.searchBox) return;
    ui.searchBox.classList.toggle("has-clear", ui.q.value.trim().length > 0 || focus !== null);
  };

  if (isCoarsePointer && ui.hint) {
    ui.hint.textContent = "tap any phrase · drag to orbit · pinch to zoom";
  }

  fit();
  window.addEventListener("resize", fit);

  function enterExplore(skipFly = false) {
    if (mode === "explore") return;
    mode = "explore";
    const p0 = camera.position.clone();
    const l0 = lookAt.clone();
    renderAt(DURATION);
    for (const s of spots) s.mesh.visible = false;
    camera.position.copy(p0);
    controls.target.copy(l0);
    camera.lookAt(l0);
    if (!skipFly) {
      sampleCameraCurve(24, desiredPos, desiredTarget);
      flyTo(desiredPos, desiredTarget);
    }
    document.body.classList.add("exploring");
    if (!isCoarsePointer && !skipFly) {
      ui.q.focus({ preventScroll: true });
    }
  }

  function replay() {
    if (focus) {
      focus.mesh.visible = false;
      focus = null;
    }
    hasPrevFocusPos = false;
    ui.q.value = "";
    ui.results.innerHTML = "";
    syncClearState();
    mode = "intro";
    flying = false;
    controls.enabled = false;
    document.body.classList.remove("exploring");
    start = performance.now();
    lastT = null;
    quoteFade = 1;
  }

  function flyTo(pos, target) {
    flyPos.copy(pos);
    flyTarget.copy(target);
    flying = true;
    controls.enabled = false;
  }

  function overview() {
    if (focus) {
      focus.mesh.visible = false;
      focus = null;
    }
    hasPrevFocusPos = false;
    ui.q.value = "";
    ui.results.innerHTML = "";
    syncClearState();
    sampleCameraCurve(24, desiredPos, desiredTarget);
    flyTo(desiredPos, desiredTarget);
  }

  function activateSpot(s) {
    focus = s;
    hasPrevFocusPos = false;
    s.mesh.visible = true;
    s.mesh.material.opacity = 0;
    s.mesh.getWorldPosition(wp);
    wn.copy(s.localNormal).transformDirection(s.parentGroup.matrixWorld).normalize();
    flyTo(
      wp.clone().addScaledVector(wn, s.frame * 1.08).add(new THREE.Vector3(0, 0.04, 0)),
      wp.clone()
    );
    ui.results.innerHTML = "";
    ui.q.value = s.lang.name;
    ui.q.blur();
    syncClearState();
  }

  function focusLanguage(langIndex) {
    if (mode !== "explore") enterExplore(true);
    if (focus) focus.mesh.visible = false;

    const local = galaxySpinGroup.worldToLocal(camera.position.clone());
    const wantAz = Math.atan2(local.z, local.x);
    const preferMoon = langIndex % 2 === 0;
    const key = `${langIndex}:${preferMoon ? "m" : "g"}:${Math.round(wantAz * 2)}`;
    let s = searchCache.get(key);
    if (!s) {
      s = makeSpot(
        data.moonMeta,
        data.galaxyMeta,
        moonGroup,
        galaxySpinGroup,
        langIndex,
        preferMoon,
        wantAz
      );
      searchCache.set(key, s);
    }

    activateSpot(s);
  }

  function focusInstance(chosen, onMoon) {
    if (mode !== "explore") enterExplore(true);
    if (focus) focus.mesh.visible = false;

    const key = `pick:${onMoon ? "m" : "g"}:${chosen.languageIndex}:${Math.round(chosen.localPos.x * 10)}:${Math.round(chosen.localPos.y * 10)}:${Math.round(chosen.localPos.z * 10)}`;
    let s = searchCache.get(key);
    if (!s) {
      s = createSpotForInstance(chosen, onMoon, moonGroup, galaxySpinGroup);
      searchCache.set(key, s);
    }

    activateSpot(s);
  }

  // ---- 3D ray picking across all 23,400 phrases on Moon & Galaxy
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const invMat = new THREE.Matrix4();
  const localOrigin = new THREE.Vector3();
  const localDir = new THREE.Vector3();

  function pickCosmicWord(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    let bestHit = null;
    let bestScore = Infinity;

    const scanGroup = (metaList, group, onMoon) => {
      invMat.copy(group.matrixWorld).invert();
      localOrigin.copy(raycaster.ray.origin).applyMatrix4(invMat);
      localDir.copy(raycaster.ray.direction).transformDirection(invMat).normalize();

      for (let i = 0; i < metaList.length; i++) {
        const m = metaList[i];
        if (onMoon) {
          // Skip phrases on the far side facing away from the ray
          const nd =
            m.normal.x * localDir.x + m.normal.y * localDir.y + m.normal.z * localDir.z;
          if (nd > 0.22) continue;
        }
        const dx = m.localPos.x - localOrigin.x;
        const dy = m.localPos.y - localOrigin.y;
        const dz = m.localPos.z - localOrigin.z;
        const tRay = dx * localDir.x + dy * localDir.y + dz * localDir.z;
        if (tRay <= 0.05) continue;

        const distSq = dx * dx + dy * dy + dz * dz - tRay * tRay;
        const hitR = Math.max(
          0.048,
          m.quadScale * Math.min(3.4, m.aspect) * 0.56 + tRay * (isCoarsePointer ? 0.018 : 0.011)
        );
        if (distSq > hitR * hitR) continue;

        const score = tRay + Math.sqrt(Math.max(0, distSq)) * 2.6;
        if (score < bestScore) {
          bestScore = score;
          bestHit = { meta: m, onMoon };
        }
      }
    };

    scanGroup(data.moonMeta, moonGroup, true);
    scanGroup(data.galaxyMeta, galaxySpinGroup, false);
    return bestHit;
  }

  let downX = 0;
  let downY = 0;
  let downTime = 0;
  let lastHoverCheck = 0;

  canvas.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    downX = e.clientX;
    downY = e.clientY;
    downTime = performance.now();
  });

  canvas.addEventListener("pointerup", (e) => {
    if (!e.isPrimary) return;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved < 6 && performance.now() - downTime < 400) {
      const hit = pickCosmicWord(e.clientX, e.clientY);
      if (hit) {
        focusInstance(hit.meta, hit.onMoon);
      }
    }
  });

  if (!isCoarsePointer) {
    canvas.addEventListener("pointermove", (e) => {
      if (mode !== "explore" || flying) {
        canvas.style.cursor = "";
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 75) return;
      lastHoverCheck = now;
      const hit = pickCosmicWord(e.clientX, e.clientY);
      canvas.style.cursor = hit ? "pointer" : "grab";
    });
  }

  // Allow zooming right past the moon all the way into the galaxy core and outer arms
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (mode !== "explore" || flying || focus || !controls.enabled) return;
      if (e.deltaY >= 0) return;
      const distToTarget = camera.position.distanceTo(controls.target);
      if (distToTarget < 1.8) {
        const rect = canvas.getBoundingClientRect();
        ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
        const step = Math.min(1.35, 0.42 + (1.8 - distToTarget) * 0.45);
        controls.target.addScaledVector(raycaster.ray.direction, step);
        controls.target.clampLength(0, 22);
      }
    },
    { passive: true }
  );

  // ---- search
  let active = 0;
  function renderResults() {
    syncClearState();
    const q = fold(ui.q.value.trim());
    if (!q) {
      ui.results.innerHTML = "";
      return;
    }
    const hits = LANGUAGES.map((l, i) => ({ l, i }))
      .filter(({ l }) => fold(l.name).includes(q) || fold(l.phrase).includes(q))
      .sort((a, b) => fold(a.l.name).indexOf(q) - fold(b.l.name).indexOf(q))
      .slice(0, 7);
    active = Math.min(active, Math.max(0, hits.length - 1));
    ui.results.innerHTML = hits.length
      ? hits
          .map(
            ({ l, i }, k) =>
              `<button type="button" data-i="${i}" class="${k === active ? "act" : ""}"><span>${l.name}</span><em style="font-family:${l.fontFamily.replace(/"/g, "'")}" dir="${l.rtl ? "rtl" : "ltr"}">${l.phrase}</em></button>`
          )
          .join("")
      : `<div class="none">no language found</div>`;
  }

  const handleSearchInput = () => {
    active = 0;
    if (!ui.q.value.trim() && focus) {
      overview();
      return;
    }
    renderResults();
  };

  ui.q.addEventListener("input", handleSearchInput);
  ui.q.addEventListener("search", handleSearchInput);
  ui.clearSearch.addEventListener("click", () => {
    ui.q.blur();
    overview();
  });
  ui.q.addEventListener("focus", renderResults);
  ui.q.addEventListener("keydown", (e) => {
    const btns = [...ui.results.querySelectorAll("button")];
    if (e.key === "ArrowDown") {
      active = Math.min(btns.length - 1, active + 1);
      renderResults();
      e.preventDefault();
    } else if (e.key === "ArrowUp") {
      active = Math.max(0, active - 1);
      renderResults();
      e.preventDefault();
    } else if (e.key === "Enter" && btns[active]) {
      focusLanguage(+btns[active].dataset.i);
    } else if (e.key === "Escape") {
      ui.q.value = "";
      ui.results.innerHTML = "";
      ui.q.blur();
      overview();
    }
    e.stopPropagation();
  });

  ui.results.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) {
      e.preventDefault();
      focusLanguage(+b.dataset.i);
    }
  });

  ui.skip.addEventListener("click", () => enterExplore(false));
  ui.replay.addEventListener("click", replay);
  ui.overview.addEventListener("click", overview);
  ui.fs.addEventListener("click", () => {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.target === ui.q) return;
    if (e.code === "Space") {
      e.preventDefault();
      replay();
    } else if (e.key === "f" || e.key === "F") {
      ui.fs.click();
    } else if (e.key === "Escape") {
      overview();
    } else if (e.key === "/" || (mode === "explore" && e.key.length === 1 && /\p{L}/u.test(e.key))) {
      if (mode !== "explore") enterExplore();
      ui.q.focus();
      if (e.key === "/") e.preventDefault();
    }
  });

  // ---- frame loop
  let prev = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;

    if (mode === "intro") {
      const t = (now - start) / 1000;
      if (t >= DURATION) enterExplore();
      else renderAt(t);
    }

    if (mode === "explore") {
      const t = DURATION + (now - start) / 1000;
      setUniforms(t, settledSnap);
      updateCosmicMotion(t);

      // Keep spotlight target locked onto moving moon/galaxy words while flying or orbiting
      if (focus) {
        focus.mesh.getWorldPosition(wp);
        wn.copy(focus.localNormal).transformDirection(focus.parentGroup.matrixWorld).normalize();
        if (flying) {
          flyTarget.copy(wp);
          flyPos.copy(wp).addScaledVector(wn, focus.frame * 1.08).add(new THREE.Vector3(0, 0.04, 0));
        } else if (hasPrevFocusPos) {
          focusDelta.copy(wp).sub(prevFocusPos);
          camera.position.add(focusDelta);
          controls.target.add(focusDelta);
        }
        prevFocusPos.copy(wp);
        hasPrevFocusPos = true;
      }

      if (flying) {
        const k = 1 - Math.exp(-dt * 3.4);
        camera.position.lerp(flyPos, k);
        controls.target.lerp(flyTarget, k);
        camera.lookAt(controls.target);
        if (
          camera.position.distanceTo(flyPos) < 0.03 &&
          controls.target.distanceTo(flyTarget) < 0.03
        ) {
          flying = false;
          controls.enabled = true;
        }
      } else {
        if (!focus && camera.position.distanceTo(controls.target) < 0.35) {
          camera.getWorldDirection(wn);
          controls.target.addScaledVector(wn, 0.55);
          controls.target.clampLength(0, 22);
        }
        controls.update();
      }

      if (focus) {
        focus.mesh.material.opacity = Math.min(1, focus.mesh.material.opacity + dt * 2.5);
      }

      quoteFade = Math.max(0, quoteFade - dt * 0.8);
      setFov(fovAt(DURATION));
      composer.render();
      updateUI(DURATION, settledSnap, DURATION, {
        spot: focus ? { ...focus.lang, alpha: focus.mesh.material.opacity } : null,
        quote: focus ? 0 : quoteFade,
      });
    }

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

init();

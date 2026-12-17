import * as THREE from 'three';

export const COSMIC_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aUvRect;
  attribute vec4 aScatterPosScale;
  attribute vec4 aStage1PosAspect;
  attribute vec4 aStage1Rot;
  attribute vec4 aFinalPosLayer;
  attribute vec4 aFinalRot;
  attribute vec4 aColorPart;
  attribute vec4 aEarlyColorSeed;
  attribute vec2 aTiming;

  uniform float uTime;
  uniform float uMoonGather;
  uniform float uGalaxyGather;
  uniform float uGalaxyUnfold;

  varying vec2 vUv;
  varying vec2 vUvFlip;
  varying vec3 vColor;
  varying vec3 vEarlyColor;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vAlpha;
  varying float vLayerNorm;
  varying float vPartType;
  varying float vGatherFactor;
  varying float vTwinkle;

  float quintic(float t) {
    t = clamp(t, 0.0, 1.0);
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  }

  vec3 rotateByQuat(vec3 v, vec4 q) {
    vec3 t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
  }

  vec4 slerpQuat(vec4 q1, vec4 q2, float t) {
    float dotVal = dot(q1, q2);
    vec4 q2Adj = dotVal < 0.0 ? -q2 : q2;
    dotVal = abs(dotVal);
    if (dotVal > 0.9995) {
      return normalize(mix(q1, q2Adj, t));
    }
    float theta0 = acos(clamp(dotVal, -1.0, 1.0));
    float theta = theta0 * t;
    float sinTheta = sin(theta);
    float sinTheta0 = sin(theta0);
    float s0 = cos(theta) - dotVal * sinTheta / sinTheta0;
    float s1 = sinTheta / sinTheta0;
    return normalize(s0 * q1 + s1 * q2Adj);
  }

  void main() {
    vec3 aScatterPos = aScatterPosScale.xyz;
    float aQuadScale = aScatterPosScale.w;
    vec3 aStage1Pos = aStage1PosAspect.xyz;
    float aAspect = aStage1PosAspect.w;
    vec3 aFinalPos = aFinalPosLayer.xyz;
    float aLayerNorm = aFinalPosLayer.w;
    vec3 aColor = aColorPart.rgb;
    float aPartType = aColorPart.w;
    vec3 aEarlyColor = aEarlyColorSeed.rgb;
    float aSeed = aEarlyColorSeed.w;
    float aGatherDelay = aTiming.x;
    float aUnfoldDelay = aTiming.y;

    float vCoord = mix(aUvRect.y, aUvRect.w, uv.y);
    vUv = vec2(mix(aUvRect.x, aUvRect.z, uv.x), vCoord);
    vUvFlip = vec2(mix(aUvRect.z, aUvRect.x, uv.x), vCoord);

    vColor = aColor;
    vEarlyColor = aEarlyColor;
    vLayerNorm = aLayerNorm;
    vPartType = aPartType;

    bool isMoon = aPartType < 0.5;
    bool isCore = abs(aPartType - 1.0) < 0.2;
    bool isArm = abs(aPartType - 2.0) < 0.2;

    float gatherT = 1.0;
    float unfoldT = 1.0;

    if (isMoon) {
      gatherT = quintic((uMoonGather - aGatherDelay * 0.62) / 0.38);
      unfoldT = quintic((uMoonGather - aUnfoldDelay * 0.45) / 0.55);
    } else if (isCore) {
      gatherT = quintic((uGalaxyGather - aGatherDelay * 0.55) / 0.45);
      unfoldT = quintic((uGalaxyUnfold - aUnfoldDelay * 0.35) / 0.45);
    } else if (isArm) {
      gatherT = quintic((uGalaxyGather - aGatherDelay * 0.65) / 0.35);
      unfoldT = quintic((uGalaxyUnfold - aUnfoldDelay * 0.62) / 0.38);
    } else {
      gatherT = quintic((uGalaxyGather - aGatherDelay * 0.5) / 0.5);
      unfoldT = quintic((uGalaxyUnfold - aUnfoldDelay * 0.55) / 0.45);
    }

    vGatherFactor = gatherT;

    vec3 targetPos = mix(aStage1Pos, aFinalPos, unfoldT);
    vec4 targetQuat = slerpQuat(aStage1Rot, aFinalRot, unfoldT);

    // Graceful swirling cosmic gather
    float swirlAngle = (1.0 - gatherT) * (1.25 + aSeed * 1.75);
    float cS = cos(swirlAngle);
    float sS = sin(swirlAngle);
    vec3 swirledScatter = vec3(
      aScatterPos.x * cS - aScatterPos.z * sS,
      aScatterPos.y + sin((1.0 - gatherT) * 3.14159) * (aSeed - 0.5) * 0.65,
      aScatterPos.x * sS + aScatterPos.z * cS
    );

    vec3 pos = mix(swirledScatter, targetPos, gatherT);
    vec4 scatterQuat = vec4(0.0, 0.0, sin((aSeed - 0.5) * 0.25), cos((aSeed - 0.5) * 0.25));
    vec4 quat = slerpQuat(scatterQuat, targetQuat, smoothstep(0.15, 0.94, gatherT));

    float liveAmp = smoothstep(0.35, 1.0, gatherT);

    if (isMoon) {
      // Luminous breathing pulse + subtle cusp-to-cusp shimmer wave
      float breath = sin(uTime * 1.35 + pos.y * 1.4 + aSeed * 4.0) * 0.011;
      vec3 outDir = normalize(vec3(pos.x, pos.y * 0.35, pos.z) + vec3(0.0001));
      pos += outDir * breath * liveAmp;
      pos.y += cos(uTime * 0.95 + aSeed * 6.283) * 0.007 * liveAmp;
      vTwinkle = 0.88 + 0.16 * sin(uTime * 2.1 + pos.y * 2.2 + aSeed * 6.283);
    } else {
      // Gentle bounded orbital shimmer + vertical cosmic wave across spiral arms
      float r = length(pos.xz);
      float oscAngle = sin(uTime * 0.32 + aSeed * 6.283) * 0.045 / (0.6 + r * 0.25);
      float co = cos(oscAngle);
      float so = sin(oscAngle);
      pos.xz = vec2(pos.x * co - pos.z * so, pos.x * so + pos.z * co);
      pos.y += sin(uTime * 0.85 + r * 0.9 + aSeed * 6.283) * 0.045 * liveAmp;
      vTwinkle = 0.78 + 0.28 * sin(uTime * (1.8 + aSeed * 2.2) + aSeed * 19.0);
    }

    float scatterBoost = isMoon ? mix(1.38, 1.0, gatherT) : mix(1.25, 1.0, unfoldT);
    float qH = aQuadScale * scatterBoost;
    float qW = qH * aAspect;

    vec3 localQuad = vec3(position.x * qW, position.y * qH, 0.0);
    vec3 rotatedQuad = rotateByQuat(localQuad, quat);
    vec3 finalLocalPos = pos + rotatedQuad;

    vec3 localNormal = rotateByQuat(vec3(0.0, 0.0, 1.0), quat);

    vec4 worldPos = modelMatrix * vec4(finalLocalPos, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * localNormal);

    vAlpha = isMoon
      ? smoothstep(0.0, 0.2, gatherT) * mix(0.7, 1.0, gatherT)
      : smoothstep(0.02, 0.3, gatherT) * mix(0.55, 1.0, unfoldT);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const COSMIC_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uMoonGather;
  uniform float uGalaxyUnfold;
  uniform float uMacroDim;
  uniform float uTime;

  varying vec2 vUv;
  varying vec2 vUvFlip;
  varying vec3 vColor;
  varying vec3 vEarlyColor;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vAlpha;
  varying float vLayerNorm;
  varying float vPartType;
  varying float vGatherFactor;
  varying float vTwinkle;

  void main() {
    vec2 sampleUv = gl_FrontFacing ? vUv : vUvFlip;
    float mask = texture2D(uAtlas, sampleUv).a;
    if (mask < 0.22 || vAlpha < 0.02) discard;

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndotv = abs(dot(normalize(vWorldNormal), viewDir));
    float fresnel = pow(1.0 - ndotv, 1.75);

    bool isMoon = vPartType < 0.5;
    bool isCore = abs(vPartType - 1.0) < 0.2;

    vec3 baseCol = mix(vEarlyColor, vColor, smoothstep(0.1, 0.8, vGatherFactor));

    if (isMoon) {
      // Actual shining, glowing lunar radiance while keeping individual woven words legible
      float limbShine = mix(0.88, 1.32, smoothstep(0.0, 0.95, vLayerNorm));
      float pulse = 0.96 + 0.07 * sin(uTime * 1.4 + vLayerNorm * 3.14);
      baseCol = baseCol * limbShine * pulse * vTwinkle;
      baseCol += vec3(0.28, 0.38, 0.56) * fresnel * (0.45 + 0.55 * vLayerNorm);
      // Soft bloom-triggering highlight along outer sunlit crescent edge
      baseCol += vec3(0.18, 0.22, 0.28) * smoothstep(0.70, 1.0, vLayerNorm);
    } else if (isCore) {
      baseCol = baseCol * 1.32 * vTwinkle + vec3(0.22, 0.16, 0.08) * fresnel;
    } else {
      baseCol = baseCol * 1.18 * vTwinkle + baseCol * 0.25 * fresnel;
    }

    float camDist = length(cameraPosition - vWorldPos);
    float macroNearBoost = 1.0 + 0.2 * (1.0 - smoothstep(0.65, 2.4, camDist));
    float depthFalloff = mix(1.0, smoothstep(10.5, 1.6, camDist) * 0.62 + 0.38, uMacroDim);

    float gatherGlow = (1.0 - vGatherFactor) * 0.22;
    vec3 finalCol = baseCol * macroNearBoost * depthFalloff + baseCol * gatherGlow;

    float strokeAlpha = smoothstep(0.22, 0.72, mask);
    float outAlpha = strokeAlpha * vAlpha * (isMoon ? 0.97 : 0.90);
    if (outAlpha < 0.02) discard;

    gl_FragColor = vec4(finalCol, outAlpha);
  }
`;

export function createCosmicMaterial(atlasTexture: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlasTexture },
      uTime: { value: 0 },
      uMoonGather: { value: 0 },
      uGalaxyGather: { value: 0 },
      uGalaxyUnfold: { value: 0 },
      uMacroDim: { value: 0 },
    },
    vertexShader: COSMIC_VERTEX_SHADER,
    fragmentShader: COSMIC_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}

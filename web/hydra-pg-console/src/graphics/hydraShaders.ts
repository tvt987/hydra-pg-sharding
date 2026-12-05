import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 1. MvccBloatStrataGLSL
// Translucent borosilicate PostgreSQL shard-silo fluid shader rendering:
//   - Crisp 8 KiB heap-page strata lines & cobalt live-heap tuples
//   - Rising amber-to-crimson MVCC dead-tuple bloat band (uBloatRatio)
//   - Animated emerald Autovacuum Freeze wash meniscus (uVacuumWave)
//   - Failover fault crimson strobe (uFailed) + Schlick glass Fresnel rim
// ---------------------------------------------------------------------------

export const MVCC_BLOAT_STRATA_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const MVCC_BLOAT_STRATA_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBloatRatio;
  uniform float uLoadLevel;
  uniform float uVacuumWave;
  uniform float uFailed;
  uniform float uNightFactor;
  uniform vec3 uLiveColor;
  uniform vec3 uBloatColor;
  uniform vec3 uDangerColor;
  uniform vec3 uVacuumColor;
  uniform vec3 uGlassTint;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float NdotV = max(dot(N, V), 0.001);
    float fresnel = 0.08 + 0.92 * pow(1.0 - NdotV, 3.2);

    float h = clamp(vUv.y, 0.0, 1.0);
    float fillCap = clamp(0.18 + uLoadLevel * 0.78, 0.22, 0.96);
    float bloatBand = clamp(uBloatRatio * 1.45, 0.04, 0.78);
    float liveTop = max(0.08, fillCap * (1.0 - bloatBand));

    // Subtle procedural 8 KiB PostgreSQL heap page strata
    float waveOffset = 0.009 * sin(vUv.x * 18.84955 + uTime * 2.1 + h * 9.0);
    float pageTicks = 0.88 + 0.12 * smoothstep(0.35, 0.92, sin((h + waveOffset * 0.35) * 96.0));
    float microTuples = 0.92 + 0.08 * sin(vUv.x * 50.265 + floor(h * 24.0) * 1.7 + uTime * 0.7);

    // Fluid masks
    float inFluid = 1.0 - smoothstep(fillCap - 0.025, fillCap + 0.015, h + waveOffset);
    float inBloat = smoothstep(liveTop - 0.03, liveTop + 0.03, h + waveOffset) * inFluid;

    vec3 bloatCol = mix(uBloatColor, uDangerColor, smoothstep(0.16, 0.42, uBloatRatio));
    vec3 fluidCol = mix(uLiveColor, bloatCol, inBloat) * pageTicks * microTuples;

    // Bright fluid meniscus ring at live/bloat boundary and top surface
    float bloatBoundary = exp(-pow((h + waveOffset - liveTop) * 28.0, 2.0));
    float topMeniscus = exp(-pow((h + waveOffset - fillCap) * 32.0, 2.0));
    fluidCol += mix(uBloatColor, vec3(1.0, 0.94, 0.84), 0.45) * bloatBoundary * 0.42 * inFluid;
    fluidCol += vec3(0.75, 0.92, 1.0) * topMeniscus * 0.38;

    // Emerald Autovacuum Freeze wash wave sweeping cleanly upward through dead-tuple band
    if (uVacuumWave > 0.001) {
      float washY = fract(uTime * 0.48);
      float washBand = exp(-pow((h - washY) * 11.0, 2.0)) * uVacuumWave;
      fluidCol = mix(fluidCol, uVacuumColor * 1.35, clamp(washBand * 0.85, 0.0, 0.92));
    }

    // Failover fault strobe on tripped primary shard
    if (uFailed > 0.01) {
      float strobe = 0.55 + 0.45 * sin(uTime * 7.5);
      fluidCol = mix(fluidCol, uDangerColor * (1.1 + strobe * 0.55), uFailed * 0.78);
    }

    // Above fluid: clear architectural borosilicate cylinder with Fresnel rim specular
    vec3 specRim = mix(vec3(0.95, 0.97, 1.0), vec3(0.55, 0.84, 1.0), uNightFactor);
    vec3 emptyCol = uGlassTint * (0.65 + 0.35 * (1.0 - uNightFactor)) + specRim * fresnel * 0.72;
    vec3 composed = mix(emptyCol, fluidCol + specRim * fresnel * 0.32, inFluid);

    // Subtle emissive lift in Night Audit lighting so silos glow crisply
    composed *= mix(1.0, 1.24, uNightFactor * inFluid);

    float alpha = mix(0.24 + fresnel * 0.46, 0.78 + fresnel * 0.18, inFluid);
    gl_FragColor = vec4(composed, clamp(alpha, 0.22, 0.95));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface MvccBloatStrataOptions {
  readonly bloatRatio?: number;
  readonly loadLevel?: number;
  readonly liveColorHex?: string;
  readonly bloatColorHex?: string;
  readonly dangerColorHex?: string;
  readonly vacuumColorHex?: string;
  readonly glassTintHex?: string;
}

export function createMvccBloatStrataMaterial(
  options: MvccBloatStrataOptions = {},
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: MVCC_BLOAT_STRATA_VERTEX_SHADER,
    fragmentShader: MVCC_BLOAT_STRATA_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uBloatRatio: { value: options.bloatRatio ?? 0.14 },
      uLoadLevel: { value: options.loadLevel ?? 0.55 },
      uVacuumWave: { value: 0.0 },
      uFailed: { value: 0.0 },
      uNightFactor: { value: 0.0 },
      uLiveColor: { value: new THREE.Color(options.liveColorHex ?? '#1d5fd8') },
      uBloatColor: { value: new THREE.Color(options.bloatColorHex ?? '#d97706') },
      uDangerColor: { value: new THREE.Color(options.dangerColorHex ?? '#dc2626') },
      uVacuumColor: { value: new THREE.Color(options.vacuumColorHex ?? '#10b981') },
      uGlassTint: { value: new THREE.Color(options.glassTintHex ?? '#dbe7f3') },
    },
  });
  mat.userData.tvtCustomShader = 'MvccBloatStrataGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 2. PacketStreamBusGLSL
// High-speed directional optical pgoutput WAL & 2PC pulse conduits.
// uMode: 0 = cyan WAL stream, 1 = crimson hot-spike, 2 = emerald rebalance, 3 = gold 2PC
// ---------------------------------------------------------------------------

export const PACKET_STREAM_BUS_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PACKET_STREAM_BUS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uDirection;
  uniform float uMode;
  uniform float uIntensity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.2);

    float flow = vUv.x * 7.0 - uTime * uSpeed * uDirection;
    float pulseA = pow(0.5 + 0.5 * sin(flow * 6.28318), 5.0);
    float pulseB = pow(0.5 + 0.5 * sin((flow * 2.3 + 0.42) * 6.28318), 8.0);
    float carrier = 0.32 + 0.68 * max(pulseA, pulseB * 0.85);

    vec3 cyanWal = vec3(0.06, 0.68, 0.92);
    vec3 crimsonFlood = vec3(0.92, 0.22, 0.20);
    vec3 emeraldSplit = vec3(0.06, 0.78, 0.54);
    vec3 gold2pc = vec3(0.92, 0.68, 0.22);

    vec3 baseCol = cyanWal;
    if (uMode > 2.5) {
      baseCol = gold2pc;
    } else if (uMode > 1.5) {
      baseCol = emeraldSplit;
    } else if (uMode > 0.5) {
      baseCol = crimsonFlood;
    }

    vec3 core = baseCol * (0.45 + carrier * 1.25) + vec3(0.95, 0.98, 1.0) * pulseB * 0.55;
    vec3 finalCol = (core + baseCol * rim * 0.45) * uIntensity;
    float alpha = clamp(0.45 + carrier * 0.48 + rim * 0.12, 0.35, 0.96);

    gl_FragColor = vec4(finalCol, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface PacketStreamBusOptions {
  readonly speed?: number;
  readonly direction?: number;
  readonly mode?: number;
  readonly intensity?: number;
}

export function createPacketStreamBusMaterial(
  options: PacketStreamBusOptions = {},
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: PACKET_STREAM_BUS_VERTEX_SHADER,
    fragmentShader: PACKET_STREAM_BUS_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: options.speed ?? 1.45 },
      uDirection: { value: options.direction ?? 1.0 },
      uMode: { value: options.mode ?? 0.0 },
      uIntensity: { value: options.intensity ?? 1.1 },
    },
  });
  mat.userData.tvtCustomShader = 'PacketStreamBusGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 3. AstrolabeHorizonDomeGLSL
// Smooth architectural gallery cyclorama & subtle aerial-perspective horizon
// supporting Daylight Foundry, Amber Atelier, and Night Audit atmospheres.
// ---------------------------------------------------------------------------

export const ASTROLABE_HORIZON_DOME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const ASTROLABE_HORIZON_DOME_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uFloorColor;
  uniform vec3 uAccentGlow;
  uniform float uAccentStrength;

  varying vec3 vWorldDir;

  void main() {
    vec3 d = normalize(vWorldDir);
    float up = clamp(d.y, -1.0, 1.0);

    vec3 upper = mix(uHorizonColor, uZenithColor, smoothstep(0.0, 0.72, max(up, 0.0)));
    vec3 col = up >= 0.0
      ? upper
      : mix(uHorizonColor, uFloorColor, smoothstep(0.0, 0.45, -up));

    // Soft overhead architectural skylight coffer glow
    float skylight = smoothstep(0.58, 0.98, up);
    // Subtle horizon band haze (Rule 2 aerial depth)
    float horizonBand = exp(-abs(up) * 8.5);
    col += uAccentGlow * (skylight * 0.14 + horizonBand * 0.18) * uAccentStrength;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createAstrolabeHorizonDomeMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: ASTROLABE_HORIZON_DOME_VERTEX_SHADER,
    fragmentShader: ASTROLABE_HORIZON_DOME_FRAGMENT_SHADER,
    uniforms: {
      uZenithColor: { value: new THREE.Color('#dbe4ef') },
      uHorizonColor: { value: new THREE.Color('#f1ece1') },
      uFloorColor: { value: new THREE.Color('#ded6c6') },
      uAccentGlow: { value: new THREE.Color('#ffffff') },
      uAccentStrength: { value: 0.7 },
    },
  });
  mat.userData.tvtCustomShader = 'AstrolabeHorizonDomeGLSL';
  return mat;
}

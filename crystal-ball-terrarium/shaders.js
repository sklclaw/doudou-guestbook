export const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaveStrength;
  uniform float uFlow;
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying float vWave;

  void main() {
    vUv = uv;
    vec3 transformed = position;
    float waveA = sin(uv.y * 18.0 - uTime * 2.4 + uv.x * 5.0);
    float waveB = sin(uv.x * 23.0 + uTime * 1.7 - uv.y * 7.0);
    float waveC = sin((uv.x + uv.y) * 31.0 - uTime * 3.1);
    vWave = (waveA * 0.55 + waveB * 0.30 + waveC * 0.15) * uWaveStrength;
    transformed += normal * vWave;
    transformed.x += sin(uv.y * 9.0 - uTime * uFlow) * 0.012 * uWaveStrength;
    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFoamColor;
  uniform float uOpacity;
  uniform float uStorm;
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying float vWave;

  float caustic(vec2 p, float t) {
    float a = sin(p.x * 17.0 + sin(p.y * 11.0 + t) * 1.7);
    float b = sin(p.y * 19.0 - sin(p.x * 13.0 - t * 0.8) * 1.4);
    return pow(max(0.0, 1.0 - abs(a + b) * 0.55), 5.0);
  }

  void main() {
    vec2 flowUv = vec2(vUv.x, vUv.y - uTime * 0.035);
    float caustics = caustic(flowUv * 3.2, uTime * 0.7);
    float ribbons = smoothstep(0.15, 0.95, sin(vUv.y * 42.0 - uTime * 5.0 + vWave * 4.0) * 0.5 + 0.5);
    float edgeFoam = smoothstep(0.72, 1.0, abs(vUv.x - 0.5) * 2.0);
    float foam = clamp(caustics * 0.7 + ribbons * 0.18 + edgeFoam * 0.35 + uStorm * 0.18, 0.0, 1.0);
    vec3 color = mix(uDeepColor, uShallowColor, clamp(vWave * 0.5 + 0.45, 0.0, 1.0));
    color += uFoamColor * foam * 0.85;
    color += uShallowColor * caustics * 0.35;
    gl_FragColor = vec4(color, uOpacity + foam * 0.18);
  }
`;

export const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldDirection;
  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldDirection = normalize(worldPosition.xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uSkyTexture;
  uniform sampler2D uCloudTexture;
  uniform float uTime;
  uniform float uAurora;
  uniform float uDay;
  uniform float uStorm;
  uniform vec3 uTint;
  varying vec2 vUv;
  varying vec3 vWorldDirection;

  void main() {
    vec2 skyUv = vUv + vec2(uTime * 0.0025, sin(uTime * 0.03) * 0.0015);
    vec2 cloudUv = vUv * vec2(2.2, 1.4) + vec2(uTime * 0.004, uTime * 0.0012);
    vec3 sky = texture2D(uSkyTexture, fract(skyUv)).rgb;
    float clouds = texture2D(uCloudTexture, fract(cloudUv)).r;
    float horizon = pow(1.0 - abs(vWorldDirection.y), 3.0);
    vec3 color = sky * (0.72 + clouds * 0.28);
    float auroraBand = smoothstep(0.52, 0.82, sin(vUv.x * 18.0 + sin(vUv.x * 7.0) * 2.2) * 0.5 + 0.5);
    auroraBand *= smoothstep(0.18, 0.34, vUv.y) * (1.0 - smoothstep(0.52, 0.72, vUv.y));
    color += uTint * horizon * (0.10 + uDay * 0.16);
    color += vec3(0.18, 1.45, 0.92) * uAurora * auroraBand * 0.55;
    color += vec3(0.10, 0.34, 0.30) * uAurora * clouds * 0.22;
    color = mix(color, vec3(0.30, 0.36, 0.40), uStorm * 0.42);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export const PARTICLE_VERTEX_SHADER = /* glsl */ `
  attribute float aSeed;
  attribute float aSize;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uImpulse;
  uniform float uStorm;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vSeed = aSeed;
    vec3 transformed = position;
    float turbulence = sin(uTime * (0.7 + aSeed) + aSeed * 31.0 + position.y * 2.0);
    transformed.x += turbulence * (0.025 + uImpulse * 0.18 + uStorm * 0.08);
    transformed.y += sin(uTime * 0.9 + aSeed * 17.0) * (0.018 + uImpulse * 0.10);
    transformed.z += cos(uTime * 0.8 + aSeed * 23.0) * (0.025 + uImpulse * 0.16);
    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    gl_PointSize = aSize * uPixelRatio * (170.0 / max(1.0, -mvPosition.z));
    gl_PointSize *= 1.0 + uImpulse * 0.8 + uStorm * 1.6;
    vAlpha = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 2.0 + aSeed * 40.0));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uStorm;
  varying float vAlpha;
  varying float vSeed;
  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float angle = -0.38;
    mat2 rotation = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
    centered = rotation * centered;
    centered.x *= 1.0 + uStorm * 1.15;
    centered.y *= 1.0 - uStorm * 0.28;
    float distanceToCenter = length(centered);
    if (distanceToCenter > 0.5) discard;
    float core = smoothstep(0.5, 0.0, distanceToCenter);
    float sparkle = 0.75 + 0.25 * sin(vSeed * 70.0);
    gl_FragColor = vec4(uColor * (1.2 + core * 1.8), core * vAlpha * uOpacity * sparkle);
  }
`;

export const GLASS_RIM_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDirection;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDirection = normalize(cameraPosition - worldPosition.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const GLASS_RIM_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewDirection;
  void main() {
    float fresnel = pow(1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewDirection))), 3.4);
    gl_FragColor = vec4(uColor * fresnel * uIntensity, fresnel * 0.42);
  }
`;

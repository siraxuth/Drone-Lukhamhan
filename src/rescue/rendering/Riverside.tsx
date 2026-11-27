import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { Terrain } from '@/flight/rescue-landscape';
import type { RescueFlight } from '../flight';
import type { Heightfield } from '../river-terrain';

type Layers = [THREE.Texture, THREE.Texture, THREE.Texture];
type Assets = { grass: Layers; earth: Layers; sand: Layers; water: THREE.Texture; sky: THREE.Texture };

const root = '/rescue/river/';
// Direction of the sun in daylight.hdr. Water highlights use the same bearing as the shadows.
const sunDirection = new THREE.Vector3(.541, .743, .394);

function useRiverAssets() {
  const { gl } = useThree();
  const [assets, setAssets] = useState<Assets>();
  useEffect(() => {
    let mounted = true;
    const owned: THREE.Texture[] = [];
    const loader = new THREE.TextureLoader();
    function own<T extends THREE.Texture>(texture: T) {
      if (mounted) owned.push(texture);
      else texture.dispose();
      return texture;
    }
    async function texture(path: string, color = false) {
      const image = own(await loader.loadAsync(root + path + '.webp'));
      image.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      image.wrapS = image.wrapT = THREE.RepeatWrapping;
      image.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
      return image;
    }
    const layers = (name: string) => Promise.all([
      texture(name + '-diff', true), texture(name + '-nor_gl'), texture(name + '-arm'),
    ]);
    const sky = new HDRLoader().loadAsync(root + 'daylight.hdr').then(image => {
      image.mapping = THREE.EquirectangularReflectionMapping;
      return own(image);
    });
    Promise.all([layers('grass'), layers('earth'), layers('sand'), texture('water-normal'), sky])
      .then(([grass, earth, sand, water, sky]) => {
        if (mounted) setAssets({ grass, earth, sand, water, sky });
      })
      .catch(error => {
        if (mounted) console.error('Could not load the riverside materials', error);
      });
    return () => {
      mounted = false;
      owned.forEach(texture => texture.dispose());
    };
  }, [gl]);
  return assets;
}

type MissionConditions = RescueFlight['scenario']['mission']['conditions'];
type MapStyle = 'river' | NonNullable<RescueFlight['scenario']['map']['region']>['style'];
const lightingPresets = {
  clear: { haze: '#b8c7c6', fog: .0054, light: '#fff0dc', exposure: .94, sun: 2.5, fill: .63 },
  mist: { haze: '#c0ccc8', fog: .047, light: '#e9efee', exposure: .97, sun: 1.35, fill: .8 },
  morning: { haze: '#b9c9d0', fog: .008, light: '#ffe1b4', exposure: .99, sun: 2.55, fill: .68 },
  'industrial-alert': { haze: '#aab5bf', fog: .009, light: '#dfe9fc', exposure: .88, sun: 1.95, fill: .65 },
};

function Daylight({ sky, flight, conditions }: {
  sky?: THREE.Texture; flight: RefObject<RescueFlight>; conditions: MissionConditions;
}) {
  const { gl, scene } = useThree();
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const lastPose = useMemo(() => new THREE.Vector4(Infinity, Infinity, Infinity, Infinity), []);
  const shadowSize = useThree(state => state.size.width) < 640 ? 512 : 1024;
  const preset = lightingPresets[conditions];

  useEffect(() => {
    const previous = {
      background: scene.background, environment: scene.environment, exposure: gl.toneMappingExposure,
      backgroundIntensity: scene.backgroundIntensity, environmentIntensity: scene.environmentIntensity,
    };
    const pmrem = sky && new THREE.PMREMGenerator(gl);
    const environment = sky && pmrem?.fromEquirectangular(sky);
    const background = conditions === 'mist' ? new THREE.Color(preset.haze) : sky ?? new THREE.Color(preset.haze);
    const lighting = environment?.texture ?? null;
    gl.toneMappingExposure = preset.exposure;
    scene.background = background;
    scene.backgroundIntensity = .8;
    scene.environment = lighting;
    scene.environmentIntensity = .58;
    if (light.current) light.current.shadow.needsUpdate = true;
    return () => {
      gl.toneMappingExposure = previous.exposure;
      if (scene.background === background) scene.background = previous.background;
      if (scene.environment === lighting) scene.environment = previous.environment;
      scene.backgroundIntensity = previous.backgroundIntensity;
      scene.environmentIntensity = previous.environmentIntensity;
      environment?.dispose();
      pmrem?.dispose();
    };
  }, [gl, scene, sky, conditions, preset]);

  useFrame(() => {
    const source = light.current;
    if (!source) return;
    const { x, h, z, yaw } = flight.current;
    if (Math.abs(lastPose.x - x) < .16 && Math.abs(lastPose.y - h) < .12 &&
      Math.abs(lastPose.z - z) < .16 && Math.abs(lastPose.w - yaw) < 4) return;
    lastPose.set(x, h, z, yaw);
    target.position.set(Math.round(x / 2) * 2, 0, Math.round(z / 2) * 2 - 16);
    target.updateMatrixWorld();
    source.position.copy(target.position).addScaledVector(sunDirection, 78);
    source.shadow.needsUpdate = true;
  });

  return <>
    <fogExp2 attach="fog" args={[preset.haze, preset.fog]} />
    <hemisphereLight args={['#e8f1fe', '#8a7860', preset.fill]} />
    <primitive object={target} />
    <directionalLight ref={light} target={target} color={preset.light} intensity={preset.sun} castShadow
      shadow-autoUpdate={false} shadow-mapSize={[shadowSize, shadowSize]}
      shadow-camera-near={2} shadow-camera-far={138} shadow-camera-left={-46} shadow-camera-right={46}
      shadow-camera-top={46} shadow-camera-bottom={-46} shadow-normalBias={.075} shadow-bias={-.0001} />
  </>;
}

function terrainGeometry(field: Heightfield, bankDistance: Terrain['bankDistance']) {
  const { rows, columns, startX, startZ, step, samples } = field;
  const positions = new Float32Array(samples.length * 3);
  const uv = new Float32Array(samples.length * 2);
  const banks = new Float32Array(samples.length);
  const indices = new Uint32Array((rows - 1) * (columns - 1) * 6);
  let write = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const i = row * columns + col;
      const x = startX + col * step;
      const z = startZ + row * step;
      positions.set([x, samples[i], z], i * 3);
      uv.set([x, -z], i * 2);
      banks[i] = bankDistance(x, z);
      if (row < rows - 1 && col < columns - 1) {
        indices.set([i, i + columns, i + 1, i + 1, i + columns, i + columns + 1], write);
        write += 6;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('bank', new THREE.BufferAttribute(banks, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function surfaceMaterial(style: MapStyle, assets?: Assets) {
  const tones: Record<MapStyle, [number, number, number]> = {
    river: [.90, 1, .96], mountain: [.80, 1.01, .91], industrial: [.84, .93, 1.13], coast: [1.10, .99, .87],
  };
  if (!assets) return new THREE.MeshStandardMaterial({ color: style === 'industrial' ? '#666970' : '#797b50', roughness: .96 });
  const { grass, earth, sand } = assets;
  const material = new THREE.MeshStandardMaterial({
    map: grass[0], normalMap: grass[1], aoMap: grass[2], roughnessMap: grass[2], metalnessMap: grass[2],
    normalScale: new THREE.Vector2(.7, .7), roughness: 1, metalness: 1,
  });
  material.customProgramCacheKey = () => 'rescue-' + style;
  material.onBeforeCompile = shader => {
    shader.uniforms.terrainTint = { value: new THREE.Vector3(...tones[style]) };
    shader.uniforms.industrialTerrain = { value: style === 'industrial' ? 1 : 0 };
    [shader.uniforms.earthColor, shader.uniforms.earthNormal, shader.uniforms.earthPbr] = earth.map(value => ({ value }));
    [shader.uniforms.sandColor, shader.uniforms.sandNormal, shader.uniforms.sandPbr] = sand.map(value => ({ value }));
    shader.vertexShader = `
      attribute float bank;
      varying vec2 terrainUv;
      varying float bankGap;
      varying float slope;
      ${shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        terrainUv = uv;
        bankGap = bank;
        slope = 1.0 - normal.y;
      `)}
    `;
    shader.fragmentShader = `
      varying vec2 terrainUv;
      varying float bankGap;
      varying float slope;
      uniform vec3 terrainTint;
      uniform float industrialTerrain;
      uniform sampler2D earthColor, earthNormal, earthPbr;
      uniform sampler2D sandColor, sandNormal, sandPbr;
      vec4 surfaceBlend(sampler2D grassTex, sampler2D earthTex, sampler2D sandTex,
        vec2 baseUv, vec2 dirtUv, vec2 shoreUv, vec2 weights) {
        return mix(mix(texture2D(grassTex, baseUv), texture2D(earthTex, dirtUv), weights.x),
          texture2D(sandTex, shoreUv), weights.y);
      }
      ${shader.fragmentShader
        .replace('#include <map_fragment>', `
          vec2 swirl = sin(terrainUv.yx * .24 + sin(terrainUv * .13)) * .12;
          vec2 grassUv = terrainUv * .56 + swirl;
          vec2 earthUv = mat2(.866,-.5,.5,.866) * terrainUv * .24 + swirl;
          vec2 sandUv = terrainUv * .16 - swirl * .35;
          float breakup = sin(terrainUv.x * .23 + sin(terrainUv.y * .21)) *
            cos(terrainUv.y * .16 - terrainUv.x * .08);
          float dirt = smoothstep(.24,.74,breakup) * .62 + smoothstep(.012,.13,slope) * .65;
          float shore = 1.0 - smoothstep(.15,4.5,bankGap + breakup * 1.2);
          vec2 weights = vec2(clamp(dirt,0.0,1.0),shore);
          diffuseColor *= surfaceBlend(map, earthColor, sandColor, grassUv, earthUv, sandUv, weights);
          diffuseColor.rgb *= mix(vec3(.66,.83,.64),vec3(.90,.86,.78),clamp(dirt+shore,0.0,1.0));
          vec3 distantColor = mix(mix(vec3(.151,.179,.105),vec3(.186,.143,.085),weights.x),
            vec3(.213,.174,.105),weights.y);
          float distant = smoothstep(33.0,108.0,length(vViewPosition)) * .65;
          diffuseColor.rgb = mix(diffuseColor.rgb,distantColor,distant) * (.92 + .15 * breakup) * terrainTint;
          float brightness = dot(diffuseColor.rgb, vec3(.25,.62,.13));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(brightness*.82,brightness*.92,brightness), industrialTerrain*.95);
          vec4 terrainPbr = surfaceBlend(roughnessMap, earthPbr, sandPbr, grassUv, earthUv, sandUv, weights);
        `)
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll(
          'texture2D( normalMap, vNormalMapUv )',
          'surfaceBlend(normalMap, earthNormal, sandNormal, grassUv, earthUv, sandUv, weights)',
        ))
        .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment.replace('texture2D( roughnessMap, vRoughnessMapUv )', 'terrainPbr'))
        .replace('#include <metalnessmap_fragment>', THREE.ShaderChunk.metalnessmap_fragment.replace('texture2D( metalnessMap, vMetalnessMapUv )', 'terrainPbr'))
        .replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv )', 'terrainPbr'))
      }
    `;
  };
  return material;
}

function Ground({ terrain, field, style, assets }: { terrain: Terrain; field: Heightfield; style: MapStyle; assets?: Assets }) {
  const geometry = useMemo(() => terrainGeometry(field, terrain.bankDistance), [field, terrain]);
  const material = useMemo(() => surfaceMaterial(style, assets), [style, assets]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} receiveShadow><primitive object={material} attach="material" /></mesh>;
}

function waterGeometry(terrain: Terrain, field: Heightfield, coast: boolean) {
  const positions: number[] = [];
  const depth: number[] = [];
  const indices: number[] = [];
  const across = 18;
  for (let col = 0; col < field.columns; col++) {
    const x = field.startX + col * field.step;
    const center = terrain.riverZ(x);
    const width = terrain.width(x) + 1.4;
    for (let row = 0; row <= across; row++) {
      const t = row / across;
      const z = coast ? center + 2 - (center + 2 - field.startZ) * (1 - t) ** 2
        : center + (t * 2 - 1) * width;
      positions.push(x, terrain.waterLevel + .013, z);
      depth.push(terrain.waterLevel - terrain.heightAt(x, z));
      if (col && row) {
        const i = col * (across + 1) + row;
        indices.push(i - across - 2, i - across - 1, i - 1, i - 1, i - across - 1, i);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  geometry.setIndex(indices);
  return geometry;
}

const waterVertex = `
  #include <fog_pars_vertex>
  attribute float depth;
  varying vec3 worldPosition;
  varying float waterDepth;
  void main() {
    worldPosition = (modelMatrix * vec4(position,1.0)).xyz;
    waterDepth = depth;
    vec4 mvPosition = modelViewMatrix * vec4(position,1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const waterFragment = `
  #include <fog_pars_fragment>
  varying vec3 worldPosition;
  varying float waterDepth;
  uniform sampler2D waves, sky;
  uniform float time;
  uniform vec3 sun;
  void main() {
    vec2 p = worldPosition.xz;
    vec2 d1 = texture2D(waves, p * .14 - vec2(.044,.007)*time).rg * 2.0 - 1.0;
    vec2 d2 = texture2D(waves, p.yx * .32 + vec2(.012,-.063)*time).rg * 2.0 - 1.0;
    vec3 n = normalize(vec3(d1.x*.09+d2.y*.037,1.0,d1.y*.12+d2.x*.045));
    vec3 view = normalize(cameraPosition - worldPosition);
    vec3 reflected = reflect(-view,n);
    vec2 uv = vec2(atan(reflected.z,reflected.x) * .15915494 + .5, asin(clamp(reflected.y,-1.0,1.0)) * .31830989 + .5);
    vec3 skyReflection = min(texture2D(sky,uv).rgb,vec3(3.0));
    float fresnel = .035 + .84 * pow(1.0 - max(dot(n,view),0.0),5.0);
    float absorption = 1.0 - exp(-max(.0,waterDepth)*.66);
    vec3 body = mix(vec3(.22,.19,.105),vec3(.058,.102,.079),absorption);
    body *= .94 + d1.x * .1;
    vec3 color = mix(body, skyReflection * .8, fresnel);
    float glint = pow(max(dot(reflected,sun),0.0),158.0);
    color += vec3(1.0,.82,.56) * glint * .65;
    float ripple = sin(p.x*1.44 + p.y*1.23 + .36*time + d2.x*3.4);
    float foam = (1.0-smoothstep(.014,.27,waterDepth))*smoothstep(.40,.97,ripple);
    color = mix(color,vec3(.57,.54,.44),foam*.64);
    gl_FragColor = vec4(color,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

function RiverSurface({ terrain, field, coast, assets }: { terrain: Terrain; field: Heightfield; coast: boolean; assets?: Assets }) {
  const geometry = useMemo(() => waterGeometry(terrain, field, coast), [terrain, field, coast]);
  const uniforms = useMemo(() => ({
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    time: { value: 0 }, waves: { value: assets?.water }, sky: { value: assets?.sky }, sun: { value: sunDirection },
  }), [assets]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ clock }) => { uniforms.time.value = clock.elapsedTime; });
  return <mesh geometry={geometry}>
    {assets
      ? <shaderMaterial fog uniforms={uniforms} vertexShader={waterVertex} fragmentShader={waterFragment} />
      : <meshStandardMaterial color="#51645a" roughness={.45} />}
  </mesh>;
}

function LaunchPad({ terrain, x, z, assets }: { terrain: Terrain; x: number; z: number; assets?: Assets }) {
  const y = terrain.heightAt(x,z) + .024;
  return <group position={[x,y,z]}>
    <mesh rotation-x={-Math.PI/2} receiveShadow>
      <circleGeometry args={[4.1,64]} />
      <meshStandardMaterial color="#686a61" map={assets?.sand[0]} roughness={.94} />
    </mesh>
    <mesh position-y={.011} rotation-x={-Math.PI/2}>
      <ringGeometry args={[3.31,3.39,64]} /><meshStandardMaterial color="#b7ad86" roughness={.76} />
    </mesh>
    {[[-.47,0,.1,1.66],[.47,0,.1,1.66],[0,0,.94,.1]].map(([px,pz,w,d], i) => <mesh key={i} position={[px,.01,pz]}>
      <boxGeometry args={[w,.008,d]} /><meshStandardMaterial color="#d8d0b0" roughness={.9} />
    </mesh>)}
  </group>;
}

export function RescueEnvironment({ terrain, field, flight }: { terrain: Terrain; field: Heightfield; flight: RefObject<RescueFlight> }) {
  const assets = useRiverAssets();
  const { map, mission } = flight.current.scenario;
  const { x, z } = map.spawn;
  const style = map.region?.style ?? 'river';
  return <>
    <Daylight sky={assets?.sky} flight={flight} conditions={mission.conditions} />
    <Ground terrain={terrain} field={field} style={style} assets={assets} />
    {terrain.water && <RiverSurface terrain={terrain} field={field} coast={style === 'coast'} assets={assets} />}
    <LaunchPad terrain={terrain} x={x} z={z} assets={assets} />
  </>;
}

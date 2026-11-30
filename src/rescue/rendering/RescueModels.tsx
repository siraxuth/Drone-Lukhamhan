import { flightUrl } from '../airframe';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useEffect, useMemo, type RefObject } from 'react';
import { LOD, MathUtils, Mesh, MeshStandardMaterial, TextureLoader, type Object3D, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { RescueFlight } from '../flight';

const decoders = new WeakMap<WebGLRenderer, { draco: DRACOLoader; textures: KTX2Loader }>();

function useModel(url: string, distances: readonly number[]) {
  const renderer = useThree(state => state.gl);
  const { scene } = useLoader(GLTFLoader, url, loader => {
    let bundle = decoders.get(renderer);
    if (!bundle) {
      const draco = new DRACOLoader().setDecoderPath('/rescue/decoders/draco/').setWorkerLimit(2);
      const textures = new KTX2Loader().setTranscoderPath('/rescue/decoders/basis/').setWorkerLimit(2).detectSupport(renderer);
      bundle = { draco, textures };
      decoders.set(renderer, bundle);
    }
    loader.setDRACOLoader(bundle.draco);
    loader.setKTX2Loader(bundle.textures);
  });
  return useMemo(() => {
    const lod = new LOD();
    for (const [index, distance] of distances.entries()) {
      const object = scene.getObjectByName(`LOD${index}`)?.clone(true);
      if (!object) throw new Error(`${url}: missing LOD${index}`);
      if (!index) lod.position.copy(object.position);
      object.position.sub(lod.position);
      object.traverse(child => {
        if (child instanceof Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      lod.addLevel(object, distance, .1);
    }
    return lod;
  }, [scene, url, distances]);
}

const mapDistances = [0, 44, 84];
const droneDistances = [0, 14, 38];

export function MapModel({ url }: { url: string }) {
  const lod = useModel(url, mapDistances);
  const base = url.slice(0, -4);
  const [ao, light] = useLoader(TextureLoader, [base + '-ao.png', base + '-light.png']);
  const materials = useMemo(() => {
    ao.channel = light.channel = 1;
    ao.flipY = light.flipY = false;
    ao.needsUpdate = light.needsUpdate = true;
    const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    lod.traverse(node => {
      if (!(node instanceof Mesh) || !node.geometry.getAttribute('uv1') || !(node.material instanceof MeshStandardMaterial)) return;
      const original = node.material;
      let material = copies.get(original);
      if (!material) {
        material = original.clone();
        material.aoMap = ao;
        material.aoMapIntensity = .75;
        material.lightMap = light;
        material.lightMapIntensity = .12;
        copies.set(original, material);
      }
      node.material = material;
    });
    return [...copies.values()];
  }, [lod, ao, light]);
  useEffect(() => () => materials.forEach(material => material.dispose()), [materials]);
  return <primitive object={lod} dispose={null} />;
}

export function RescueDrone({ flight }: { flight: RefObject<RescueFlight> }) {
  const lod = useModel(flightUrl, droneDistances);
  const { propellers, gimbals, leds } = useMemo(() => {
    const propellers: { node: Object3D; direction: number }[] = [];
    const gimbals: Object3D[] = [];
    const leds = new Set<MeshStandardMaterial>();
    lod.traverse(node => {
      const propeller = /^PROP_([0-3])_L/.exec(node.name);
      if (propeller) propellers.push({ node, direction: Number(propeller[1]) % 2 ? 1 : -1 });
      if (node.name.startsWith('GIMBAL_')) gimbals.push(node);
      if (node instanceof Mesh && node.material instanceof MeshStandardMaterial &&
        /warning_amber|red_led/.test(node.material.name)) leds.add(node.material);
    });
    return { propellers, gimbals, leds };
  }, [lod]);
  useFrame(({ clock }, delta) => {
    const current = flight.current;
    for (const { node, direction } of propellers) {
      const damagedRotor=node.name.startsWith('PROP_0_');
      node.visible=!damagedRotor || current.propeller>25;
      const efficiency=damagedRotor ? current.motor/100 : 1;
      node.rotation.y += Math.min(delta,.05)*current.spin*74*direction*efficiency;
    }
    for (const gimbal of gimbals) gimbal.rotation.x = -MathUtils.degToRad(current.gimbalPitch);
    for (const led of leds) led.emissiveIntensity = current.spin && Math.sin(clock.elapsedTime * 9) > .15 ? 1.8 : .24;
  });
  return <primitive object={lod} dispose={null} />;
}

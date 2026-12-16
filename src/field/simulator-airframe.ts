import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const assemblies = new WeakMap<THREE.Object3D, THREE.Group>();

/** Use the landing CAD's pre-batched flight export and keep the four rotor pivots. */
export function simulatorAirframe(source: THREE.Object3D) {
  const cached = assemblies.get(source);
  if (cached) return cached;

  const model = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: '#20242a', roughness: 0.8 });
  const darkHardware = new THREE.MeshStandardMaterial({ color: '#15191e', roughness: 0.66 });
  const glass = new THREE.MeshStandardMaterial({ color: '#142128', roughness: 0.26 });
  const battery = new THREE.MeshStandardMaterial({ color: '#a32130', roughness: 0.75 });
  const batches = new Map<string, { material: THREE.Material; parts: THREE.BufferGeometry[] }>();
  source.updateWorldMatrix(true, true);
  const rootInverse = source.matrixWorld.clone().invert();

  function matteMaterial(material: THREE.Material) {
    if (/battery wrap/i.test(material.name)) return battery;
    if (/optical glass/i.test(material.name)) return glass;
    if (/recess|hardware|connector|index|polymer.*propeller/i.test(material.name)) return darkHardware;
    return shell;
  }

  function collect(node: THREE.Object3D) {
    if (/^Prop_[1-4]$/.test(node.name)) {
      const rotor = node.clone(true);
      rotor.traverse(part => {
        const mesh = part as THREE.Mesh;
        if (mesh.isMesh) mesh.material = darkHardware;
      });
      model.add(rotor);
      return;
    }

    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && !Array.isArray(mesh.material)) {
      const geometry: THREE.BufferGeometry = mesh.geometry.clone();
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld));
      for (const name of Object.keys(geometry.attributes)) {
        if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
      }
      const material = matteMaterial(mesh.material);
      const key = `${material.uuid}:${geometry.index !== null}`;
      const batch = batches.get(key) ?? { material, parts: [] };
      batch.parts.push(geometry);
      batches.set(key, batch);
    }
    node.children.forEach(collect);
  }
  source.children.forEach(collect);

  for (const { material, parts } of batches.values()) {
    const merged = parts.length > 1 ? mergeGeometries(parts) : null;
    if (merged) {
      model.add(new THREE.Mesh(merged, material));
      parts.forEach(part => part.dispose());
    } else {
      parts.forEach(part => model.add(new THREE.Mesh(part, material)));
    }
  }
  assemblies.set(source, model);
  return model;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const assemblies = new WeakMap<THREE.Object3D, THREE.Group>();

/** Keep the landing geometry, but group its fixed parts by material for the flight renderer. */
export function simulatorAirframe(source: THREE.Object3D) {
  const cached = assemblies.get(source);
  if (cached) return cached;

  const model = new THREE.Group();
  const batches = new Map<THREE.Material, Map<string, THREE.BufferGeometry[]>>();
  const rootInverse = new THREE.Matrix4();
  source.updateWorldMatrix(true, true);
  rootInverse.copy(source.matrixWorld).invert();

  function collect(node: THREE.Object3D) {
    if (/^Prop_[1-4]$/.test(node.name)) {
      // Leave blade groups separate so the flight view can animate their shafts.
      model.add(node.clone(true));
      return;
    }
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && !Array.isArray(mesh.material)) {
      const geometry = mesh.geometry.clone().applyMatrix4(
        new THREE.Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld),
      );
      const layout = [geometry.index !== null, ...Object.keys(geometry.attributes).sort()].join(':');
      const materialBatches = batches.get(mesh.material) ?? new Map<string, THREE.BufferGeometry[]>();
      const parts = materialBatches.get(layout) ?? [];
      parts.push(geometry);
      materialBatches.set(layout, parts);
      batches.set(mesh.material, materialBatches);
    } else if (mesh.isMesh) {
      const part = mesh.clone(false);
      part.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, mesh.parent!.matrixWorld));
      model.add(part);
    }
    node.children.forEach(collect);
  }
  source.children.forEach(collect);

  for (const [sourceMaterial, layouts] of batches) {
    let material = sourceMaterial;
    if (sourceMaterial.name === 'White battery wrap' && sourceMaterial instanceof THREE.MeshStandardMaterial) {
      const battery = sourceMaterial.clone();
      battery.color.set('#c62835');
      material = battery;
    }
    for (const parts of layouts.values()) {
      const merged = parts.length > 1 ? mergeGeometries(parts) : null;
      if (merged) {
        model.add(new THREE.Mesh(merged, material));
        parts.forEach(geometry => geometry.dispose());
      } else {
        parts.forEach(geometry => model.add(new THREE.Mesh(geometry, material)));
      }
    }
  }
  model.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  assemblies.set(source, model);
  return model;
}

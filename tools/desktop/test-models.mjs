import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';

/** Decode the actual compressed model data with the decoder shipped in the app. */
export async function validateBundledModels(publicRoot) {
  const decoderRoot = resolve(publicRoot, 'rescue/decoders/draco');
  const factory = createRequire(import.meta.url)(join(decoderRoot, 'draco_wasm_wrapper.js'));
  const module = await factory({ wasmBinary: await readFile(join(decoderRoot, 'draco_decoder.wasm')) });
  let primitives = 0;
  for (const name of ['drone.glb', 'drone-lite.glb', 'drone-landing.glb', 'drone-landing-lite.glb', 'accessories.glb']) {
    const file = await readFile(join(publicRoot, 'models', name));
    if (file.toString('ascii', 0, 4) !== 'glTF') throw new Error('Invalid bundled GLB: ' + name);
    let json, binary;
    for (let offset = 12; offset < file.length;) {
      const length = file.readUInt32LE(offset), kind = file.readUInt32LE(offset + 4);
      const bytes = file.subarray(offset + 8, offset + 8 + length);
      if (kind === 0x4e4f534a) json = JSON.parse(bytes.toString());
      if (kind === 0x004e4942) binary = bytes;
      offset += 8 + length;
    }
    for (const dependency of [...(json.buffers || []), ...(json.images || [])]) {
      if (dependency.uri && !dependency.uri.startsWith('data:')) throw new Error('Bundled model has an external dependency: ' + name);
    }
    for (const mesh of json.meshes) for (const primitive of mesh.primitives) {
      const compressed = primitive.extensions?.KHR_draco_mesh_compression;
      if (!compressed) continue;
      const view = json.bufferViews[compressed.bufferView];
      const bytes = binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
      const decoder = new module.Decoder(), buffer = new module.DecoderBuffer(), decoded = new module.Mesh();
      let status;
      try {
        buffer.Init(bytes, bytes.length);
        status = decoder.DecodeBufferToMesh(buffer, decoded);
        if (!status.ok() || !decoded.num_points()) throw new Error('Offline Draco decode failed: ' + name);
        primitives++;
      } finally {
        if (status) module.destroy(status);
        module.destroy(decoded); module.destroy(buffer); module.destroy(decoder);
      }
    }
  }
  if (!primitives) throw new Error('No compressed model geometry was tested');
  console.log(`Bundled 3D models passed offline Draco decoding: 5 models, ${primitives} primitives.`);
}

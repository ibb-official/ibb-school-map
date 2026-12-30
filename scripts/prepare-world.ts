// Build-time only. Leave the checked-in models intact for /map and no-WASM browsers.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { DoubleSide, Ray } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { collisionGeometry } from "../src/game/physics";
import { readModel } from "./read-model";

const out = "public/world";
function compressedGLB(source: Buffer) {
  const n = source.readUInt32LE(12);
  const doc = JSON.parse(source.toString("utf8", 20, 20 + n));
  const binary = source.subarray(28 + n);
  const chunks: Buffer[] = [];
  let length = 0;
  const extension = "EXT_meshopt_compression";
  doc.buffers.push({
    byteLength: binary.length,
    extensions: { [extension]: { fallback: true } },
  });
  for (const view of doc.bufferViews) {
    const start = view.byteOffset || 0;
    let bytes = binary.subarray(start, start + view.byteLength);
    const stride = view.byteStride;
    if (view.target === 34962 && stride && stride % 4 === 0) {
      const count = view.byteLength / stride;
      const packed = MeshoptEncoder.encodeVertexBuffer(bytes, count, stride);
      const check = new Uint8Array(bytes.length);
      MeshoptDecoder.decodeVertexBuffer(check, count, stride, packed);
      if (!bytes.equals(check)) throw new Error("Vertex stream changed");
      view.extensions = {
        [extension]: {
          buffer: 0,
          byteOffset: length,
          byteLength: packed.length,
          byteStride: stride,
          count,
          mode: "ATTRIBUTES",
        },
      };
      view.buffer = 1;
      bytes = Buffer.from(packed);
    } else view.byteOffset = length;
    const pad = Buffer.alloc((4 - (bytes.length % 4)) % 4);
    chunks.push(bytes, pad);
    length += bytes.length + pad.length;
  }
  doc.extensionsUsed.push(extension);
  doc.extensionsRequired = [...(doc.extensionsRequired ?? []), extension];
  doc.buffers[0].byteLength = length;
  const json = Buffer.from(JSON.stringify(doc));
  const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
  json.copy(padded);
  const header = Buffer.from(source.subarray(0, 20));
  header.writeUInt32LE(28 + padded.length + length, 8);
  header.writeUInt32LE(padded.length, 12);
  const binHeader = Buffer.from(source.subarray(20 + n, 28 + n));
  binHeader.writeUInt32LE(length, 0);
  return Buffer.concat([header, padded, binHeader, ...chunks]);
}

// A ground-plane irradiance atlas. Cosine-weighted sky visibility and
// a small warm bounce from nearby walls. No fixed sun direction is baked.
async function bake(campus: string) {
  const root = await readModel(campus);
  const geometry = collisionGeometry(root);
  const bvh = new MeshBVH(geometry);
  const size = 256;
  const atlas = Buffer.alloc(size * size * 4);
  const ray = new Ray();
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const x = (col + 0.5) * 0.75 - 110,
        z = (row + 0.5) * 0.75 - 150;
      const offset = (row * size + col) * 4;
      let sky = 0,
        bounce = 0;
      const h = campus === "west" && z < -90.4 && x < -13.5 ? 0.65 : 0.17;
      ray.origin.set(x, h, z);
      for (let i = 0; i < 12; i++) {
        const angle = i * 2.39996;
        const r = Math.sqrt((i + 0.5) / 12);
        ray.direction.set(
          Math.cos(angle) * r,
          Math.sqrt(1 - r * r),
          Math.sin(angle) * r,
        );
        const hit = bvh.raycastFirst(ray, DoubleSide, 0.04, 24);
        const ambient = hit ? Math.min(1, hit.distance / 24) : 1;
        sky += ambient;
        if (hit) bounce += (1 - ambient) * 0.17;
      }
      for (let c = 0; c < 3; c++)
        atlas[offset + c] = Math.round(
          ((sky + bounce * [1, 0.88, 0.74][c]) * 255) / 12,
        );
      atlas[offset + 3] = 255;
    }
  geometry.dispose();
  writeFileSync(out + "/" + campus + ".rgba", atlas);
}
async function main() {
  mkdirSync(out, { recursive: true });
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  for (const campus of ["west", "east"]) {
    const source = readFileSync("public/models/" + campus + "-campus.glb");
    const packed = compressedGLB(source);
    writeFileSync(out + "/" + campus + ".glb", packed);
    console.log(campus, source.length, "→", packed.length);
    await bake(campus);
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

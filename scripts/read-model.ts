import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
export async function readModel(campus: string) {
  const buf = readFileSync("public/models/" + campus + "-campus.glb");
  const length = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString("utf8", 20, 20 + length));
  // Headless GLTFLoader needs no browser image decoder for collision tests.
  delete json.images;
  delete json.textures;
  json.materials = json.materials.map(({ name }: { name: string }) => ({
    name,
  }));
  buf.fill(32, 20, 20 + length);
  buf.write(JSON.stringify(json), 20);
  const { scene } = await new GLTFLoader().parseAsync(
    buf.buffer.slice(
      buf.byteOffset,
      buf.byteOffset + buf.length,
    ) as ArrayBuffer,
    "",
  );
  return scene;
}

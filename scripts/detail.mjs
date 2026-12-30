// Tileable 2k mineral aggregate. Large-scale colour comes from the original
// calibrated stone/brick maps. This independent fine layer breaks up repetition.
import { copyFileSync, writeFileSync } from "node:fs";
import { encodeToKTX2 } from "ktx2-encoder";
import sharp from "sharp";
const size = 2048;
let seed = 166;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const pixels = new Uint8Array(size * size * 4);
for (let i = 0; i < pixels.length; i += 4) {
  const grain = 104 + random() * 48;
  pixels[i] = pixels[i + 1] = pixels[i + 2] = grain;
  pixels[i + 3] = 255;
}
for (let i = 0; i < 110000; i++) {
  const x = Math.floor(random() * size),
    y = Math.floor(random() * size);
  const radius = 1 + random() ** 3 * 7;
  const shade = 55 + random() * 143;
  for (let dy = -8; dy <= 8; dy++)
    for (let dx = -8; dx <= 8; dx++) {
      const d = dx * dx + dy * dy * 1.45;
      if (d > radius * radius) continue;
      const o =
        (((y + dy + size) % size) * size + ((x + dx + size) % size)) * 4;
      const value = (shade + dy * 3) * 0.66 + pixels[o] * 0.34;
      pixels[o] = pixels[o + 1] = pixels[o + 2] = value;
    }
}
await sharp(pixels, { raw: { width: size, height: size, channels: 4 } })
  .webp({ quality: 85 })
  .toFile("public/world/mineral.webp");
const packed = await encodeToKTX2(pixels, {
  isUASTC: false,
  generateMipmap: true,
  enableDebug: false,
  imageDecoder: async (data) => ({ width: size, height: size, data }),
});
writeFileSync("public/world/mineral.ktx2", packed);
for (const ext of ["wasm", "js"])
  copyFileSync(
    "node_modules/three/examples/jsm/libs/basis/basis_transcoder." + ext,
    "public/world/basis_transcoder." + ext,
  );

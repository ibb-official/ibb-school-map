import * as T from "three";

export async function loadDetail(renderer: T.WebGLRenderer, wasm: boolean) {
  if (wasm) {
    const { KTX2Loader } =
      await import("three/examples/jsm/loaders/KTX2Loader.js");
    const loader = new KTX2Loader()
      .setTranscoderPath("/world/")
      .setWorkerLimit(1)
      .detectSupport(renderer);
    try {
      const map = await loader.loadAsync("/world/mineral.ktx2");
      map.colorSpace = T.NoColorSpace;
      return map;
    } catch (error) {
      console.warn("细节纹理使用 WebP", error);
    } finally {
      loader.dispose();
    }
  }
  const map = await new T.TextureLoader().loadAsync("/world/mineral.webp");
  map.flipY = false;
  return map;
}

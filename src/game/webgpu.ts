import {
  WebGPURenderer,
  MeshBasicNodeMaterial,
  Mesh,
  SphereGeometry,
  BackSide,
  Color,
} from "three/webgpu";
import { positionLocal, mix, uniform } from "three/tsl";
import type { SolarAtmosphereSample } from "@/scene/sunAstronomy";

export async function experimental(canvas: HTMLCanvasElement) {
  const renderer = new WebGPURenderer({ canvas, antialias: true });
  try {
    await renderer.init();
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  const sky = new MeshBasicNodeMaterial();
  const horizon = uniform(new Color()),
    zenith = uniform(new Color());
  sky.colorNode = mix(
    horizon,
    zenith,
    positionLocal.normalize().y.max(0).pow(0.5),
  );
  sky.side = BackSide;
  sky.depthWrite = false;
  sky.fog = false;
  const domeMesh = new Mesh(new SphereGeometry(500, 32, 18), sky);
  domeMesh.frustumCulled = false;
  domeMesh.renderOrder = -1000;
  return {
    renderer,
    domeMesh,
    update(sample: SolarAtmosphereSample) {
      horizon.value.copy(sample.fogColor);
      zenith.value
        .copy(sample.hemiSkyColor)
        .multiplyScalar(sample.isNight ? 0.09 : 0.68);
    },
    dispose() {
      sky.dispose();
      domeMesh.geometry.dispose();
    },
  };
}

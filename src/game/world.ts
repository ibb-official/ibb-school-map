import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadDetail } from "./mineral";
import { CSM } from "three/examples/jsm/csm/CSM.js";
import { CAMPUSES } from "@/data/campuses";
import type { CampusId, QualityTier } from "@/data/types";

export async function loadWorld(
  campus: CampusId,
  signal: AbortSignal,
  progress: (p: number) => void,
) {
  const loader = new GLTFLoader();
  const url = CAMPUSES[campus].enhancedModelUrl;
  const onProgress = (e: ProgressEvent) => {
    if (e.total && !signal.aborted)
      progress(Math.round(6 + (e.loaded / e.total) * 48));
  };
  const wasm = await Promise.resolve()
    .then(() => WebAssembly.compile(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0)))
    .then(
      () => true,
      () => false,
    );
  signal.throwIfAborted();
  if (wasm) {
    try {
      const { MeshoptDecoder } =
        await import("three/examples/jsm/libs/meshopt_decoder.module.js");
      return {
        wasm,
        gltf: await loader
          .setMeshoptDecoder(MeshoptDecoder)
          .loadAsync(
            "/world/" + campus + ".glb?" + url.split("?")[1],
            onProgress,
          ),
      };
    } catch (error) {
      console.warn("改用原始 GLB", error);
    }
  }
  signal.throwIfAborted();
  return { wasm, gltf: await loader.loadAsync(url, onProgress) };
}

// Project the static sky atlas onto the ground, never onto roofs or raised floors.
export async function groundLight(
  root: T.Object3D,
  campus: CampusId,
  signal: AbortSignal,
  renderer: T.WebGLRenderer,
  wasm: boolean,
  high: boolean,
) {
  const response = await fetch("/world/" + campus + ".rgba", { signal });
  if (!response.ok) throw new Error("校园光照资源加载失败");
  const pixels = new Uint8Array(await response.arrayBuffer());
  if (pixels.length !== 256 * 256 * 4) throw new Error("校园光照资源尺寸异常");
  const detail = high ? await loadDetail(renderer, wasm) : null;
  if (detail) {
    detail.wrapS = detail.wrapT = T.RepeatWrapping;
    detail.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    detail.needsUpdate = true;
  }
  const texture = new T.DataTexture(pixels, 256, 256);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  const seen = new Set<T.MeshStandardMaterial>();
  root.traverse((o) => {
    if (
      !(o instanceof T.Mesh) ||
      !o.material.name.startsWith("Mat_PBR_") ||
      !o.material.name.match(
        /Tile|Asphalt|Track|Court|Grass|Brick|Slate|Qingzhuan|Stucco|GreyRib/,
      )
    )
      return;
    const mat: T.MeshStandardMaterial = o.material;
    const pos = o.geometry.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    const v = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      uv[2 * i] = (110 + v.x) / 192;
      uv[2 * i + 1] = (150 + v.z) / 192;
    }
    o.geometry.setAttribute("uv1", new T.BufferAttribute(uv, 2));
    if (seen.has(mat)) return;
    seen.add(mat);
    const old = mat.onBeforeCompile,
      key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + "-sky-atlas";
    mat.onBeforeCompile = (shader, r) => {
      old.call(mat, shader, r);
      shader.uniforms.campusBounce = { value: texture };
      if (detail) {
        shader.uniforms.mineral = { value: detail };
        shader.fragmentShader =
          "uniform sampler2D mineral;\n" +
          shader.fragmentShader.replace(
            "#include <roughnessmap_fragment>",
            `
         #include <roughnessmap_fragment>
         vec2 scaleUV=bounceUV.xy*192.0+bounceUV.z*vec2(0.43,0.87);
         float grit=texture2D(mineral,scaleUV*.35).r-.5;
         diffuseColor.rgb*=1.+grit*.27;
         roughnessFactor=clamp(roughnessFactor+grit*.19,.07,1.);`,
          );
      }
      shader.vertexShader =
        "varying vec3 bounceUV;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
       #include <project_vertex>
       bounceUV=vec3(uv1,(modelMatrix*vec4(transformed,1.)).y);`,
        );
      shader.fragmentShader =
        "uniform sampler2D campusBounce; varying vec3 bounceUV;\n" +
        shader.fragmentShader.replace(
          "#include <aomap_fragment>",
          `
       #include <aomap_fragment>
       vec3 atlas=texture2D(campusBounce,bounceUV.xy).rgb;
       reflectedLight.indirectDiffuse *= mix(vec3(1.),.45+.55*atlas,1.-smoothstep(.56,1.15,bounceUV.z));`,
        );
    };
    mat.defines = { ...mat.defines, USE_UV1: "" };
  });
  return {
    dispose() {
      texture.dispose();
      detail?.dispose();
    },
  };
}

export function cascades(
  root: T.Object3D,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  sun: T.DirectionalLight,
  quality: QualityTier,
) {
  const chunks = {
    lights_fragment_begin: T.ShaderChunk.lights_fragment_begin,
    lights_pars_begin: T.ShaderChunk.lights_pars_begin,
  };
  const count = quality === "ultra" ? 4 : 3;
  const csm = new CSM({
    parent: scene,
    camera,
    cascades: count,
    maxFar: 145,
    shadowMapSize: 2048,
    lightMargin: 75,
    lightFar: 360,
    shadowBias: -0.00015,
    mode: "custom",
    customSplitsCallback: (_, __, far, breaks) => {
      for (const distance of count === 4 ? [10, 32, 76, far] : [14, 48, far])
        breaks.push(distance / far);
    },
  });
  sun.visible = false;
  root.traverse((o) => {
    if (
      !(o instanceof T.Mesh) ||
      !o.material.isMeshStandardMaterial ||
      csm.shaders.has(o.material)
    )
      return;
    const mat: T.MeshStandardMaterial = o.material;
    const custom = mat.onBeforeCompile,
      key = mat.customProgramCacheKey();
    csm.setupMaterial(mat);
    const setup = mat.onBeforeCompile;
    mat.customProgramCacheKey = () => key + "-csm-" + count;
    mat.onBeforeCompile = (s, r) => {
      custom.call(mat, s, r);
      setup.call(mat, s, r);
    };
  });
  return {
    resize: () => csm.updateFrustums(),
    update() {
      camera.updateMatrixWorld();
      csm.lightDirection
        .subVectors(sun.target.position, sun.position)
        .normalize();
      csm.lights.forEach((l, i) => {
        l.color.copy(sun.color);
        l.intensity = sun.intensity;
        l.shadow.normalBias = 0.012 + 0.01 * i;
      });
      csm.update();
    },
    dispose() {
      for (const l of csm.lights) l.shadow.dispose();
      csm.remove();
      csm.dispose();
      Object.assign(T.ShaderChunk, chunks);
    },
  };
}

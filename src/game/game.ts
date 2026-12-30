import * as T from "three";
import { loadWorld, groundLight, cascades, finishFacades } from "./world";
import type { CampusId, QualityTier, WeatherMode } from "@/data/types";
import { CAMPUSES } from "@/data/campuses";
import { CAMPUS_LIGHTS } from "@/data/campusLights";
import { buildings, type Building } from "@/data/interiors";
import { VIEWS } from "@/data/explorer";
import { getPlacesByCampus } from "@/data/places";
import { LightingAndWeatherSystem } from "@/scene/lightingAndWeather";
import { AtmosphereSkySystem } from "@/scene/atmosphereSky";
import { PBRMaterialSystem } from "@/scene/pbrMaterialSystem";
import { computeSolarAtmosphere } from "@/scene/sunAstronomy";
import { Soundscape } from "./sound";
import { canopy } from "./canopy";
import { landscape } from "./landscape";
import { Controls, Mode } from "./controls";
import { collisionGeometry, createMotor, Player } from "./physics";

export interface Options {
  hour: number;
  weather: WeatherMode;
  quality: QualityTier;
  sound: boolean;
  stats: boolean;
}
export interface Hud {
  heading: number;
  fps: number;
  calls: number;
  motor: string;
  area: string;
  near: string;
  mode: Mode;
}
const weatherShade = {
  clear: 0,
  cloudy: 0.45,
  rainy: 0.85,
  misty: 0.55,
  snowy: 0.62,
};

export function release(root: T.Object3D) {
  const seen = new Set<T.Texture>();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    o.geometry.dispose();
    if (o instanceof T.InstancedMesh) o.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const value of Object.values(m)) {
        if (value instanceof T.Texture && !seen.has(value)) {
          seen.add(value);
          value.dispose();
          if (
            typeof ImageBitmap !== "undefined" &&
            value.image instanceof ImageBitmap
          )
            value.image.close();
        }
      }
      m.dispose();
    }
  });
}

export async function startGame(
  canvas: HTMLCanvasElement,
  campus: CampusId,
  options: Options,
  signal: AbortSignal,
  progress: (p: number) => void,
  notify: (data: Hud) => void,
  command: (key: string) => void,
) {
  const meta = CAMPUSES[campus];
  const places = getPlacesByCampus(campus);
  const gpu =
    new URLSearchParams(location.search).get("gpu") === "1" &&
    "gpu" in navigator
      ? await (await import("./webgpu")).experimental(canvas)
      : null;
  if (signal.aborted) {
    gpu?.renderer.dispose();
    gpu?.dispose();
    return;
  }
  const gl = gpu
    ? null
    : new T.WebGLRenderer({
        canvas,
        antialias: options.quality === "medium",
        powerPreference: "high-performance",
      });
  const renderer = gl ?? gpu!.renderer;
  const cleanup: (() => void)[] = [() => renderer.dispose()];
  function dispose() {
    while (cleanup.length) cleanup.pop()!();
  }
  signal.addEventListener("abort", dispose, { once: true });
  try {
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(65, 1, 0.055, 850);
    const quality = options.quality;
    const high = !!gl && (quality === "high" || quality === "ultra");
    renderer.shadowMap.enabled = quality !== "low";
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = high ? T.NoToneMapping : T.ACESFilmicToneMapping;
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        { low: 1, medium: 1.2, high: 1.4, ultra: 2 }[quality],
      ),
    );
    const fit = () => {
      const w = canvas.clientWidth,
        h = Math.max(1, canvas.clientHeight);
      camera.aspect = w / h;
      camera.fov = T.MathUtils.clamp(
        T.MathUtils.radToDeg(2 * Math.atan(1 / camera.aspect)),
        56,
        82,
      );
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    fit();
    progress(6);
    const { gltf, wasm } = await loadWorld(campus, signal, progress);
    const root = gltf.scene;
    if (signal.aborted) {
      release(root);
      return;
    }
    scene.add(root);
    cleanup.push(() => release(scene));
    const geo = collisionGeometry(root);
    cleanup.push(() => geo.dispose());
    progress(60);
    const motor = await createMotor(geo, wasm);
    if (signal.aborted) {
      motor.dispose();
      return;
    }
    cleanup.push(() => motor.dispose());
    const player = new Player(motor);
    const controls = new Controls(camera, player, canvas, command);
    cleanup.push(() => controls.dispose());
    const materials = new PBRMaterialSystem(
      gl ?? gpu!.renderer.getMaxAnisotropy(),
      quality,
    );
    cleanup.push(() => materials.dispose());
    const buckets = materials.upgradeLoadedScene(root);
    finishFacades(root, quality);
    const garden = landscape(campus, quality);
    const leaves = canopy(root, quality);
    cleanup.push(() => leaves.dispose());
    scene.add(garden.root, leaves.group);
    const atlas = gl
      ? await groundLight(root, campus, signal, gl, wasm, high)
      : null;
    if (signal.aborted) {
      atlas?.dispose();
      return;
    }
    cleanup.push(() => atlas?.dispose());
    const sky = gpu ?? new AtmosphereSkySystem(gl!);
    scene.add(sky.domeMesh);
    const lights = new LightingAndWeatherSystem(
      scene,
      campus,
      meta.defaultCameraTarget,
      CAMPUS_LIGHTS[campus],
      quality,
    );
    lights.setQuality(quality, gl?.capabilities.maxTextureSize ?? 2048);
    cleanup.push(() => {
      lights.dispose();
      sky.dispose();
    });
    progress(80);
    const postModule = high
      ? await import("@/scene/postProcessingPipeline")
      : null;
    if (signal.aborted) return;
    const post = postModule
      ? new postModule.PostProcessingPipeline(
          gl!,
          scene,
          camera,
          canvas.clientWidth,
          canvas.clientHeight,
          quality,
        )
      : null;
    if (post) cleanup.push(() => post.dispose());
    const shadows = high
      ? cascades(
          scene,
          scene,
          camera,
          lights.sunLight,
          quality,
          leaves.material,
        )
      : null;
    if (shadows) cleanup.push(() => shadows.dispose());
    const observer = new ResizeObserver(() => {
      fit();
      shadows?.resize();
      post?.setSize(canvas.clientWidth, canvas.clientHeight);
    });
    observer.observe(canvas);
    cleanup.push(() => observer.disconnect());
    const fog = new T.FogExp2(0xffffff, 0);
    scene.fog = fog;
    let inside: { scene: T.Scene; title: string; dispose: () => void } | null =
      null;
    let returnPoint = VIEWS[campus][0];
    function outside() {
      if (!inside) return;
      inside.dispose();
      inside = null;
      player.motor = motor;
      controls.spawn(returnPoint);
    }
    cleanup.push(outside);
    function position() {
      return {
        name: "室外",
        feet: player.feet.toArray() as [number, number, number],
        yaw: controls.yaw,
      };
    }
    async function visit(building: Building, level: number) {
      const { createFloor } = await import("./interior");
      signal.throwIfAborted();
      const floor = createFloor(building, level);
      // Small, self-contained interiors use the same JS capsule solver on all platforms.
      const indoorMotor = await createMotor(floor.geometry, false);
      const dispose = () => {
        indoorMotor.dispose();
        floor.geometry.dispose();
        release(floor.scene);
      };
      if (signal.aborted) {
        dispose();
        return;
      }
      if (!inside) returnPoint = position();
      inside?.dispose();
      inside = { scene: floor.scene, title: floor.title, dispose };
      player.motor = indoorMotor;
      controls.spawn({
        name: floor.title,
        feet: [0, 0.05, 0],
        yaw: Math.PI / 2 - 0.19,
      });
    }
    let index = 0;
    function spawn(i: number) {
      outside();
      index = i;
      controls.spawn(VIEWS[campus][i]);
    }
    spawn(0);
    let playing = false,
      elapsed = 0,
      last = performance.now(),
      report = last,
      frames = 0,
      raf = 0;
    const audio = new Soundscape();
    cleanup.push(() => audio.dispose());
    const start = (mode: Mode) => {
      if (options.sound) audio.start();
      playing = true;
      controls.mode = mode;
      controls.active = true;
      controls.update(0);
      controls.lock();
    };
    const pause = () => {
      controls.pause();
      audio.pause();
    };
    let snap = false;
    function frame(now: number) {
      if (signal.aborted) return;
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.15));
      last = now;
      if (!document.hidden && (controls.active || !playing || snap)) {
        elapsed += dt;
        if (!playing) {
          if (campus === "west") {
            camera.position.set(
              1.6 + Math.sin(elapsed * 0.085) * 1.4,
              9.6,
              -29,
            );
            camera.lookAt(-20, 6.3, -56);
          } else {
            camera.position.set(29, 8, -12 + Math.sin(elapsed * 0.085) * 1.4);
            camera.lookAt(-12, 4, 12);
          }
        } else {
          controls.update(dt);
          const impact = player.takeImpact();
          if (options.sound)
            audio.update(
              player.feet,
              player.grounded && controls.mode === "walk",
              options.weather,
              campus,
              !!inside,
              impact,
            );
          if (
            player.feet.y < -1.5 ||
            Math.abs(player.feet.x) > 160 ||
            Math.abs(player.feet.z) > 190
          )
            spawn(index);
        }
        const sample = computeSolarAtmosphere(options.hour, options.weather);
        fog.color.copy(sample.fogColor);
        fog.density = sample.fogDensity;
        garden.update(camera);
        if (!inside) leaves.update(camera);
        sky.domeMesh.position.copy(camera.position);
        sky.update(sample, weatherShade[options.weather], elapsed, scene);
        materials.tick(
          elapsed,
          sample.wetness,
          sample.snowCoverage,
          sample.windStrength,
          sample.nightFactor,
          buckets.waterMaterials,
        );
        lights.update(
          sample,
          options.hour,
          options.weather,
          buckets,
          dt,
          elapsed,
          false,
        );
        shadows?.update();
        renderer.toneMappingExposure = sample.exposure;
        if (inside) {
          renderer.toneMapping = T.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1;
          renderer.render(inside.scene, camera);
          renderer.toneMapping = high
            ? T.NoToneMapping
            : T.ACESFilmicToneMapping;
        } else if (post) {
          post.updateFrame(
            sample.wetness,
            sample.nightFactor,
            sample.twilightGlow,
          );
          post.render(dt);
        } else renderer.render(scene, camera);
        if (snap) {
          snap = false;
          canvas.toBlob((blob) => {
            if (!blob) return;
            const a = document.createElement("a");
            a.download = "campus-" + campus + "-" + Date.now() + ".png";
            a.href = URL.createObjectURL(blob);
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 3000);
          });
        }
        frames++;
        if (now - report >= 350) {
          const door = buildings[campus].find(
            (b) =>
              Math.hypot(
                camera.position.x - b.portal[0],
                camera.position.z - b.portal[1],
              ) < 3.3 && camera.position.y < 3.8,
          );
          const nearest = places.reduce((a, b) => (dist(a) < dist(b) ? a : b));
          function dist(p: (typeof places)[number]) {
            return Math.hypot(
              camera.position.x - p.position[0],
              camera.position.z - p.position[2],
            );
          }
          notify({
            heading: (360 - (T.MathUtils.radToDeg(controls.yaw) % 360)) % 360,
            mode: controls.mode,
            fps: Math.round((frames * 1000) / (now - report)),
            calls: renderer.info.render.calls,
            motor: player.motor.name + (gpu ? " · GPU 预览" : ""),
            area: inside?.title ?? nearest.shortName,
            near: inside
              ? "floor"
              : door
                ? "door/" + door.id
                : dist(nearest) < 8
                  ? nearest.id
                  : "",
          });
          report = now;
          frames = 0;
        }
      }
      raf = requestAnimationFrame(frame);
    }
    cleanup.push(() => cancelAnimationFrame(raf));
    frame(performance.now());
    progress(100);
    return {
      controls,
      start,
      pause,
      spawn,
      visit,
      outside,
      reset: () => spawn(index),
      photo: () => {
        snap = true;
      },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
export type Game = NonNullable<Awaited<ReturnType<typeof startGame>>>;

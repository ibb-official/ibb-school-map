import * as T from "three";
import { programs, type Building, type Style } from "@/data/interiors";
import { collisionGeometry } from "./physics";

// A fictional modular floor. Doors always face the central public gallery.
// Batch the visible surfaces by material, leaving only the large solids in physics.
export function createFloor(building: Building, level: number) {
  const theme = building.floors[level];
  const scene = new T.Scene(),
    solids = new T.Group();
  scene.background = new T.Color(0xbacdd3);
  const cube = new T.BoxGeometry();
  const pin = new T.Object3D();
  const batches = new Map<number, T.Matrix4[]>();
  const white = 0xe9e6d9,
    wood = theme === "gallery" ? 0x975332 : 0xc59462,
    steel = 0x465454;
  const accents = [0x38685d, 0x315472, 0x953f30, 0x556343, 0x99642d];
  const accent = accents[(level + building.id.charCodeAt(3)) % accents.length];
  const solidMaterial = new T.MeshBasicMaterial();
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    solid = false,
    rotation = 0,
  ) {
    pin.position.set(x, y + h / 2, z);
    pin.scale.set(w, h, d);
    pin.rotation.y = rotation;
    pin.updateMatrix();
    if (!batches.has(color)) batches.set(color, []);
    batches.get(color)!.push(pin.matrix.clone());
    if (solid) {
      const mesh = new T.Mesh(cube, solidMaterial);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(pin.matrix);
      solids.add(mesh);
    }
  }
  const lamps = 0xfff5da,
    glass = 0xd7edff;
  const length = theme === "dining" || theme === "gallery" ? 16 : 24;
  const half = length / 2;
  const depth = 8.8;
  box(0, -0.2, 0, length, 0.2, 18, 0xb4aa98, true);
  box(0, 3.6, 0, length, 0.15, 18, white, true);
  for (let i = -half; i < half; i++)
    box(i, 0.001, 0, 0.008, 0.003, 18, 0x877f73);
  for (let i = -8; i < 9; i++) box(0, 0.001, i, length, 0.003, 0.009, 0x877f73);
  for (const s of [-1, 1]) {
    box(s * half, 0, 0, 0.2, 3.6, 18, white, true);
    box(0, 0, s * depth, length, 3.6, 0.18, white, true);
    box(s * (half - 0.11), 0, 0, 0.05, 0.18, 18, accent);
    box(0, 0, s * (depth - 0.11), length, 0.17, 0.06, accent);
    for (let x = -half + 8; x < half; x += 8)
      box(x, 0, s * 5.3, 0.17, 3.6, 7.05, white, true);
  }
  function plaque(text: string, x: number, z: number, s: number) {
    if (typeof document === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#1d393b";
    ctx.fillRect(0, 0, 512, 112);
    ctx.fillStyle = "#fbf2d9";
    ctx.font = "bold 43px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, 256, 72);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const sign = new T.Mesh(
      new T.PlaneGeometry(1.64, 0.36),
      new T.MeshBasicMaterial({ map }),
    );
    sign.position.set(x, 2.75, z);
    sign.rotation.y = s < 0 ? 0 : Math.PI;
    scene.add(sign);
  }
  function table(x: number, z: number, width: number, style: Style) {
    box(
      x,
      0.73,
      z,
      width,
      0.08,
      0.75,
      style === "science" ? 0x536773 : wood,
      true,
    );
    for (const dx of [-1, 1])
      for (const dz of [-1, 1])
        box(
          x + dx * (width / 2 - 0.09),
          0,
          z + dz * 0.27,
          0.055,
          0.73,
          0.055,
          steel,
        );
    if (style === "science") {
      box(x, 0.81, z, 0.18, 0.25, 0.19, 0x7eafbf);
      box(x, 1.06, z, 0.08, 0.14, 0.08, 0x90c8ce);
      box(x + 0.4, 0.81, z, 0.15, 0.4, 0.15, 0x92aa89);
    } else if (style !== "dining") {
      box(x, 0.81, z, 0.32, 0.021, 0.25, 0xf3e7cf, false, 0.23);
      box(x + 0.21, 0.81, z, 0.014, 0.015, 0.2, accent, false, -0.26);
    }
    box(x, 0.43, z + 0.61, 0.47, 0.065, 0.44, accent);
    box(x, 0.46, z + 0.8, 0.47, 0.44, 0.055, accent);
    for (const dx of [-0.18, 0.18])
      for (const dz of [0.45, 0.77])
        box(x + dx, 0, z + dz, 0.04, 0.43, 0.04, steel);
  }
  let room = 0;
  for (let x = -half + 4; x < half; x += 8)
    for (const s of [-1, 1]) {
      room++;
      const z = s * 1.85;
      const style: Style = room === 2 && theme === "class" ? "library" : theme;
      const offset = room % 3 === 0 ? -1.5 : 0;
      for (const side of [-1, 1]) {
        const w = 3.15 - side * offset,
          center = x + offset + side * (0.85 + w * 0.5);
        box(center, 0, z, w, 3.6, 0.16, white, true);
        box(center, 0.02, z - s * 0.09, w, 0.96, 0.035, accent);
        box(center, 1, z - s * 0.1, w, 0.05, 0.055, wood);
        box(x + offset + side * 0.85, 0, z, 0.1, 2.46, 0.25, wood);
      }
      box(x + offset, 2.46, z, 1.8, 1.14, 0.18, white, true);
      box(x + offset, 2.4, z, 1.8, 0.08, 0.25, wood);
      plaque(
        String((level + 1) * 100 + room) + "  " + programs[style],
        x + offset,
        z - s * 0.105,
        s,
      );
      for (const dx of [-2.45, 0, 2.45]) {
        box(x + dx, 0.93, s * 8.67, 2.28, 2.14, 0.05, glass);
        box(x + dx, 0.88, s * 8.54, 2.4, 0.09, 0.33, wood);
        for (const a of [-1, 0, 1])
          box(x + dx + a * 1.1, 0.93, s * 8.6, 0.055, 2.16, 0.08, steel);
        box(x + dx, 2.46, s * 8.6, 2.3, 0.045, 0.08, steel);
      }
      for (const a of [-1, 1]) {
        box(x + a * 1.8, 3.48, 5.25 * s, 2.6, 0.06, 0.33, lamps);
        box(x + a * 1.8, 3.54, 5.25 * s, 2.7, 0.06, 0.42, steel);
      }
      if (style === "library") {
        for (const dx of [-3.45, 3.45]) {
          box(x + dx, 0, 5.2 * s, 0.6, 2.54, 5.2, wood, true);
          for (let shelf = 0; shelf < 6; shelf++) {
            box(x + dx, 0.06 + shelf * 0.4, s * 5.2, 0.75, 0.05, 5.35, steel);
            for (let book = 0; book < 41; book++) {
              const k = (book * 7 + shelf * 11 + level) % 17;
              box(
                x + dx - Math.sign(dx) * 0.2,
                0.11 + shelf * 0.4,
                s * (2.76 + book * 0.122),
                0.33,
                0.23 + 0.006 * k,
                0.109,
                accents[k % 5],
              );
            }
          }
        }
        for (const a of [-1, 1])
          for (const dz of [4, 6]) table(x + a * 1.38, s * dz, 1.85, style);
      } else if (style === "gallery") {
        for (const a of [-1, 1])
          for (const dz of [3.2, 5.4, 7.6]) {
            box(x + a * 3.84, 1, s * dz, 0.14, 1.52, 1.55, wood);
            box(x + a * 3.74, 1.08, s * dz, 0.08, 1.36, 1.39, white);
            for (let i = 0; i < 6; i++)
              box(
                x + a * 3.68,
                1.16,
                s * (dz - 0.49 + 0.19 * i),
                0.05,
                0.25 + Math.sin(i * 2 + room) ** 2 * 0.94,
                0.16,
                accents[(i + level) % 5],
              );
          }
        box(x, 0, s * 5.6, 1.4, 0.91, 1.4, white, true);
        for (let i = 0; i < 9; i++)
          box(
            x,
            0.91 + i * 0.12,
            s * 5.6,
            1.05,
            0.115,
            0.72,
            wood,
            false,
            i * 0.26,
          );
      } else {
        if (style !== "dining") {
          box(x + 3.85, 0.86, s * 5.22, 0.12, 1.65, 4.3, wood);
          box(x + 3.77, 0.93, s * 5.22, 0.05, 1.51, 4.16, 0x20483d);
        }
        for (const dx of [-2.55, -0.55, 1.45])
          for (const dz of [3.35, 5.18, 7.05]) {
            if (style === "studio") {
              box(x + dx, 0.9, s * dz, 0.94, 0.94, 0.05, white, true);
              box(x + dx, 0, s * dz, 0.09, 2, 0.09, wood);
              box(x + dx, 0.87, s * dz, 1.2, 0.06, 0.3, wood);
              box(x + dx, 1.1, s * dz + 0.04, 0.62, 0.45, 0.04, accent);
            } else
              table(x + dx, s * dz, style === "dining" ? 1.55 : 1.05, style);
          }
      }
    }
  for (let i = -half + 2; i < half; i += 4)
    box(i, 3.52, 0, 0.35, 0.07, 1.65, lamps);
  for (const side of [-1, 1]) {
    box(side * (half - 0.15), 0, 0, 0.15, 2.5, 2.2, steel);
    box(side * (half - 0.24), 0.08, 0, 0.04, 2.34, 2, 0x92a4a1);
    box(side * (half - 0.28), 0.08, 0, 0.03, 2.34, 0.035, steel);
  }
  const finishes = new Map<number, string>([
    [0xb4aa98, "plaza_tile"],
    [wood, "wood"],
    [white, "stucco"],
  ]);
  for (const [color, items] of batches) {
    const mat = new T.MeshStandardMaterial({
      color,
      roughness: color === steel ? 0.34 : 0.74,
      metalness: color === steel ? 0.35 : 0,
    });
    const folder = finishes.get(color);
    if (folder && typeof document !== "undefined") {
      const loader = new T.TextureLoader();
      const map = loader.load("/textures/pbr/" + folder + "/albedo.webp");
      map.colorSpace = T.SRGBColorSpace;
      const normal = loader.load("/textures/pbr/" + folder + "/normal.webp");
      for (const tex of [map, normal]) {
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        if (folder === "plaza_tile") tex.repeat.set(length / 3, 6);
        if (folder === "stucco") tex.repeat.set(3, 1);
      }
      mat.map = map;
      mat.normalMap = normal;
      mat.normalScale.setScalar(0.38);
      mat.color
        .lerp(new T.Color(0xffffff), 0.6)
        .multiplyScalar(folder === "plaza_tile" ? 2.4 : 1.42);
    }
    if (color === glass || color === lamps) {
      mat.emissive.setHex(color);
      mat.emissiveIntensity = color === glass ? 1.15 : 2.75;
    }
    const mesh = new T.InstancedMesh(cube, mat, items.length);
    items.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  scene.add(new T.HemisphereLight(0xf7faff, 0xffdfbf, 1.58));
  for (const s of [-1, 1]) {
    const light = new T.PointLight(0xffefd2, 24, 14, 1.6);
    light.position.set(s * half * 0.48, 3.1, 0);
    scene.add(light);
  }
  // Soft contact under furnishings without a separate shadow map per room.
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 384;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(512 / length, 384 / 18);
    ctx.translate(length / 2, 9);
    ctx.fillStyle = "rgba(26,19,11,.24)";
    ctx.shadowBlur = 10;
    ctx.shadowColor = "rgba(25,16,12,.9)";
    for (const object of solids.children) {
      const m = object.matrix.elements;
      if (m[13] < 2 && (m[5] > 0.2 || m[13] > 0.4)) {
        ctx.fillRect(m[12] - m[0] / 2, m[14] - m[10] / 2, m[0], m[10]);
      }
    }
    const plane = new T.Mesh(
      new T.PlaneGeometry(length, 18),
      new T.MeshBasicMaterial({
        map: new T.CanvasTexture(canvas),
        transparent: true,
        depthWrite: false,
      }),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.006;
    scene.add(plane);
  }
  const mainLight = new T.DirectionalLight(0xfff4de, 1.25);
  mainLight.position.set(-5, 8, 6);
  scene.add(mainLight);
  const geometry = collisionGeometry(solids);
  solidMaterial.dispose();
  return {
    scene,
    geometry,
    title: building.title + " · " + (level + 1) + "F " + programs[theme],
  };
}

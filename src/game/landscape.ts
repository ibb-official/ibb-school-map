import * as T from "three";
import type { CampusId, QualityTier } from "@/data/types";
import { gardens } from "@/data/gardens";

// Instances are grouped by garden so the GPU can cull whole beds independently.
export function landscape(campus: CampusId, quality: QualityTier) {
  const root = new T.Group();
  root.name = "Seasonal landscape";
  const far = quality === "low" ? 16 : quality === "medium" ? 34 : 54;
  const patches: { group: T.Group; center: T.Vector3 }[] = [];
  let seed = 166;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const grass = new T.BufferGeometry();
  grass.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -0.013, 0, 0, 0.013, 0, 0, -0.009, 0.08, 0.014, 0.009, 0.08, 0.014, 0,
        0.14, 0.058,
      ],
      3,
    ),
  );
  grass.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  grass.computeVertexNormals();
  const leaf = new T.OctahedronGeometry(1);
  const bark = new T.CylinderGeometry(0.035, 0.13, 1, 7);
  const mat = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.89,
  });
  const clone = new T.Object3D();
  const color = new T.Color();
  for (const bed of gardens[campus]) {
    const [x0, x1, z0, z1, y] = bed.bounds;
    const group = new T.Group();
    const center = new T.Vector3((x0 + x1) / 2, y, (z0 + z1) / 2);
    const blades = Math.round(
      (x1 - x0) *
        (z1 - z0) *
        { low: 3, medium: 20, high: 52, ultra: 95 }[quality],
    );
    const plants = new T.InstancedMesh(grass, mat, blades);
    let n = 0;
    for (let i = 0; i < blades; i++) {
      const x = x0 + rand() * (x1 - x0),
        z = z0 + rand() * (z1 - z0);
      if (bed.skip(x, z)) continue;
      clone.position.set(x, y - 0.01, z);
      clone.rotation.set(0, rand() * 6.28, rand() * 0.6 - 0.3);
      clone.scale.setScalar(0.25 + rand() * 0.58 + 0.14 * Math.sin(x * 2 + z));
      clone.updateMatrix();
      plants.setMatrixAt(n, clone.matrix);
      plants.setColorAt(
        n++,
        color.setHSL(
          0.205 + rand() * 0.044,
          0.24 + rand() * 0.21,
          0.18 + rand() * 0.18,
        ),
      );
    }
    plants.count = n;
    plants.receiveShadow = true;
    group.add(plants);
    const roots = new T.InstancedMesh(bark, mat, bed.trees.length * 7);
    const litter = new T.InstancedMesh(leaf, mat, bed.trees.length * 110);
    let count = 0,
      rootsCount = 0;
    for (const [x, z] of bed.trees) {
      for (let i = 0; i < 7; i++) {
        const angle = i * 0.898 + rand() * 0.5;
        clone.rotation.set(0, angle, -1.24, "YXZ");
        clone.position.set(
          x + Math.cos(angle) * 0.41,
          y + 0.077,
          z - Math.sin(angle) * 0.41,
        );
        clone.scale.set(1, 0.72 + rand() * 0.27, 1);
        clone.updateMatrix();
        roots.setMatrixAt(rootsCount, clone.matrix);
        roots.setColorAt(rootsCount++, color.setHex(0x514132));
      }
      for (let i = 0; i < 110; i++) {
        const a = rand() * Math.PI * 2,
          r = 0.26 + rand() ** 2 * 3.2;
        clone.position.set(
          x + Math.cos(a) * r,
          y + 0.016 + rand() * 0.008,
          z + Math.sin(a) * r,
        );
        clone.rotation.set(0.05, rand() * 6, 0.02);
        clone.scale.set(0.022 + rand() * 0.023, 0.008, 0.04 + rand() * 0.036);
        clone.updateMatrix();
        litter.setMatrixAt(count, clone.matrix);
        litter.setColorAt(
          count++,
          color.setHSL(0.075 + rand() * 0.13, 0.35, 0.2 + rand() * 0.22),
        );
      }
    }
    roots.receiveShadow = roots.castShadow = litter.receiveShadow = true;
    group.add(roots, litter);
    root.add(group);
    patches.push({ group, center });
  }
  return {
    root,
    update(camera: T.Camera) {
      for (const { group, center } of patches) {
        const dist = center.distanceTo(camera.position);
        group.visible = dist < far + 20;
        group.children[0].visible = dist < far;
      }
    },
  };
}

import * as T from "three";
import type { QualityTier } from "@/data/types";

// Extract the axes of existing foliage cards. New leaves follow the source canopy,
// so tree species and placement still belong to the authored model.
interface Branch {
  center: T.Vector3;
  side: T.Vector3;
  top: T.Vector3;
  species: string;
}
interface Sector {
  branches: Branch[];
  bounds: T.Box3;
  seed: number;
  mesh?: T.InstancedMesh;
}
export function canopy(source: T.Object3D, quality: QualityTier) {
  const cells = new Map<string, Sector>();
  const density = { low: 0, medium: 6, high: 15, ultra: 24 }[quality];
  const group = new T.Group();
  const blade = new T.BufferGeometry();
  blade.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        0, 0, 0, -0.35, 0.04, 0.28, 0.35, 0.04, 0.28, -0.38, 0.09, 0.67, 0.38,
        0.09, 0.67, 0, -0.045, 1, 0, 0.17, 0.5,
      ],
      3,
    ),
  );
  blade.setIndex([0, 1, 6, 0, 6, 2, 1, 3, 6, 2, 6, 4, 3, 5, 6, 4, 6, 5]);
  blade.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.73,
  });
  source.traverse((o) => {
    if (
      !density ||
      !(o instanceof T.Mesh) ||
      !o.material.name.startsWith("Mat_Foliage_")
    )
      return;
    const {
      index,
      attributes: { position },
    } = o.geometry;
    if (!index) return;
    const vertex = (i: number) =>
      new T.Vector3()
        .fromBufferAttribute(position, index.getX(i))
        .applyMatrix4(o.matrixWorld);
    for (let i = 0; i + 5 < index.count; i += 6) {
      const a = vertex(i),
        b = vertex(i + 1),
        c = vertex(i + 2);
      const side = b.clone().sub(a).multiplyScalar(0.5),
        top = c.clone().sub(b).multiplyScalar(0.5);
      if (side.length() > 4 || top.length() > 4 || Math.abs(top.y) < 0.16)
        continue;
      const center = a.add(c).multiplyScalar(0.5);
      const x = Math.floor(center.x / 14),
        z = Math.floor(center.z / 14);
      const key = x + "," + z;
      let cell = cells.get(key);
      if (!cell) {
        cell = {
          branches: [],
          bounds: new T.Box3(),
          seed: Math.imul(x + 76, 4231) + z,
        };
        cells.set(key, cell);
      }
      cell.branches.push({ center, side, top, species: o.material.name });
      cell.bounds.expandByPoint(center);
    }
  });
  function populate(cell: Sector) {
    let seed = cell.seed;
    const random = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const total = Math.min(12000, cell.branches.length * density);
    const mesh = new T.InstancedMesh(blade, material, total);
    const transform = new T.Object3D(),
      color = new T.Color();
    for (let i = 0; i < total; i++) {
      const b = cell.branches[i % cell.branches.length];
      const pine = b.species.endsWith("Pine"),
        gold = b.species.endsWith("Ginkgo");
      const angle = random() * Math.PI * 2,
        r = Math.sqrt(random()) * 0.89;
      transform.position
        .copy(b.center)
        .addScaledVector(b.side, r * Math.cos(angle))
        .addScaledVector(b.top, r * Math.sin(angle));
      transform.rotation.set(
        random() * 1.8 - 0.9,
        random() * Math.PI * 2,
        random() - 0.5,
      );
      transform.scale.set(pine ? 0.035 : 0.093, 0.08, 0.08 + random() * 0.123);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(
        i,
        color.setHSL(
          (gold ? 0.104 : pine ? 0.275 : 0.209) + random() * 0.045,
          0.39 + random() * 0.25,
          0.19 + random() * 0.19,
        ),
      );
    }
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    group.add(mesh);
    cell.mesh = mesh;
  }
  return {
    group,
    material,
    update(camera: T.Camera) {
      let made = 0;
      for (const cell of cells.values()) {
        const d = cell.bounds.distanceToPoint(camera.position);
        if (!cell.mesh && d < 28 && made < 2) {
          populate(cell);
          made++;
        }
        if (!cell.mesh) continue;
        if (d > 40) {
          group.remove(cell.mesh);
          cell.mesh.dispose();
          cell.mesh = undefined;
        } else {
          cell.mesh.count = Math.floor(
            cell.mesh.instanceMatrix.count *
              T.MathUtils.smoothstep(30 - d, 0, 18),
          );
          cell.mesh.visible = cell.mesh.count > 0;
        }
      }
    },
    dispose() {
      for (const o of group.children)
        if (o instanceof T.InstancedMesh) o.dispose();
      group.clear();
      cells.clear();
      material.dispose();
      blade.dispose();
    },
  };
}

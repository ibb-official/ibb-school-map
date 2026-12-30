import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Line3,
  Mesh,
  Object3D,
  Vector3,
} from "three";
import { MeshBVH } from "three-mesh-bvh";
import type Rapier from "@dimforge/rapier3d-compat";

const radius = 0.3;
export const standing = 1.75;
const crouched = 1.15;
const step = 0.22;
export const tick = 1 / 60;

// Bake world transforms, including each GLB node's independent quantization scale.
// Keep doorways open. Ignore leaf cards, lettering, shallow interior proxies and lights.
export function collisionGeometry(root: Object3D) {
  const coords: number[] = [],
    indices: number[] = [];
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    cross = new Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse((obj) => {
    if (!(obj instanceof Mesh) || obj.userData.decorative) return;
    const name = obj.material.name || "";
    if (
      /Foliage|IntLight|IntGlow|Mat_Int_|Hatch|DetailsAlpha|Lamp|Waterfall|Plaque|LED|Signage/.test(
        name,
      )
    )
      return;
    const {
      index,
      attributes: { position },
    } = obj.geometry;
    const read = (i: number, v: Vector3) =>
      v
        .fromBufferAttribute(position, index ? index.getX(i) : i)
        .applyMatrix4(obj.matrixWorld);
    const offset = coords.length / 3;
    for (let i = 0; i < position.count; i++) {
      a.fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld);
      coords.push(a.x, a.y, a.z);
    }
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      read(i, a);
      read(i + 1, b);
      read(i + 2, c);
      if (Math.min(a.y, b.y, c.y) > 24 || Math.max(a.y, b.y, c.y) < -0.1)
        continue;
      if (cross.crossVectors(b.sub(a), c.sub(a)).lengthSq() < 1e-8) continue;
      for (let j = i; j < i + 3; j++)
        indices.push(offset + (index ? index.getX(j) : j));
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(coords, 3));
  geo.setIndex(indices);
  return geo;
}

export interface Motor {
  readonly name: string;
  move(feet: Vector3, delta: Vector3, height: number): boolean;
  dispose(): void;
}

let init: Promise<typeof Rapier> | undefined;
export async function createMotor(
  geo: BufferGeometry,
  wasm = true,
): Promise<Motor> {
  if (
    wasm &&
    typeof WebAssembly !== "undefined" &&
    WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]))
  ) {
    try {
      init ??= import("@dimforge/rapier3d-compat").then(
        async ({ default: R }) => {
          await R.init();
          return R;
        },
      );
      return rapierMotor(await init, geo);
    } catch (error) {
      console.warn("Rapier 不可用，改用本地 BVH 碰撞", error);
    }
  }
  return bvhMotor(geo);
}
function rapierMotor(R: typeof Rapier, geo: BufferGeometry): Motor {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  try {
    const landscape = R.ColliderDesc.trimesh(
      new Float32Array(geo.attributes.position.array),
      new Uint32Array(geo.index!.array),
      R.TriMeshFlags.MERGE_DUPLICATE_VERTICES |
        R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES |
        R.TriMeshFlags.FIX_INTERNAL_EDGES,
    );
    world.createCollider(landscape);
    const player = world.createCollider(
      R.ColliderDesc.capsule(standing / 2 - radius, radius),
    );
    const controller = world.createCharacterController(0.012);
    controller.enableAutostep(step, 0.15, false);
    controller.enableSnapToGround(0.18);
    controller.setMaxSlopeClimbAngle(Math.PI / 4);
    controller.setMinSlopeSlideAngle(Math.PI * 0.28);
    world.step();
    let last = standing;
    return {
      name: "Rapier",
      move(feet, delta, h) {
        if (last !== h) {
          player.setHalfHeight(h / 2 - radius);
          last = h;
        }
        player.setTranslation({ x: feet.x, y: feet.y + h / 2, z: feet.z });
        controller.computeColliderMovement(
          player,
          delta,
          undefined,
          undefined,
          (other) => other.handle !== player.handle,
        );
        const d = controller.computedMovement();
        feet.x += d.x;
        feet.y += d.y;
        feet.z += d.z;
        return controller.computedGrounded();
      },
      dispose: () => world.free(),
    };
  } catch (e) {
    world.free();
    throw e;
  }
}

// JS fallback for browsers whose document policy blocks WebAssembly.
function bvhMotor(geo: BufferGeometry): Motor {
  const bvh = new MeshBVH(geo);
  const bounds = new Box3(),
    line = new Line3(),
    hit = new Vector3(),
    point = new Vector3(),
    normal = new Vector3();
  const original = new Vector3(),
    blocked = new Vector3();
  function resolve(feet: Vector3, h: number) {
    let floor = false;
    for (let n = 0; n < 4; n++) {
      line.start.copy(feet);
      line.start.y += radius;
      line.end.copy(feet);
      line.end.y += h - radius;
      bounds.set(line.start, line.end).expandByScalar(radius);
      let depth = 0;
      bvh.shapecast({
        intersectsBounds: (b) => b.intersectsBox(bounds),
        intersectsTriangle: (t) => {
          const dist = t.closestPointToSegment(line, hit, point);
          if (dist >= radius || dist < 1e-8) return;
          normal.subVectors(point, hit).divideScalar(dist);
          // Resolve steep curb edges horizontally. Otherwise walking into a wall
          // can repeatedly push the capsule upward and trigger false landings.
          if (normal.y > 0.7) floor = true;
          else if (normal.y > 0) {
            normal.y = 0;
            normal.multiplyScalar(1 / normal.lengthSq());
          }
          const push = radius - dist + 0.00001;
          line.start.addScaledVector(normal, push);
          line.end.addScaledVector(normal, push);
          depth = Math.max(depth, push);
        },
      });
      feet.copy(line.start);
      feet.y -= radius;
      if (depth < 0.0001) break;
    }
    return floor;
  }
  let grounded = false;
  return {
    name: "BVH",
    move(feet, d, h) {
      original.copy(feet);
      feet.add(d);
      let floor = resolve(feet, h);
      if (
        grounded &&
        d.y <= 0 &&
        Math.hypot(feet.x - original.x - d.x, feet.z - original.z - d.z) > 0.002
      ) {
        blocked.copy(feet);
        feet.copy(original);
        feet.y += step;
        resolve(feet, h);
        feet.x += d.x;
        feet.z += d.z;
        resolve(feet, h);
        feet.y -= step + 0.008;
        const stepped = resolve(feet, h);
        if (
          stepped &&
          feet.y - original.y <= step + 0.002 &&
          feet.dot(d) > blocked.dot(d)
        )
          floor = true;
        else feet.copy(blocked);
      }
      grounded = floor;
      return floor;
    },
    dispose() {},
  };
}

export class Player {
  feet = new Vector3();
  height = standing;
  grounded = false;
  velocity = 0;
  private contact = false;
  private impactSpeed = 0;
  takeImpact() {
    const speed = this.impactSpeed;
    this.impactSpeed = 0;
    return speed;
  }
  private readonly delta = new Vector3();
  private readonly trial = new Vector3();
  constructor(public motor: Motor) {}
  warp(x: number, y: number, z: number) {
    this.feet.set(x, y, z);
    this.contact = false;
    this.impactSpeed = 0;
    this.velocity = 0;
    this.grounded = false;
    this.height = standing;
  }
  advance(x: number, z: number, jump: boolean, duck: boolean) {
    if (duck) this.height = crouched;
    else if (this.height !== standing) {
      // Sweep the shorter capsule upward before allowing it to stand.
      this.trial.copy(this.feet);
      for (let i = 0; i < 6; i++)
        this.motor.move(this.trial, this.delta.set(0, 0.1, 0), crouched);
      if (this.trial.y - this.feet.y > 0.599) this.height = standing;
    }
    if (jump && this.grounded) this.velocity = 3.05;
    this.velocity = Math.max(-25, this.velocity - 9.81 * tick);
    const { x: beforeX, y, z: beforeZ } = this.feet;
    const airborne = !this.grounded;
    this.grounded = this.motor.move(
      this.feet,
      this.delta.set(x * tick, this.velocity * tick, z * tick),
      this.height,
    );
    // Only sound the initial contact, even while the key is held against a wall.
    const lost = Math.hypot(
      x - (this.feet.x - beforeX) / tick,
      z - (this.feet.z - beforeZ) / tick,
    );
    if (!this.contact && lost > 1.25 && Math.hypot(x, z) > 1.25)
      this.impactSpeed = Math.max(this.impactSpeed, lost);
    this.contact = lost > 0.55;
    if (airborne && this.grounded && this.velocity < -2.1)
      this.impactSpeed = Math.max(this.impactSpeed, -this.velocity);
    if (
      (this.grounded && this.velocity < 0) ||
      (this.velocity > 0 && this.feet.y - y < 0.4 * this.velocity * tick)
    )
      this.velocity = 0;
  }
}

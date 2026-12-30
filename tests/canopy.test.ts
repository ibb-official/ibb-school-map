import { test } from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, InstancedMesh } from "three";
import { readModel } from "../scripts/read-model";
import { canopy } from "../src/game/canopy";
import { VIEWS } from "../src/data/explorer";

for (const campus of ["west", "east"] as const)
  test(campus + " streams nearby foliage", async () => {
    const scene = await readModel(campus);
    scene.updateMatrixWorld(true);
    const leaves = canopy(scene, "high"),
      camera = new PerspectiveCamera();
    const low = canopy(scene, "low");
    let peak = 0;
    for (const v of VIEWS[campus]) {
      camera.position.set(...v.feet);
      leaves.update(camera);
      low.update(camera);
      for (const mesh of leaves.group.children) {
        assert.ok(mesh instanceof InstancedMesh && mesh.count <= 12000);
        peak = Math.max(peak, mesh.count);
      }
    }
    assert.ok(peak > 0);
    assert.equal(low.group.children.length, 0);
    camera.position.set(300, 30, 300);
    leaves.update(camera);
    assert.equal(leaves.group.children.length, 0);
    leaves.dispose();
    low.dispose();
  });

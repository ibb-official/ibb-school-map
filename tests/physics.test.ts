import { test } from "node:test";
import assert from "node:assert/strict";
import { readModel } from "../scripts/read-model";
import { collisionGeometry, createMotor, Player } from "../src/game/physics";
import { VIEWS } from "../src/data/explorer";

for (const campus of ["west", "east"] as const)
  for (const wasm of [true, false]) {
    test(campus + " " + (wasm ? "Rapier" : "BVH"), async () => {
      const geo = collisionGeometry(await readModel(campus));
      const motor = await createMotor(geo, wasm);
      try {
        assert.equal(motor.name, wasm ? "Rapier" : "BVH");
        const p = new Player(motor);
        function run(x: number, z: number, n: number) {
          for (let i = 0; i < n; i++) p.advance(x, z, false, false);
        }
        for (const view of VIEWS[campus]) {
          p.warp(...view.feet);
          run(0, 0, 40);
          assert.ok(
            p.grounded && Math.abs(p.feet.y - view.feet[1]) < 0.2,
            view.name + ": " + p.feet.toArray(),
          );
        }
        p.warp(...VIEWS[campus][0].feet);
        run(0, 0, 30);
        const y = p.feet.y;
        p.advance(0, 0, true, false);
        run(0, 0, 16);
        assert.ok(p.feet.y > y + 0.35);
        run(0, 0, 45);
        assert.ok(p.grounded);
        if (campus === "west") {
          for (let i = 0; i < 1350 && p.feet.z > -87; i++) run(0, -4, 1);
          assert.ok(p.feet.z < -86, p.feet.toArray().join());
          for (let i = 0; i < 390 && p.feet.x > -20.45; i++) run(-4, 0, 1);
          run(0, -2, 210);
          assert.ok(p.feet.z < -92 && p.feet.y > 0.4, p.feet.toArray().join());
        } else {
          run(-4, 0, 100);
          assert.ok(p.feet.x > -9.6);
          p.warp(...VIEWS.east[0].feet);
          run(0, 4, 765);
          run(-3, 0, 29);
          run(0, 4, 295);
          run(4, 0, 120);
          assert.ok(p.feet.x > -0.6, p.feet.toArray().join());
        }
      } finally {
        motor.dispose();
        geo.dispose();
      }
    });
  }

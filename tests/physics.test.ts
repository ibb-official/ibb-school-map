import { test } from "node:test";
import assert from "node:assert/strict";
import { readModel } from "../scripts/read-model";
import { collisionGeometry, createMotor, Player } from "../src/game/physics";
import { buildings } from "../src/data/interiors";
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
        for (const b of buildings[campus]) {
          const [x, z] = b.portal;
          p.warp(x, 1, z);
          run(0, 0, 90);
          assert.ok(
            p.grounded &&
              Math.hypot(p.feet.x - x, p.feet.z - z) < 1 &&
              p.feet.y >= -0.05,
            b.title + " " + p.feet.toArray(),
          );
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
        assert.ok(p.takeImpact() > 2);
        assert.equal(p.takeImpact(), 0);
        if (campus === "west") {
          for (let i = 0; i < 1350 && p.feet.z > -87; i++) run(0, -4, 1);
          assert.ok(p.feet.z < -86, p.feet.toArray().join());
          for (let i = 0; i < 390 && p.feet.x > -20.45; i++) run(-4, 0, 1);
          run(0, -2, 210);
          assert.ok(p.feet.z < -92 && p.feet.y > 0.4, p.feet.toArray().join());
          // Follow the curved accessible ramp in both directions.
          p.warp(-9.5, 0.15, -38);
          run(0, 0, 30);
          for (const up of [true, false]) {
            for (let i = 1; i <= 27; i++) {
              const t = up ? 1 - i / 28 : i / 28,
                u = 1 - t;
              const x =
                -45 * u ** 3 -
                3 * 43.5 * t * u * u -
                3 * 24 * t * t * u -
                9.5 * t ** 3;
              const z =
                -57.5 * u ** 3 -
                3 * 44.5 * t * u * u -
                3 * 41.5 * t * t * u -
                38 * t ** 3;
              for (let j = 0; j < 90; j++) {
                const dx = x - p.feet.x,
                  dz = z - p.feet.z;
                const len = Math.hypot(dx, dz);
                if (len < 0.08) break;
                run((2 * dx) / len, (2 * dz) / len, 1);
              }
              assert.ok(
                Math.hypot(x - p.feet.x, z - p.feet.z) < 0.1,
                "ramp " + i + " " + p.feet.toArray(),
              );
            }
            assert.ok(up ? p.feet.y > 4 : p.feet.y < 0.35);
          }
        } else {
          run(-4, 0, 100);
          assert.ok(p.feet.x > -9.6);
          assert.ok(p.takeImpact() > 1);
          run(-4, 0, 30);
          assert.equal(p.takeImpact(), 0);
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

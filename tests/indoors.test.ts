import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings } from "../src/data/interiors";
import { createFloor } from "../src/game/interior";
import { createMotor, Player } from "../src/game/physics";
for (const b of [...buildings.west, ...buildings.east]) {
  test(b.id + " fictional floors", async () => {
    for (const level of b.floors.keys()) {
      const floor = createFloor(b, level);
      const player = new Player(await createMotor(floor.geometry, false));
      player.warp(0, 0.1, 0);
      for (let i = 0; i < 30; i++) player.advance(0, 0, false, false);
      assert.ok(player.grounded && player.feet.y < 0.02);
      for (let i = 0; i < 220; i++) player.advance(4, 0, false, false);
      assert.ok(player.feet.x > 7 && player.feet.x < 12);
      const short = ["gallery", "dining"].includes(b.floors[level]);
      for (const [i, x] of (short ? [-4, 4] : [-8, 0, 8]).entries())
        for (const s of [-1, 1]) {
          const id = i * 2 + (s === -1 ? 1 : 2);
          player.warp(x + (id % 3 === 0 ? -1.5 : 0), 0.1, 0);
          for (let j = 0; j < 180; j++) player.advance(0, s * 4, false, false);
          assert.ok(
            s * player.feet.z > 2.2 && s * player.feet.z < 9,
            b.title + " " + level + " " + player.feet.z,
          );
        }
      player.motor.dispose();
      floor.geometry.dispose();
    }
  });
}

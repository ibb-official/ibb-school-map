import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = "http://127.0.0.1:3466";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const fallback of [false, true]) {
    const page = await browser.newPage({
      viewport: fallback
        ? { width: 390, height: 700 }
        : { width: 760, height: 540 },
      hasTouch: fallback,
    });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        console.error(msg.text());
        errors.push(msg.text().slice(0, 200));
      }
    });
    if (fallback)
      await page.route(url + "/", async (route) => {
        const response = await route.fetch();
        await route.fulfill({
          response,
          headers: {
            ...response.headers(),
            "content-security-policy":
              "script-src 'self' 'unsafe-inline'; worker-src 'self' blob:",
          },
        });
      });
    await page.addInitScript(
      (fallback) =>
        localStorage.setItem(
          "166:explore:v1",
          JSON.stringify({
            campus: fallback ? "east" : "west",
            quality: fallback ? "low" : "high",
            stats: true,
            sound: false,
          }),
        ),
      fallback,
    );
    await page.goto(url, { waitUntil: "domcontentloaded" });
    page.setDefaultTimeout(90000);
    const click = async (text) =>
      page
        .getByText(text, { exact: true })
        .first()
        .evaluate((el) => el.click());
    await click("开始探索");
    await page
      .locator("code")
      .filter({ hasText: fallback ? "BVH" : "Rapier" })
      .waitFor();
    if (fallback) {
      const run = page.getByRole("button", { name: "跑", exact: true });
      await run.tap();
      assert.equal(await run.getAttribute("aria-pressed"), "true");
      await page.getByRole("button", { name: "暂停探索" }).tap();
    } else {
      await page.keyboard.down("Shift");
      await page.keyboard.down("w");
      await page.keyboard.press("Space");
      await page.keyboard.up("w");
      await page.keyboard.up("Shift");
      await page.keyboard.press("Escape");
    }
    await click("虚构室内");
    await page
      .locator(".console .row")
      .first()
      .evaluate((el) => el.click());
    await page
      .locator(".console .row")
      .first()
      .evaluate((el) => el.click());
    await page.locator(".location strong").filter({ hasText: "1F" }).waitFor();
    await page.keyboard.press("KeyE");
    await click("回到室外");
    await page
      .locator(".location strong")
      .filter({ hasText: fallback ? "北门" : "南正门" })
      .waitFor();
    await page.keyboard.press("KeyF");
    await page.locator(".location").filter({ hasText: "飞行" }).waitFor();
    console.log(await page.locator("body").innerText());
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}

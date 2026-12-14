const { test, expect } = require("@playwright/test");
const { source: axeSource } = require("axe-core");

const PAGES = ["./", "./guide.html", "./academy.html", "./play/", "./editions/first-trade.html", "./editions/life-on-a-margin.html"];

async function expectNoAccessibilityViolations(page) {
  // Scan the settled page: finish every scroll reveal and entry animation first,
  // so contrast is measured on what a visitor reads, not on a half faded frame.
  await page.evaluate(() => document.querySelectorAll(".reveal").forEach((node) => node.classList.add("is-visible")));
  await page.waitForTimeout(1300);
  await page.addScriptTag({ content: axeSource });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run({
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }
    });
    return result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) }));
  });
  expect(violations).toEqual([]);
}

async function expectNoSidewaysScroll(page) {
  expect(await page.locator("html").evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
}

async function openMenuIfCollapsed(page) {
  const menu = page.getByRole("button", { name: "Menu" });
  if (await menu.isVisible()) {
    if ((await menu.getAttribute("aria-expanded")) !== "true") await menu.click();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
  }
}

test("every page loads its fonts, images and scripts without errors", async ({ page }) => {
  for (const path of PAGES) {
    const failed = [];
    const missing = [];
    page.on("pageerror", (error) => failed.push(`${path}: ${error.message}`));
    page.on("response", (response) => { if (response.status() >= 400) missing.push(response.url()); });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => ["Big Shoulders Display", "Inter", "Pixelify Sans"].map((name) => document.fonts.check(`16px "${name}"`)));
    expect(fonts, path).toEqual([true, true, true]);
    for (const image of await page.locator("main img").all()) {
      if (await image.isVisible()) {
        await image.scrollIntoViewIfNeeded();
      } else {
        // Images in a closed tab panel load on demand; load them here to prove the file exists.
        await image.evaluate((node) => { node.loading = "eager"; });
      }
      await expect(image).not.toHaveJSProperty("naturalWidth", 0);
    }
    await expectNoSidewaysScroll(page);
    expect(failed).toEqual([]);
    expect(missing).toEqual([]);
    page.removeAllListeners("pageerror");
    page.removeAllListeners("response");
  }
});

test("home page leads with the game and a working play button", async ({ page }) => {
  await page.goto("./");
  await expect(page).toHaveTitle("Life on a Margin");
  await expect(page.getByRole("heading", { level: 1, name: "Life on a Margin" })).toBeVisible();
  const play = page.getByRole("main").getByRole("link", { name: "Play The First Trade" }).first();
  await expect(play).toBeVisible();
  await expect(page.getByRole("img", { name: /rainy West Loop street at night/ }).first()).toHaveJSProperty("naturalWidth", 1920);
  await expect(page.getByText(/preview|not the live site/i)).toHaveCount(0);
  await play.click();
  await expect(page).toHaveURL(/\/play\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "The First Trade" })).toBeVisible();
});

test("main navigation reaches every section and page", async ({ page }) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  for (const [label, target] of [
    ["The game", /#game$/],
    ["Editions", /#editions$/],
    ["Updates", /#updates$/],
    ["FAQ", /#faq$/],
    ["Player guide", /\/guide\.html$/],
    ["Academy", /\/academy\.html$/]
  ]) {
    await openMenuIfCollapsed(page);
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(target);
    if (String(target).includes("#")) {
      await expect(page.locator(String(target).match(/#\w+/)[0])).toBeInViewport();
    } else {
      await openMenuIfCollapsed(page);
      await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
      await page.goto("./");
    }
  }
  await page.getByRole("link", { name: "Play free" }).click();
  await expect(page).toHaveURL(/\/play\/$/);
  await expect(page.getByRole("link", { name: "Play free" })).toHaveAttribute("aria-current", "page");
});

test("the mobile menu opens, closes with Escape and closes after a choice", async ({ page }, info) => {
  test.skip(info.project.name === "desktop", "The menu button only shows on narrow screens.");
  await page.goto("./");
  const menu = page.getByRole("button", { name: "Menu" });
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "FAQ" })).toBeHidden();
  await menu.click();
  await expect(nav.getByRole("link", { name: "FAQ" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeFocused();
  await menu.click();
  await nav.getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/#faq$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("release status shows the demo available and the full game in development", async ({ page }) => {
  await page.goto("./#editions");
  const demo = page.locator('[data-edition="first-trade"]');
  const full = page.locator('[data-edition="life-on-a-margin"]');
  await expect(demo).toHaveAttribute("data-release", "released");
  await expect(demo.getByText("Available now")).toBeVisible();
  await expect(full).toHaveAttribute("data-release", "unreleased");
  await expect(full.getByText("In development")).toBeVisible();
  await expect(full.getByRole("link", { name: /play|download/i })).toHaveCount(0);
  const compare = page.getByRole("table", { name: "Compare the editions" });
  await expect(compare.getByText("Available now", { exact: true })).toHaveCount(1);
  await expect(compare.getByText("In development", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("link", { name: /download/i })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await demo.getByRole("link", { name: "Play now" }).click();
  await expect(page).toHaveURL(/\/play\/$/);
});

test("the West Loop showcase swaps game views with working keyboard controls", async ({ page }) => {
  await page.goto("./#game");
  const controls = page.getByRole("group", { name: "Choose a district view" });
  const river = controls.getByRole("button", { name: "Above the L" });
  const market = controls.getByRole("button", { name: "From the loft" });
  const riverView = page.locator("#above-the-l-view");
  const marketView = page.locator("#loft-window-view");
  await expect(river).toHaveAttribute("aria-pressed", "true");
  await expect(marketView).toBeHidden();
  await market.focus();
  await market.press("Space");
  await expect(market).toHaveAttribute("aria-pressed", "true");
  await expect(marketView).toBeVisible();
  await expect(riverView).toBeHidden();
  await river.click();
  await expect(riverView).toBeVisible();
  await expectNoSidewaysScroll(page);
});

for (const edition of [
  { path: "./editions/first-trade.html", title: "The First Trade | Life on a Margin", heading: "Life on a Margin: The First Trade", status: "Available now", capture: "In game capture" },
  { path: "./editions/life-on-a-margin.html", title: "Life on a Margin: the full game", heading: "Life on a Margin", status: "In development", capture: "Game screen art" }
]) {
  test(`${edition.heading} page shows status and links to the guide`, async ({ page }) => {
    await page.goto(edition.path);
    await expect(page).toHaveTitle(edition.title);
    await expect(page.getByRole("heading", { level: 1, name: edition.heading })).toBeVisible();
    await expect(page.getByRole("region", { name: "Release status" }).getByText(edition.status)).toBeVisible();
    await expect(page.getByText(edition.capture).first()).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectNoAccessibilityViolations(page);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    await page.getByRole("main").getByRole("link", { name: "save backup and recovery guide" }).click();
    await expect(page).toHaveURL(/\/guide\.html#save-backups$/);
    await expect(page.getByRole("region", { name: "Back up and recover a save" })).toBeInViewport();
  });
}

test("old links to the home page guide and Academy sections still arrive", async ({ page }) => {
  for (const [hash, target] of [
    ["#guide", /\/guide\.html$/],
    ["#first-session", /\/guide\.html#first-session$/],
    ["#save-backups", /\/guide\.html#save-backups$/],
    ["#academy", /\/academy\.html$/],
    ["#payday-lesson", /\/academy\.html#payday-lesson$/],
    ["#supplier-lesson", /\/academy\.html#supplier-lesson$/]
  ]) {
    await page.goto(`./${hash}`);
    await expect(page).toHaveURL(target);
  }
});

test("FAQ answers open and close with the keyboard", async ({ page }) => {
  await page.goto("./#faq");
  for (const [label, answer] of [
    ["Can I play the game now?", /free to play in your browser/],
    ["Which devices are supported?", /with touch on a phone or tablet/],
    ["Will I be able to take a demo save into the full game?", /Save transfer is planned/],
    ["What can I use with a keyboard or reduced motion?", /follows your reduced motion setting/],
    ["Is this financial advice?", /fictional scenarios/]
  ]) {
    const toggle = page.locator("summary").filter({ hasText: label });
    const content = toggle.locator("..").getByText(answer);
    await expect(content).toBeHidden();
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(content).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(content).toBeHidden();
  }
});

test("the player guide filters topics locally and recovers from an empty search", async ({ page }) => {
  await page.goto("./guide.html");
  const search = page.getByRole("search", { name: "Player guide" });
  const query = search.getByRole("searchbox", { name: "Search guide topics" });
  const status = search.getByRole("status");
  const topics = page.locator("#guide-results > div");
  await expect(status).toHaveText("All 3 topics shown");
  await query.fill("   BROWSER   backup  ");
  await expect(status).toHaveText("1 topic found");
  await expect(topics.filter({ visible: true })).toHaveText([/Continue from a save/]);
  await query.fill("zzz");
  await expect(status).toHaveText("No matching topics. Try a shorter search.");
  await expect(topics.filter({ visible: true })).toHaveCount(0);
  await search.getByRole("button", { name: "Clear" }).click();
  await expect(query).toBeFocused();
  await expect(topics.filter({ visible: true })).toHaveCount(3);
});

test("the first session walkthrough links into the Academy", async ({ page }) => {
  await page.goto("./guide.html");
  await page.getByRole("link", { name: "Read the first session walkthrough" }).click();
  await expect(page).toHaveURL(/#first-session$/);
  const walkthrough = page.getByRole("region", { name: "Your first session" });
  await expect(walkthrough).toBeInViewport();
  await expect(walkthrough.getByRole("listitem")).toHaveCount(7);
  await walkthrough.getByRole("link", { name: "Compare saving with paying down a loan" }).click();
  await expect(page).toHaveURL(/\/academy\.html#payday-lesson$/);
  const choices = page.getByRole("article", { name: "A payday decision" });
  await expect(choices.getByRole("heading", { name: "Move $100 to savings" })).toBeVisible();
  const backups = "./guide.html#save-backups";
  await page.goto(backups);
  const guide = page.getByRole("region", { name: "Back up and recover a save" });
  await expect(guide.getByRole("listitem")).toHaveCount(4);
  await expect(guide.getByText("Import a save into an empty slot", { exact: true })).toBeVisible();
});

test("the Academy compares bulk purchase costs and remaining cash in cents", async ({ page }) => {
  await page.goto("./academy.html#supplier-lesson");
  const lesson = page.getByRole("article", { name: "Buying in bulk" });
  const quantity = lesson.getByRole("textbox", { name: /Units needed/ });
  const cash = lesson.getByRole("textbox", { name: /Cash available/ });
  const output = lesson.getByRole("status");
  await expect(output).toContainText("$288.00 due · $62.00 left");
  await expect(output).toContainText("$360.00 due · $10.00 short");
  await quantity.fill("76");
  await cash.fill("360.01");
  await cash.press("Enter");
  await expect(output).toContainText("$364.80 due · $4.79 short");
  await expect(output).toContainText("The box costs $4.80 less.");
  await quantity.fill("75");
  await cash.fill("360");
  await lesson.getByRole("button", { name: "Compare purchase costs" }).click();
  await expect(output).toContainText("Both choices cost the same.");
  await quantity.fill("101");
  await quantity.press("Enter");
  await expect(lesson.getByRole("alert")).toContainText("a whole number from 1 to 100");
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await quantity.fill("1");
  await cash.fill(".05");
  await cash.press("Enter");
  await expect(output).toContainText("$4.80 due · $4.75 short");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the guide, showcase and Academy keep their content", async ({ page }) => {
    await page.goto("./guide.html");
    await expect(page.getByRole("search", { name: "Player guide" })).toBeHidden();
    await expect(page.locator("#guide-results > div").filter({ visible: true })).toHaveCount(3);
    await page.goto("./#game");
    await expect(page.locator(".district-view").filter({ visible: true })).toHaveCount(2);
    await page.goto("./academy.html");
    const lesson = page.getByRole("article", { name: "Buying in bulk" });
    await expect(lesson.getByText(/buying as needed costs \$288 and leaves \$62/)).toBeVisible();
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(".reveal")).toHaveCount(0);
    }
  });

  test("the play page offers the game on its own page", async ({ page }) => {
    await page.goto("./play/");
    await expect(page.getByRole("button", { name: /Start The First Trade/ })).toBeHidden();
    await expect(page.getByRole("link", { name: "Open the game on its own page" })).toBeVisible();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("content shows at once with no hidden reveals", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./");
    const calm = await page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    expect(calm, "the browser reports reduced motion").toBe(true);
    await page.evaluate(() => window.scrollTo(0, 4000));
    await expect(page.locator(".reveal")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Development updates" })).toBeVisible();
  });
});

test("jumping straight to the bottom still shows every section", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.locator(".reveal:not(.is-visible)").count(), {
    message: "sections skipped by a jump must still appear",
    timeout: 5000,
  }).toBe(0);
});

test("scrolling the home page reveals every section", async ({ page }) => {
  await page.goto("./");
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 500) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(80);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(1200);
  const hidden = await page.locator(".reveal:not(.is-visible)").evaluateAll((nodes) =>
    nodes.map((node) => `${node.tagName.toLowerCase()}.${[...node.classList].join(".")}`));
  expect(hidden, "sections still hidden after scrolling to the bottom").toEqual([]);
  await expect(page.locator(".site-header")).toHaveClass(/is-solid/);
});

for (const path of PAGES) {
  test(`accessibility scan: ${path}`, async ({ page }) => {
    await page.goto(path);
    for (const summary of await page.locator("summary").all()) await summary.click();
    await expectNoAccessibilityViolations(page);
  });
}

test("the play page stays light until Start, then runs the game smoothly", async ({ page, request }, info) => {
  test.setTimeout(120000);
  await page.goto("./play/");
  await expect(page.locator(".play-frame")).toHaveCount(0);
  const start = page.getByRole("button", { name: /Start The First Trade/ });
  await expect(start).toBeVisible();
  await expectNoSidewaysScroll(page);
  const build = await request.get("./play/game/index.html");
  test.skip(!build.ok(), "The demo build is not in play/game yet.");
  test.skip(info.project.name !== "desktop", "The demo is played with a keyboard on desktop.");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const began = Date.now();
  await start.click();
  const frame = page.frameLocator(".play-frame");
  await expect(page.locator(".play-stage")).toHaveAttribute("data-state", "running", { timeout: 30000 });
  await expect(frame.locator("canvas")).toBeVisible({ timeout: 45000 });
  const loadSeconds = (Date.now() - began) / 1000;
  await page.waitForTimeout(4000);
  const canvas = page.locator(".play-frame");
  await canvas.click({ position: { x: 200, y: 200 } });
  const game = page.frames().find((f) => f.url().includes("/play/game/"));
  const renderer = await game.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return "no webgl2";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  for (const key of ["d", "s", "a", "w", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]) {
    await page.keyboard.down(key);
    await page.waitForTimeout(400);
    await page.keyboard.up(key);
  }
  await page.keyboard.down("d");
  await page.waitForTimeout(1200);
  await page.keyboard.up("d");
  // The demo opens on its title screen, so keys reach the game here but a walk is checked in the game's own playthrough.
  // A drawn frame compresses far larger than a blank one, which shows the game is painting the screen.
  const shot = await canvas.screenshot();
  expect(shot.length).toBeGreaterThan(20000);
  const fps = await game.evaluate(() => new Promise((resolve) => {
    let frames = 0;
    const startAt = performance.now();
    const tick = () => {
      frames += 1;
      if (performance.now() - startAt < 3000) requestAnimationFrame(tick);
      else resolve(frames / 3);
    };
    requestAnimationFrame(tick);
  }));
  // A runner without a graphics card draws WebGL in software, which caps the frame rate well below a real machine.
  const software = /swiftshader|llvmpipe|software|no webgl2/i.test(renderer);
  console.log(`demo load ${loadSeconds.toFixed(1)} s, ${fps.toFixed(0)} frames per second while idle, renderer: ${renderer}`);
  expect(loadSeconds).toBeLessThan(45);
  expect(fps).toBeGreaterThan(software ? 5 : 20);
  expect(errors).toEqual([]);
  await expect(page.getByRole("button", { name: "Full screen" })).toBeEnabled();
});

test("Full screen starts the game in full screen and the same button leaves it", async ({ page, request }, info) => {
  const build = await request.get("./play/game/index.html");
  test.skip(!build.ok(), "The demo build is not in play/game yet.");
  test.skip(info.project.name !== "desktop", "The demo is played with a keyboard on desktop.");
  test.setTimeout(120000);
  await page.goto("./play/");
  const button = page.getByRole("button", { name: "Full screen" });
  // Players reach for Full screen before Start, so it must work from the start screen too.
  await expect(button).toBeEnabled();
  await button.click();
  const state = () => page.evaluate(() => {
    const stage = document.querySelector(".play-stage");
    const frame = stage.querySelector(".play-frame");
    const canvas = frame && frame.contentDocument && frame.contentDocument.querySelector("canvas");
    return {
      element: document.fullscreenElement ? document.fullscreenElement.className : null,
      stageW: Math.round(stage.getBoundingClientRect().width),
      stageH: Math.round(stage.getBoundingClientRect().height),
      canvasW: canvas ? Math.round(canvas.getBoundingClientRect().width) : 0,
      canvasH: canvas ? Math.round(canvas.getBoundingClientRect().height) : 0,
      windowW: innerWidth, windowH: innerHeight,
    };
  });
  await expect.poll(async () => (await state()).element, { message: "the stage is the full screen element" }).toContain("play-stage");
  await expect(page.locator(".play-stage")).toHaveAttribute("data-state", "running", { timeout: 60000 });
  await expect(page.frameLocator(".play-frame").locator("canvas")).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => (await state()).canvasW, { timeout: 15000, message: "the game canvas fills the screen width" })
    .toBeGreaterThanOrEqual((await state()).windowW - 1);
  const inside = await state();
  console.log(`full screen check: ${JSON.stringify(inside)}`);
  expect(inside.stageH).toBeGreaterThanOrEqual(inside.windowH - 1);
  expect(inside.canvasH).toBeGreaterThanOrEqual(inside.windowH - 1);
  await expect(page.locator("#play-status")).toContainText("Esc");
  await expect(page.locator("#play-fullscreen")).toHaveText("Exit full screen");
  await page.evaluate(() => document.getElementById("play-fullscreen").click());
  await expect.poll(async () => (await state()).element).toBeNull();
  await expect(page.locator("#play-fullscreen")).toHaveText("Full screen");
});

test("on a phone the game fills the screen and takes taps with nothing in the way", async ({ page, request }, info) => {
  test.setTimeout(120000);
  test.skip(info.project.name === "desktop", "Touch is checked on the phone and tablet sizes.");
  const build = await request.get("./play/game/index.html");
  test.skip(!build.ok(), "The demo build is not in play/game yet.");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./play/");
  if (info.project.name === "mobile") {
    await expect(page.locator("#device-note")).toBeVisible();
    await expect(page.locator("#device-note")).toContainText("Use");
  }
  await page.getByRole("button", { name: /Start The First Trade/ }).tap();
  await expect(page.locator(".play-stage")).toHaveAttribute("data-state", "running", { timeout: 30000 });
  const frame = page.frameLocator(".play-frame");
  await expect(frame.locator("canvas")).toBeVisible({ timeout: 45000 });
  await page.waitForTimeout(3000);

  const viewport = page.viewportSize();
  const box = await page.locator(".play-stage").boundingBox();
  const phoneLayout = await page.evaluate(() => matchMedia("(pointer: coarse), (max-width: 640px)").matches);
  console.log(`touch check (${info.project.name}): ${JSON.stringify({ viewport, box, phoneLayout })}`);
  if (phoneLayout) {
    // The stage grows to the screen below the header and is scrolled fully into view.
    expect(box.height).toBeGreaterThan(viewport.height * 0.8);
    expect(box.y).toBeGreaterThanOrEqual(-1);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
  }

  // Nothing on the page sits over the game, and inside it the canvas is what a tap lands on.
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const topElement = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [cx, cy]);
  expect(topElement).toContain("play-frame");
  const game = page.frames().find((f) => f.url().includes("/play/game/"));
  const inside = await game.evaluate(() => {
    const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    window.__taps = [];
    for (const type of ["pointerdown", "touchstart"]) {
      window.addEventListener(type, (event) => window.__taps.push(`${type}:${event.pointerType || "touch"}:${event.target.tagName}`), true);
    }
    return hit ? hit.tagName : null;
  });
  expect(inside).toBe("CANVAS");
  await page.touchscreen.tap(cx, cy);
  await expect.poll(() => game.evaluate(() => window.__taps.join(" "))).toMatch(/touchstart:touch:CANVAS|pointerdown:touch:CANVAS/);

  // A drawn frame compresses far larger than a blank one, which shows the game is painting the screen.
  const shot = await page.locator(".play-frame").screenshot();
  expect(shot.length).toBeGreaterThan(15000);
  await expectNoSidewaysScroll(page);
  expect(errors).toEqual([]);
});

test("Open in its own tab opens the game in a new tab", async ({ page, context }) => {
  await page.goto("./play/");
  const link = page.getByRole("link", { name: /Open in its own tab/ });
  await expect(link).toHaveAttribute("target", "_blank");
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await tab.waitForLoadState("domcontentloaded");
  expect(tab.url()).toContain("/play/game/index.html");
  await tab.close();
});

test("the play page explains it when the browser has no WebGL 2", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return kind === "webgl2" ? null : original.call(this, kind, ...rest);
    };
  });
  await page.goto("./play/");
  await page.getByRole("button", { name: /Start The First Trade/ }).click();
  await expect(page.locator(".play-stage")).toHaveAttribute("data-state", "unsupported");
  await expect(page.locator(".play-frame")).toHaveCount(0);
  await expect(page.locator("#play-status")).toContainText("needs WebGL 2");
  await expect(page.getByRole("button", { name: /Start The First Trade/ })).toBeHidden();
});

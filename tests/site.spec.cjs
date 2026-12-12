const { test, expect } = require("@playwright/test");
const { source: axeSource } = require("axe-core");

async function expectNoAccessibilityViolations(page) {
  await page.addScriptTag({ content: axeSource });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run({
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }
    });
    return result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) }));
  });
  expect(violations).toEqual([]);
}

test("main navigation, release status and hero artwork work", async ({ page }) => {
  const failed = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await page.goto("./");
  await expect(page).toHaveTitle("Life on a Margin");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Not yet released", { exact: true })).toHaveCount(2);

  const nav = page.getByRole("navigation", { name: "Main navigation" });
  for (const [label, anchor] of Object.entries({
    "The game": "#game",
    "Editions": "#editions",
    "Player guide": "#guide",
    "Academy": "#academy",
    "Updates": "#updates",
    "Engineering": "#engineering",
    "FAQ": "#faq"
  })) {
    const menu = page.getByRole("button", { name: "Menu" });
    if (await menu.isVisible()) {
      await menu.click();
      await expect(menu).toHaveAttribute("aria-expanded", "true");
    }
    await nav.getByRole("link", { name: label, exact: true }).click();
    expect(new URL(page.url()).hash).toBe(anchor);
    await expect(page.locator(anchor)).toBeVisible();
  }
  for (const [label, anchor] of Object.entries({
    "Explore the game": "#game",
    "Release status": "#editions",
    "Back to top": "#top"
  })) {
    const action = page.getByRole("link", { name: label, exact: true });
    await action.click();
    expect(new URL(page.url()).hash).toBe(anchor);
  }

  const heroImage = page.getByRole("img", { name: /West Market Station, next to Kiln Street Bakery/ });
  await expect(heroImage).toHaveJSProperty("naturalWidth", 1816);
  const conceptArt = page.getByRole("img", { name: /suited traveler/ });
  await conceptArt.scrollIntoViewIfNeeded();
  await expect(conceptArt).toHaveJSProperty("naturalWidth", 448);
  const compare = page.getByRole("table", { name: "Compare the editions" });
  await expect(compare.getByText("In development", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("link", { name: /play demo|download game/i })).toHaveCount(0);
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    contentWidth: document.documentElement.scrollWidth
  }));
  expect(dimensions.contentWidth).toBeLessThanOrEqual(dimensions.width);
  expect(failed).toEqual([]);
});

test("development updates and site help lead to the matching resources", async ({ page }) => {
  await page.goto("./#updates");
  const updates = page.getByRole("region", { name: "Development updates" });
  await page.getByRole("link", { name: "Engineering", exact: true }).click();
  await expect(page).toHaveURL(/#engineering$/);
  const notes = page.getByRole("region", { name: "Engineering notes" });
  await expect(notes.getByText(/AI-assisted engineering/)).toBeVisible();
  await notes.getByRole("link", { name: "Read verified milestones" }).click();
  await expect(page).toHaveURL(/#updates$/);
  await expect(updates.getByRole("heading", { name: "Internal save and resume test" })).toBeVisible();
  await expect(updates.getByText(/Both editions are still in development/)).toBeVisible();
  await expect(updates.locator("time").first()).toHaveAttribute("datetime", "2026-11-26");
  await updates.getByRole("link", { name: "Try the exercises" }).click();
  await expect(page).toHaveURL(/#academy$/);

  await page.getByRole("link", { name: "Site help", exact: true }).click();
  await expect(page).toHaveURL(/#support$/);
  const support = page.getByRole("region", { name: "Help with the site" });
  await expect(support.getByRole("heading", { name: "Images and text" })).toBeVisible();
  await support.getByRole("link", { name: "Go to the FAQ" }).click();
  await expect(page).toHaveURL(/#faq$/);
  await page.goBack();
  await support.getByRole("link", { name: "Check release status" }).click();
  await expect(page).toHaveURL(/#editions$/);
  await expect(page.getByText("Not yet released", { exact: true })).toHaveCount(2);
});

test("the Chicago showcase swaps rendered districts with working keyboard controls", async ({ page }) => {
  await page.goto("./#game");
  const controls = page.getByRole("group", { name: "Choose a district view" });
  const river = controls.getByRole("button", { name: "River District" });
  const market = controls.getByRole("button", { name: "West Market" });
  const riverView = page.locator("#river-district-view");
  const marketView = page.locator("#west-market-view");

  await expect(river).toHaveAttribute("aria-pressed", "true");
  await expect(riverView.getByRole("img")).toHaveJSProperty("naturalWidth", 744);
  await expect(marketView).toBeHidden();
  await market.focus();
  await market.press("Space");
  await expect(market).toBeFocused();
  await expect(market).toHaveAttribute("aria-pressed", "true");
  await expect(marketView.getByRole("img")).toHaveJSProperty("naturalWidth", 744);
  await expect(marketView).toBeVisible();
  await expect(riverView).toBeHidden();

  await river.click();
  await expect(riverView).toBeVisible();
  await expect(market).toHaveAttribute("aria-pressed", "false");
  expect(await page.locator("html").evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
});

for (const edition of [
  {
    title: "Life on a Margin: The First Trade",
    details: "Browser demo details",
    other: "Downloadable game details",
    url: /\/editions\/first-trade\.html$/,
    otherUrl: /\/editions\/life-on-a-margin\.html$/,
    label: "Free browser demo",
    verified: /internal browser build resumed the same universe/,
    scene: "West Market prototype"
  },
  {
    title: "Life on a Margin",
    details: "Downloadable game details",
    other: "Browser demo details",
    url: /\/editions\/life-on-a-margin\.html$/,
    otherUrl: /\/editions\/first-trade\.html$/,
    label: "Free downloadable game",
    verified: /internal desktop save test restored a universe/,
    scene: "West Market"
  }
]) {
  test(`${edition.label} details and prerelease navigation`, async ({ page }) => {
    await page.goto("./#editions");
    await page.getByRole("link", { name: edition.details }).click();
    await expect(page).toHaveURL(edition.url);
    await expect(page).toHaveTitle(edition.title);
    await expect(page.getByRole("heading", { level: 1, name: edition.title })).toBeVisible();
    await expect(page.getByText(edition.label, { exact: true })).toBeVisible();
    await expect(page.getByText(edition.verified)).toBeVisible();
    const capture = page.getByRole("figure").filter({ hasText: edition.scene });
    await expect(capture.getByText("Development gameplay")).toBeVisible();
    await expect(capture.getByRole("img")).toHaveJSProperty("naturalWidth", 744);
    const status = page.getByRole("region", { name: "Release status" });
    await expect(status.getByText("Not yet released")).toBeVisible();
    await expect(page.getByRole("link", { name: /^(Play now|Download now)$/i })).toHaveCount(0);
    expect(await page.locator("html").evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    await expectNoAccessibilityViolations(page);

    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();

    await page.getByRole("link", { name: "See release status" }).click();
    await expect(page).toHaveURL(/#editions$/);
    await page.goBack();
    await page.getByRole("navigation").getByRole("link", { name: "Player guide" }).click();
    await expect(page).toHaveURL(/#guide$/);
    await expect(page.getByRole("heading", { name: "Getting started" })).toBeVisible();
    await page.goBack();
    await page.getByRole("link", { name: "first-session walkthrough", exact: true }).click();
    await expect(page).toHaveURL(/#first-session$/);
    await expect(page.getByRole("region", { name: "Your first session" })).toBeInViewport();
    await page.goBack();
    await page.getByRole("link", { name: edition.other }).click();
    await expect(page).toHaveURL(edition.otherUrl);
  });
}

test("planned West Loop milestones stay separate from release status", async ({ page }) => {
  await page.goto("./#editions");
  const demoCard = page.locator(".edition").filter({ hasText: "The First Trade" });
  await expect(demoCard).toContainText("in development, set in Chicago’s West Loop");
  await expect(demoCard).toContainText("make your first investment");
  await demoCard.getByRole("link", { name: "Browser demo details" }).click();
  const details = page.getByRole("region", { name: "Start your first trade" });
  await expect(details).toContainText("at your own pace");
  await expect(details.getByRole("listitem")).toHaveText([
    /commercial credit case at Mercantile/,
    /savings or pay down loan principal/,
    /Make your first investment/,
    /supplier order with Inez/
  ]);
  await expect(page.getByRole("region", { name: "Release status" })).toContainText("Not yet released");
});

test("skip navigation and answer disclosures work with keyboard input", async ({ page }) => {
  await page.goto("./");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  for (const [label, answer] of [
    ["Show the cash flow", /negative \$1,000/],
    ["Show the interest calculation", /\$102\.50 total/],
    ["Show the portfolio impact", /loses \$50/],
    ["Can I play or download the game now?", /Neither edition has been released/],
    ["Which devices will be supported?", /Windows prioritized/],
    ["Will I be able to take a demo save into the game?", /Save export and transfer are planned/],
    ["What can I use with a keyboard or reduced motion?", /keyboard-accessible navigation/],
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

test("the player guide filters topics locally and recovers from an empty search result", async ({ page }) => {
  await page.goto("./#guide");
  const search = page.getByRole("search", { name: "Player guide" });
  const query = search.getByRole("searchbox", { name: "Search guide topics" });
  const status = search.getByRole("status");
  const topics = page.locator("#guide-results > div");

  await expect(status).toHaveText("All 3 topics shown");
  await query.fill("   BROWSER   backup  ");
  await expect(status).toHaveText("1 topic found");
  await expect(topics.filter({ visible: true })).toHaveText([/Continue from a save/]);
  await query.press("Enter");
  await expect(page).toHaveURL(/#guide$/);
  await expect(query).toHaveValue("   BROWSER   backup  ");

  await query.fill("zzz");
  await expect(status).toHaveText("No matching topics. Try a shorter search.");
  await expect(topics.filter({ visible: true })).toHaveCount(0);
  await search.getByRole("button", { name: "Clear" }).click();
  await expect(query).toBeFocused();
  await expect(query).toBeEmpty();
  await expect(topics.filter({ visible: true })).toHaveCount(3);
});

test("the Academy compares bulk purchase costs and remaining cash in cents", async ({ page }) => {
  await page.goto("./#academy");
  const lesson = page.getByRole("article", { name: "Buying in bulk" });
  const quantity = lesson.getByRole("textbox", { name: /Units needed/ });
  const cash = lesson.getByRole("textbox", { name: /Cash available/ });
  const output = lesson.getByRole("status");
  await expect(output).toContainText("$288.00 due · $62.00 left");
  await expect(output).toContainText("$360.00 due · $10.00 short");

  await quantity.fill("76");
  await cash.fill("360.01");
  await cash.press("Enter");
  await expect(page).toHaveURL(/#academy$/);
  await expect(output).toContainText("$364.80 due · $4.79 short");
  await expect(output).toContainText("$360.00 due · $0.01 left");
  await expect(output).toContainText("The box costs $4.80 less.");

  await quantity.fill("75");
  await cash.fill("360");
  await lesson.getByRole("button", { name: "Compare purchase costs" }).click();
  await expect(output).toContainText("Both choices cost the same.");
  await expect(output.getByText("$360.00 due · $0.00 left", { exact: true })).toHaveCount(2);

  await quantity.fill("101");
  await quantity.press("Enter");
  await expect(lesson.getByRole("alert")).toContainText("a whole number from 1 to 100");
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await expect(output).toBeHidden();

  await quantity.fill("1");
  await cash.fill("50.001");
  await cash.press("Enter");
  await expect(lesson.getByRole("alert")).toContainText("Enter cash");
  await expect(cash).toBeFocused();
  await cash.fill(".05");
  await cash.press("Enter");
  await expect(output).toContainText("$4.80 due · $4.75 short");
  await expect(lesson.getByRole("alert")).toBeHidden();
});

test("the first-session guide connects release-safe instructions and practice", async ({ page }) => {
  await page.goto("./#guide");
  const walkthroughLink = page.getByRole("link", { name: "Read the first-session walkthrough" });
  await walkthroughLink.focus();
  await walkthroughLink.press("Enter");
  await expect(page).toHaveURL(/#first-session$/);
  const walkthrough = page.getByRole("region", { name: "Your first session" });
  await expect(walkthrough).toBeInViewport();
  await expect(walkthrough.getByText(/tested development build/)).toBeVisible();
  await expect(walkthrough.getByRole("listitem")).toHaveCount(5);
  await expect(walkthrough.getByText("Export save", { exact: true })).toBeVisible();
  expect(await page.locator("html").evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  await walkthrough.getByRole("link", { name: "Compare saving with paying down a loan" }).click();
  await expect(page).toHaveURL(/#payday-lesson$/);
  const choices = page.getByRole("article", { name: "A payday decision" });
  await expect(choices.getByRole("heading", { name: "Move $100 to savings" })).toBeVisible();
  await expect(choices.getByRole("heading", { name: "Pay $100 toward principal" })).toBeVisible();
  await page.goBack();
  await walkthrough.getByRole("link", { name: "Practice weighing a purchase" }).click();
  await expect(page).toHaveURL(/#academy$/);
});

test("the backup guide is reachable from each edition and explains recovery", async ({ page }) => {
  for (const path of ["editions/first-trade.html", "editions/life-on-a-margin.html"]) {
    await page.goto(`./${path}`);
    const link = page.getByRole("link", { name: "save backup and recovery guide" });
    await link.focus();
    await link.press("Enter");
    await expect(page).toHaveURL(/#save-backups$/);
    const guide = page.getByRole("region", { name: "Back up and recover a save" });
    await expect(guide).toBeInViewport();
    await expect(guide.getByRole("listitem")).toHaveCount(4);
    await expect(guide.getByText("Import a save into an empty slot", { exact: true })).toBeVisible();
    await expect(guide.getByText(/Compatibility between released editions still needs testing/)).toBeVisible();
    expect(await page.locator("html").evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the guide still presents every topic", async ({ page }) => {
    await page.goto("./#guide");
    await expect(page.getByRole("search", { name: "Player guide" })).toBeHidden();
    await expect(page.locator("#guide-results > div").filter({ visible: true })).toHaveCount(3);
    await expect(page.getByRole("region", { name: "Your first session" }).getByRole("listitem")).toHaveCount(5);
    const backupGuide = page.getByRole("region", { name: "Back up and recover a save" });
    await expect(backupGuide.getByText(/Clearing site data can remove them/)).toBeVisible();
  });

  test("both Chicago district views remain available", async ({ page }) => {
    await page.goto("./#game");
    await expect(page.getByRole("group", { name: "Choose a district view" })).toBeHidden();
    await expect(page.locator(".district-view").filter({ visible: true })).toHaveCount(2);
  });

  test("the Academy shows a worked purchase example", async ({ page }) => {
    await page.goto("./#academy");
    const lesson = page.getByRole("article", { name: "Buying in bulk" });
    await expect(lesson.getByText(/buying as needed costs \$288 and leaves \$62/)).toBeVisible();
    await expect(lesson.getByRole("button", { name: "Compare purchase costs" })).toBeHidden();
  });

  test("the payday comparison and answer work with the keyboard", async ({ page }) => {
    await page.goto("./#payday-lesson");
    const lesson = page.getByRole("article", { name: "A payday decision" });
    await expect(lesson.locator("dl").nth(0).locator("dd")).toHaveText(["$250", "$100", "$1,200"]);
    await expect(lesson.locator("dl").nth(1).locator("dd")).toHaveText(["$250", "$0", "$1,100"]);

    const toggle = lesson.locator("summary");
    const answer = lesson.getByText(/you would be \$50 short on rent/);
    await expect(answer).toBeHidden();
    await toggle.focus();
    await toggle.press("Enter");
    await expect(answer).toBeVisible();
    await expect(lesson.getByText(/Principal is the amount borrowed/)).toBeVisible();
    await toggle.press("Space");
    await expect(answer).toBeHidden();
  });
});

test("the landing page passes an automated accessibility scan", async ({ page }) => {
  await page.goto("./");
  await page.getByText("Show the cash flow", { exact: true }).click();
  await page.getByText("See what happens when rent is due", { exact: true }).click();
  await expectNoAccessibilityViolations(page);
});

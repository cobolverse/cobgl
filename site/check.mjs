// node site/check.mjs _site (see harness.mjs)
import { check } from "./harness.mjs";

await check(process.argv[2] || "_site", async (page, name, assert) => {
  const said = page.locator("#said"), area = page.locator("#src textarea");
  for (const program of await page.locator("#pick button").allTextContents()) {
    await page.locator("#pick").getByText(program, { exact: true }).click();
    assert.match(await said.textContent(), /lines of COBOL compiled/, program);
  }
  await page.locator("#pick").getByText("SMOKE").click();
  await page.locator("#dials input").first().fill("0.95");
  assert.match(await area.inputValue(), /FADE +COMP-1 VALUE 0\.95\./);
  assert.match(await said.textContent(), /Only a VALUE changed/);
  await page.locator("#pick").getByText("SWARM").click();
  await page.locator("#file").getByText("STAMP.cob").click();
  assert.match(await area.inputValue(), /PROGRAM-ID\. STAMP/);
  await page.locator("#pick").getByText("JULIA").click();
  const good = await area.inputValue();
  await area.fill(good.replace("GOBACK.", "GO TO MAIN-LINE."));
  await page.waitForSelector("#said.bad");
  assert.match(await said.textContent(), /^Line \d+: /);
  assert.equal(await page.locator("#src .hit").count(), 1);
  await area.fill(good);
  await page.waitForSelector("#said:not(.bad)");
  await page.locator("#show").click();
  assert.match(await page.locator("#made").textContent(), /void main/);
  await page.locator("#show").click();
  await page.locator("#pick").getByText("DUMP").click();
  await page.waitForTimeout(1500);
});

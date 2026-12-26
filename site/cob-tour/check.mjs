// node site/cob-tour/check.mjs _site: the tour in Chrome, at desktop and phone size (see ../harness.mjs).
// It fails on any script error or failed request, if the COBOL draws nothing, or if a stop
// doesn't say what it should. PRINT_SHOTS=1 prints screenshots into the log as base64 JPEGs,
// between "SHOT name" and "END SHOT", for when artifacts can't be downloaded.
import { check } from '../harness.mjs';
import { GROUPS, PROJECTS } from './atlas.js';

const print = process.env.PRINT_SHOTS === '1';
async function shot(page, name) {
  if (!print) return;
  const jpg = await page.screenshot({ type: 'jpeg', quality: 62 });
  console.log(`SHOT ${name}\n${jpg.toString('base64')}\nEND SHOT`);
}
// How much light is on the screen, and how much of it is bright: from the picture PRINT drew.
const light = (page) => page.evaluate(() => {
  const px = window.__tour.stage.read('SCREEN');
  let sum = 0, bright = 0;
  for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += v; if (v > 0.6) bright++; }
  return { mean: sum / (px.length / 4), bright };
});
const frames = (page, n) => page.waitForFunction((n) => window.__tour?.frames > n, n, { timeout: 60000 });
// A flight on a slow software GPU takes longer than it would on yours: wait until it lands.
const landed = async (page) => { await page.waitForFunction(() => !window.__tour.flying, null, { timeout: 60000 }); await page.waitForTimeout(800); };

await check(process.argv[2] || '_site', async (page, name, assert) => {
  const root = page.url();
  await page.goto(root + 'cob-tour/');
  await frames(page, 20);
  assert.equal(await page.locator('#sorry').isHidden(), true, await page.locator('#sorry').textContent());
  assert.ok(await page.evaluate(() => window.__tour.stage !== null), 'the stage started');
  await page.waitForTimeout(2500);
  // What is in each picture: the largest number, and any that aren't numbers.
  console.log(`  ${name}: pictures`, JSON.stringify(await page.evaluate(() => Object.fromEntries(['SKY', 'PLATE', 'HALO', 'SCREEN'].map((n) => {
    const px = window.__tour.stage.read(n);
    let nan = 0, inf = 0, max = 0, sum = 0;
    for (const v of px) { if (Number.isNaN(v)) nan++; else if (!Number.isFinite(v)) inf++; else { max = Math.max(max, v); sum += v; } }
    return [n, { nan, inf, max: +max.toFixed(2), mean: +(sum / px.length).toFixed(4) }];
  })))));
  const open = await light(page);
  console.log(`  ${name}: opening light mean ${open.mean.toFixed(4)}, ${open.bright} bright pixels`);
  assert.ok(open.mean > 0.004, 'the opening view is not black');
  assert.ok(open.bright > 20, 'the galaxy has a bright middle');
  await shot(page, `${name}-open`);

  await page.locator('#begin').click();
  await landed(page);
  assert.equal(await page.locator('#name').textContent(), GROUPS[0].name);
  await shot(page, `${name}-group`);

  await page.keyboard.press('ArrowRight');
  await landed(page);
  assert.equal(await page.locator('#name').textContent(), PROJECTS[0].name);
  const near = await light(page);
  console.log(`  ${name}: at ${PROJECTS[0].repo}, light mean ${near.mean.toFixed(4)}, ${near.bright} bright pixels`);
  assert.ok(near.bright > 50, 'the star you came to see is bright');
  assert.ok(await page.locator('#links a').count() >= 1, 'it has links');
  await shot(page, `${name}-project`);

  // Every stop, quickly: the card has to keep up.
  const total = await page.evaluate(() => window.__tour.stops.length);
  for (let i = 3; i < total; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(260);
  }
  await landed(page);
  assert.equal(await page.locator('#name').textContent(), 'cobolverse.github.io');
  await shot(page, `${name}-home`);

  // A deep link lands on its project.
  await page.goto(root + 'cob-tour/?again=1#cobls');
  await frames(page, 10);
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('#name').textContent(), 'cobls');
  await shot(page, `${name}-cobls`);

  // The chart flies you to what you pick.
  await page.locator('#chart-open').click();
  assert.equal(await page.locator('#chart li').count(), PROJECTS.length);
  await page.waitForTimeout(600);
  await shot(page, `${name}-chart`);
  await page.locator('#chart li button', { hasText: 'Fuzz Aquarium' }).click();
  await landed(page);
  assert.equal(await page.locator('#name').textContent(), 'Fuzz Aquarium');
  await shot(page, `${name}-aquarium`);

  // The COBOL drawer shows the source and turns a dial.
  await page.locator('#code-open').click();
  await page.waitForTimeout(600);
  await page.locator('#code-pick').getByText('GLINT', { exact: true }).click();
  assert.match(await page.locator('#code-text').textContent(), /PROGRAM-ID\. GLINT\./);
  await page.locator('#code-dials input').first().evaluate((el) => { el.value = '1.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(500);
  await shot(page, `${name}-cobol`);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#code').isHidden(), true);
});

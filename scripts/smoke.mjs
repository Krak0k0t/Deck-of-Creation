/**
 * Drives the built game in headless Chromium (software WebGL): menu, new game,
 * movement, jump, turn, quality levels, languages, phone and tablet layouts.
 * Screenshots go to artifacts/screens/.
 *
 *   node scripts/smoke.mjs [desktop] [portrait] [landscape] [tablet] [tablet-wide] [--file=path]
 */
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const fileArg = args.find((a) => a.startsWith('--file='))?.slice(7);
const url = fileArg?.startsWith('http') ? `${fileArg}#debug` : `${pathToFileURL(path.resolve(fileArg ?? 'DeckOfCreation.html'))}#debug`;
const selected = args.filter((a) => !a.startsWith('--'));
const OUT = 'artifacts/screens';

const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 720 } },
  portrait: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  landscape: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
  tablet: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true },
  'tablet-wide': { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true },
};

const failures = [];
const check = (condition, message) => {
  console.log(`${condition ? 'ok  ' : 'FAIL'} ${message}`);
  if (!condition) failures.push(message);
};

const game = (page, body, arg) => page.evaluate(body, arg);
const state = (page) => page.evaluate(() => window.__game.app.store.get());
const stats = (page) => page.evaluate(() => window.__game.scene.stats());

/** Waits for simulated time: software frames are far slower than real ones. */
async function simulate(page, seconds) {
  const start = await page.evaluate(() => window.__game.scene.time);
  await waitFor(page, (target) => window.__game.scene.time >= target, 300000, start + seconds);
}

async function frames(page, count = 3) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let left = n;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function shot(page, name) {
  await frames(page, 3);
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 300000 });
  console.log(`     screenshot ${name}.png`);
}

async function waitFor(page, predicate, timeout = 60000, arg) {
  await page.waitForFunction(predicate, arg, { timeout, polling: 250 });
}

/** Continue, camera gestures, rebinding, player and the new game warning. */
async function checkControls(page) {
  const pose = () =>
    page.evaluate(() => {
      const { controller } = window.__game.scene;
      const { yaw, distance, target } = controller.desired;
      return { yaw, distance, x: target.x, z: target.z, following: controller.following };
    });
  await game(page, () => {
    window.__game.app.setLanguage('en');
    window.__game.app.setGraphics('low');
  });
  const hero = () => game(page, () => window.__game.app.debugHero());
  await page.getByRole('button', { name: 'Continue' }).click();
  await simulate(page, 0.3);
  const spawn = await hero();
  await page.keyboard.down('KeyW');
  await simulate(page, 0.8);
  await page.keyboard.up('KeyW');
  const walked = await hero();
  check(Math.hypot(walked.x - spawn.x, walked.z - spawn.z) > 2, 'W walks forward');
  await game(page, () => window.__game.app.openMenu());
  await page.getByRole('button', { name: 'Continue' }).click();
  const restored = await hero();
  check(Math.hypot(restored.x - walked.x, restored.z - walked.z) < 0.01, 'Continue restores the saved position');
  await simulate(page, 0.3);

  const start = await pose();
  await page.mouse.move(700, 300);
  await page.mouse.down();
  await page.mouse.move(860, 330, { steps: 4 });
  await page.mouse.up();
  const orbited = await pose();
  check(Math.abs(orbited.yaw - start.yaw) > 0.3, 'left drag orbits the camera');
  check((await game(page, () => window.__game.app.session.hero.motion.path.length)) === 0, 'dragging gives no move order');
  await page.mouse.wheel(0, -600);
  await frames(page, 2);
  check((await pose()).distance < orbited.distance - 2, 'wheel zooms in');
  await page.mouse.move(640, 300);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(520, 300, { steps: 3 });
  await page.mouse.up({ button: 'middle' });
  const panned = await pose();
  check(!panned.following && Math.hypot(panned.x - start.x, panned.z - start.z) > 1, 'middle drag pans');
  await page.keyboard.press('KeyC');
  check((await pose()).following, 'C returns the camera to the hero');

  await page.keyboard.press('Escape');
  check((await state(page)).overlay === 'pause', 'Esc pauses');
  await page.locator('[aria-label="Pause music"]').last().click();
  check(!(await state(page)).music.playing, 'mini player pauses the music');
  await page.locator('[data-action="settings"]').click();
  await page.locator('[data-tab="controls"]').click();
  await page.locator('[data-binding="jump-1"]').click();
  await page.keyboard.press('KeyJ');
  check((await state(page)).settings.bindings.jump.includes('KeyJ'), 'a key can be rebound');
  await page.locator('.modal-header button').last().click();
  await page.locator('[data-action="resume"]').click();
  await page.keyboard.press('KeyJ');
  check((await hero()).jumping, 'the new key jumps');
  await game(page, () => window.__game.app.resetBindings());

  await game(page, () => window.__game.app.openMenu());
  await page.getByRole('button', { name: 'New Game' }).click();
  check((await state(page)).overlay === 'confirmNewGame', 'New Game asks before erasing a save');
  await page.locator('[data-action="cancel"]').click();
  check((await state(page)).hasSave, 'cancel keeps the save');
}

async function run(name, options, browser) {
  console.log(`\n== ${name}`);
  const context = await browser.newContext({ ...options, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  const report = (text) => {
    if (/GPU stall|software WebGL|swiftshader|KHR_parallel_shader_compile|AudioContext was not allowed/i.test(text)) return;
    errors.push(text);
    console.log(`     ${text.slice(0, 300)}`);
  };
  page.on('console', (message) => ['error', 'warning'].includes(message.type()) && report(`${message.type()}: ${message.text()}`));
  page.on('pageerror', (error) => report(`pageerror: ${error.message}`));
  const started = Date.now();
  await page.goto(url);
  await waitFor(page, () => window.__game?.app.store.get().ready, 240000);
  console.log(`     ready in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  await frames(page, 6);
  await shot(page, `${name}-menu`);
  console.log('     menu', await stats(page));

  await page.getByRole('button', { name: 'New Game' }).click();
  await waitFor(page, () => window.__game.app.store.get().screen === 'game');
  await simulate(page, 0.6);
  await shot(page, `${name}-game`);
  console.log('     game', await stats(page));
  const initialQuality = (await state(page)).settings.graphics;
  // Low keeps the software renderer quick while gameplay is checked.
  await game(page, () => window.__game.app.setGraphics('low'));

  // Move: tap or click the ground a few metres ahead of the hero.
  const before = await game(page, () => {
    const { app, scene } = window.__game;
    const hero = app.debugHero();
    const ahead = { x: hero.x + Math.sin(hero.facing) * 5, z: hero.z + Math.cos(hero.facing) * 5 };
    return { hero, target: scene.projectGround(ahead) };
  });
  if (options.hasTouch) await page.touchscreen.tap(before.target.x, before.target.y);
  else await page.mouse.click(before.target.x, before.target.y);
  await simulate(page, 1.5);
  const after = await game(page, () => window.__game.app.debugHero());
  check(Math.hypot(after.x - before.hero.x, after.z - before.hero.z) > 2, 'hero walks to the clicked ground');

  if (!options.hasTouch) {
    await page.mouse.click(640, 300, { button: 'right' });
    check(await game(page, () => window.__game.app.debugHero().jumping), 'right click starts a jump');
    await simulate(page, 0.25);
    await shot(page, `${name}-jump`);
    await simulate(page, 0.8);
  } else {
    await page.locator('[data-action="jump"]').tap();
    check(await game(page, () => window.__game.app.debugHero().jumping), 'jump button starts a jump');
    await simulate(page, 1);
  }
  await game(page, (level) => window.__game.app.setGraphics(level), initialQuality);

  // Select the enemy.
  const enemy = await game(page, () => window.__game.scene.screenPosition('blight-warden'));
  const size = options.viewport;
  if (enemy && enemy.x > 0 && enemy.x < size.width && enemy.y > 0 && enemy.y < size.height) {
    await page.mouse.click(enemy.x, enemy.y);
  } else {
    await game(page, () => window.__game.scene.select('blight-warden'));
  }
  await frames(page, 4);
  check((await state(page)).selection?.id === 'blight-warden', 'enemy can be selected');
  await shot(page, `${name}-selection`);

  await game(page, () => window.__game.app.setGraphics('low'));
  await page.locator('[data-action="end-turn"]').click();
  check((await state(page)).hud.side === 'enemy', 'End Turn passes to the enemy');
  await waitFor(page, () => window.__game.app.store.get().hud.side === 'player', 300000);
  check((await state(page)).hud.round === 2, 'round advances to 2');
  await game(page, (level) => window.__game.app.setGraphics(level), initialQuality);

  // Pause and settings.
  await page.locator('[data-action="pause"]').click();
  await shot(page, `${name}-pause`);
  await page.locator('[data-action="settings"]').click();
  await shot(page, `${name}-settings`);
  const levels = name === 'desktop' ? ['low', 'medium', 'high', 'ultra'] : ['high'];
  for (const level of levels) {
    await page.locator(`[data-quality="${level}"]`).click();
    await frames(page, 4);
    await page.locator('.modal-header button').last().click();
    await page.locator('[data-action="resume"]').click();
    await simulate(page, 0.3);
    await shot(page, `${name}-quality-${level}`);
    console.log(`     ${level}`, await stats(page));
    await page.locator('[data-action="pause"]').click();
    await page.locator('[data-action="settings"]').click();
  }
  await page.locator('[data-tab="controls"]').click();
  await shot(page, `${name}-controls`);
  await page.locator('[data-tab="language"]').click();
  await page.locator('[data-language="ar"]').click();
  await shot(page, `${name}-language-ar`);
  await page.locator('.modal-header button').last().click();
  await page.locator('[data-action="resume"]').click();
  await simulate(page, 0.3);
  await shot(page, `${name}-hud-ar`);
  await page.locator('[data-action="pause"]').click();
  await page.locator('[data-action="settings"]').click();
  await page.locator('[data-tab="language"]').click();
  await page.locator('[data-language="ru"]').click();
  await page.locator('.modal-header button').last().click();
  await page.locator('[data-action="chapters"]').click();
  await page.locator('[data-action="confirm"]').click();
  await frames(page, 4);
  await shot(page, `${name}-chapters-ru`);
  check((await page.locator('.chapter-card.locked').count()) === 6, 'six chapters are locked');
  await page.locator('.chapters-panel > .button').click();
  await frames(page, 4);
  await shot(page, `${name}-menu-ru`);

  // Persistence across reloads.
  await page.reload();
  await waitFor(page, () => window.__game?.app.store.get().ready, 240000);
  const saved = await state(page);
  check(saved.settings.language === 'ru' && saved.settings.graphics === levels.at(-1), 'settings persist after reload');
  check(saved.hasSave, 'save persists after reload');
  if (!options.hasTouch) await checkControls(page);

  check(errors.length === 0, `no console errors or warnings (${errors.length})`);
  await context.close();
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
for (const [name, options] of Object.entries(VIEWPORTS)) {
  if (!selected.length || selected.includes(name)) await run(name, options, browser);
}
await browser.close();
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll checks passed');
process.exitCode = failures.length ? 1 : 0;

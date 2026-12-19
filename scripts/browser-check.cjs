const { chromium } = require('playwright');
const OUT = process.env.OUT || require('path').join(__dirname, '../docs/screenshots');
const URL = process.env.URL || 'http://localhost:4173/';
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok, info }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text())) errors.push('warn: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const st = () => page.evaluate(() => window.__xyz);
  const sim = (expr) => page.evaluate(expr);
  check('page boots, frame loop running', !!(await st()) && (await st()).verts > 4000, 'verts=' + (await st()).verts);
  const v = (await st()).verts;
  check('body vertex count 4000-10000', v >= 4000 && v <= 10000, String(v));
  await page.screenshot({ path: OUT + '/01-parked.png' });

  // layout: no control overlaps another, none covers the car's screen position
  const rects = await page.evaluate(() => {
    const ids = ['hud', 'steer', 'pedal-gas', 'pedal-brake', 'btn-reset', 'btn-slow', 'btn-cam', 'btn-debug', 'btn-wall', 'btn-ramp'];
    const r = {};
    for (const id of ids) { const b = document.getElementById(id).getBoundingClientRect(); r[id] = [b.left, b.top, b.right, b.bottom]; }
    // car on screen: project cabin centre and bounding nodes
    const s = window.__sim, rig = window.__rig;
    return { r, car: null };
  });
  const ov = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const keys = Object.keys(rects.r);
  let overlaps = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (ov(rects.r[keys[i]], rects.r[keys[j]])) overlaps.push(keys[i] + '/' + keys[j]);
  check('no UI elements overlap each other', overlaps.length === 0, overlaps.join(','));
  // car screen box from projected node positions
  const carBox = await page.evaluate(() => {
    const s = window.__sim, cam = window.__rig.camera;
    const V = cam.position.constructor;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < s.n; i++) {
      const p = new V(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]).project(cam);
      const sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return [x0, y0, x1, y1];
  });
  const covering = keys.filter((k) => ov(rects.r[k], carBox));
  check('no control covers the car (chase view)', covering.length === 0, 'car box ' + carBox.map(Math.round).join(',') + (covering.length ? ' covered by ' + covering : ''));

  const tap = async (sel) => { const b = await page.locator(sel).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(150); };

  // multi-touch: hold gas and steer at the same time (two touch points)
  const cdp = await ctx.newCDPSession(page);
  const gas = await page.locator('#pedal-gas').boundingBox();
  const steer = await page.locator('#steer').boundingBox();
  const gp = { x: gas.x + gas.width / 2, y: gas.y + gas.height / 2, id: 1 };
  const sp = { x: steer.x + steer.width * 0.92, y: steer.y + steer.height / 2, id: 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gp] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gp, sp] });
  await page.waitForTimeout(1800);
  const during = await sim(() => ({ speed: window.__sim.speed, steer: window.__sim.steerAngle, thr: window.__sim.controls.throttle, st: window.__sim.controls.steer }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [gp] });
  await page.waitForTimeout(100);
  const afterRelease1 = await sim(() => ({ thr: window.__sim.controls.throttle, st: window.__sim.controls.steer }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(100);
  const afterRelease2 = await sim(() => ({ st: window.__sim.controls.steer }));
  check('multi-touch: gas + steer held together', during.thr === 1 && during.st > 0.5 && during.speed > 2 && during.steer > 0.05, JSON.stringify(during));
  check('multi-touch: releasing gas keeps steering, then steering springs back', afterRelease1.thr === 0 && afterRelease1.st > 0.5 && afterRelease2.st === 0, JSON.stringify([afterRelease1, afterRelease2]));
  await page.screenshot({ path: OUT + '/02-driving-touch.png' });

  // brake pedal
  await tap('#btn-reset');
  const brake = await page.locator('#pedal-brake').boundingBox();
  await page.touchscreen.tap(brake.x + 20, brake.y + 20);
  check('Reset button restores parked state', (await st()).damage === 0 && Math.abs((await st()).speed) < 0.5);

  // Slow-mo
  await tap('#btn-slow');
  const slowOn = (await st()).slowmo;
  await page.waitForTimeout(600);
  const stepsSlow = (await st()).steps;
  await tap('#btn-slow');
  check('Slow-mo 0.2x toggles (fewer steps per frame)', slowOn === true && (await st()).slowmo === false && stepsSlow <= 12, 'steps/frame in slow-mo=' + stepsSlow);

  // Camera
  await tap('#btn-cam');
  const camOrbit = (await st()).camera;
  await page.screenshot({ path: OUT + '/03-orbit.png' });
  await tap('#btn-cam');
  check('Camera button toggles chase/orbit', camOrbit === 'orbit' && (await st()).camera === 'chase');

  // Wall 100 (slow-mo for a mid-crash frame)
  await tap('#btn-slow');
  await tap('#btn-wall');
  await page.waitForTimeout(1100);
  await page.screenshot({ path: OUT + '/04-wall100-midcrash.png' });
  await tap('#btn-slow');
  await page.waitForTimeout(2500);
  let s1 = await st();
  check('Wall 100 crashes the car (damage, g)', s1.damage > 20 && s1.peakG > 10 && s1.resets === 0, `damage=${s1.damage.toFixed(1)} g=${s1.peakG.toFixed(1)} loose=${s1.loose}`);
  await page.screenshot({ path: OUT + '/05-wall100-after-chase.png' });
  await page.evaluate(() => { const r = window.__rig; r.mode = 'orbit'; r.orbitYaw = 2.5; r.orbitPitch = 0.3; r.orbitDist = 7; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: OUT + '/06-wall100-after-orbit.png' });

  // Debug view
  await tap('#btn-debug');
  await page.waitForTimeout(900);
  await page.screenshot({ path: OUT + '/07-debug.png' });
  const dbgText = await page.locator('#debug-text').textContent();
  check('Debug shows FPS, physics ms and beam states', /FPS \d+/.test(dbgText) && /physics [\d.]+ ms/.test(dbgText) && /broken \d+/.test(dbgText), dbgText.replace(/\n/g, ' | '));
  await page.evaluate(() => { const r = window.__rig; r.mode = 'chase'; });

  // Run 50 crashes
  await tap('#btn-batch');
  let batch = null;
  for (let i = 0; i < 120 && !batch; i++) { await page.waitForTimeout(1000); batch = await page.evaluate(() => window.__xyzBatch || null); }
  const btxt = await page.locator('#batch-text').textContent();
  check('Run 50 crashes completes in the browser, all pass', !!batch && batch.pass === 50, btxt.replace(/\n/g, ' | '));
  await page.screenshot({ path: OUT + '/08-debug-batch.png' });
  await tap('#btn-debug');

  // Ramp 100
  await tap('#btn-ramp');
  await page.waitForTimeout(1300);
  await page.screenshot({ path: OUT + '/09-ramp100-air.png' });
  await page.waitForTimeout(2500);
  s1 = await st();
  check('Ramp 100 launches without a physics reset', s1.resets === 0, `damage=${s1.damage.toFixed(1)} g=${s1.peakG.toFixed(1)}`);
  await page.screenshot({ path: OUT + '/10-ramp100-landed.png' });

  // Keyboard: R reset, W accelerate, A steer, T slow-mo, C camera
  await page.keyboard.press('r');
  await page.keyboard.down('w');
  await page.keyboard.down('a');
  await page.waitForTimeout(1200);
  const kb = await sim(() => ({ speed: window.__sim.speed, steer: window.__sim.controls.steer }));
  await page.keyboard.up('w');
  await page.keyboard.up('a');
  await page.keyboard.press('t');
  const kt = (await st()).slowmo;
  await page.keyboard.press('t');
  await page.keyboard.press('c');
  const kc = (await st()).camera;
  await page.keyboard.press('c');
  check('Keyboard W/A/R/T/C work', kb.speed > 2 && kb.steer < -0.5 && kt === true && kc === 'orbit', JSON.stringify(kb));

  // Portrait overlay (fresh context: the game page is fullscreen now)
  const pctx = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const pp = await pctx.newPage();
  pp.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await pp.goto(URL);
  await pp.waitForTimeout(1500);
  const rot = await pp.evaluate(() => getComputedStyle(document.getElementById('rotate')).display);
  await pp.screenshot({ path: OUT + '/11-portrait.png' });
  check('Portrait shows "Rotate your phone"', rot === 'flex');
  await pctx.close();

  check('no console errors', errors.length === 0, errors.slice(0, 5).join(' || '));
  console.log('SUMMARY', results.filter((r) => r.ok).length + '/' + results.length);
  await browser.close();
})();

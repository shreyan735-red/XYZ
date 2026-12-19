// Usage: node drive.cjs stills <outDir> t1 t2 ...   |   node drive.cjs video <out.mp4>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const dir = __dirname;
const b64 = f => fs.readFileSync(path.join(dir, f)).toString('base64');
const TL = fs.readFileSync(path.join(dir, 'timeline.json'), 'utf8');
const VO = fs.readFileSync(path.join(dir, 'vo_timings.json'), 'utf8');

(async () => {
  const [mode, out, ...rest] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('console', m => console.log('[page]', m.text()));
  page.on('pageerror', e => { console.error('[pageerror]', e); process.exit(1); });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="1080" height="1920"></canvas></body></html>`);
  await page.evaluate(async ([a, b]) => {
    const f1 = new FontFace('Montserrat', `url(data:font/woff2;base64,${a})`, { weight: '800' });
    const f2 = new FontFace('Montserrat', `url(data:font/woff2;base64,${b})`, { weight: '500' });
    document.fonts.add(await f1.load()); document.fonts.add(await f2.load());
  }, [b64('montserrat-latin-800-normal.woff2'), b64('montserrat-latin-500-normal.woff2')]);
  await page.addScriptTag({ content: `window.TL=${TL};window.VO=${VO};` });
  await page.addScriptTag({ content: fs.readFileSync(path.join(dir, 'render.js'), 'utf8') });

  const grab = async t => {
    const url = await page.evaluate(tt => { window.render(tt); return document.getElementById('c').toDataURL('image/png'); }, t);
    return Buffer.from(url.split(',')[1], 'base64');
  };

  if (mode === 'stills') {
    fs.mkdirSync(out, { recursive: true });
    for (const t of rest) fs.writeFileSync(path.join(out, `t${String(t).padStart(5, '0')}.png`), await grab(parseFloat(t)));
  } else {
    const tl = JSON.parse(TL);
    const n = tl.fps * tl.duration;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(tl.fps), '-c:v', 'png', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-tune', 'animation', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let i = 0; i < n; i++) {
      const buf = await grab(i / tl.fps);
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (i % 90 === 0) console.log(`frame ${i}/${n}`);
    }
    ff.stdin.end();
    await new Promise(r => ff.on('close', r));
  }
  await browser.close();
})();

// Usage: CH=<chapter 0-8> node drive.cjs stills <outDir> t1 t2 ...   |   CH=<n> node drive.cjs range <out.mp4> <firstFrame> <endFrame>
// Env: ENTRY=<module> renders a different entry file (component tests); SCALE=0.5 gives small, quick stills.
// An entry module sets window.ready (promise) and window.render(t), which draws onto <canvas id="out">.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const esbuild = require(path.join(__dirname, '..', 'node_modules', 'esbuild'));

const entry = path.resolve(process.env.ENTRY || path.join(__dirname, `ch${process.env.CH || '0'}.js`));
const scale = parseFloat(process.env.SCALE || '1');
const bundle = esbuild.buildSync({ entryPoints: [entry], bundle: true, write: false, format: 'iife', logLevel: 'error', loader: { '.woff': 'binary', '.woff2': 'binary', '.bin': 'binary' }, nodePaths: [path.join(__dirname, '..', 'node_modules')] }).outputFiles[0].text;

async function open() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('console', m => { if (!/GPU stall|GL Driver/.test(m.text())) console.log('[page]', m.text().slice(0, 1500)); });
  page.on('pageerror', e => { console.error('[pageerror]', e); process.exit(1); });
  await page.setContent('<!doctype html><html><body style="margin:0;background:#000"><canvas id="out" width="1920" height="1080"></canvas></body></html>');
  await page.evaluate(s => { window.SCALE = s[0]; window.CH = s[1]; }, [scale, parseInt(process.env.CH || '0', 10)]);
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => window.ready);
  const grab = async (t, type = 'image/png') => { // video frames travel as near-lossless JPEG: a third of the time of PNG
    const url = await page.evaluate(([tt, ty]) => { window.render(tt); return document.getElementById('out').toDataURL(ty, 0.98); }, [t, type]);
    return Buffer.from(url.split(',')[1], 'base64');
  };
  return { browser, grab };
}

async function segment(out, fps, from, to) {
  const { browser, grab } = await open();
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-vf', 'scale=in_range=full:out_range=tv', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-threads', '1', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = from; i < to; i++) {
    const buf = await grab(i / fps, 'image/jpeg');
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if ((i - from) % 24 === 0) console.log(`segment ${from}: ${i - from}/${to - from}`);
  }
  ff.stdin.end();
  await new Promise((res, rej) => ff.on('close', c => (c ? rej(new Error(`ffmpeg exit ${c}`)) : res())));
  await browser.close();
}

(async () => {
  const [mode, out, ...rest] = process.argv.slice(2);
  if (mode === 'stills') {
    fs.mkdirSync(out, { recursive: true });
    const { browser, grab } = await open();
    for (const t of rest) { const a = Date.now(); fs.writeFileSync(path.join(out, `t${parseFloat(t).toFixed(2).padStart(6, '0')}.png`), await grab(parseFloat(t))); console.log(t, `${Date.now() - a} ms`); }
    await browser.close();
    return;
  }
  if (mode === 'range') { // node drive.cjs range <out.mp4> <firstFrame> <endFrame>
    await segment(out, 24, +rest[0], +rest[1]);
    return;
  }
  throw new Error('use: stills <dir> t... | range <out.mp4> <first> <end>');
})();

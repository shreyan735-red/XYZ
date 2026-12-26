// Usage: node drive.cjs stills <outDir> t1 t2 ...   |   node drive.cjs video <out.mp4> [workers]
// Env: ENTRY=<module> renders a different entry file (component tests); SCALE=0.5 gives small, quick stills.
// An entry module sets window.ready (promise) and window.render(t), which draws onto <canvas id="out">.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const esbuild = require(path.join(__dirname, '..', 'node_modules', 'esbuild'));

const entry = path.resolve(process.env.ENTRY || path.join(__dirname, 'main.js'));
const scale = parseFloat(process.env.SCALE || '1');
const bundle = esbuild.buildSync({ entryPoints: [entry], bundle: true, write: false, format: 'iife', logLevel: 'error', loader: { '.woff': 'binary', '.woff2': 'binary' }, nodePaths: [path.join(__dirname, '..', 'node_modules')] }).outputFiles[0].text;

async function open() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('console', m => { if (!/GPU stall|GL Driver/.test(m.text())) console.log('[page]', m.text().slice(0, 1500)); });
  page.on('pageerror', e => { console.error('[pageerror]', e); process.exit(1); });
  await page.setContent('<!doctype html><html><body style="margin:0;background:#000"><canvas id="out" width="1080" height="1920"></canvas></body></html>');
  await page.evaluate(s => { window.SCALE = s; }, scale);
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => window.ready);
  const grab = async t => {
    const url = await page.evaluate(tt => { window.render(tt); return document.getElementById('out').toDataURL('image/png'); }, t);
    return Buffer.from(url.split(',')[1], 'base64');
  };
  return { browser, grab };
}

async function segment(out, fps, from, to) {
  const { browser, grab } = await open();
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-threads', '1', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = from; i < to; i++) {
    const buf = await grab(i / fps);
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if ((i - from) % 30 === 0) console.log(`segment ${from}: ${i - from}/${to - from}`);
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
    for (const t of rest) { const a = Date.now(); fs.writeFileSync(path.join(out, `t${parseFloat(t).toFixed(2).padStart(5, '0')}.png`), await grab(parseFloat(t))); console.log(t, `${Date.now() - a} ms`); }
    await browser.close();
    return;
  }
  if (mode === 'range') { // node drive.cjs range <out.mp4> <firstFrame> <endFrame>
    await segment(out, JSON.parse(fs.readFileSync(path.join(__dirname, 'timeline.json'))).fps, +rest[0], +rest[1]);
    return;
  }
  // render contiguous segments in parallel, then join them losslessly
  const { fps, duration } = JSON.parse(fs.readFileSync(path.join(__dirname, 'timeline.json'))), n = fps * duration, workers = parseInt(rest[0] || '4', 10);
  const segs = Array.from({ length: workers }, (_, i) => ({ f: `${out}.seg${i}.mp4`, a: Math.round(i * n / workers), b: Math.round((i + 1) * n / workers) }));
  await Promise.all(segs.map(s => segment(s.f, fps, s.a, s.b)));
  fs.writeFileSync(`${out}.txt`, segs.map(s => `file '${path.resolve(s.f)}'`).join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${out}.txt`, '-c', 'copy', out]);
  for (const s of segs) fs.unlinkSync(s.f);
  fs.unlinkSync(`${out}.txt`);
})();

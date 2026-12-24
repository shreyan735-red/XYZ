// Simulates the survey: node tools/makescans.cjs [scan names...]   (no names: every scan). Writes src/scans/*.gz.txt
// (gzip as base64 text: esbuild's binary loader needs 5 s per scan to unpack in the page, text plus the browser's own decoders 0.1 s).
// The geometry modules need a browser, so the ray casting runs inside a headless page (bundled like drive.cjs). It takes one of the
// machine's render slots (LOCKS folder, if set) while it works. Missing geometry modules are replaced by plain boxes from plan.js.
const zlib = require('zlib'), { execSync } = require('child_process'), fs = require('fs'), path = require('path');
const P = path.join(__dirname, '..'), OUT = path.join(P, 'src', 'scans'), esbuild = require(path.join(P, 'node_modules', 'esbuild'));
const lod = fs.existsSync('/usr/local/lib/node_modules_global') ? '/usr/local/lib/node_modules_global' : '';
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(path.join(lod || execSync('npm root -g').toString().trim(), 'playwright'))); }
const loader = { '.woff': 'binary', '.woff2': 'binary', '.bin': 'binary' }, nodePaths = [path.join(P, 'node_modules')];
const usable = f => { try { esbuild.buildSync({ entryPoints: [f], bundle: true, write: false, format: 'iife', logLevel: 'silent', loader, nodePaths }); return true; } catch { return false; } };
const maybe = { name: 'maybe', setup(b) { // import x from 'maybe:it' gives src/it.js, or an empty module when it is not there (or does not build)
  b.onResolve({ filter: /^maybe:/ }, a => { const f = path.join(P, 'src', `${a.path.slice(6)}.js`); const ok = !process.env.BOXES && fs.existsSync(f) && usable(f); console.log(a.path.slice(6), ok ? 'module' : 'boxes'); return ok ? { path: f } : { path: a.path, namespace: 'none' }; });
  b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export {}' }));
} };
(async () => {
  const names = process.argv.slice(2), code = (await esbuild.build({ entryPoints: [path.join(__dirname, 'makescans.entry.js')], bundle: true, write: false, format: 'iife', logLevel: 'error', loader, nodePaths, plugins: [maybe] })).outputFiles[0].text;
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await browser.newPage();
  page.on('console', m => { if (!/GPU stall|GL Driver/.test(m.text())) console.log(m.text().slice(0, 900)); }); page.on('pageerror', e => { console.error('[pageerror]', e.stack || e); process.exit(1); });
  await page.exposeFunction('saveBin', (name, b64) => { const b = Buffer.from(b64, 'base64'), z = zlib.gzipSync(b, { level: 9 }).toString('base64'), f = path.join(OUT, `${name}.gz.txt`); fs.writeFileSync(`${f}.tmp`, z); fs.renameSync(`${f}.tmp`, f); console.log(`${name}: ${(b.length / 1e6).toFixed(2)} MB raw, ${(z.length / 1e6).toFixed(2)} MB stored`); });
  await page.setContent('<!doctype html><body><canvas id="out"></canvas></body>'); await page.evaluate(n => { window.NAMES = n; window.SCALE = 0.1; }, names);
  await page.addScriptTag({ content: code }); await page.evaluate(() => window.ready); await browser.close();
})();

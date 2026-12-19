# XYZ v0.1

A browser crash test: a 105-node / 836-beam car that crumples, built for a mid-range
Android phone in landscape. Vite + TypeScript + three.js, no physics library.

![100 km/h wall crash](docs/screenshots/wall100-closeup.png)

```bash
npm install
npm test        # headless physics tests
npm run dev     # http://localhost:5173
```

Controls: steering pad bottom-left, GAS / BRAKE bottom-right (brake at standstill = reverse).
Keyboard: W/S gas/brake, A/D steer, R reset, T slow-mo, C camera.

See `CLAUDE.md` for architecture and rules; all tuning lives in `src/config.ts`.

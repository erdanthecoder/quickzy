# Third-party code

qrcode.js and jsqr.min.js are loaded as classic scripts, only on the pages that need them.
three.module.min.js is an ES module, loaded by the 3D games.

- **qrcode.js** — qrcode-generator 1.4.4 by Kazuhiko Arase. MIT licence.
  https://github.com/kazuhikoarase/qrcode-generator
- **three.module.min.js** — three.js r170 (build/three.module.min.js from the npm package three@0.170.0) by the three.js authors. MIT licence.
  https://github.com/mrdoob/three.js
- **jsqr.min.js** — jsQR 1.4.0 by Cosmo Wolfe. Apache License 2.0.
  https://github.com/cozmo/jsQR

jsqr.min.js is minified from the npm package with esbuild; qrcode.js is the original file.

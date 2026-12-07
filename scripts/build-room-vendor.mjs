import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';
await build({ stdin: { contents: "import QRCode from 'qrcode'; export const toCanvas = QRCode.toCanvas;", resolveDir: process.cwd() },
  outfile: 'metro_wander/vendor/qrcode.mjs', bundle: true, minify: true, format: 'esm', platform: 'browser', target: ['safari15','chrome100'],
  banner: { js: '// qrcode 1.5.4 (MIT). See qrcode-LICENSE.txt. Regenerate: npm run build:room-vendor' } });
await copyFile('node_modules/qrcode/license', 'metro_wander/vendor/qrcode-LICENSE.txt');

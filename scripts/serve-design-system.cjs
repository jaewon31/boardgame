// Local viewer for the Table Mate design-system gallery (test fixture, not an app route).
// Usage: node scripts/serve-design-system.cjs  → http://127.0.0.1:4173/   (PORT=xxxx to change, Ctrl+C to stop)
// Loopback only. Same bundle settings as scripts/test-design-system.cjs; fonts are inlined, no CDN.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const port = Number(process.env.PORT || 4173);

(async () => {
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/design-system-fixture.jsx')], bundle: true, write: false,
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Table Mate · 디자인 시스템 갤러리</title><style>body{margin:0;background:#070D0C}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else if (req.url === '/' || req.url === '/index.html') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); }
    else { res.writeHead(404); res.end('Not found'); }
  });
  server.on('error', error => { console.error(error.message); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`Table Mate gallery: http://127.0.0.1:${port}/  (Ctrl+C to stop)`));
  fs.existsSync(path.join(root, 'apps/mobile/assets/fonts/OFL.txt')) || console.warn('fonts missing: apps/mobile/assets/fonts');
})().catch(error => { console.error(error); process.exitCode = 1; });

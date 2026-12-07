// FT-UI-034: publish byte-identical approved A2 exports; never regenerate the design.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../apps/mobile');
const copies = { 'icon-192.png':'icons/icon-192.png', 'icon-512.png':'icons/icon-512.png', 'icon-180.png':'icons/apple-touch-icon.png', 'maskable-512.png':'icons/maskable-512.png', 'favicon-16.png':'icons/favicon-16.png', 'favicon-32.png':'icons/favicon-32.png', 'favicon.ico':'favicon.ico', 'splash-brand.png':'brand/splash-brand.png' };
for (const [src, dest] of Object.entries(copies)) { const target=path.join(root,'public',dest); fs.mkdirSync(path.dirname(target),{recursive:true}); fs.copyFileSync(path.join(root,'assets/brand',src),target); }
console.log('Approved A2 public assets synchronized');

const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const mobile=path.resolve(__dirname,'..'),brand=path.join(mobile,'assets/brand');
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
test('FT-UI-034 approved A2 originals and exports remain byte-identical',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(brand,'approved-a2.json')));
 for(const item of manifest.files) assert.equal(hash(path.join(brand,item.file)),item.sha256,item.file);
});
test('FT-UI-034 PWA copies preserve approved artwork, identity and charcoal theme',()=>{
 const copies={'icon-192.png':'icons/icon-192.png','icon-512.png':'icons/icon-512.png','icon-180.png':'icons/apple-touch-icon.png','maskable-512.png':'icons/maskable-512.png','favicon-16.png':'icons/favicon-16.png','favicon-32.png':'icons/favicon-32.png','favicon.ico':'favicon.ico','splash-brand.png':'brand/splash-brand.png'};
 for(const [src,dest] of Object.entries(copies))assert.equal(hash(path.join(brand,src)),hash(path.join(mobile,'public',dest)),dest);
 const m=JSON.parse(fs.readFileSync(path.join(mobile,'public/manifest.webmanifest')));
 for(const field of ['id','start_url','scope'])assert.equal(m[field],'/');
 for(const field of ['background_color','theme_color'])assert.equal(m[field],'#151719');
 assert.ok(m.icons.some(i=>i.purpose==='maskable'&&i.sizes==='512x512'));
});
test('FT-UI-034 native icon and splash references resolve with approved dark background',()=>{
 const e=JSON.parse(fs.readFileSync(path.join(mobile,'app.json'))).expo;
 assert.equal(e.android.adaptiveIcon.backgroundColor,'#151719');
 const splash=e.plugins.find(p=>Array.isArray(p)&&p[0]==='expo-splash-screen')[1];
 assert.equal(splash.backgroundColor,'#151719');assert.equal(e.backgroundColor,'#151719');assert.equal(e.userInterfaceStyle,'dark');assert.equal(splash.resizeMode,'contain');assert.equal(splash.android.imageWidth,172);
 for(const f of [e.icon,e.web.favicon,splash.image,...['foregroundImage','backgroundImage','monochromeImage'].map(k=>e.android.adaptiveIcon[k])])assert.ok(fs.existsSync(path.join(mobile,f)),f);
});

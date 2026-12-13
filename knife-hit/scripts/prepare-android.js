// Run after `npx cap add android`, before `npx cap sync android`.
// 1) installs the launcher icon (legacy PNGs, adaptive icon removed so the full art shows)
// 2) locks the app to portrait
const fs = require('fs'), path = require('path');
const res = 'android/app/src/main/res';
const sizes = { 'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96, 'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192 };
for (const [dir, px] of Object.entries(sizes)) {
  const d = path.join(res, dir);
  fs.mkdirSync(d, { recursive: true });
  for (const n of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'])
    fs.copyFileSync(`resources/icons/icon-${px}.png`, path.join(d, n));
}
fs.rmSync(path.join(res, 'mipmap-anydpi-v26'), { recursive: true, force: true });

const mf = 'android/app/src/main/AndroidManifest.xml';
let x = fs.readFileSync(mf, 'utf8');
if (!x.includes('screenOrientation')) {
  x = x.replace('<activity ', '<activity android:screenOrientation="portrait" ');
  fs.writeFileSync(mf, x);
}
console.log('Android project prepared: icons + portrait lock');

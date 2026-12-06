// Run after `npx cap add android`, before `npx cap sync android`.
// 1) copies admob.config.json into www/  2) adds the AdMob App ID to AndroidManifest.xml
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync('admob.config.json', 'utf8'));
fs.mkdirSync('www', { recursive: true });
fs.copyFileSync('admob.config.json', 'www/admob.config.json');

const mf = 'android/app/src/main/AndroidManifest.xml';
let x = fs.readFileSync(mf, 'utf8');
if (!x.includes('com.google.android.gms.ads.APPLICATION_ID')) {
  x = x.replace('</application>',
    `    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${cfg.appId}"/>\n    </application>`);
  fs.writeFileSync(mf, x);
}
console.log('AdMob prepared. testing =', cfg.testing);

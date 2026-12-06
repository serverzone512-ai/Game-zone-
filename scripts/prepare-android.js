// Run after `npx cap add android`, before `npx cap sync android`.
// 1) copies admob.config.json + server.config.json into www/
// 2) adds the AdMob App ID to AndroidManifest.xml
// 3) adds the Google Play Billing plugin (Java + gradle dependency + registration)
// 4) installs the app icon
const fs = require('fs'), path = require('path');
const cfg = JSON.parse(fs.readFileSync('admob.config.json', 'utf8'));
fs.mkdirSync('www', { recursive: true });
fs.copyFileSync('admob.config.json', 'www/admob.config.json');
fs.copyFileSync('server.config.json', 'www/server.config.json');

const mf = 'android/app/src/main/AndroidManifest.xml';
let x = fs.readFileSync(mf, 'utf8');
if (!x.includes('com.google.android.gms.ads.APPLICATION_ID')) {
  x = x.replace('</application>',
    `    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${cfg.appId}"/>\n    </application>`);
  fs.writeFileSync(mf, x);
}

// --- Billing plugin ---
const appId = JSON.parse(fs.readFileSync('capacitor.config.json', 'utf8')).appId;
const pkgDir = path.join('android/app/src/main/java', ...appId.split('.'));
let java = fs.readFileSync('android-src/BillingPlugin.java', 'utf8').replace(/^package .*;/m, `package ${appId};`);
fs.writeFileSync(path.join(pkgDir, 'BillingPlugin.java'), java);

const main = path.join(pkgDir, 'MainActivity.java');
fs.writeFileSync(main, `package ${appId};

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BillingPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`);

const gr = 'android/app/build.gradle';
let g = fs.readFileSync(gr, 'utf8');
if (!g.includes('com.android.billingclient')) {
  g = g.replace(/dependencies\s*\{/, "dependencies {\n    implementation 'com.android.billingclient:billing:7.1.1'");
  fs.writeFileSync(gr, g);
}

// --- App icon (legacy PNG icons on every density; remove adaptive xml so these are used) ---
const res = 'android/app/src/main/res';
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  const dir = path.join(res, 'mipmap-' + d);
  fs.mkdirSync(dir, { recursive: true });
  for (const n of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'])
    fs.copyFileSync(`resources/android/${d}/ic_launcher.png`, path.join(dir, n));
}
fs.rmSync(path.join(res, 'mipmap-anydpi-v26'), { recursive: true, force: true });
console.log('Prepared. AdMob testing =', cfg.testing);

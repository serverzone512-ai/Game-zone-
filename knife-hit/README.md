# Knife Hit

A portrait knife-throwing arcade game. The whole game is one file: `www/index.html`.
GitHub Actions wraps it with Capacitor and builds an installable debug APK.

## Get the APK
1. Open the **Actions** tab of this repo.
2. Pick **Build Knife Hit APK**, then **Run workflow** (it also runs when anything in `knife-hit/` changes on `main`).
3. When the run is green, download **KnifeHit-debug-apk** from Artifacts, or open the **Knife Hit debug APK** release.
4. Install `app-debug.apk` on an Android phone (allow installs from unknown sources).

## What is demo
- Coin packs, Remove Ads and the +500 reward button are demo flows. No payment happens.
  Real purchases need Google Play Billing and real ads need an ad network (AdMob).
- The banner at the bottom is a 320x50 placeholder (`#adbar` in `www/index.html`).
- Fonts load from Google Fonts. Offline the game uses fallback fonts.

## Before Play Store
- Change `appId` in `capacitor.config.json` (it cannot change after the first upload).
- A debug APK cannot go on Play Store. Play needs a signed release bundle (AAB).
- Store icon: `resources/play-store-icon-512.png`.

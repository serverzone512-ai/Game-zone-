# Game Zone

Game Zone mobile app. The whole app is one file: `www/index.html`.
GitHub Actions wraps it with Capacitor and builds an installable debug APK.

## Get the APK
1. Open the **Actions** tab of this repo.
2. Pick **Build APK**, then **Run workflow** (it also runs on every push to `main`).
3. When the run is green, open it and download **GameZone-debug-apk** from Artifacts.
4. Unzip it and install `app-debug.apk` on an Android phone (allow installs from unknown sources).

## Before Play Store
- Change `appId` in `capacitor.config.json`. It cannot be changed after the first upload.
- A debug APK cannot go on Play Store. Play needs a signed release bundle (AAB).
- Real purchases need Google Play Billing, and real ads need AdMob. The app has demo versions of both.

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
- Real ads need AdMob (test IDs are in), real purchases use Google Play Billing (see below).

## AdMob (test ads)
`admob.config.json` holds the AdMob IDs. It currently uses your real AdMob IDs with `"testing": false`. Do NOT tap your own ads (risk of account ban). For testing set `"testing": true`.
Before release put your real App ID / Rewarded ID / Banner ID there and set `"testing": false`.
The Actions build copies this into the app and the Android manifest (`scripts/prepare-android.js`).
Ads only run inside the Android app; in a browser the demo ad is shown.

## server/
Purchase verification server for Google Play Billing (verify token with Google, block duplicate
token/order, handle refunds via Real-time Developer Notifications). See comments in `server/index.js`.

## Google Play Billing (coin purchases)
- In the Android app, **Buy** opens the Google Play payment sheet (`android-src/BillingPlugin.java`, added to the build by `scripts/prepare-android.js`).
- Create 7 in-app products (type: one-time / consumable) in Play Console with IDs `coins_100`, `coins_200`, `coins_300`, `coins_400`, `coins_500`, `coins_1000`, `coins_2000` and the matching prices.
- The app sends the purchase token to your server (`server/`); coins are added only after the server confirms with Google.
- Put your deployed server address in `server.config.json` (`{"serverUrl":"https://your-server"}`). Empty = purchases are refused.
- Play Billing only works for an app installed from Play (internal testing track), not from a sideloaded debug APK.

## App icon
Logo files are in `resources/` (512px version for the Play listing: `resources/play-store-icon-512.png`).

## Login (server)
In the Android app, sign up / log in goes through the server (`/api/signup`, `/api/login`). Passwords are stored as scrypt hashes; the app keeps a signed 30-day token. Purchases are accepted only with a valid token, and the account is taken from the token. Set the `AUTH_SECRET` environment variable (random, 32+ characters) before starting the server.

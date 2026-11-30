# Route Driver

The Android driver app for this repository. Current version is **0.1.1**.

It loads stops from a CSV, shows each customer’s code and shareable link, and posts GPS about every 15 seconds from a foreground service so the map keeps updating with the screen off. It does not wrap or brand Spoke.

A **debug-signed test build** is attached to the GitHub release. It is meant for trying the app on your own phone, not as a Play Store package. A production signing key is not included here. The debug keystore used to sign official test APKs is also not in this repository; generate a local one for your own builds.

The full instruction manual is in [docs/MANUAL.md](../docs/MANUAL.md).

## Setup

1. Install the APK from the release, or build one (below).
2. Enter your public server URL (an `https://` host, not `http://127.0.0.1`) and your driver token.
3. Tap **Save and connect**, then pick or create a route.
4. Import a CSV (see [samples/boca-demo-customers.csv](../samples/boca-demo-customers.csv)) or add codes with **New word**.
5. Tap **Start sharing location**, grant the location and notification permissions, and exempt the app from battery optimization.

The throwaway demo login `demo-boca` can only use the sample route `boca-demo`.

## Build

Needs JDK 17 and an Android SDK.

```bash
# In a local.properties file at this directory:
#   sdk.dir=/path/to/android-sdk
#
# Create a debug keystore (once):
#   keytool -genkeypair -alias routedriverdebug -keyalg RSA -keysize 2048 \
#     -validity 10000 -keystore keystore/debug.keystore \
#     -storepass androiddebug -keypass androiddebug \
#     -dname "CN=Route Driver Debug" -storetype PKCS12
#
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
./gradlew :app:testDebugUnitTest :app:assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk out-apk/route-driver-debug.apk
```

`app/build` is Gradle output and can be rebuilt. Keep a copy of a finished APK in `out-apk/` if you want one nearby; that folder is gitignored.

The `debug` build type looks for `keystore/debug.keystore` as configured in `app/build.gradle.kts`. Change those paths and passwords locally. Do not commit a keystore.

## Known limits

- Android may pause GPS unless the app is exempted from battery optimization and the sharing notification is left running.
- Codes are hashed on the server. The app stores the readable code on the phone after it is created. If a code was set only in the browser, tap **New word** on the phone to make a visible one.
- A CSV that has only addresses still imports; use **New word** to add initials and ZIP afterward.
- Customer links use the public URL you typed in settings. Use the public HTTPS host, not localhost.

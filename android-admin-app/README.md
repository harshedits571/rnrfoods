# RNRFoods Admin — Android App (Android Studio Project)

This Android Studio project wraps your live **RNRFoods Admin Panel** so:
- Everything runs inside a single standalone Android app (**RNRFoods Admin**).
- **Zero rebuilds needed for future updates:** Any change you make to the Admin website updates automatically inside the app.
- Includes native **Camera permission** (for barcode/QR scanning), **File/Image upload**, **WhatsApp/Phone links**, and **Android Print** (for GST invoices, QR labels, and manifests).

## How to Build the APK in Android Studio

1. **Set Your Admin URL (Optional):**
   - Open `app/src/main/res/values/strings.xml`.
   - Update `admin_url` from `https://192.168.1.33:3005` to your live deployed Admin HTTPS URL (for example `https://admin.rnrfoods.com`) when building for production.
2. **Open in Android Studio:**
   - Open Android Studio → **File → Open** → select the `android-admin-app` folder.
   - Wait for Gradle Sync to finish.
3. **Build the APK:**
   - Top menu: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - Click **locate** when the build finishes to get `app-debug.apk` (installable directly on any Android phone).

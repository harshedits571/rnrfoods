# RNRFoods Scanner — Android App (Android Studio Project)

Dedicated Android app (**RNRFoods Scanner**, `com.rnrfoods.scanner`) used only for scanning barcodes & pairing with your RNRFoods Admin Panel — no browser needed!

- Connects directly to **`https://rns-foods-admin.vercel.app/scanner`** (any future updates to your Admin website automatically update inside this app).
- Built-in **Scan Desktop QR to Pair** + remembers your PC pairing automatically.
- Supports **Billing**, **Wholesale New Orders**, **Stock-In**, **Pack & Verify**, **Box Dispatch**, and **Product Barcode Capture** in real time.

## How to Build the APK in Android Studio

1. Open Android Studio → **File → Open** → select the `android-scanner-app` folder.
2. Wait for Gradle Sync to finish.
3. Top menu: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Click **locate** to get `app-debug.apk` and install it on your phone.

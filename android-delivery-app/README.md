# RNRFoods Delivery — Android App (Android Studio Project)

This Android Studio project wraps your dedicated **RNRFoods Delivery & Field App** (`delivery/`) so your delivery staff only get:
- **City-Only Deliveries** (Online & Wholesale/B2B orders for your city, with 1-tap Call, WhatsApp, Google Maps & Mark Delivered)
- **Free Samples** (record samples given to shops/customers, synced to Admin in real time)
- **Expired Stock Pickups & Complaints** (synced to Admin in real time)
- **Shop Inquiries / Leads** (record future inquiry contacts, synced to Admin in real time)

## How to Build the APK in Android Studio

1. **Set Your Delivery App URL (Optional):**
   - Open `app/src/main/res/values/strings.xml`.
   - Update `admin_url` from `http://192.168.1.33:3002` to your live deployed Delivery App HTTPS URL (for example `https://delivery.rnrfoods.com`) when building for production.
2. **Open in Android Studio:**
   - Open Android Studio → **File → Open** → select the `android-delivery-app` folder.
   - Wait for Gradle Sync to finish.
3. **Build the APK:**
   - Top menu: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - Click **locate** when the build finishes to get `app-debug.apk` (installable directly on your delivery person's Android phone).

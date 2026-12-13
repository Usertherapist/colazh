# Colazh — کلاژ ساز

وب‌اپ ساخت کلاژ: عکس‌ها رو آپلود کن، نسبت کادر (۱:۱، ۴:۵، ۹:۱۶، …) و چیدمان رو انتخاب کن، عکس‌ها رو داخل خونه‌ها بکش/زوم کن (دو انگشت یا اسکرول) و خروجی JPEG باکیفیت (تا 2160px) بگیر.

## Stack
- React + TypeScript + Vite
- PWA (installable, offline)
- Rendering: DOM + GPU transforms برای ادیت روان؛ Canvas برای خروجی با همون هندسه
- آماده برای APK با Capacitor

## Dev
```bash
npm i
npm run dev
npm run build
```

## APK (بعداً)
```bash
npm i @capacitor/core @capacitor/cli @capacitor/android
npx cap init Colazh com.colazh.app --web-dir dist
npm run build && npx cap add android && npx cap open android
```

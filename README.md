# Colazh — کلاژ ساز

وب‌اپ و اپلیکیشن اندروید ساخت کلاژ:
- آپلود چند عکس هم‌زمان + چیدمان خودکار (۴۹ قالب برای ۱ تا ۱۰ عکس)
- **تغییر اندازه‌ی خونه‌ها با کشیدن خط وسط** (مثل Layout اینستاگرام)
- **چرخش ۹۰ درجه و قرینه‌ی افقی/عمودی** برای هر عکس
- **۱۰ فیلتر آماده** (قابل اعمال به هر عکس جداگانه یا کل کلاژ)
- **متن و استیکر** با کشیدن، چرخش، تغییر سایز و کادر رنگی
- **نسبت‌های ۱:۱، ۴:۵، ۹:۱۶، ۳:۴، ۲:۳، ۴:۳، ۱۶:۹** + فاصله، گردی گوشه و رنگ پس‌زمینه
- **دکمه‌ی برگشت (Undo)** و خروجی **JPG / PNG** تا عرض 2160px

## دمو و دانلود APK
- سایت: https://colazh.vercel.app
- آخرین APK اندروید: [Releases](https://github.com/Usertherapist/colazh/releases/latest)

## توسعه
```bash
npm i
npm run dev
npm run build
```

## بیلد محلی APK (با Capacitor)
```bash
npm run cap:sync
cd android && ./gradlew assembleDebug
# خروجی: android/app/build/outputs/apk/debug/app-debug.apk
```

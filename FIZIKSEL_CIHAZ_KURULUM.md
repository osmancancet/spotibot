# 📲 SpotiBot — Fiziksel Cihaz Kurulum Rehberi

Bu rehber, SpotiBot APK'sını fiziksel bir Android cihaza yüklemek ve tüm özelliklerin (uçak modu dahil) çalışması için gerekli adımları içerir.

---

## 📋 Gereksinimler

| Gereksinim | Minimum |
|-----------|---------|
| **Android sürümü** | 7.0 (API 24) ve üzeri |
| **Bilgisayar** | ADB kurulu (macOS / Windows / Linux) |
| **USB kablosu** | Veri aktarımı destekleyen USB-C / micro-USB |
| **İnternet** | Cihazda mobil veri veya Wi-Fi |

---

## 1️⃣ Cihazı Geliştirici Moduna Al

1. **Ayarlar** → **Telefon Hakkında** → **Yapı Numarası**'na **7 kez** art arda dokunun
2. "Artık bir geliştiricisisiniz!" mesajı görünecek
3. **Ayarlar** → **Geliştirici Seçenekleri** açılacak

---

## 2️⃣ USB Debugging'i Aç

1. **Ayarlar** → **Geliştirici Seçenekleri**
2. **USB Hata Ayıklama** (USB Debugging) → **Açık**
3. Cihazı bilgisayara USB ile bağlayın
4. Telefonda "Bu bilgisayara güvenilsin mi?" → **Evet / İzin Ver**

### Doğrulama:
```bash
adb devices
```
Çıktıda cihazınız `device` olarak görünmeli:
```
List of devices attached
ABC12345678    device
```

---

## 3️⃣ APK'yı Build Et ve Kur

### Seçenek A: Debug APK (Hızlı)
```bash
# Proje klasöründe:
cd android && ./gradlew assembleDebug && cd ..

# APK'yı cihaza yükle:
adb install android/app/build/outputs/apk/debug/app-debug.apk
```

### Seçenek B: Release APK (Optimize)
```bash
cd android && ./gradlew assembleRelease && cd ..
adb install android/app/build/outputs/apk/release/app-release.apk
```

> **Not:** Release APK proguard ile minified olur, daha küçük ve hızlıdır.

### Seçenek C: Direkt Cihazda Çalıştır (Metro + USB)
```bash
# Tek komutla her şeyi yap:
npm run run:fresh
```

---

## 4️⃣ ✈️ Uçak Modu İzni (KRİTİK)

Uçak modu ile IP değiştirme özelliği için **WRITE_SECURE_SETTINGS** izni gereklidir. Bu izin normal uygulamalara verilmez, ADB ile manuel verilmelidir.

### İzni Ver (Bir kez yeterli):
```bash
adb shell pm grant com.spotibot android.permission.WRITE_SECURE_SETTINGS
```

### Doğrulama:
```bash
adb shell dumpsys package com.spotibot | grep WRITE_SECURE
```
Çıktıda `android.permission.WRITE_SECURE_SETTINGS` görünmelidir.

### ⚠️ Önemli Notlar:
- Bu izin **uygulama silinip yeniden kurulursa tekrar verilmeli**
- İzin verilmezse uçak modu çalışmaz ama bot çalışmaya devam eder (IP değiştirmeden)
- Root'lu cihazlarda otomatik `su -c` ile çalışır, ADB gerekmez

---

## 5️⃣ Pil Optimizasyonu Kapatma

Android arka plan uygulamaları öldürebilir. Bunu engellemek için:

1. **Ayarlar** → **Pil** → **Pil Optimizasyonu**
2. **SpotiBot** uygulamasını bulun → **Optimize edilmesin** seçin

### Samsung cihazlar:
1. **Ayarlar** → **Pil ve Cihaz Bakımı** → **Pil**
2. **Arka Plan Kullanım Sınırları** → SpotiBot'u **hiçbir zaman uyutma** listesine ekleyin

### Xiaomi cihazlar:
1. **Ayarlar** → **Uygulamalar** → **SpotiBot** → **Pil Tasarrufu** → **Sınırsız**
2. **Güvenlik** uygulaması → **Otomatik Başlatma** → SpotiBot **Açık**

---

## 6️⃣ Ekran Süresi Ayarları

Bot çalışırken ekranın açık kalması için:

1. **Geliştirici Seçenekleri** → **Şarjdayken Ekranı Açık Tut** → **Açık**
2. Veya **Ayarlar** → **Ekran** → **Ekran Zaman Aşımı** → **30 dakika** veya **Hiçbir zaman**

> Bot zaten `KeepAwake` kullanıyor ama sistem seviyesinde de ayarlamak daha güvenli.

---

## 7️⃣ İlk Çalıştırma

1. SpotiBot uygulamasını açın
2. **Spotify hesabınızla giriş yapın** (WebView üzerinden)
3. "Giriş yaptım, devam et" butonuna basın
4. **Hedef şarkı URL'si**ni girin
5. **Botu Başlat** butonuna basın 🚀

---

## 🔧 Sorun Giderme

| Sorun | Çözüm |
|-------|-------|
| `adb devices` boş | USB kablosunun veri kablosu olduğundan emin olun, USB Debugging'i tekrar açın |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | `adb uninstall com.spotibot` ile eski sürümü kaldırın |
| Uçak modu çalışmıyor | ADB izin komutunu tekrar çalıştırın |
| Bot duraksıyor | Pil optimizasyonunu kapatın (Adım 5) |
| `SecurityException` | `adb shell pm grant com.spotibot android.permission.WRITE_SECURE_SETTINGS` |
| APK yüklenmiyor | `adb install -r` ile tekrar deneyin (üzerine yazma) |

---

## 📊 Uçak Modu Çalışma Akışı

```
Döngü Tamamlandı
       │
       ▼
  Her 3 döngüde 1?  ──No──▶ Devam
       │
      Yes
       │
       ▼
  ✈️ Uçak Modu AÇ
       │ (3-5 saniye bekle)
       ▼
  ✈️ Uçak Modu KAPAT
       │
       ▼
  İnternet kontrolü
  (max 30s bekle)
       │
       ▼
  ✅ Yeni IP ile devam
```

---

## 🔄 Güncelleme

Yeni APK yüklemek için:
```bash
# Eski veriyi koruyarak güncelle:
adb install -r android/app/build/outputs/apk/debug/app-debug.apk

# Temiz kurulum (veriler silinir):
adb uninstall com.spotibot
adb install android/app/build/outputs/apk/debug/app-debug.apk
# İzni tekrar ver:
adb shell pm grant com.spotibot android.permission.WRITE_SECURE_SETTINGS
```

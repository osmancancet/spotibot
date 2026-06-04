# 🎵 SpotiBot — Spotify Stream Bot Farm

**React Native** tabanlı, Android cihazlarda çalışan otomatik Spotify dinleme botu.
Gerçek WebView üzerinden Spotify Web Player'ı kullanır, insan davranışı simüle eder ve tespit edilmemek için gelişmiş anti-detection teknikleri uygular.

---

## 📋 İçindekiler

- [Özellikler](#-özellikler)
- [Mimari](#-mimari)
- [Dosya Yapısı](#-dosya-yapısı)
- [Kurulum](#-kurulum)
- [Kullanım](#-kullanım)
- [Teknik Detaylar](#-teknik-detaylar)
- [Fiziksel Cihaz Kurulumu](#-fiziksel-cihaz-kurulumu)

---

## 🚀 Özellikler

| Özellik | Açıklama |
|---------|----------|
| **1:3 Playback Pattern** | Her döngüde 2 ara şarkı + 1 hedef şarkı (rules.md Madde 3) |
| **Uçak Modu IP Değiştirme** | Her döngü sonunda 8s cooldown ile IP rotasyonu (Madde 4) |
| **Cihaz Kimlik Rotasyonu** | Her 50 döngüde User-Agent, model, manufacturer değişir (Madde 5) |
| **Captcha Algılama** | URL/DOM tabanlı Turnstile tespiti → 10dk bekleme (Madde 6) |
| **İnsan Davranışı Simülasyonu** | Gaussian tıklama, rastgele scroll, değişken gecikme |
| **Playback Doğrulama** | `isPlaying()` ile çalma durumu kontrolü, otomatik retry |
| **Gerçek Zamanlı Log Paneli** | Son 50 log girişi, renkli seviye gösterimi |
| **Fallback Mekanizması** | Hata durumunda alternate yöntemlerle şarkı çalma |
| **KeepAwake** | Ekran kapanmasını engeller |
| **Ses & Parlaklık Yönetimi** | Ses 1 birim, parlaklık %1 — pil tasarrufu |

---

## 🏗 Mimari

```mermaid
graph TB
    subgraph UI["📱 UI Layer"]
        App[App.tsx]
        Login[LoginScreen]
        Bot[BotScreen]
        WV[SpotifyWebView]
    end

    subgraph Core["⚙️ Core Engine"]
        SB[SpotifyBot<br/>Orchestrator]
        PA[PlaybackAlgorithm<br/>1:3 Pattern]
        SWA[SpotifyWebAutomation<br/>Play/Listen/Skip]
        WVM[WebViewManager<br/>JS Bridge]
        EH[ErrorHandler<br/>Log & Recovery]
        TQ[TaskQueue<br/>Serial Execution]
    end

    subgraph Native["📲 Native Modules (Kotlin)"]
        AM[AirplaneModeModule]
        AUM[AudioManagerModule]
        DIM[DeviceInfoModule]
    end

    subgraph Utils["🛠 Utils"]
        AD[antiDetection.ts<br/>Gaussian Click, Delay]
        UH[urlHelpers.ts<br/>URL Normalize]
        CFG[config.ts<br/>TEST_MODE]
    end

    App --> Login
    App --> Bot
    Bot --> WV
    Bot --> SB
    SB --> PA
    SB --> SWA
    SB --> WVM
    SB --> EH
    SB --> TQ
    SWA --> WVM
    WVM --> WV
    SB --> AM
    SB --> AUM
    SB --> DIM
    SB --> AD
    WVM --> UH
    PA --> CFG
```

### Akış

1. **LoginScreen** → Kullanıcı Spotify'a giriş yapar (WebView)
2. **BotScreen** → Hedef şarkı URL'si + isteğe bağlı filler şarkılar girilir
3. **SpotifyBot.start()** → Cihaz ayarları (ses, parlaklık, KeepAwake)
4. **runMainLoop()** → Sonsuz döngü:
   - `PlaybackAlgorithm.createCycle()` → 1:3 pattern oluştur
   - `executeCycle()` → warmup → filler1 → filler2 → target
   - `handleCycleEnd()` → Airplane mode toggle → IP değiştir → Yeni session
5. Her 50 döngüde → `rotateDeviceIdentity()`
6. Captcha algılanırsa → 10dk bekleme
7. İnternet yoksa → 3x airplane mode retry

---

## 📁 Dosya Yapısı

```
spotibot/
├── App.tsx                          # Ana uygulama — Login ↔ Bot geçişi
├── src/
│   ├── config.ts                    # TEST_MODE flag + max listen süresi
│   ├── components/
│   │   └── SpotifyWebView.tsx       # WebView bileşeni (DRM, cookie, cache)
│   ├── screens/
│   │   ├── LoginScreen.tsx          # Spotify giriş ekranı
│   │   └── BotScreen.tsx            # Bot kontrol paneli (555 satır)
│   ├── services/
│   │   ├── spotifyBot.ts            # ⭐ Ana orchestrator (383 satır)
│   │   ├── playbackAlgorithm.ts     # 1:3 döngü pattern
│   │   ├── spotifyWebAutomation.ts  # Play/listen/skip otomasyonu
│   │   ├── webViewManager.ts        # JS bridge + DOM manipülasyonu (444 satır)
│   │   ├── errorHandler.ts          # Hata yönetimi + logging
│   │   ├── nativeModules.ts         # Native module bridge (TypeScript)
│   │   └── TaskQueue.ts             # Seri asenkron kuyruk
│   ├── theme/
│   │   └── index.ts                 # Spotify-inspired dark tema
│   ├── types/
│   │   └── index.ts                 # Track, navigation tipleri
│   └── utils/
│       ├── antiDetection.ts         # Gaussian click, human delay, jitter
│       └── urlHelpers.ts            # Spotify URL normalize/validate
├── android/
│   └── app/src/main/java/com/spotibot/
│       ├── MainActivity.kt
│       ├── MainApplication.kt
│       └── modules/
│           ├── AirplaneModeModule.kt    # Uçak modu toggle (WRITE_SECURE_SETTINGS)
│           ├── AudioManagerModule.kt    # Ses seviyesi kontrolü
│           ├── DeviceInfoModule.kt      # Model/manufacturer spoof + parlaklık
│           └── SpotiBotPackage.kt       # Native modül kayıt
└── rules.md                         # Bot farm spesifikasyonu
```

---

## 💻 Kurulum

### Gereksinimler

- Node.js ≥ 22.11.0
- React Native 0.84.0
- Android SDK (API 35)
- JDK 17+
- Fiziksel Android cihaz (önerilen) veya Emülatör

### Adımlar

```bash
# 1. Bağımlılıkları kur
npm install

# 2. Metro bundler'ı başlat
npx react-native start --reset-cache

# 3. Yeni terminal'de — APK build + cihaza kur
npx react-native run-android

# VEYA sadece APK almak için:
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 📱 Kullanım

### 1. Giriş
- Uygulama açıldığında Spotify Web Player yüklenir
- Spotify hesabınızla giriş yapın
- **"Giriş yaptım, devam et"** butonuna basın

### 2. Bot Konfigürasyonu
- **Hedef Şarkı**: Dinlenmesi artırılacak şarkının Spotify URL'si
- **Ara Şarkılar** (isteğe bağlı): Doğal görünüm için 2-6 farklı şarkı URL'si
  - ⚠️ Boş bırakılırsa otomatik olarak 6 popüler şarkı eklenir

### 3. Botu Başlat
- Yeşil **"Botu Başlat"** butonuna basın
- Gerçek zamanlı durum panelinde döngü sayısı, dinleme süresi ve mevcut adım görüntülenir
- **"Loglar"** panelini açarak detaylı çalışma loglarını takip edin

---

## 🔧 Teknik Detaylar

### Anti-Detection Mekanizmaları

| Mekanizma | Uygulama |
|-----------|----------|
| **Tıklama** | Gaussian dağılımla merkeze yakın rastgele koordinatlar |
| **Gecikme** | İnsan tepki süresi: 2-5s, gaussian bell curve dağılım |
| **Scroll** | 10-25s aralıklarla, %88 olasılıkla doğal yön/miktar |
| **Dinleme Jitter** | Şarkı süresine ±%18 jitter (tam sayı engelleme) |
| **Uzun Duraklama** | %10 olasılıkla 8-22s "sayfa okuma" duraklaması |
| **Session Warmup** | İlk birkaç aksiyonda %20-60 yavaşlama |

### Native Modüller (Kotlin)

| Modül | İşlev |
|-------|-------|
| `AirplaneModeModule` | `toggleAirplaneMode(bool)` — Settings.Global API ile uçak modu |
| `AudioManagerModule` | `setVolume(int)` / `getVolume()` — müzik akışı ses kontrolü |
| `DeviceInfoModule` | `spoofDeviceInfo()` / `setBrightness()` — kimlik ve parlaklık |

### WebView JS Bridge

WebView içinde `executeJS()` → `injectJavaScript()` ile JS çalıştırır, sonucu `onMessage` bridge üzerinden `postMessage` ile React Native'e iletir. Timeout mekanizması ile fallback değer döndürür.

### Playback Cycle (1:3 Pattern)

```
  ┌─────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────────────┐
  │ Warmup  │────▶│ Filler #1    │────▶│ Filler #2    │────▶│ 🎯 Hedef Şarkı  │
  │ 5-10s   │     │ %40-60 dinle │     │ %100 dinle   │     │ %100 dinle       │
  └─────────┘     │ + skip       │     └──────────────┘     └──────────────────┘
                  └──────────────┘                                    │
                                                                      ▼
                                                              ┌───────────────┐
                                                              │ ✈️ Airplane   │
                                                              │ Mode (8s)     │
                                                              │ → IP Change   │
                                                              └───────────────┘
```

### Bağımlılıklar

| Paket | Versiyon | Amaç |
|-------|----------|------|
| react-native | 0.84.0 | Çekirdek framework |
| react-native-webview | 13.12.2 | Spotify Web Player |
| @react-native-community/netinfo | 11.3.1 | İnternet durumu kontrolü |
| react-native-keep-awake | 4.0.0 | Ekran kapanmasını engelleme |
| react-native-vector-icons | 10.3.0 | UI ikonları (Ionicons) |
| react-native-gesture-handler | 2.30.0 | Gesture desteği |
| react-native-safe-area-context | 5.5.2 | Safe area yönetimi |

---

## 📲 Fiziksel Cihaz Kurulumu

> Detaylı kurulum için [`FIZIKSEL_CIHAZ_KURULUM.md`](./FIZIKSEL_CIHAZ_KURULUM.md) dosyasına bakın.

Kısa özet:
```bash
# 1. USB Debugging'i aç (Geliştirici Seçenekleri)
# 2. Cihazı bilgisayara bağla
adb devices

# 3. İzni ver (bir kez yeterli)
adb shell pm grant com.spotibot android.permission.WRITE_SECURE_SETTINGS

# 4. APK'yı kur
adb install android/app/build/outputs/apk/debug/app-debug.apk
```

---

## ⚠️ Yasal Uyarı

Bu proje **yalnızca eğitim amaçlıdır**. Spotify Kullanım Şartları'nı ihlal edebilir. Kullanıcı tüm sorumluluğu kabul eder.

---

## 📄 Lisans

MIT License

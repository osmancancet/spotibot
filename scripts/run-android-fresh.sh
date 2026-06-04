#!/usr/bin/env bash
# Bu projenin bundle'ını yükletmek için: 8081'i kapat, adb reverse, cache temizle, Metro başlat, Android çalıştır.
set -e
cd "$(dirname "$0")/.."

echo ">>> Emülatör/cihaz için port 8081 yönlendiriliyor (adb reverse)..."
adb reverse tcp:8081 tcp:8081 2>/dev/null || true
echo ">>> Uçak modu izni (WRITE_SECURE_SETTINGS) veriliyor..."
adb shell pm grant com.spotibot android.permission.WRITE_SECURE_SETTINGS 2>/dev/null || true

echo ">>> Port 8081 kapatılıyor (eski Metro)..."
lsof -ti:8081 | xargs kill -9 2>/dev/null || true
sleep 2

echo ">>> Metro cache temizleniyor..."
rm -rf "$TMPDIR/metro-*" "$TMPDIR/haste-*" 2>/dev/null || true
npx react-native start --reset-cache &
METRO_PID=$!
echo ">>> Metro başlatıldı (PID $METRO_PID), 15 saniye bekleniyor..."
sleep 15

echo ">>> Android yükleniyor..."
npx react-native run-android

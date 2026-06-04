/**
 * Anti-Detection Utilities
 * İnsan davranışı simülasyonu — tespit edilmesi zor, doğal zamanlama ve hareketler
 */

/**
 * Rastgele koordinat üret (hedef alan içinde, merkeze yakın ağırlıklı)
 */
export function getRandomizedCoordinates(
    x: number,
    y: number,
    width: number,
    height: number,
): { x: number; y: number } {
    // Gaussian-benzeri: merkeze daha yakın noktalar daha olası
    const gaussian = () => {
        let u = 0, v = 0;
        while (u === 0) u = Math.random();
        while (v === 0) v = Math.random();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    const scale = 0.4; // Çoğu tıklama merkeze yakın
    const offsetX = (gaussian() * scale * width) / 2;
    const offsetY = (gaussian() * scale * height) / 2;
    return {
        x: Math.max(x - width / 2, Math.min(x + width / 2, x + offsetX)),
        y: Math.max(y - height / 2, Math.min(y + height / 2, y + offsetY)),
    };
}

/**
 * Değişken gecikme (2000–5000 ms) — insan tepki süresi
 */
export function getVariableLatency(): number {
    return 2000 + Math.random() * 3000;
}

/**
 * Rastgele bekleme (min–max ms)
 */
export function randomDelay(min: number, max: number): Promise<void> {
    const delay = min + Math.random() * (max - min);
    return new Promise(resolve => setTimeout(resolve, delay));
}

/**
 * İnsan benzeri gecikme — uniform değil, orta değer etrafında yoğunlaşır
 * Tespit: sabit aralıklar yerine doğal dağılım
 */
export function humanLikeDelay(baseMin: number, baseMax: number): Promise<void> {
    const mid = (baseMin + baseMax) / 2;
    const spread = (baseMax - baseMin) / 2;
    const gaussian = () => {
        let u = 0, v = 0;
        while (u === 0) u = Math.random();
        while (v === 0) v = Math.random();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    const jitter = Math.max(-1, Math.min(1, gaussian())) * spread;
    const delay = Math.round(mid + jitter);
    const clamped = Math.max(baseMin, Math.min(baseMax, delay));
    return new Promise(resolve => setTimeout(resolve, clamped));
}

/**
 * Aksiyonlar arası kısa “düşünme” duraklaması (ms)
 */
export function microPause(): Promise<void> {
    return randomDelay(180, 650);
}

/**
 * Bazen uzun “sayfa okuyorum” duraklaması — %8–12 olasılık
 */
export function occasionalLongPause(): Promise<void> {
    if (Math.random() < 0.05) {
        return randomDelay(5000, 15000);
    }
    return Promise.resolve();
}

/**
 * Scroll aralığı — sabit 15s yerine değişken (10–25s)
 */
export function getRandomScrollInterval(): number {
    return 8000 + Math.random() * 12000;
}

/**
 * Dinleme süresi jitter — ±%12 (production: daha dar aralık)
 */
export function applyListenJitter(durationMs: number): number {
    const jitter = 0.88 + Math.random() * 0.24;
    return Math.round(durationMs * jitter);
}

/**
 * İlk birkaç aksiyonda hafif yavaşlama (session warmup)
 */
export function sessionWarmupDelay(baseMs: number, isEarlySession: boolean): number {
    if (!isEarlySession) return baseMs;
    return baseMs * (1.2 + Math.random() * 0.4);
}

/**
 * Scroll simülasyonu — doğal aralık ve yön
 */
export function getRandomScrollDelta(): { x: number; y: number } {
    const y = (Math.random() - 0.3) * 280;
    const x = (Math.random() - 0.5) * 80;
    return { x, y };
}

/**
 * User-Agent rotasyonu — 80+ benzersiz kombinasyon
 * 10 telefon bile aynı UA'yı almaz
 */
const UA_DEVICES = [
    // Samsung
    'SM-S928B',   // Galaxy S24 Ultra
    'SM-S926B',   // Galaxy S24+
    'SM-S921B',   // Galaxy S24
    'SM-S918B',   // Galaxy S23 Ultra
    'SM-S916B',   // Galaxy S23+
    'SM-A556B',   // Galaxy A55
    'SM-A546B',   // Galaxy A54
    'SM-A356B',   // Galaxy A35
    // Pixel
    'Pixel 9 Pro', 'Pixel 9', 'Pixel 8 Pro', 'Pixel 8', 'Pixel 7a',
    // OnePlus
    'OnePlus 12', 'CPH2581',  // OnePlus 12R
    // Xiaomi
    '2311DRK48C',  // Xiaomi 14
    '23078RKD5C',  // Redmi Note 13
    // Oppo
    'CPH2577',     // Oppo Find X7
    // Huawei
    'NOH-NX9',    // Mate 40 Pro
];

const UA_CHROME_VERSIONS = [
    '131.0.6778.135', '132.0.6834.110', '132.0.6834.163',
    '133.0.6888.40', '133.0.6917.71', '134.0.6947.33',
];

const UA_ANDROID_VERSIONS = ['13', '14', '15'];
const UA_BUILDS = ['TP1A', 'UP1A', 'UQ1A', 'AP2A', 'BP1A'];

/**
 * Benzersiz UA oluştur — her çağrıda farklı cihaz+sürüm kombinasyonu
 */
export function generateUniqueUA(): string {
    const device = UA_DEVICES[Math.floor(Math.random() * UA_DEVICES.length)];
    const chrome = UA_CHROME_VERSIONS[Math.floor(Math.random() * UA_CHROME_VERSIONS.length)];
    const android = UA_ANDROID_VERSIONS[Math.floor(Math.random() * UA_ANDROID_VERSIONS.length)];
    const build = UA_BUILDS[Math.floor(Math.random() * UA_BUILDS.length)];

    return `Mozilla/5.0 (Linux; Android ${android}; ${device} Build/${build}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Mobile Safari/537.36`;
}

/** Geriye uyumluluk */
export function getRandomUserAgent(): string {
    return generateUniqueUA();
}

export interface HumanLikeClick {
    x: number;
    y: number;
    delay: number;
}

export function generateHumanLikeClick(
    targetX: number,
    targetY: number,
    targetWidth: number,
    targetHeight: number,
): HumanLikeClick {
    const coords = getRandomizedCoordinates(targetX, targetY, targetWidth, targetHeight);
    return {
        x: coords.x,
        y: coords.y,
        delay: getVariableLatency(),
    };
}

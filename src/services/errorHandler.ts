/**
 * Error Handler — Gerçek hata yönetimi
 * Captcha, internet, playback, ban durumları için aksiyonlar
 */

import { airplaneMode } from './nativeModules';
import { randomDelay } from '../utils/antiDetection';
import { isConnected, waitForConnection, invalidateCache } from '../utils/networkHelper';

export enum ErrorType {
    CAPTCHA_TURNSTILE = 'CAPTCHA_TURNSTILE',
    NO_INTERNET = 'NO_INTERNET',
    PLAYBACK_FAILED = 'PLAYBACK_FAILED',
    ACCOUNT_BAN = 'ACCOUNT_BAN',
    UNKNOWN = 'UNKNOWN',
}

export type LogEntry = {
    timestamp: string;
    level: 'info' | 'warn' | 'error';
    message: string;
};

type LogListener = (entry: LogEntry) => void;

class ErrorHandler {
    private logs: LogEntry[] = [];
    private maxLogs = 200;
    private listeners: LogListener[] = [];

    /**
     * Log dinleyici ekle (UI callback)
     */
    onLog(listener: LogListener): () => void {
        this.listeners.push(listener);
        return () => {
            this.listeners = this.listeners.filter(l => l !== listener);
        };
    }

    private emit(entry: LogEntry): void {
        this.logs.push(entry);
        if (this.logs.length > this.maxLogs) {
            this.logs = this.logs.slice(-this.maxLogs);
        }
        for (const l of this.listeners) {
            try { l(entry); } catch { }
        }
    }

    /**
     * Log kaydet
     */
    log(message: string, level: 'info' | 'warn' | 'error' = 'info'): void {
        const entry: LogEntry = {
            timestamp: new Date().toISOString(),
            level,
            message,
        };
        this.emit(entry);
        // Tüm seviyeler console.log ile — console.error/warn LogBox popup tetikler
        console.log(`[Bot] ${message}`);
    }

    /**
     * Hata tipine göre aksiyon
     */
    async handleError(errorType: ErrorType, context?: any): Promise<void> {
        switch (errorType) {
            case ErrorType.CAPTCHA_TURNSTILE:
                await this.handleCaptcha();
                break;
            case ErrorType.NO_INTERNET:
                await this.handleNoInternet();
                break;
            case ErrorType.PLAYBACK_FAILED:
                this.handlePlaybackFailed(context);
                break;
            case ErrorType.ACCOUNT_BAN:
                this.handleAccountBan();
                break;
            default:
                const msg = context instanceof Error
                    ? context.message || String(context)
                    : JSON.stringify(context);
                this.log(`Bilinmeyen hata: ${msg}`, 'error');
        }
    }

    /**
     * Captcha/Turnstile algılandı
     * → IP değiştir, 10 dakika bekle
     */
    private async handleCaptcha(): Promise<void> {
        this.log('⚠️ Captcha/Turnstile algılandı! IP değiştiriliyor, 10 dk bekleme başlıyor.', 'warn');

        // IP değiştir
        try {
            await airplaneMode.toggle(true);
            await randomDelay(3000, 5000);
            await airplaneMode.toggle(false);
            invalidateCache();
            const connected = await waitForConnection({ timeoutMs: 35000, pollIntervalMs: 3000 });
            this.log(connected ? 'IP değiştirildi.' : 'IP değiştirildi ama bağlantı gecikebilir.', 'info');
        } catch {
            this.log('Uçak modu ile IP değiştirilemedi — devam ediliyor.', 'warn');
        }

        // 8 dakika bekle
        this.log('8 dakika bekleniyor…', 'info');
        const waitMinutes = 8 * 60 * 1000;
        const checkInterval = 30_000;
        let waited = 0;
        while (waited < waitMinutes) {
            await randomDelay(checkInterval - 2000, checkInterval + 2000);
            waited += checkInterval;
            const remaining = Math.ceil((waitMinutes - waited) / 60000);
            if (remaining > 0) {
                this.log(`Captcha bekleme: ${remaining} dk kaldı`, 'info');
            }
        }
        this.log('Captcha bekleme süresi doldu.', 'info');
    }

    /**
     * İnternet yok → Uçak modunu 3x aç-kapat
     */
    private async handleNoInternet(): Promise<void> {
        this.log('İnternet bağlantısı yok. Uçak modu 3x denenecek.', 'warn');

        for (let i = 0; i < 3; i++) {
            try {
                this.log(`Airplane toggle denemesi ${i + 1}/3`, 'info');
                await airplaneMode.toggle(true);
                await randomDelay(2000, 4000);
                await airplaneMode.toggle(false);
                invalidateCache();
                await randomDelay(3000, 5000);
                if (await isConnected()) {
                    this.log('İnternet geri geldi!', 'info');
                    return;
                }
            } catch {
                this.log(`Airplane toggle ${i + 1} başarısız`, 'warn');
            }
        }

        this.log('3 denemede internet gelmedi. 45s bekleniyor…', 'warn');
        await randomDelay(40000, 50000);
    }

    /**
     * Playback hatası
     */
    private handlePlaybackFailed(context?: any): void {
        const step = context?.step || 'unknown';
        this.log(`Playback hatası (step: ${step}). Sonraki adıma geçiliyor.`, 'warn');
    }

    /**
     * Hesap banı
     */
    private handleAccountBan(): void {
        this.log('❌ Account Terminated — Hesap banlandı!', 'error');
    }

    /**
     * Logları al
     */
    getLogs(): LogEntry[] {
        return [...this.logs];
    }

    getRecentLogs(count = 20): LogEntry[] {
        return this.logs.slice(-count);
    }

    clearLogs(): void {
        this.logs = [];
    }
}

export const errorHandler = new ErrorHandler();

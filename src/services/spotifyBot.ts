/**
 * Spotify Bot — Ana orchestrator
 *
 * - Session rotasyonu (cache temizle + yeni UA)
 * - Her 50 döngüde cihaz kimlik rotasyonu
 * - Captcha algılamada 10dk bekleme
 * - Her 3 döngüde uçak modu IP rotasyonu
 * - Çoklu hedef şarkı desteği
 */

import { taskQueue } from './TaskQueue';
import { playbackAlgorithm, PlaybackConfig, PlaybackCycle } from './playbackAlgorithm';
import { webViewManager } from './webViewManager';
import { spotifyWebAutomation } from './spotifyWebAutomation';
import { audioManager, deviceInfo } from './nativeModules';
import { errorHandler, ErrorType } from './errorHandler';
import { randomDelay, humanLikeDelay } from '../utils/antiDetection';
import { isValidSpotifyTrackUrl } from '../utils/urlHelpers';
import { isConnected, waitForConnection, invalidateCache } from '../utils/networkHelper';

let KeepAwake: any;
try {
    KeepAwake = require('react-native-keep-awake').default || require('react-native-keep-awake');
} catch {
    console.warn('KeepAwake yüklenemedi, stub kullanılıyor');
    KeepAwake = { activate: () => { }, deactivate: () => { } };
}

/** Cihaz kimlik rotasyon aralığı */
const IDENTITY_ROTATION_INTERVAL = 50;
const SPOTIFY_MIN_LISTEN_MS = 31_000;

export interface BotConfig {
    targetSongUrls: string[];
    fillerSongs: string[];
}

export interface BotStatus {
    isRunning: boolean;
    cycleCount: number;
    totalListenTimeSec: number;
    sessionStartedAt: string | null;
    lastIPChange: string | null;
    lastError: string | null;
}

export const STEP_LABELS: Record<string, { text: string; icon: string; color: string }> = {
    warmup: { text: 'Isınma', icon: 'flame-outline', color: '#FF9F0A' },
    fillerSong1: { text: 'Ara şarkı 1', icon: 'musical-note-outline', color: '#5E5CE6' },
    fillerSong2: { text: 'Ara şarkı 2', icon: 'musical-notes-outline', color: '#5E5CE6' },
    targetSong: { text: 'HEDEF çalınıyor', icon: 'star', color: '#30D158' },
    skipFiller1: { text: 'Geçiliyor…', icon: 'play-skip-forward', color: '#636366' },
    cycleEnd: { text: 'Döngü bitti', icon: 'checkmark-circle-outline', color: '#636366' },
    sessionReset: { text: 'IP değiştiriliyor…', icon: 'airplane-outline', color: '#FF9F0A' },
};

class SpotifyBot {
    private isRunning = false;
    private cycleCount = 0;
    private config: BotConfig | null = null;
    private currentStep = '';
    private totalListenTimeSec = 0;
    private sessionStartedAt: Date | null = null;
    private lastIPChange: Date | null = null;
    private lastError: string | null = null;
    private statusListeners: Array<(status: BotStatus, step: string) => void> = [];

    /**
     * Status değişikliği dinleyici ekle
     */
    onStatusChange(listener: (status: BotStatus, step: string) => void): () => void {
        this.statusListeners.push(listener);
        return () => {
            this.statusListeners = this.statusListeners.filter(l => l !== listener);
        };
    }

    private emitStatus(): void {
        const status = this.getStatus();
        for (const l of this.statusListeners) {
            try { l(status, this.currentStep); } catch { }
        }
    }

    /**
     * Bot'u başlat
     */
    async start(config: BotConfig): Promise<void> {
        if (this.isRunning) {
            throw new Error('Bot is already running');
        }

        // URL doğrulama — tüm hedef şarkılar
        if (!config.targetSongUrls || config.targetSongUrls.length === 0) {
            throw new Error('En az bir hedef şarkı URL\'si gerekli');
        }
        for (const url of config.targetSongUrls) {
            if (!isValidSpotifyTrackUrl(url)) {
                throw new Error(`Geçersiz Spotify track URL'si: ${url}`);
            }
        }

        this.config = config;
        this.isRunning = true;
        this.cycleCount = 0;
        this.currentStep = '';
        playbackAlgorithm.reset();
        taskQueue.clear(); // Önceki session'dan kalan state temizle
        this.totalListenTimeSec = 0;
        this.sessionStartedAt = new Date();
        this.lastError = null;
        spotifyWebAutomation.setCancellationCheck(() => !this.isRunning);
        this.emitStatus();

        errorHandler.log(`🚀 Bot başlatılıyor… (${config.targetSongUrls.length} hedef şarkı)`);

        try {
            await this.setupDevice();
        } catch (devErr: any) {
            errorHandler.log(`⚠️ Cihaz ayarı başarısız (devam ediliyor): ${devErr?.message}`, 'warn');
        }

        try {
            await webViewManager.startSession();
        } catch (sessErr: any) {
            errorHandler.log(`⚠️ Session başlatma sorunu (devam ediliyor): ${sessErr?.message}`, 'warn');
        }

        try {
            await randomDelay(500, 1000);
            await this.runMainLoop();
        } catch (error: any) {
            this.lastError = error?.message || 'Unknown error';
            errorHandler.log(`Bot ana döngü hatası: ${this.lastError}`, 'error');
            // Bot'u durdurmuyız, hata BotScreen'e THROW edilmez
            this.isRunning = false;
            this.emitStatus();
        }
    }

    /**
     * Bot'u durdur
     */
    async stop(): Promise<void> {
        this.isRunning = false;
        this.currentStep = '';
        taskQueue.clear();
        try {
            await webViewManager.endSession();
        } catch { /* ignore */ }
        try {
            KeepAwake.deactivate();
        } catch { /* ignore */ }
        errorHandler.log(`🛑 Bot durduruldu. Toplam ${this.cycleCount} döngü tamamlandı.`);
        this.emitStatus();
    }

    /**
     * Cihaz ayarları — ses 1 birim, parlaklık %1, ekran açık
     */
    private async setupDevice(): Promise<void> {
        try {
            KeepAwake.activate();
        } catch (e: any) {
            errorHandler.log(`KeepAwake başarısız: ${e?.message}`, 'warn');
        }

        try {
            await taskQueue.enqueue(async () => {
                await audioManager.setVolume(1);
                errorHandler.log('Ses seviyesi ayarlandı');
            });
        } catch (e: any) {
            errorHandler.log(`Ses ayarı başarısız: ${e?.message}`, 'warn');
        }

        try {
            await taskQueue.enqueue(async () => {
                await deviceInfo.setBrightness(1);
                errorHandler.log('Parlaklık ayarlandı');
            });
        } catch (e: any) {
            errorHandler.log(`Parlaklık ayarı başarısız: ${e?.message}`, 'warn');
        }
    }

    /**
     * Cihaz kimliğini değiştir
     * User-Agent + Build.MODEL + Build.MANUFACTURER
     */
    private async rotateDeviceIdentity(): Promise<void> {
        const fakeModels = [
            'SM-S918B', 'SM-S916B', 'SM-S911B',    // Samsung S23 serisi
            'Pixel 8 Pro', 'Pixel 8', 'Pixel 7a',  // Google Pixel
            'SM-G998B', 'SM-G991B',                  // Samsung S21 serisi
            'OnePlus 11', 'OnePlus 10 Pro',          // OnePlus
            'SM-A546B', 'SM-A536B',                  // Samsung A serisi
            'Redmi Note 12 Pro',                     // Xiaomi
        ];
        const fakeManufacturers = ['Samsung', 'Google', 'OnePlus', 'Xiaomi'];

        const model = fakeModels[Math.floor(Math.random() * fakeModels.length)];
        const manufacturer = fakeManufacturers[Math.floor(Math.random() * fakeManufacturers.length)];

        await deviceInfo.spoofInfo(model, manufacturer);
        errorHandler.log(`🔄 Cihaz kimliği değiştirildi: ${manufacturer} ${model}`);
    }

    /**
     * Session yenile (uçak modu yerine — gerçek telefonda güvenli)
     * Cache+cookie temizle, UA değiştir, kısa bekleme
     */
    private async rotateIP(): Promise<void> {
        try {
            errorHandler.log('🔄 Session yenileniyor…');
            // AUTH COOKIE'LERE DOKUNMA! Sadece hafif reset yap
            await webViewManager.softResetSession();
            invalidateCache();
            await randomDelay(2000, 3000);

            this.lastIPChange = new Date();
            errorHandler.log('✅ Session yenilendi');
        } catch (e: any) {
            errorHandler.log(`Session yenileme hatası: ${e?.message || '?'} — devam ediliyor`, 'warn');
        }
    }

    /**
     * Ana döngü
     */
    private async runMainLoop(): Promise<void> {
        if (!this.config) {
            throw new Error('Bot config not set');
        }

        while (this.isRunning) {
            const cycleStart = Date.now();

            try {
                // Her 50 döngüde kimlik rotasyonu
                if (this.cycleCount > 0 && this.cycleCount % IDENTITY_ROTATION_INTERVAL === 0) {
                    await this.rotateDeviceIdentity();
                }

                // Her döngüde rastgele bir hedef şarkı seç
                const targetUrl = this.config.targetSongUrls[
                    Math.floor(Math.random() * this.config.targetSongUrls.length)
                ];

                const cycleConfig: PlaybackConfig = {
                    targetSongUrl: targetUrl,
                    fillerSongs: this.config.fillerSongs,
                    warmupDuration: 2000 + Math.random() * 2000, // 2-4s
                };

                errorHandler.log(`🎯 Döngü #${this.cycleCount + 1} — Hedef: ${targetUrl.split('/').pop()?.substring(0, 10) || '?'}`);

                const cycle = playbackAlgorithm.createCycle(cycleConfig);

                await playbackAlgorithm.executeCycle(cycle, async step => {
                    this.setCurrentStep(step);
                    await this.handlePlaybackStep(step, cycle);
                });

                // Döngü sonu — session rotasyonu + her 3 döngüde IP değiştir
                this.cycleCount++;
                const cycleSec = Math.round((Date.now() - cycleStart) / 1000);
                this.totalListenTimeSec += cycleSec;
                this.emitStatus();
                errorHandler.log(`✅ Döngü #${this.cycleCount} tamamlandı (${cycleSec}s)`);

                await this.handleCycleEnd();

                // Döngüler arası kısa bekleme
                await randomDelay(300, 1000);

            } catch (error: any) {
                // Bot durduruldu — normal akış, hata loglanmaz
                if (error?.message === 'BOT_STOPPED' || !this.isRunning) {
                    break;
                }

                this.lastError = error?.message || 'Unknown';

                // Captcha hatası — session sıfırla + 10dk bekle
                if (error?.message === 'CAPTCHA_DETECTED') {
                    errorHandler.log('🔒 Captcha algılandı! IP değiştirip 10dk bekleniyor…', 'warn');
                    await webViewManager.endSession();

                    // IP değiştir
                    await this.rotateIP();

                    // 10 dakika bekle (iptal edilebilir)
                    errorHandler.log('⏳ 10 dakika bekleniyor…', 'info');
                    const captchaWaited = await this.interruptibleWait(580000 + Math.random() * 40000);
                    if (!captchaWaited) break;
                    errorHandler.log('Captcha bekleme bitti, devam ediliyor.', 'info');

                    if (this.isRunning) {
                        await webViewManager.startSession();
                    }
                    continue;
                }

                // Login wall hatası
                if (error?.message === 'LOGIN_WALL_DETECTED') {
                    errorHandler.log('🔒 Giriş duvarı! 3dk sonra yeni session…', 'error');
                    await webViewManager.endSession();
                    const loginWaited = await this.interruptibleWait(170000 + Math.random() * 30000);
                    if (!loginWaited) break;
                    if (this.isRunning) {
                        await webViewManager.startSession();
                    }
                    continue;
                }

                errorHandler.log(`Döngü hatası: ${this.lastError}`, 'error');
                await errorHandler.handleError(ErrorType.UNKNOWN, error);
                await randomDelay(2000, 4000);
            }
        }
    }

    /**
     * Playback adımını işle
     */
    private async handlePlaybackStep(step: string, cycle: PlaybackCycle): Promise<void> {
        if (!this.isRunning) return;

        await taskQueue.enqueue(async () => {
            if (!this.isRunning) return;

            try {
                switch (step) {
                    case 'warmup':
                        this.setCurrentStep('warmup');
                        await webViewManager.navigateToSpotify();
                        await humanLikeDelay(400, 800);
                        await webViewManager.simulateScroll();

                        // Warmup'ta captcha kontrolü
                        const hasCaptcha = await webViewManager.detectCaptcha();
                        if (hasCaptcha) {
                            throw new Error('CAPTCHA_DETECTED');
                        }
                        break;

                    case 'fillerSong1':
                        this.setCurrentStep('fillerSong1');
                        try {
                            await spotifyWebAutomation.listenForPercentage(
                                cycle.fillerSong1.url,
                                cycle.fillerSong1.listenPercentage
                            );
                        } catch (error: any) {
                            if (error?.message === 'CAPTCHA_DETECTED' || error?.message === 'BOT_STOPPED' || error?.message === 'LOGIN_WALL_DETECTED') throw error;
                            errorHandler.log('Filler 1 fallback — minimum 31s', 'warn');
                            await spotifyWebAutomation.listenForDuration(SPOTIFY_MIN_LISTEN_MS);
                        }
                        break;

                    case 'fillerSong2':
                        this.setCurrentStep('fillerSong2');
                        try {
                            await spotifyWebAutomation.listenForPercentage(
                                cycle.fillerSong2.url,
                                cycle.fillerSong2.listenPercentage
                            );
                        } catch (error: any) {
                            if (error?.message === 'CAPTCHA_DETECTED' || error?.message === 'BOT_STOPPED' || error?.message === 'LOGIN_WALL_DETECTED') throw error;
                            errorHandler.log('Filler 2 fallback — minimum 31s', 'warn');
                            await spotifyWebAutomation.listenForDuration(SPOTIFY_MIN_LISTEN_MS);
                        }
                        break;

                    case 'targetSong':
                        this.setCurrentStep('targetSong');
                        errorHandler.log('🎯 Hedef şarkı açılıyor…');
                        try {
                            // Süre bazlı %100 dinleme — DRM audio detection güvenilmez
                            await spotifyWebAutomation.listenForPercentage(
                                cycle.targetSong.url,
                                cycle.targetSong.listenPercentage
                            );
                            errorHandler.log('🎯 Hedef şarkı tamamen dinlendi');
                        } catch (error: any) {
                            if (error?.message === 'CAPTCHA_DETECTED' || error?.message === 'BOT_STOPPED' || error?.message === 'LOGIN_WALL_DETECTED') throw error;
                            errorHandler.log('Hedef şarkı fallback moduna geçildi', 'warn');
                            await webViewManager.navigateToUrl(cycle.targetSong.url);
                            await humanLikeDelay(800, 1400);
                            const played = await webViewManager.clickPlayButton();
                            if (!played) {
                                await humanLikeDelay(1500, 2500);
                                await webViewManager.clickPlayButton();
                            }
                            const tDuration = await webViewManager.getTrackDuration(true, cycle.targetSong.url);
                            await spotifyWebAutomation.listenForDuration(tDuration);
                        }
                        break;

                    case 'skipFiller1':
                        this.setCurrentStep('skipFiller1');
                        await humanLikeDelay(200, 400);
                        break;

                    case 'cycleEnd':
                        this.setCurrentStep('cycleEnd');
                        break;
                }
            } catch (error: any) {
                // Bilinen kontrol hataları — doğrudan yukarı fırlat, loglamadan
                if (error?.message === 'CAPTCHA_DETECTED') throw error;
                if (error?.message === 'BOT_STOPPED' || !this.isRunning) throw error;
                if (error?.message === 'LOGIN_WALL_DETECTED') throw error;
                errorHandler.log(`Playback step ${step} hatası: ${error?.message}`, 'error');
                await errorHandler.handleError(ErrorType.PLAYBACK_FAILED, { step, error });
                throw error;
            }
        });
    }

    /**
     * Döngü sonu — soft reset + her 3 döngüde IP değiştir
     */
    private async handleCycleEnd(): Promise<void> {
        if (!this.isRunning) return;

        await taskQueue.enqueue(async () => {
            // Her 3 döngüde IP değiştir (hız vs güvenlik dengesi)
            if (this.cycleCount % 3 === 0) {
                this.setCurrentStep('sessionReset');
                await this.rotateIP();
            }

            // Hafif rotasyon — auth cookie'lerine dokunma!
            await webViewManager.softResetSession();

            if (!(await isConnected())) {
                errorHandler.log('🌐 İnternet yok, bekleniyor…', 'warn');
                const reconnected = await waitForConnection({ timeoutMs: 35000, pollIntervalMs: 3000 });
                if (!reconnected) {
                    errorHandler.log('🌐 Hala internet yok, bağlantı gelene kadar bekleniyor…', 'warn');
                    await waitForConnection({ timeoutMs: 120000, pollIntervalMs: 5000 });
                }
            }
        });
    }

    /**
     * Uzun beklemeyi kısa parçalara böl — bot durdurulursa erken çık
     * @returns true bekleme tamamlandı, false bot durduruldu
     */
    private async interruptibleWait(totalMs: number): Promise<boolean> {
        const step = 5000;
        let elapsed = 0;
        while (elapsed < totalMs) {
            if (!this.isRunning) return false;
            await randomDelay(step * 0.8, step * 1.2);
            elapsed += step;
        }
        return true;
    }

    /**
     * Bot durumunu al
     */
    getStatus(): BotStatus {
        return {
            isRunning: this.isRunning,
            cycleCount: this.cycleCount,
            totalListenTimeSec: this.totalListenTimeSec,
            sessionStartedAt: this.sessionStartedAt?.toISOString() || null,
            lastIPChange: this.lastIPChange?.toISOString() || null,
            lastError: this.lastError,
        };
    }

    setCurrentStep(step: string): void {
        this.currentStep = step;
        this.emitStatus();
    }

    getCurrentStep(): string {
        return this.currentStep;
    }
}

export const spotifyBot = new SpotifyBot();

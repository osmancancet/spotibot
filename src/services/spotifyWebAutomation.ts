/**
 * Spotify Web Automation
 * Şarkı çalma, dinleme süresi yönetimi
 * webViewManager üzerinden çalışır
 */

import { webViewManager } from './webViewManager';
import { playbackAlgorithm } from './playbackAlgorithm';
import { errorHandler } from './errorHandler';
import { TEST_MODE, TEST_MAX_LISTEN_MS } from '../config';
import {
    humanLikeDelay,
    randomDelay,
    applyListenJitter,
} from '../utils/antiDetection';

const MAX_PLAY_RESTARTS = 3;
const SPOTIFY_MIN_LISTEN_MS = 31_000;

class SpotifyWebAutomation {
    private _isCancelled: () => boolean = () => false;

    /**
     * Cancellation callback ayarla — bot durma sinyali
     */
    setCancellationCheck(fn: () => boolean): void {
        this._isCancelled = fn;
    }

    private checkCancelled(): void {
        if (this._isCancelled()) {
            throw new Error('BOT_STOPPED');
        }
    }

    /**
     * Şarkıyı aç ve play butonuna tıkla
     * Captcha/Login wall → hata fırlatır (üst katman yakalar)
     */
    async playTrack(trackUrl: string): Promise<boolean> {
        const trackId = trackUrl.split('/').pop()?.substring(0, 15) || trackUrl;
        errorHandler.log(`🎵 Track yükleniyor: ${trackId}`);

        // Sayfaya git
        await webViewManager.navigateToUrl(trackUrl);
        await humanLikeDelay(400, 800);

        // Captcha kontrolü
        const hasCaptcha = await webViewManager.detectCaptcha();
        if (hasCaptcha) {
            throw new Error('CAPTCHA_DETECTED');
        }

        // Login wall kontrolü
        const loginWall = await webViewManager.detectLoginWall();
        if (loginWall) {
            throw new Error('LOGIN_WALL_DETECTED');
        }

        // Play butonunun DOM'da görünmesini bekle
        let found = await webViewManager.waitForPlayButton(8000);

        // "Page not found" kontrolü — 404 sayfasıysa hemen çık
        if (!found) {
            const pageText = await webViewManager.getPageText();
            if (pageText.includes('Page not found') || pageText.includes('page you are looking for')) {
                errorHandler.log(`❌ Şarkı bulunamadı (404): ${trackUrl}`, 'error');
                return false;
            }
        }

        if (!found) {
            // 2. deneme — sayfayı komple yeniden yükle
            errorHandler.log('Play butonu bulunamadı, sayfa yenileniyor…', 'warn');
            await webViewManager.navigateToUrl(trackUrl);
            await humanLikeDelay(1000, 2000);
            found = await webViewManager.waitForPlayButton(8000);
        }
        if (!found) {
            // 3. deneme — farklı URL formatıyla dene
            const cleanUrl = trackUrl.replace('/intl-tr/', '/').replace('/intl-en/', '/');
            errorHandler.log('Play butonu hala yok, alternatif URL deneniyor…', 'warn');
            await webViewManager.navigateToUrl(cleanUrl);
            await humanLikeDelay(1500, 2500);
            found = await webViewManager.waitForPlayButton(8000);
        }

        // Play butonuna tıkla
        let played = false;
        if (found) {
            played = await webViewManager.clickPlayButton();
        }

        if (!played) {
            // Son çare: sayfayı tekrar yükle ve dene
            errorHandler.log('Play başarısız veya çalıştırılamadı', 'warn');
            await webViewManager.navigateToUrl(trackUrl);
            await humanLikeDelay(1000, 2000);
            await webViewManager.waitForPlayButton(8000);
            const retryPlayed = await webViewManager.clickPlayButton();
            if (!retryPlayed) {
                errorHandler.log('Play tamamen başarısız', 'error');
                return false;
            }
        }

        // Şarkı bilgisi logla
        const trackInfo = await webViewManager.getTrackInfo();
        errorHandler.log(`▶ Çalıyor: ${trackInfo}`);

        return true;
    }

    /**
     * Belirli süre (ms) boyunca dinle
     * İnsan gibi: scroll atar, bazen duralar, çalma kontrolü yapar
     */
    async listenForDuration(durationMs: number, skipJitter: boolean = false): Promise<void> {
        const effectiveMs = TEST_MODE ? Math.min(durationMs, TEST_MAX_LISTEN_MS) : durationMs;
        // Jitter sadece doğrudan çağrılarda uygulanır, listenForPercentage zaten hesapladı
        const finalMs = skipJitter
            ? Math.max(effectiveMs, SPOTIFY_MIN_LISTEN_MS)
            : Math.max(applyListenJitter(effectiveMs), SPOTIFY_MIN_LISTEN_MS);

        errorHandler.log(`⏳ Dinleme: ${Math.round(finalMs / 1000)}s`);

        const start = Date.now();
        let playRestartCount = 0;
        let nextPlayCheckAt = 12000;
        let nextScrollAt = 8000 + Math.random() * 7000;        // İlk scroll 8-15s

        while (Date.now() - start < finalMs) {
            this.checkCancelled();
            const remaining = finalMs - (Date.now() - start);
            if (remaining <= 0) break;

            // Son 3s'de kısa uyku — taşmayı önle
            const sleepMs = remaining <= 3000 ? remaining : Math.min(3000, remaining);
            await randomDelay(sleepMs * 0.9, sleepMs * 1.1);

            const elapsed = Date.now() - start;
            // Süre dolduysa scroll/play check yapmadan çık
            if (elapsed >= finalMs) break;

            // ─── İnsan etkileşimleri ───
            if (elapsed >= nextScrollAt && finalMs - elapsed > 3000) {
                await webViewManager.simulateScroll();

                // Bazen scroll sonrası kısa duraklama (sayfa okuma)
                if (Math.random() < 0.3 && finalMs - elapsed > 5000) {
                    await randomDelay(1500, 3000);
                }

                // Sonraki scroll: 12-25s sonra
                nextScrollAt = elapsed + 12000 + Math.random() * 13000;
            }

            // ─── Çalma kontrol döngüsü ───
            if (elapsed >= nextPlayCheckAt && finalMs - elapsed > 5000) {
                const audioPlaying = await webViewManager.isAudioActuallyPlaying();
                const uiPlaying = await webViewManager.isPlaying();

                if (!audioPlaying && !uiPlaying) {
                    const captcha = await webViewManager.detectCaptcha();
                    if (captcha) throw new Error('CAPTCHA_DETECTED');

                    const loginWall = await webViewManager.detectLoginWall();
                    if (loginWall) throw new Error('LOGIN_WALL_DETECTED');

                    if (playRestartCount >= MAX_PLAY_RESTARTS) {
                        errorHandler.log(`⚠️ ${MAX_PLAY_RESTARTS} restart başarısız, devam…`, 'warn');
                        nextPlayCheckAt = elapsed + 60000;
                        continue;
                    }

                    errorHandler.log('Şarkı durmuş, tekrar başlatılıyor…', 'warn');
                    const restarted = await webViewManager.clickPlayButton();
                    playRestartCount++;

                    if (restarted) {
                        errorHandler.log('Tekrar başlatıldı ✓');
                        nextPlayCheckAt = elapsed + 15000;
                    } else {
                        nextPlayCheckAt = elapsed + 25000;
                    }
                } else {
                    nextPlayCheckAt = elapsed + 20000 + Math.random() * 10000;
                }
            }
        }

        errorHandler.log(`✓ Dinleme tamamlandı (${Math.round((Date.now() - start) / 1000)}s)`);
    }

    /**
     * Şarkıyı belirli yüzde kadar dinle
     */
    async listenForPercentage(trackUrl: string, percentage: number): Promise<void> {
        const played = await this.playTrack(trackUrl);
        if (!played) {
            errorHandler.log(`Play başarısız, ${Math.round(percentage)}% dinleme atlanıyor`, 'warn');
            return;
        }

        // Önce hardcoded duration map'ten bak, yoksa JS ile dene
        const isTarget = percentage >= 100;
        let duration = playbackAlgorithm.getKnownDuration(trackUrl);
        if (duration <= 0) {
            duration = await webViewManager.getTrackDuration(isTarget, trackUrl);
        } else {
            errorHandler.log(`Süre (hardcoded): ${Math.round(duration / 1000)}s`);
        }

        const listenMs = Math.max(
            Math.floor(duration * (percentage / 100)),
            SPOTIFY_MIN_LISTEN_MS
        );
        // Jitter burada uyguluyoruz, listenForDuration'a tekrar uygulatmayız
        const jitteredMs = applyListenJitter(listenMs);
        const finalMs = Math.max(jitteredMs, SPOTIFY_MIN_LISTEN_MS);

        const label = percentage >= 100 ? 'Tam dinleme' : `%${Math.round(percentage)} dinleme`;
        errorHandler.log(`⏳ ${label}: ${Math.round(finalMs / 1000)}s`);
        await this.listenForDuration(finalMs, true); // skipJitter=true
    }

    /**
     * Şarkıyı tam dinle — süre tahmin etmek yerine şarkının bitmesini bekle
     * Min 31s (stream sayılması için) + sonra 5s arayla audio durumunu kontrol et
     * Max 300s (5dk) güvenlik limiti
     */
    async listenFullTrack(trackUrl: string): Promise<void> {
        const played = await this.playTrack(trackUrl);
        if (!played) {
            errorHandler.log('Play başarısız, tam dinleme atlanıyor', 'warn');
            return;
        }

        const MAX_LISTEN_MS = 300_000; // 5dk güvenlik sınırı
        const MIN_LISTEN_MS = SPOTIFY_MIN_LISTEN_MS; // 31s — Spotify stream eşiği
        const CHECK_INTERVAL_MS = 5_000; // Her 5s kontrol et

        const start = Date.now();
        errorHandler.log(`⏳ Hedef dinleniyor (min ${MIN_LISTEN_MS / 1000}s, max ${MAX_LISTEN_MS / 1000}s)…`);

        // Önce minimum süre dinle
        await this.listenForDuration(MIN_LISTEN_MS);

        // Sonra şarkı bitene kadar dinle (veya max süre)
        let consecutiveStops = 0;
        let nextScrollAt = Date.now() + 10000 + Math.random() * 5000;

        while (Date.now() - start < MAX_LISTEN_MS) {
            this.checkCancelled();
            await randomDelay(CHECK_INTERVAL_MS * 0.8, CHECK_INTERVAL_MS * 1.2);

            // İnsan etkileşimi — scroll
            if (Date.now() >= nextScrollAt) {
                await webViewManager.simulateScroll();
                if (Math.random() < 0.25) {
                    await randomDelay(1000, 3000); // Bazen sayfa okuma duraklaması
                }
                nextScrollAt = Date.now() + 15000 + Math.random() * 10000;
            }

            const audioPlaying = await webViewManager.isAudioActuallyPlaying();
            const uiPlaying = await webViewManager.isPlaying();

            if (!audioPlaying && !uiPlaying) {
                consecutiveStops++;
                if (consecutiveStops >= 2) {
                    const elapsed = Math.round((Date.now() - start) / 1000);
                    errorHandler.log(`✓ Hedef şarkı bitti (${elapsed}s)`);
                    return;
                }
            } else {
                consecutiveStops = 0;
            }

            // Captcha kontrolü
            const captcha = await webViewManager.detectCaptcha();
            if (captcha) throw new Error('CAPTCHA_DETECTED');
        }

        const elapsed = Math.round((Date.now() - start) / 1000);
        errorHandler.log(`✓ Hedef max süre doldu (${elapsed}s)`);
    }
}

export const spotifyWebAutomation = new SpotifyWebAutomation();

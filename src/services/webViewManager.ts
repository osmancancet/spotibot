/**
 * WebView Manager
 * Spotify WebView yönetimi ve otomasyon
 * onMessage bridge ile gerçek JS sonuçlarını okur
 */

import { WebView } from 'react-native-webview';
import { getRandomUserAgent, randomDelay, getRandomScrollDelta, humanLikeDelay } from '../utils/antiDetection';
import { normalizeSpotifyUrl } from '../utils/urlHelpers';
import { errorHandler, ErrorType } from './errorHandler';
import { isConnected } from '../utils/networkHelper';
import { webViewTouch } from './nativeModules';

export interface WebViewRef {
    current: WebView | null;
}

type MessageCallback = (data: any) => void;

class WebViewManager {
    private webViewRef: WebViewRef | null = null;
    private isSessionActive = false;
    private userAgent: string = getRandomUserAgent();

    /** Pending JS query callbacks (requestId → resolve) */
    private pendingQueries = new Map<string, MessageCallback>();
    private queryCounter = 0;

    /** UA değişikliği dinleyicileri */
    private uaChangeListeners: Array<(ua: string) => void> = [];

    /**
     * UA değişikliği dinle — SpotifyWebView bunu kullanır
     * @returns unsubscribe fonksiyonu
     */
    onUAChange(callback: (ua: string) => void): () => void {
        this.uaChangeListeners.push(callback);
        return () => {
            this.uaChangeListeners = this.uaChangeListeners.filter(cb => cb !== callback);
        };
    }

    private emitUAChange(newUA: string): void {
        this.uaChangeListeners.forEach(cb => cb(newUA));
    }

    /**
     * WebView referansını ayarla
     */
    setWebViewRef(ref: WebViewRef): void {
        this.webViewRef = ref;
    }

    /**
     * WebView'dan gelen mesajları işle (SpotifyWebView onMessage'dan çağrılır)
     */
    handleMessage(data: any): void {
        if (data && data.__queryId && this.pendingQueries.has(data.__queryId)) {
            const cb = this.pendingQueries.get(data.__queryId)!;
            this.pendingQueries.delete(data.__queryId);
            cb(data.result);
        }
    }

    /**
     * JS enjekte et ve sonucunu onMessage bridge üzerinden al
     * Timeout sonrası fallback değer döndürür
     */
    private executeJS<T>(jsBody: string, fallback: T, timeoutMs = 5000): Promise<T> {
        return new Promise<T>((resolve) => {
            if (!this.webViewRef?.current) {
                console.warn('executeJS: WebView ref yok');
                resolve(fallback);
                return;
            }

            const queryId = `q_${++this.queryCounter}_${Date.now()}`;
            let settled = false;

            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.pendingQueries.delete(queryId);
                    resolve(fallback);
                }
            }, timeoutMs);

            this.pendingQueries.set(queryId, (result: T) => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve(result);
                }
            });

            const wrappedScript = `
                (function() {
                    try {
                        var result = (function() { ${jsBody} })();
                        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(
                            JSON.stringify({ __queryId: '${queryId}', result: result })
                        );
                    } catch(e) {
                        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(
                            JSON.stringify({ __queryId: '${queryId}', result: null })
                        );
                    }
                })();
                true;
            `;
            this.webViewRef.current.injectJavaScript(wrappedScript);
        });
    }

    /**
     * Sadece JS enjekte et, sonuç bekleme (fire-and-forget)
     */
    private fireJS(script: string): void {
        if (!this.webViewRef?.current) return;
        this.webViewRef.current.injectJavaScript(script + '\ntrue;');
    }

    /**
     * Yeni bir oturum başlat
     */
    async startSession(): Promise<void> {
        if (this.isSessionActive) {
            await this.endSession();
        }

        this.isSessionActive = true;
        this.userAgent = getRandomUserAgent();

        const connected = await isConnected();
        if (!connected) {
            errorHandler.log('⚠️ İnternet bağlantısı yok — bağlantı gelince devam edecek', 'warn');
        }

        errorHandler.log('Yeni session başlatıldı (UA rotasyonu yapıldı)');
    }

    /**
     * Oturumu sonlandır ve cache'i tamamen temizle
     */
    async endSession(): Promise<void> {
        if (!this.webViewRef?.current) {
            this.isSessionActive = false;
            return;
        }

        try {
            this.fireJS(`
                try { localStorage.clear(); } catch(e) {}
                try { sessionStorage.clear(); } catch(e) {}
                try {
                    var dbs = indexedDB.databases ? indexedDB.databases() : [];
                    if (dbs.then) dbs.then(function(list) {
                        list.forEach(function(db) { indexedDB.deleteDatabase(db.name); });
                    });
                } catch(e) {}
            `);
            this.webViewRef.current.clearCache?.(true);
            this.webViewRef.current.clearHistory?.();
        } catch (error) {
            console.error('WebViewManager endSession error:', error);
        }

        this.pendingQueries.clear();
        this.isSessionActive = false;
        errorHandler.log('Session sonlandırıldı, cache temizlendi');
    }

    /**
     * Hafif session sıfırlama — AUTH KORUNUR!
     * Sadece User-Agent değiştirir ve history'yi temizler
     * Cookie/localStorage'a DOKUNMAZ
     */
    async softResetSession(): Promise<void> {
        const newUA = getRandomUserAgent();
        this.userAgent = newUA;
        if (this.webViewRef?.current) {
            this.webViewRef.current.clearHistory?.();
        }
        // WebView'u yeni UA ile yeniden oluştur
        this.emitUAChange(newUA);
        errorHandler.log(`🔄 Session rotasyonu (yeni UA: ...${newUA.slice(-30)})`);
    }

    /**
     * Spotify ana sayfasına git
     */
    async navigateToSpotify(): Promise<void> {
        if (!this.webViewRef?.current) {
            throw new Error('WebView ref not set');
        }
        this.fireJS(`window.location.href = 'https://open.spotify.com';`);
        await humanLikeDelay(800, 1500);
    }

    /**
     * Belirli bir URL'ye git
     */
    async navigateToUrl(url: string): Promise<void> {
        if (!this.webViewRef?.current) {
            throw new Error('WebView ref not set');
        }

        const cleanUrl = normalizeSpotifyUrl(url);
        if (!cleanUrl.startsWith('https://open.spotify.com/')) {
            throw new Error('Geçersiz Spotify URL');
        }

        const safeUrl = cleanUrl.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        this.fireJS(`window.location.href = '${safeUrl}';`);

        await humanLikeDelay(800, 1400);
        await this.waitForPageLoad();
        await humanLikeDelay(100, 250);
    }

    /**
     * Açık modal/menü/overlay'leri kapat
     */
    async closeModals(): Promise<void> {
        if (!this.webViewRef?.current) return;

        await this.executeJS<boolean>(`
            var closeSelectors = [
                'button[data-testid="cancel-button"]',
                'button[aria-label="Close"]',
                'button[aria-label="Kapat"]',
                '[data-testid="close-button"]',
                'button[aria-label="Dismiss"]',
                '[data-testid="modal-close-button"]',
                'dialog button[type="button"]',
            ];
            var closed = false;
            for (var i = 0; i < closeSelectors.length; i++) {
                var btn = document.querySelector(closeSelectors[i]);
                if (btn) { try { btn.click(); closed = true; } catch(e) {} }
            }
            var overlays = document.querySelectorAll('[data-testid="modal-overlay"], .GenericModal__overlay, [class*="overlay"]');
            for (var oi = 0; oi < overlays.length; oi++) {
                try { overlays[oi].click(); closed = true; } catch(e) {}
            }
            return closed;
        `, false, 3000);

        await humanLikeDelay(100, 300);
    }

    /**
     * Giriş duvarı / premium prompt algıla
     */
    async detectLoginWall(): Promise<boolean> {
        if (!this.webViewRef?.current) return false;

        return await this.executeJS<boolean>(`
            var bodyText = (document.body && document.body.innerText || '').toLowerCase();

            // 1. Login/signup butonları + login metinleri
            var loginPhrases = [
                'giriş yap', 'oturum aç', 'kayıt ol', 'ücretsiz hesap',
                'log in', 'sign up', 'create account', 'sign in',
                'dinlemek için giriş', 'listen to the full track',
                'get spotify free', 'spotify\\'u ücretsiz edinin',
                'parçanın tamamını dinlemek', 'to hear the full track',
                'start listening', 'dinlemeye başla'
            ];

            var loginBtn = document.querySelector(
                'a[href*="login"], a[href*="signup"], ' +
                'button[data-testid="login-button"], ' +
                '[data-testid="signup-button"], ' +
                'a[data-testid="login-button"]'
            );

            var hasPhrase = false;
            for (var i = 0; i < loginPhrases.length; i++) {
                if (bodyText.indexOf(loginPhrases[i]) >= 0) {
                    hasPhrase = true;
                    break;
                }
            }

            if (loginBtn && hasPhrase) return true;

            // 2. Signup modal
            var signupModal = document.querySelector(
                '[data-testid="signup-modal"], ' +
                '[class*="SignupModal"], ' +
                '[class*="LoginModal"], ' +
                '[class*="signup-flow"]'
            );
            if (signupModal) return true;

            return false;
        `, false, 3000);
    }

    /**
     * Gerçek audio/video elementinin çalıp çalmadığını kontrol et
     */
    async isAudioActuallyPlaying(): Promise<boolean> {
        if (!this.webViewRef?.current) return false;

        return await this.executeJS<boolean>(`
            var audios = document.querySelectorAll('audio');
            for (var i = 0; i < audios.length; i++) {
                if (!audios[i].paused && audios[i].currentTime > 0 && !audios[i].ended) return true;
            }
            var videos = document.querySelectorAll('video');
            for (var j = 0; j < videos.length; j++) {
                if (!videos[j].paused && videos[j].currentTime > 0 && !videos[j].ended) return true;
            }
            return false;
        `, false, 2000);
    }

    /**
     * Tek JS çağrısında tüm playback durumunu kontrol et
     * 3 ayrı executeJS çağrısı yerine tek çağrı → 7-9s → ~2s
     */
    private async checkPlaybackStatus(): Promise<{ stateChanged: boolean; audioPlaying: boolean; uiPlaying: boolean }> {
        if (!this.webViewRef?.current) return { stateChanged: false, audioPlaying: false, uiPlaying: false };

        return await this.executeJS<{ stateChanged: boolean; audioPlaying: boolean; uiPlaying: boolean }>(`
            var r = { stateChanged: false, audioPlaying: false, uiPlaying: false };

            // 1. State: play butonu kayboldu mu / pause'a döndü mü
            var playBtn = document.querySelector('button[data-testid="play-button"]');
            if (!playBtn) { r.stateChanged = true; }
            else {
                var tBtns = document.querySelectorAll('[data-testid="play-pause-button"], [data-testid*="play"]');
                for (var i = 0; i < tBtns.length; i++) {
                    var a = (tBtns[i].getAttribute('aria-label') || '').toLowerCase();
                    if (a.indexOf('pause') >= 0 || a.indexOf('duraklat') >= 0) { r.stateChanged = true; break; }
                }
            }

            // 2. Audio/video element
            var audios = document.querySelectorAll('audio');
            for (var ai = 0; ai < audios.length; ai++) {
                if (!audios[ai].paused && audios[ai].currentTime > 0 && !audios[ai].ended) { r.audioPlaying = true; break; }
            }
            if (!r.audioPlaying) {
                var videos = document.querySelectorAll('video');
                for (var vi = 0; vi < videos.length; vi++) {
                    if (!videos[vi].paused && videos[vi].currentTime > 0 && !videos[vi].ended) { r.audioPlaying = true; break; }
                }
            }

            // 3. UI: pause butonları (geniş selektörler)
            var ps = ['button[data-testid="control-button-pause"]','button[data-testid="pause-button"]',
                '[data-testid="play-pause-button"][aria-label*="Pause"]','[data-testid="play-pause-button"][aria-label*="Duraklat"]'];
            for (var pi = 0; pi < ps.length; pi++) { if (document.querySelector(ps[pi])) { r.uiPlaying = true; break; } }
            if (!r.uiPlaying) {
                var btns = document.querySelectorAll('button, [role="button"]');
                for (var bi = 0; bi < btns.length; bi++) {
                    var ba = (btns[bi].getAttribute('aria-label') || '').toLowerCase();
                    if (ba === 'pause' || ba === 'duraklat' || ba.indexOf('pause') === 0) { r.uiPlaying = true; break; }
                }
            }
            if (!r.uiPlaying) {
                var bars = document.querySelectorAll('footer, [data-testid="now-playing-bar"], [class*="now-playing"], [class*="NowPlaying"], [class*="player-controls"]');
                for (var bar = 0; bar < bars.length; bar++) {
                    var barBtns = bars[bar].querySelectorAll('button, [role="button"]');
                    for (var bbi = 0; bbi < barBtns.length; bbi++) {
                        var bba = (barBtns[bbi].getAttribute('aria-label') || '').toLowerCase();
                        if (bba.indexOf('pause') >= 0 || bba.indexOf('duraklat') >= 0) { r.uiPlaying = true; break; }
                    }
                    if (r.uiPlaying) break;
                }
            }

            // 4. Now-playing bar'da şarkı adı/link var mı (DRM'den etkilenmez)
            if (!r.uiPlaying && !r.stateChanged) {
                var npEls = document.querySelectorAll('[data-testid="now-playing-widget"] a, [data-testid="context-item-info-title"], footer a[href*="/track/"], footer a[href*="/artist/"], [class*="now-playing"] a[href]');
                for (var ni = 0; ni < npEls.length; ni++) {
                    var txt = (npEls[ni].textContent || '').trim();
                    if (txt.length > 1 && txt.length < 200) { r.uiPlaying = true; break; }
                }
            }

            // 5. Progress bar aktif mi
            if (!r.uiPlaying && !r.stateChanged) {
                var prog = document.querySelector('[data-testid="playback-progressbar"], [data-testid="progress-bar"], [role="progressbar"]');
                if (prog) {
                    var pw = prog.querySelector('[style*="width"]');
                    if (pw && pw.style && pw.style.width && pw.style.width !== '0%' && pw.style.width !== '0px') r.uiPlaying = true;
                    var val = prog.getAttribute('aria-valuenow');
                    if (val && parseFloat(val) > 0) r.uiPlaying = true;
                }
            }

            return r;
        `, { stateChanged: false, audioPlaying: false, uiPlaying: false }, 3000);
    }

    /**
     * Play butonunun DOM'da görünmesini bekle
     */
    async waitForPlayButton(maxWaitMs: number = 10000): Promise<boolean> {
        if (!this.webViewRef?.current) return false;

        const startTime = Date.now();
        let found = false;

        while (Date.now() - startTime < maxWaitMs) {
            found = await this.executeJS<boolean>(`
                // data-testid selectors
                var selectors = [
                    'button[data-testid="play-button"]',
                    '[data-testid="play-button"]',
                    '[data-testid="control-button-play"]',
                    '[data-testid="play-pause-button"]',
                    'button[data-testid*="play"]',
                    '[data-testid="action-bar-row"] button',
                    '.player-controls button'
                ];
                for (var i = 0; i < selectors.length; i++) {
                    var el = document.querySelector(selectors[i]);
                    if (el) {
                        var rect = el.getBoundingClientRect();
                        if (rect.width > 0 && rect.height > 0) return true;
                    }
                }
                // aria-label check — birden fazla dil
                var btns = document.querySelectorAll('button, [role="button"]');
                for (var j = 0; j < btns.length; j++) {
                    var aria = (btns[j].getAttribute('aria-label') || '').toLowerCase();
                    if ((aria === 'play' || aria === 'çal' || aria === 'oynat' || aria.indexOf('play ') === 0 || aria.indexOf('воспроизвести') === 0)
                        && aria.indexOf('pause') < 0 && aria.indexOf('duraklat') < 0) {
                        var r = btns[j].getBoundingClientRect();
                        if (r.width > 0 && r.height > 0) return true;
                    }
                }
                // Yeşil büyük buton (Spotify'ın ana play butonu)
                var allBtns = document.querySelectorAll('button, [role="button"]');
                for (var k = 0; k < allBtns.length; k++) {
                    var cs = window.getComputedStyle(allBtns[k]);
                    var bg = cs.backgroundColor || '';
                    var m = bg.match(/\d+/g);
                    if (m && m.length >= 3) {
                        var rv = parseInt(m[0]), gv = parseInt(m[1]), bv = parseInt(m[2]);
                        if (gv > 120 && gv > rv * 1.3 && gv > bv * 1.2) {
                            var gr = allBtns[k].getBoundingClientRect();
                            if (gr.width >= 28 && gr.height >= 28) return true;
                        }
                    }
                }
                // SVG play ikonu olan herhangi bir buton
                var svgBtns = document.querySelectorAll('button svg, [role="button"] svg');
                for (var s = 0; s < svgBtns.length; s++) {
                    var btn = svgBtns[s].closest('button, [role="button"]');
                    if (btn) {
                        var br = btn.getBoundingClientRect();
                        if (br.width >= 32 && br.height >= 32) return true;
                    }
                }
                return false;
            `, false, 4000);

            if (found) {
                return true;
            }
            await new Promise(resolve => setTimeout(resolve, 500));
        }

        errorHandler.log(`⚠️ Play butonu ${maxWaitMs / 1000}s içinde bulunamadı`, 'warn');
        return false;
    }

    /**
     * Play butonunun merkez koordinatlarını al (tıklamadan)
     * Native touch dispatch için gerekli
     */
    private async getPlayButtonCoordinates(): Promise<{ cssX: number; cssY: number; devicePixelRatio: number } | null> {
        if (!this.webViewRef?.current) return null;

        return await this.executeJS<{ cssX: number; cssY: number; devicePixelRatio: number } | null>(`
            function isBadBtn(el) {
                var tid = (el.getAttribute('data-testid') || '').toLowerCase();
                var aria = (el.getAttribute('aria-label') || '').toLowerCase();
                var href = (el.getAttribute('href') || '').toLowerCase();
                var bad = ['settings','language','menu','gears','cookie','profile','logout',
                    'log out','download','support','privacy','terms','close','cancel',
                    'account','library','search','home','get app','add-button',
                    'sign up','signup','login','log in','share','more','back','skip',
                    'previous','next','shuffle','repeat','queue','like','save','follow',
                    'heart','volume','mute'];
                for (var i = 0; i < bad.length; i++) {
                    if (tid.indexOf(bad[i]) >= 0 || aria.indexOf(bad[i]) >= 0) return true;
                }
                if (href && (href.indexOf('login') >= 0 || href.indexOf('signup') >= 0)) return true;
                return false;
            }
            function isPauseBtn(el) {
                var aria = (el.getAttribute('aria-label') || '').toLowerCase();
                var tid = (el.getAttribute('data-testid') || '').toLowerCase();
                return aria.indexOf('pause') >= 0 || aria.indexOf('duraklat') >= 0 || tid.indexOf('pause') >= 0;
            }
            function getCenter(el) {
                var rect = el.getBoundingClientRect();
                if (rect.width === 0 && rect.height === 0) return null;
                if (rect.top < 0 || rect.bottom > window.innerHeight) {
                    el.scrollIntoView({ behavior: 'instant', block: 'center' });
                    rect = el.getBoundingClientRect();
                }
                var jX = (Math.random() - 0.5) * rect.width * 0.2;
                var jY = (Math.random() - 0.5) * rect.height * 0.2;
                return { cssX: rect.left + rect.width / 2 + jX, cssY: rect.top + rect.height / 2 + jY, devicePixelRatio: window.devicePixelRatio || 1 };
            }

            var allBtns = document.querySelectorAll('button, [role="button"], a[role="button"]');

            // 1. data-testid
            var sel = ['button[data-testid="play-button"]','[data-testid="play-button"]','[data-testid="control-button-play"]','[data-testid="play-pause-button"]','button[data-testid*="play"]'];
            for (var si = 0; si < sel.length; si++) {
                var els = document.querySelectorAll(sel[si]);
                for (var ej = 0; ej < els.length; ej++) {
                    if (!isBadBtn(els[ej]) && !isPauseBtn(els[ej])) { var c = getCenter(els[ej]); if (c) return c; }
                }
            }
            // 2. aria-label
            for (var ai = 0; ai < allBtns.length; ai++) {
                if (isBadBtn(allBtns[ai]) || isPauseBtn(allBtns[ai])) continue;
                var ar = (allBtns[ai].getAttribute('aria-label') || '').toLowerCase();
                if ((ar === 'play' || ar === 'çal' || ar === 'oynat' || ar.indexOf('play ') === 0) && ar.indexOf('pause') < 0 && ar.indexOf('duraklat') < 0) {
                    var c2 = getCenter(allBtns[ai]); if (c2) return c2;
                }
            }
            // 3. text
            for (var ti = 0; ti < allBtns.length; ti++) {
                if (isBadBtn(allBtns[ti]) || isPauseBtn(allBtns[ti])) continue;
                var txt = (allBtns[ti].textContent || '').trim().toLowerCase();
                if (txt.length < 15 && (txt === 'play' || txt === 'çal' || txt === 'oynat' || txt === 'dinle')) {
                    var c3 = getCenter(allBtns[ti]); if (c3) return c3;
                }
            }
            // 4. Yeşil FAB
            for (var g = 0; g < allBtns.length; g++) {
                if (isBadBtn(allBtns[g]) || isPauseBtn(allBtns[g])) continue;
                var cs = window.getComputedStyle(allBtns[g]);
                var bg = cs.backgroundColor || '';
                var m = bg.match(/\\d+/g);
                if (m && m.length >= 3) {
                    var rv = parseInt(m[0]), gv = parseInt(m[1]), bv = parseInt(m[2]);
                    if (gv > 120 && gv > rv * 1.3 && gv > bv * 1.2) {
                        var gr = allBtns[g].getBoundingClientRect();
                        if (gr.width >= 32 && gr.height >= 32) { var c4 = getCenter(allBtns[g]); if (c4) return c4; }
                    }
                }
            }
            // 5. SVG play ikonu
            var svgs = document.querySelectorAll('button svg, [role="button"] svg');
            for (var sv = 0; sv < svgs.length; sv++) {
                var pr = svgs[sv].closest('button, [role="button"]');
                if (!pr || isBadBtn(pr) || isPauseBtn(pr)) continue;
                var prR = pr.getBoundingClientRect();
                if (prR.width >= 24 && prR.height >= 24) {
                    var prA = (pr.getAttribute('aria-label') || '').toLowerCase();
                    if (prA === '' || prA === '-' || prA.indexOf('play') >= 0 || prA.indexOf('çal') >= 0) {
                        var c5 = getCenter(pr); if (c5) return c5;
                    }
                }
            }
            // 6. En büyük buton
            var biggest = null, bigArea = 0;
            for (var li = 0; li < allBtns.length; li++) {
                if (isBadBtn(allBtns[li]) || isPauseBtn(allBtns[li])) continue;
                var lr = allBtns[li].getBoundingClientRect();
                var area = lr.width * lr.height;
                if (lr.width >= 48 && lr.height >= 48 && area > bigArea) { biggest = allBtns[li]; bigArea = area; }
            }
            if (biggest) { var c6 = getCenter(biggest); if (c6) return c6; }
            return null;
        `, null, 6000);
    }

    /**
     * Native touch ile play — trusted gesture (DRM/Widevine için gerekli)
     * JS click isTrusted=false olduğundan DRM lisans alınamaz,
     * native MotionEvent ise Chromium tarafından trusted kabul edilir
     */
    private async nativeTouchPlay(): Promise<boolean> {
        if (!webViewTouch.isAvailable()) {
            return false;
        }

        const coords = await this.getPlayButtonCoordinates();
        if (!coords) {
            errorHandler.log('Native touch: Play butonu bulunamadı', 'warn');
            return false;
        }

        errorHandler.log(`Native touch: (${coords.cssX.toFixed(0)}, ${coords.cssY.toFixed(0)}) dpr=${coords.devicePixelRatio}`);

        const dispatched = await webViewTouch.dispatchTouch(coords.cssX, coords.cssY, coords.devicePixelRatio);
        if (!dispatched) {
            errorHandler.log('Native touch dispatch başarısız', 'warn');
            return false;
        }

        // DRM lisans alma — kısa bekleme yeterli, native touch hızlı işlenir
        await humanLikeDelay(800, 1200);

        // Tek JS çağrısı ile tüm kontrolleri yap (3 ayrı çağrı yerine)
        const status = await this.checkPlaybackStatus();
        if (status.stateChanged || status.audioPlaying || status.uiPlaying) {
            const method = status.audioPlaying ? 'audio' : status.stateChanged ? 'buton' : 'UI';
            errorHandler.log(`✓ Native touch başarılı (${method})`, 'info');
            return true;
        }

        // DRM lisans yavaş olabilir — biraz daha bekle
        await humanLikeDelay(1000, 1500);
        const status2 = await this.checkPlaybackStatus();
        if (status2.stateChanged || status2.audioPlaying || status2.uiPlaying) {
            const method = status2.audioPlaying ? 'audio' : status2.stateChanged ? 'buton' : 'UI';
            errorHandler.log(`✓ Native touch başarılı (${method}, gecikmeli)`, 'info');
            return true;
        }

        // Native touch dispatch edildi ama doğrulanamadı — login wall yoksa kabul et
        const loginCheck = await this.detectLoginWall();
        if (!loginCheck) {
            errorHandler.log('✓ Native touch: doğrulanamadı ama login wall yok, devam', 'info');
            return true;
        }
        errorHandler.log('Native touch: tıklandı ama doğrulanamadı + login wall var', 'warn');
        return false;
    }

    /**
     * Play butonuna tıkla — temiz, sağlam, WebView uyumlu
     *
     * Strateji:
     * 1. Native touch (trusted gesture — DRM için)
     * 2. JS fallback: data-testid, aria-label, yeşil FAB, SVG, en büyük buton
     *
     * Doğrulama: audio element VEYA pause butonu — biri yeterli
     */
    async clickPlayButton(): Promise<boolean> {
        if (!this.webViewRef?.current) {
            errorHandler.log('clickPlayButton: WebView ref yok!', 'error');
            return false;
        }

        // Önce açık modal varsa kapat
        await this.closeModals();

        // ──── STRATEGY 1: Native Touch (Trusted Gesture for DRM) ────
        try {
            const nativeResult = await this.nativeTouchPlay();
            if (nativeResult) return true;
            errorHandler.log('Native touch başarısız, JS fallback deneniyor…', 'info');
        } catch (nativeErr: any) {
            errorHandler.log(`Native touch hata: ${nativeErr?.message}, JS fallback…`, 'warn');
        }

        // ──── STRATEGY 2: JS-Based Click (Fallback) ────

        const clickScript = `
            function smartClick(el) {
                if (!el) return false;
                var rect = el.getBoundingClientRect();
                if (rect.width === 0 && rect.height === 0) return false;

                // Görünür alanda değilse scroll
                if (rect.top < 0 || rect.bottom > window.innerHeight) {
                    el.scrollIntoView({ behavior: 'instant', block: 'center' });
                    rect = el.getBoundingClientRect();
                }

                var x = rect.left + rect.width / 2 + (Math.random() - 0.5) * rect.width * 0.2;
                var y = rect.top + rect.height / 2 + (Math.random() - 0.5) * rect.height * 0.2;

                // Touch events (WebView mobil simülasyon)
                try {
                    var t = new Touch({ identifier: Date.now(), target: el, clientX: x, clientY: y, pageX: x + window.scrollX, pageY: y + window.scrollY });
                    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
                    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] }));
                } catch(e) {}

                // Pointer events
                try {
                    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch' }));
                    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch' }));
                } catch(e) {}

                // Mouse click + direct click
                el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y }));
                try { el.click(); } catch(e) {}
                return true;
            }

            function isBadBtn(el) {
                var tid = (el.getAttribute('data-testid') || '').toLowerCase();
                var aria = (el.getAttribute('aria-label') || '').toLowerCase();
                var href = (el.getAttribute('href') || '').toLowerCase();
                var bad = ['settings','language','menu','gears','cookie','profile','logout',
                    'log out','download','support','privacy','terms','close','cancel',
                    'account','library','search','home','get app','add-button',
                    'sign up','signup','login','log in','share','more','back','skip',
                    'previous','next','shuffle','repeat','queue','like','save','follow',
                    'heart','volume','mute'];
                for (var i = 0; i < bad.length; i++) {
                    if (tid.indexOf(bad[i]) >= 0 || aria.indexOf(bad[i]) >= 0) return true;
                }
                if (href && (href.indexOf('login') >= 0 || href.indexOf('signup') >= 0)) return true;
                return false;
            }

            function isPauseBtn(el) {
                var aria = (el.getAttribute('aria-label') || '').toLowerCase();
                var tid = (el.getAttribute('data-testid') || '').toLowerCase();
                return aria.indexOf('pause') >= 0 || aria.indexOf('duraklat') >= 0
                    || tid.indexOf('pause') >= 0;
            }

            var allBtns = document.querySelectorAll('button, [role="button"], a[role="button"]');

            // ─── 1. data-testid kesin eşleşme ───
            var exactSelectors = [
                'button[data-testid="play-button"]',
                '[data-testid="play-button"]',
                '[data-testid="control-button-play"]',
                '[data-testid="play-pause-button"]',
                'button[data-testid*="play"]'
            ];
            for (var ei = 0; ei < exactSelectors.length; ei++) {
                var eels = document.querySelectorAll(exactSelectors[ei]);
                for (var ej = 0; ej < eels.length; ej++) {
                    if (!isBadBtn(eels[ej]) && !isPauseBtn(eels[ej]) && smartClick(eels[ej])) {
                        return 'testid:' + exactSelectors[ei];
                    }
                }
            }

            // ─── 2. aria-label ile play butonu ───
            for (var ai = 0; ai < allBtns.length; ai++) {
                var aBtn = allBtns[ai];
                if (isBadBtn(aBtn) || isPauseBtn(aBtn)) continue;
                var ariaL = (aBtn.getAttribute('aria-label') || '').toLowerCase();
                if ((ariaL === 'play' || ariaL === 'çal' || ariaL === 'oynat'
                    || ariaL.indexOf('play ') === 0 || ariaL.indexOf('çal ') === 0)
                    && ariaL.indexOf('pause') < 0 && ariaL.indexOf('duraklat') < 0) {
                    if (smartClick(aBtn)) return 'aria:' + ariaL;
                }
            }

            // ─── 3. Buton text ile play ───
            for (var ti = 0; ti < allBtns.length; ti++) {
                var tBtn = allBtns[ti];
                if (isBadBtn(tBtn) || isPauseBtn(tBtn)) continue;
                var btnTxt = (tBtn.textContent || '').trim().toLowerCase();
                if (btnTxt.length < 15 && (btnTxt === 'play' || btnTxt === 'çal' || btnTxt === 'oynat' || btnTxt === 'dinle')) {
                    if (smartClick(tBtn)) return 'text:' + btnTxt;
                }
            }

            // ─── 4. Yeşil FAB buton (Spotify ana play butonu) ───
            for (var g = 0; g < allBtns.length; g++) {
                if (isBadBtn(allBtns[g]) || isPauseBtn(allBtns[g])) continue;
                var cs = window.getComputedStyle(allBtns[g]);
                var bg = cs.backgroundColor || '';
                var m = bg.match(/\d+/g);
                if (m && m.length >= 3) {
                    var rv = parseInt(m[0]), gv = parseInt(m[1]), bv = parseInt(m[2]);
                    if (gv > 120 && gv > rv * 1.3 && gv > bv * 1.2) {
                        var gRect = allBtns[g].getBoundingClientRect();
                        if (gRect.width >= 32 && gRect.height >= 32) {
                            if (smartClick(allBtns[g])) return 'green';
                        }
                    }
                }
            }

            // ─── 5. Now-playing-bar / footer mini player ───
            var barSel = '[data-testid="now-playing-bar"], footer, [class*="now-playing"], [class*="player-controls"], [class*="NowPlaying"]';
            var bars = document.querySelectorAll(barSel);
            for (var bi = 0; bi < bars.length; bi++) {
                var barBtns = bars[bi].querySelectorAll('button, [role="button"]');
                for (var bb = 0; bb < barBtns.length; bb++) {
                    if (isPauseBtn(barBtns[bb]) || isBadBtn(barBtns[bb])) continue;
                    var bAria = (barBtns[bb].getAttribute('aria-label') || '').toLowerCase();
                    var bTid = (barBtns[bb].getAttribute('data-testid') || '').toLowerCase();
                    if (bAria.indexOf('play') >= 0 || bTid.indexOf('play') >= 0) {
                        if (smartClick(barBtns[bb])) return 'bar';
                    }
                }
            }

            // ─── 6. SVG play ikonu olan butonlar ───
            var svgs = document.querySelectorAll('button svg, [role="button"] svg');
            for (var sv = 0; sv < svgs.length; sv++) {
                var pr = svgs[sv].closest('button, [role="button"]');
                if (!pr || isBadBtn(pr) || isPauseBtn(pr)) continue;
                var prRect = pr.getBoundingClientRect();
                if (prRect.width >= 24 && prRect.height >= 24) {
                    var prAria = (pr.getAttribute('aria-label') || '').toLowerCase();
                    if (prAria === '' || prAria === '-'
                        || prAria.indexOf('play') >= 0 || prAria.indexOf('çal') >= 0 || prAria.indexOf('oynat') >= 0) {
                        if (smartClick(pr)) return 'svg';
                    }
                }
            }

            // ─── 7. Son çare: En büyük buton (48px+, pause/bad hariç) ───
            var biggest = null;
            var biggestArea = 0;
            for (var li = 0; li < allBtns.length; li++) {
                if (isBadBtn(allBtns[li]) || isPauseBtn(allBtns[li])) continue;
                var lRect = allBtns[li].getBoundingClientRect();
                var area = lRect.width * lRect.height;
                if (lRect.width >= 48 && lRect.height >= 48 && area > biggestArea) {
                    biggest = allBtns[li];
                    biggestArea = area;
                }
            }
            if (biggest && smartClick(biggest)) return 'biggest';

            return false;
        `;

        // En fazla 2 deneme (doğrulama DRM'de güvenilmez, çok tekrar gereksiz)
        for (let attempt = 0; attempt < 2; attempt++) {
            if (attempt > 0) {
                await this.closeModals();
                await humanLikeDelay(600 + attempt * 400, 1000 + attempt * 400);
            }

            const result = await this.executeJS<string | boolean>(clickScript, false, 6000);
            if (result) {
                errorHandler.log(`▶ Play tıklandı (${result})`, 'info');

                // Doğrulama: kısa bekleme + tek JS çağrısı
                await humanLikeDelay(800, 1200);

                // 1. Tek çağrıda tüm kontroller
                const status = await this.checkPlaybackStatus();
                if (status.stateChanged || status.audioPlaying || status.uiPlaying) {
                    const method = status.audioPlaying ? 'audio' : status.stateChanged ? 'buton' : 'UI';
                    errorHandler.log(`✓ Şarkı çalıyor (${method})`, 'info');
                    return true;
                }

                // 2. Biraz daha bekle ve tekrar kontrol et
                await humanLikeDelay(1000, 1500);
                const status2 = await this.checkPlaybackStatus();
                if (status2.stateChanged || status2.audioPlaying || status2.uiPlaying) {
                    const method = status2.audioPlaying ? 'audio' : status2.stateChanged ? 'buton' : 'UI';
                    errorHandler.log(`✓ Şarkı çalıyor (${method}, gecikmeli)`, 'info');
                    return true;
                }

                // Tıklandı ama çalmıyor — login wall kontrol et
                const loginWall = await this.detectLoginWall();
                if (loginWall) {
                    errorHandler.log('⚠️ Giriş duvarı — şarkı çalınamaz!', 'error');
                    throw new Error('LOGIN_WALL_DETECTED');
                }

                // Captcha kontrolü
                const captcha = await this.detectCaptcha();
                if (captcha) {
                    throw new Error('CAPTCHA_DETECTED');
                }

                // Son denemede: buton tıklandı + login wall yok + captcha yok → kabul et
                if (attempt === 1) {
                    errorHandler.log('⚠️ Doğrulama yapılamadı ama tıklama başarılı, devam ediliyor', 'warn');
                    return true;
                }

                errorHandler.log(`Play tıklandı ama doğrulanamadı (deneme ${attempt + 1}/3)`, 'warn');
            }
            await randomDelay(600, 1200);
        }

        // Hiçbir deneme başarılı olmadı — son login/captcha check
        const finalLoginWall = await this.detectLoginWall();
        if (finalLoginWall) {
            throw new Error('LOGIN_WALL_DETECTED');
        }

        errorHandler.log('Play butonu bulunamadı veya çalıştırılamadı', 'warn');
        return false;
    }

    /**
     * Şarkının çalıp çalmadığını kontrol et — pause butonu veya audio element
     */
    async isPlaying(): Promise<boolean> {
        if (!this.webViewRef?.current) return false;

        return await this.executeJS<boolean>(`
            // 1. Pause testid butonları
            var ps = ['button[data-testid="control-button-pause"]','button[data-testid="pause-button"]',
                '[data-testid="play-pause-button"][aria-label*="Pause"]','[data-testid="play-pause-button"][aria-label*="Duraklat"]'];
            for (var i = 0; i < ps.length; i++) { if (document.querySelector(ps[i])) return true; }

            // 2. aria-label "Pause" / "Duraklat" olan butonlar
            var btns = document.querySelectorAll('button');
            for (var j = 0; j < btns.length; j++) {
                var a = (btns[j].getAttribute('aria-label') || '').toLowerCase();
                if (a === 'pause' || a === 'duraklat') return true;
            }

            // 3. Footer / now-playing-bar'da pause butonu
            var bars = document.querySelectorAll('footer, [data-testid="now-playing-bar"], [class*="now-playing"]');
            for (var b = 0; b < bars.length; b++) {
                var bBtns = bars[b].querySelectorAll('button');
                for (var bb = 0; bb < bBtns.length; bb++) {
                    var ba = (bBtns[bb].getAttribute('aria-label') || '').toLowerCase();
                    if (ba.indexOf('pause') >= 0 || ba.indexOf('duraklat') >= 0) return true;
                }
            }

            // 4. Audio/video element
            var audio = document.querySelector('audio');
            if (audio && !audio.paused) return true;
            var video = document.querySelector('video');
            if (video && !video.paused) return true;

            // 5. Progress bar hareketli mi
            var prog = document.querySelector('[data-testid="playback-progressbar"], [data-testid="progress-bar"]');
            if (prog) {
                var pw = prog.querySelector('[style*="width"]');
                if (pw && pw.style.width && pw.style.width !== '0%' && pw.style.width !== '0px') return true;
            }

            return false;
        `, false, 3000);
    }

    /**
     * Şarkı süresini al (ms cinsinden)
     * isTarget=true → hedef şarkı, daha uzun fallback (210s)
     */
    async getTrackDuration(isTarget: boolean = false, trackUrl?: string): Promise<number> {
        if (!this.webViewRef?.current) return isTarget ? 210000 : 45000;

        // 1. Spotify API — async fetch (en güvenilir)
        try {
            const apiDuration = await this._detectDurationViaAPI(trackUrl, 8000);
            if (apiDuration > 0) {
                errorHandler.log(`Süre algılandı (API): ${Math.round(apiDuration / 1000)}s`);
                return apiDuration;
            }
        } catch { /* DOM fallback'e devam */ }

        // 2. DOM tabanlı algılama (fallback)
        const maxAttempts = isTarget ? 3 : 2;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            const duration = await this._detectDuration(3000 + attempt * 1000);
            if (duration > 0) {
                errorHandler.log(`Süre algılandı (DOM): ${Math.round(duration / 1000)}s`);
                return duration;
            }
            if (attempt < maxAttempts) {
                await new Promise(r => setTimeout(r, 1500));
            }
        }

        const fallback = isTarget ? 210000 : 45000;
        errorHandler.log(`Süre bulunamadı (fallback ${fallback / 1000}s)`, 'warn');
        return fallback;
    }

    /**
     * Spotify'ın kendi API çağrılarından yakalanan duration_ms verisini oku
     * Fetch interceptor (SpotifyWebView) sayfa yüklenirken duration ve token yakalar
     * Eğer cache'te yoksa, yakalanan token ile API'yi doğrudan çağırır
     */
    private _detectDurationViaAPI(trackUrl: string | undefined, timeout: number): Promise<number> {
        return new Promise<number>((resolve) => {
            if (!this.webViewRef?.current) { resolve(0); return; }

            const trackIdFromUrl = trackUrl?.match(/track\/([a-zA-Z0-9]+)/)?.[1] || '';
            const queryId = `api_${++this.queryCounter}_${Date.now()}`;
            let settled = false;

            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.pendingQueries.delete(queryId);
                    errorHandler.log('API süre: timeout', 'warn');
                    resolve(0);
                }
            }, timeout);

            this.pendingQueries.set(queryId, (result: any) => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    if (result && typeof result === 'object') {
                        if (result.debug) errorHandler.log(`API süre: ${result.debug}`);
                        const ms = result.duration || 0;
                        resolve(ms > 15000 && ms < 900000 ? ms : 0);
                    } else {
                        resolve(typeof result === 'number' && result > 15000 && result < 900000 ? result : 0);
                    }
                }
            });

            // JS: önce interceptor cache'e bak, sonra token ile API çağır
            this.webViewRef.current.injectJavaScript(`
                (function() {
                    var qid = '${queryId}';
                    var trackId = '${trackIdFromUrl}' || (window.location.href.match(/track\\/([a-zA-Z0-9]+)/) || [])[1];
                    function send(dur, dbg) {
                        window.ReactNativeWebView.postMessage(JSON.stringify({
                            __queryId: qid, result: {duration: dur || 0, debug: dbg || ''}
                        }));
                    }
                    function validMs(ms) { return ms > 15000 && ms < 900000; }

                    if (!trackId) { send(0, 'no trackId'); return; }

                    // 1. Interceptor cache — Spotify'ın kendi fetch'lerinden yakalanan data
                    var cached = window.__spotibot_durations && window.__spotibot_durations[trackId];
                    if (cached && validMs(cached)) {
                        send(cached, 'interceptor cache hit');
                        return;
                    }

                    // 2. Yakalanan token ile doğrudan API çağır (track ID'ye özel)
                    var token = window.__spotibot_token;
                    if (token) {
                        fetch('https://api.spotify.com/v1/tracks/' + trackId, {
                            headers: {'Authorization': 'Bearer ' + token}
                        })
                        .then(function(r) {
                            if (!r.ok) throw new Error('API HTTP ' + r.status);
                            return r.json();
                        })
                        .then(function(data) {
                            if (data.duration_ms && validMs(data.duration_ms)) {
                                window.__spotibot_durations[trackId] = data.duration_ms;
                                send(data.duration_ms, 'API with intercepted token ok');
                            } else {
                                throw new Error('no duration_ms');
                            }
                        })
                        .catch(function(e) {
                            send(0, 'token available but API failed: ' + e.message);
                        });
                        return;
                    }

                    send(0, 'no cache, no token captured yet (interceptor: ' +
                        Object.keys(window.__spotibot_durations || {}).length + ' tracks cached)');
                })();
                true;
            `);
        });
    }

    private async _detectDuration(timeout: number): Promise<number> {
        return this.executeJS<number>(`
            (function() {
                function validMs(ms) { return ms > 15000 && ms < 900000; }
                function parseTime(text) {
                    var m = text.match(/(\\d{1,2}):(\\d{2})/);
                    if (m) return (parseInt(m[1]) * 60 + parseInt(m[2])) * 1000;
                    return 0;
                }

                // 1. Progress bar slider — en güvenilir (çalan şarkının gerçek süresi)
                try {
                    var sliders = document.querySelectorAll(
                        '[data-testid="progress-bar"] input[type="range"], ' +
                        'input[type="range"][aria-label*="uration"], ' +
                        'input[type="range"][aria-label*="rogress"], ' +
                        '[role="slider"][aria-valuemax]'
                    );
                    for (var si = 0; si < sliders.length; si++) {
                        var maxVal = sliders[si].getAttribute('aria-valuemax') || sliders[si].getAttribute('max') || '';
                        var mv = parseFloat(maxVal);
                        // Saniye cinsinden (0-900) veya ms cinsinden (15000-900000)
                        if (mv > 15 && mv < 900) { if (validMs(mv * 1000)) return Math.round(mv * 1000); }
                        if (validMs(mv)) return Math.round(mv);
                    }
                    // Spotify özel slider: role="slider" olmadan aria-valuemax kullanabilir
                    var maxEls = document.querySelectorAll('[aria-valuemax]');
                    for (var mi = 0; mi < maxEls.length; mi++) {
                        var mv2 = parseFloat(maxEls[mi].getAttribute('aria-valuemax') || '');
                        if (mv2 > 15 && mv2 < 900) { if (validMs(mv2 * 1000)) return Math.round(mv2 * 1000); }
                        if (validMs(mv2)) return Math.round(mv2);
                    }
                } catch(e) {}

                // 2. Now-playing bar zaman elementleri — footer/playbar alanı
                try {
                    var playbar = document.querySelector(
                        'footer, [data-testid="now-playing-bar"], [data-testid="playback-progressbar"], ' +
                        '[class*="now-playing"], [class*="playback-bar"], [class*="player-controls"]'
                    );
                    if (playbar) {
                        // Playbar içindeki tüm time-like span'ları bul
                        var spans = playbar.querySelectorAll('span, div, p');
                        var times = [];
                        for (var pi = 0; pi < spans.length; pi++) {
                            var txt = (spans[pi].textContent || '').trim();
                            if (/^\\d{1,2}:\\d{2}$/.test(txt)) {
                                times.push(parseTime(txt));
                            }
                        }
                        // İki zaman varsa: küçük olan elapsed, büyük olan duration
                        if (times.length >= 2) {
                            var maxTime = Math.max.apply(null, times);
                            if (validMs(maxTime)) return maxTime;
                        }
                        // Tek zaman varsa ve oynatma başlamışsa bu duration olabilir
                        if (times.length === 1 && validMs(times[0])) return times[0];
                    }
                } catch(e) {}

                // 3. LD+JSON structured data
                try {
                    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
                    for (var s = 0; s < scripts.length; s++) {
                        var json = JSON.parse(scripts[s].textContent || '{}');
                        if (json.duration) {
                            var pt = json.duration.match(/PT(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?/);
                            if (pt) {
                                var ms = ((parseInt(pt[1]||'0'))*3600 + (parseInt(pt[2]||'0'))*60 + (parseInt(pt[3]||'0'))) * 1000;
                                if (validMs(ms)) return ms;
                            }
                        }
                        if (json['@graph']) {
                            for (var g = 0; g < json['@graph'].length; g++) {
                                var item = json['@graph'][g];
                                if (item.duration) {
                                    var pt2 = item.duration.match(/PT(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?/);
                                    if (pt2) {
                                        var ms2 = ((parseInt(pt2[1]||'0'))*3600 + (parseInt(pt2[2]||'0'))*60 + (parseInt(pt2[3]||'0'))) * 1000;
                                        if (validMs(ms2)) return ms2;
                                    }
                                }
                            }
                        }
                    }
                } catch(e) {}

                // 4. __NEXT_DATA__ + tüm inline script'ler
                try {
                    var allScripts = document.querySelectorAll('script:not([src])');
                    for (var j = 0; j < allScripts.length; j++) {
                        var sc = allScripts[j].textContent || '';
                        if (sc.indexOf('duration') > -1) {
                            var dmsMatch = sc.match(/"duration_ms"\\s*[=:]\\s*(\\d+)/);
                            if (dmsMatch) {
                                var dms = parseInt(dmsMatch[1]);
                                if (validMs(dms)) return dms;
                            }
                            var durMatch = sc.match(/"duration"\\s*[=:]\\s*(\\d+)/);
                            if (durMatch) {
                                var ds = parseInt(durMatch[1]);
                                if (ds > 15 && ds < 900) return ds * 1000;
                                if (validMs(ds)) return ds;
                            }
                        }
                    }
                } catch(e) {}

                // 5. Audio/Video element (DRM'siz durumlarda)
                var media = document.querySelector('audio') || document.querySelector('video');
                if (media && media.duration && isFinite(media.duration) && media.duration > 10 && media.duration < 900) {
                    return Math.round(media.duration * 1000);
                }

                // 6. data-testid duration elementleri (çeşitli Spotify versiyonları)
                var sel = [
                    '[data-testid="duration"]','[data-testid="playback-duration"]',
                    'span[data-testid="track-duration"]',
                    '[data-testid="progress-bar-duration"]',
                    '[aria-label*="uration"]'
                ];
                for (var i = 0; i < sel.length; i++) {
                    try {
                        var el = document.querySelector(sel[i]);
                        if (el && el.textContent) {
                            var ms3 = parseTime(el.textContent.trim());
                            if (validMs(ms3)) return ms3;
                        }
                    } catch(e) {}
                }

                // 7. Meta tag
                var metaDur = document.querySelector('meta[itemprop="duration"], meta[property="music:duration"]');
                if (metaDur) {
                    var content = metaDur.getAttribute('content') || '';
                    var ptm = content.match(/PT(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?/);
                    if (ptm) {
                        var ms4 = ((parseInt(ptm[1]||'0'))*3600 + (parseInt(ptm[2]||'0'))*60 + (parseInt(ptm[3]||'0'))) * 1000;
                        if (validMs(ms4)) return ms4;
                    }
                    var secM = content.match(/^(\\d+)$/);
                    if (secM) {
                        var ms5 = parseInt(secM[1]) * 1000;
                        if (validMs(ms5)) return ms5;
                    }
                }

                // 8. Track sayfasındaki süre bilgisi — "· X:XX" veya "• X:XX"
                var bodyText = document.body ? document.body.innerText : '';
                var timeMatch = bodyText.match(/[·•]\\s*(\\d{1,2}):(\\d{2})(?:\\s|$)/m);
                if (timeMatch) {
                    var tms = parseTime(timeMatch[0]);
                    if (validMs(tms)) return tms;
                }

                // 9. Sayfadaki tüm X:XX — en uzun süre (genelde track duration)
                var allTimes = bodyText.match(/\\b(\\d{1,2}):(\\d{2})\\b/g);
                if (allTimes) {
                    var maxMs = 0;
                    for (var t = 0; t < allTimes.length; t++) {
                        var tp = allTimes[t].match(/(\\d+):(\\d+)/);
                        if (tp) {
                            var tpMs = (parseInt(tp[1]) * 60 + parseInt(tp[2])) * 1000;
                            if (validMs(tpMs) && tpMs > maxMs) maxMs = tpMs;
                        }
                    }
                    if (maxMs > 0) return maxMs;
                }

                return 0;
            })();
        `, 0, timeout);
    }

    /**
     * Cache ve cookie'leri temizle (session rotasyonu için)
     */
    async clearCacheAndCookies(): Promise<void> {
        if (!this.webViewRef?.current) return;
        try {
            await this.executeJS<void>(`
                try { localStorage.clear(); } catch(e) {}
                try { sessionStorage.clear(); } catch(e) {}
                try {
                    var dbs = indexedDB.databases ? indexedDB.databases() : [];
                    if (dbs.then) dbs.then(function(list) {
                        list.forEach(function(db) { indexedDB.deleteDatabase(db.name); });
                    });
                } catch(e) {}
                document.cookie.split(';').forEach(function(c) {
                    document.cookie = c.trim().split('=')[0] + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/';
                });
            `, undefined, 5000);
            this.webViewRef.current.reload();
        } catch { /* ignore */ }
    }

    /**
     * Sayfa metnini al (404 algılama için)
     */
    async getPageText(): Promise<string> {
        if (!this.webViewRef?.current) return '';
        try {
            return await this.executeJS<string>(`document.body ? document.body.innerText.substring(0, 500) : '';`, '', 3000);
        } catch { return ''; }
    }

    /**
     * Şarkı bilgisini al (başlık + sanatçı)
     */
    async getTrackInfo(): Promise<string> {
        if (!this.webViewRef?.current) return 'bilinmiyor';

        return await this.executeJS<string>(`
            var npTitle = document.querySelector('[data-testid="now-playing-widget"] a, [data-testid="context-item-info-title"]');
            var npArtist = document.querySelector('[data-testid="now-playing-widget"] span, [data-testid="context-item-info-artist"]');
            if (npTitle) {
                var info = npTitle.textContent || '';
                if (npArtist) info += ' - ' + (npArtist.textContent || '');
                return info.trim() || 'bilinmiyor';
            }
            var footer = document.querySelector('footer');
            if (footer) {
                var links = footer.querySelectorAll('a');
                if (links.length > 0) return links[0].textContent || 'bilinmiyor';
            }
            var title = document.title || '';
            if (title.indexOf('Spotify') >= 0) {
                return title.replace(' - Spotify', '').replace(' | Spotify', '').trim() || 'bilinmiyor';
            }
            return title || 'bilinmiyor';
        `, 'bilinmiyor', 3000);
    }

    /**
     * Captcha/Turnstile algıla
     */
    async detectCaptcha(): Promise<boolean> {
        if (!this.webViewRef?.current) return false;

        return await this.executeJS<boolean>(`
            var url = window.location.href.toLowerCase();
            if (url.indexOf('challenge') >= 0 || url.indexOf('captcha') >= 0) return true;
            var turnstile = document.querySelector('iframe[src*="turnstile"]');
            if (turnstile) return true;
            var cf = document.querySelector('#challenge-form, .cf-turnstile, [data-turnstile-callback]');
            if (cf) return true;
            var bodyText = (document.body && document.body.innerText || '').toLowerCase();
            if (bodyText.indexOf('unusual traffic') >= 0 || bodyText.indexOf('are you a robot') >= 0) return true;
            return false;
        `, false, 3000);
    }

    /**
     * Rastgele scroll simülasyonu
     */
    async simulateScroll(): Promise<void> {
        if (!this.webViewRef?.current) return;
        const delta = getRandomScrollDelta();
        this.fireJS(`window.scrollBy(${delta.x}, ${delta.y});`);
        await humanLikeDelay(300, 800);
    }

    /**
     * Sayfa yüklenene kadar bekle
     */
    async waitForPageLoad(): Promise<void> {
        if (!this.webViewRef?.current) return;
        const maxWaitMs = 8000;
        const stepMs = 400;
        let elapsed = 0;
        while (elapsed < maxWaitMs) {
            await randomDelay(stepMs, stepMs + 200);
            elapsed += stepMs;

            const ready = await this.executeJS<boolean>(`
                return document.readyState === 'complete' || document.readyState === 'interactive';
            `, false, 1500);
            if (ready && elapsed >= 1500) break;
        }
    }

    getUserAgent(): string {
        return this.userAgent;
    }

    isActive(): boolean {
        return this.isSessionActive;
    }
}

export const webViewManager = new WebViewManager();

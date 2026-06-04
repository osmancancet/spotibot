/**
 * Spotify WebView — Spotify web player (Android uyumlu)
 * onMessage bridge ile webViewManager'a bağlı
 * UA rotasyonu destekler — session yenilendiğinde yeni UA ile yeniden yüklenir
 */
import React, { useRef, useCallback, useState, useEffect } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import { webViewManager } from '../services/webViewManager';
import { getRandomUserAgent } from '../utils/antiDetection';

interface SpotifyWebViewProps {
    visible: boolean;
    onLoadEnd?: () => void;
    onError?: (error: { message: string }) => void;
}

/**
 * Fetch/XHR interceptor — Spotify'ın kendi API çağrılarından duration_ms ve token yakalar
 * injectedJavaScriptBeforeContentLoaded ile sayfa JS'inden ÖNCE çalışır
 */
const FETCH_INTERCEPTOR = `
(function() {
    window.__spotibot_durations = {};
    window.__spotibot_token = null;

    function extract(text) {
        try {
            // accessToken / clientToken / access_token yakala
            var tm = text.match(/"accessToken"\\s*:\\s*"([^"]+)"/) ||
                     text.match(/"clientToken"\\s*:\\s*"([^"]+)"/) ||
                     text.match(/"access_token"\\s*:\\s*"([^"]+)"/);
            if (tm) window.__spotibot_token = tm[1];

            // duration_ms + yakın track ID yakala
            var re = /"duration_ms"\\s*:\\s*(\\d+)/g, m;
            while ((m = re.exec(text)) !== null) {
                var ms = parseInt(m[1]);
                if (ms > 15000 && ms < 900000) {
                    var near = text.substring(Math.max(0, m.index - 600), m.index + 50);
                    var idM = near.match(/"id"\\s*:\\s*"([a-zA-Z0-9]{22})"/);
                    if (idM) {
                        window.__spotibot_durations[idM[1]] = ms;
                    } else {
                        window.__spotibot_last_duration = ms;
                        window.__spotibot_last_duration_time = Date.now();
                    }
                }
            }

            // durationMs (camelCase) format
            var reCamel = /"durationMs"\\s*:\\s*(\\d+)/g;
            while ((m = reCamel.exec(text)) !== null) {
                var msCamel = parseInt(m[1]);
                if (msCamel > 15000 && msCamel < 900000) {
                    var nearCamel = text.substring(Math.max(0, m.index - 600), m.index + 50);
                    var idCamel = nearCamel.match(/"id"\\s*:\\s*"([a-zA-Z0-9]{22})"/);
                    if (idCamel) { window.__spotibot_durations[idCamel[1]] = msCamel; }
                    else { window.__spotibot_last_duration = msCamel; window.__spotibot_last_duration_time = Date.now(); }
                }
            }

            // GraphQL totalMilliseconds format
            var gql = /"totalMilliseconds"\\s*:\\s*(\\d+)/g;
            while ((m = gql.exec(text)) !== null) {
                var ms2 = parseInt(m[1]);
                if (ms2 > 15000 && ms2 < 900000) {
                    var near2 = text.substring(Math.max(0, m.index - 600), m.index + 50);
                    var idM2 = near2.match(/"id"\\s*:\\s*"([a-zA-Z0-9]{22})"/);
                    if (idM2) {
                        window.__spotibot_durations[idM2[1]] = ms2;
                    } else {
                        window.__spotibot_last_duration = ms2;
                        window.__spotibot_last_duration_time = Date.now();
                    }
                }
            }
        } catch(e) {}
    }

    // Patch fetch
    var origFetch = window.fetch;
    window.fetch = function() {
        var url = typeof arguments[0] === 'string' ? arguments[0] : (arguments[0] && arguments[0].url ? arguments[0].url : '');
        return origFetch.apply(this, arguments).then(function(response) {
            if (url.indexOf('spotify') > -1 || url.indexOf('spclient') > -1 ||
                url.indexOf('api-partner') > -1 || url.indexOf('/track') > -1 ||
                url.indexOf('token') > -1 || url.indexOf('pathfinder') > -1) {
                try {
                    response.clone().text().then(function(t) {
                        if (t.indexOf('duration') > -1 || t.indexOf('Milliseconds') > -1 || t.indexOf('oken') > -1) extract(t);
                    }).catch(function(){});
                } catch(e) {}
            }
            return response;
        });
    };

    // Patch XMLHttpRequest
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function() {
        this.__sbot_url = arguments[1] || '';
        return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function() {
        var xhr = this;
        xhr.addEventListener('load', function() {
            try {
                var u = xhr.__sbot_url || '';
                if (u.indexOf('spotify') > -1 || u.indexOf('spclient') > -1 ||
                    u.indexOf('api-partner') > -1 || u.indexOf('token') > -1) {
                    if (xhr.responseText && (xhr.responseText.indexOf('duration') > -1 || xhr.responseText.indexOf('Milliseconds') > -1 || xhr.responseText.indexOf('oken') > -1)) {
                        extract(xhr.responseText);
                    }
                }
            } catch(e) {}
        });
        return origSend.apply(this, arguments);
    };
})();
true;
`;

const SpotifyWebView: React.FC<SpotifyWebViewProps> = ({ visible, onLoadEnd, onError }) => {
    const webViewRef = useRef<WebView>(null);
    const [userAgent, setUserAgent] = useState<string>(() => getRandomUserAgent());
    // Key değiştirmek WebView'u komple yeniden oluşturur (yeni UA ile)
    const [webViewKey, setWebViewKey] = useState(0);

    // webViewManager'dan UA değişikliği dinle
    useEffect(() => {
        const unsubscribe = webViewManager.onUAChange((newUA: string) => {
            setUserAgent(newUA);
            setWebViewKey(k => k + 1); // WebView'u yeni UA ile yeniden oluştur
        });
        return unsubscribe;
    }, []);

    const handleWebViewRef = useCallback((ref: WebView | null) => {
        (webViewRef as React.MutableRefObject<WebView | null>).current = ref;
        if (ref) {
            webViewManager.setWebViewRef({ current: ref });
        }
    }, []);

    if (!visible) {
        return null;
    }

    const handleError = (nativeEvent: any) => {
        if (onError) {
            onError({ message: nativeEvent?.description || 'Spotify yüklenemedi. Bağlantınızı kontrol edin.' });
        }
    };

    const handleMessage = (event: any) => {
        try {
            const data = JSON.parse(event.nativeEvent.data);
            webViewManager.handleMessage(data);
        } catch {
            // JSON parse hatası — yoksay
        }
    };

    return (
        <View style={styles.container}>
            <WebView
                key={webViewKey}
                ref={handleWebViewRef}
                source={{ uri: 'https://open.spotify.com' }}
                style={styles.webview}
                userAgent={userAgent}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                sharedCookiesEnabled={true}
                startInLoadingState={true}
                originWhitelist={['https://*']}
                mixedContentMode="compatibility"
                allowsInlineMediaPlayback={true}
                mediaPlaybackRequiresUserAction={false}
                injectedJavaScriptBeforeContentLoaded={FETCH_INTERCEPTOR}
                thirdPartyCookiesEnabled={true}
                allowsProtectedMedia={true}
                allowsFullscreenVideo={true}
                cacheEnabled={true}
                renderLoading={() => (
                    <View style={styles.loadingContainer}>
                        <ActivityIndicator size="large" color="#1DB954" />
                    </View>
                )}
                onLoadEnd={() => onLoadEnd?.()}
                onError={(e) => handleError(e.nativeEvent)}
                onHttpError={(e) => handleError(e.nativeEvent)}
                onMessage={handleMessage}
                onRenderProcessGone={(e) => {
                    console.warn('WebView renderer crashed, reloading...', e.nativeEvent);
                    webViewRef.current?.reload();
                }}
                onContentProcessDidTerminate={() => {
                    console.warn('WebView content process terminated, reloading...');
                    webViewRef.current?.reload();
                }}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#000',
    },
    webview: {
        flex: 1,
    },
    loadingContainer: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#000',
    },
});

export default SpotifyWebView;

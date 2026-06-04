/**
 * WebPlayerScreen — Tam ekran Spotify Web Player (Tab)
 * Bot çalışırken Spotify WebView burada render edilir.
 * Tab olarak her zaman mounted — WebView asla unmount edilmez.
 */
import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    Platform,
    StatusBar,
    Animated,
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import SpotifyWebView from '../components/SpotifyWebView';
import { spotifyBot, BotStatus, STEP_LABELS } from '../services/spotifyBot';
import { fp } from '../utils/responsive';

const WebPlayerScreen: React.FC = () => {
    const [botStatus, setBotStatus] = useState<BotStatus>(spotifyBot.getStatus());
    const [currentStep, setCurrentStep] = useState(spotifyBot.getCurrentStep() || '');
    const pulseAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        const interval = setInterval(() => {
            setBotStatus(spotifyBot.getStatus());
            setCurrentStep(spotifyBot.getCurrentStep() || '');
        }, 1000);

        const pulse = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 0.3, duration: 800, useNativeDriver: true }),
                Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
            ])
        );
        pulse.start();

        return () => {
            clearInterval(interval);
            pulse.stop();
        };
    }, [pulseAnim]);

    const stepInfo = STEP_LABELS[currentStep];
    const isTarget = currentStep === 'targetSong';

    return (
        <View style={s.container}>
            <StatusBar barStyle="light-content" backgroundColor="#0A0A0A" />

            {/* ─── Header ─── */}
            <View style={s.header}>
                <View style={s.logoBadge}>
                    <Icon name="musical-notes" size={16} color="#fff" />
                </View>
                <Text style={s.headerTitle}>Player</Text>

                {botStatus.isRunning && (
                    <View style={s.livePill}>
                        <Animated.View style={[s.liveDot, { opacity: pulseAnim }]} />
                        <Text style={s.liveText}>AKTİF</Text>
                    </View>
                )}

                <View style={{ flex: 1 }} />

                <View style={s.cycleBadge}>
                    <Icon name="repeat-outline" size={12} color="#636366" />
                    <Text style={s.cycleText}>{botStatus.cycleCount}</Text>
                </View>
            </View>

            {/* ─── Durum Çubuğu ─── */}
            {stepInfo && (
                <View style={[s.statusBar, isTarget && s.statusBarTarget]}>
                    <Icon name={stepInfo.icon} size={14} color={stepInfo.color} />
                    <Text style={[s.statusText, { color: stepInfo.color }]}>{stepInfo.text}</Text>

                    {botStatus.lastError && (
                        <>
                            <View style={s.divider} />
                            <Icon name="alert-circle" size={12} color="#FF453A" />
                            <Text style={s.errorText} numberOfLines={1}>{botStatus.lastError}</Text>
                        </>
                    )}
                </View>
            )}

            {!botStatus.isRunning && !stepInfo && (
                <View style={s.idleBar}>
                    <Icon name="pause-circle-outline" size={14} color="#636366" />
                    <Text style={s.idleText}>Bot başlatılmadı — Bot sekmesinden başlat</Text>
                </View>
            )}

            {/* ─── TAM EKRAN WebView ─── */}
            <View style={s.webViewContainer}>
                <SpotifyWebView
                    visible={true}
                    onLoadEnd={() => { }}
                    onError={(e) => console.log('WebPlayer:', e.message)}
                />
            </View>
        </View>
    );
};

const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#0A0A0A',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 16,
        paddingTop: Platform.OS === 'ios' ? 54 : (StatusBar.currentHeight || 24) + 8,
        paddingBottom: 10,
        backgroundColor: '#0A0A0A',
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: '#1C1C1E',
    },
    logoBadge: {
        width: 30,
        height: 30,
        borderRadius: 9,
        backgroundColor: '#1DB954',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        color: '#fff',
        fontSize: fp(18),
        fontWeight: '800',
    },
    livePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(48,209,88,0.12)',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 12,
    },
    liveDot: {
        width: 5,
        height: 5,
        borderRadius: 2.5,
        backgroundColor: '#30D158',
    },
    liveText: {
        color: '#30D158',
        fontSize: 9,
        fontWeight: '800',
        letterSpacing: 0.8,
    },
    cycleBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#1C1C1E',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
    },
    cycleText: {
        color: '#fff',
        fontSize: 13,
        fontWeight: '700',
    },
    statusBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 16,
        paddingVertical: 8,
        backgroundColor: '#141414',
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: '#1C1C1E',
    },
    statusBarTarget: {
        backgroundColor: 'rgba(48,209,88,0.06)',
    },
    statusText: {
        fontSize: 13,
        fontWeight: '700',
    },
    divider: {
        width: 1,
        height: 14,
        backgroundColor: '#2C2C2E',
        marginHorizontal: 4,
    },
    errorText: {
        color: '#FF453A',
        fontSize: 11,
        flex: 1,
    },
    idleBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: '#141414',
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: '#1C1C1E',
    },
    idleText: {
        color: '#636366',
        fontSize: 12,
    },
    webViewContainer: {
        flex: 1,
        backgroundColor: '#000',
    },
});

export default WebPlayerScreen;

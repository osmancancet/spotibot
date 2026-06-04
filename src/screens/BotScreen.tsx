/**
 * BotScreen — Premium kontrol paneli
 * Hedef şarkı yönetimi, durum göstergesi, WebView toggle
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TextInput,
    TouchableOpacity,
    Alert,
    KeyboardAvoidingView,
    Platform,
    Animated,
    StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { spotifyBot, BotStatus, STEP_LABELS } from '../services/spotifyBot';
import { normalizeSpotifyUrl } from '../utils/urlHelpers';
import { fp } from '../utils/responsive';

const MAX_PLAYLIST = 20;
const MAX_TARGETS = 7;

interface BotScreenProps {
    onLogout?: () => void;
}

const BotScreen: React.FC<BotScreenProps> = ({ onLogout }) => {
    const insets = useSafeAreaInsets();
    const [botRunning, setBotRunning] = useState(false);
    const [botStatus, setBotStatus] = useState<BotStatus>({
        cycleCount: 0, isRunning: false, totalListenTimeSec: 0,
        sessionStartedAt: null, lastIPChange: null, lastError: null,
    });
    const [targetSongs, setTargetSongs] = useState<string[]>([
        'https://open.spotify.com/intl-tr/track/5HCArlFbtQbLpxucH8r3uI',
        'https://open.spotify.com/intl-tr/track/7FMvNF3OPnTfVMVUSCKP9z',
    ]);
    const [fillerSongs, setFillerSongs] = useState<string[]>([]);
    const [currentStep, setCurrentStep] = useState('');
    const [error, setError] = useState<string | null>(null);

    const pulseAnim = useRef(new Animated.Value(1)).current;

    // Pulse animation — sadece bot aktifken
    useEffect(() => {
        if (botRunning) {
            const anim = Animated.loop(Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 0.3, duration: 1200, useNativeDriver: true }),
                Animated.timing(pulseAnim, { toValue: 1, duration: 1200, useNativeDriver: true }),
            ]));
            anim.start();
            return () => anim.stop();
        } else {
            pulseAnim.setValue(1);
        }
    }, [botRunning, pulseAnim]);

    useEffect(() => {
        setBotStatus(spotifyBot.getStatus());
        setCurrentStep(spotifyBot.getCurrentStep() || '');
        return spotifyBot.onStatusChange((s, step) => { setBotStatus(s); setCurrentStep(step); });
    }, []);

    const addSongSlot = useCallback(() => {
        if (fillerSongs.length < MAX_PLAYLIST) setFillerSongs(prev => [...prev, '']);
    }, [fillerSongs.length]);

    const removeSongSlot = useCallback((i: number) => {
        setFillerSongs(prev => prev.filter((_, idx) => idx !== i));
    }, []);

    const updateFiller = useCallback((t: string, i: number) => {
        setFillerSongs(prev => { const n = [...prev]; n[i] = t; return n; });
    }, []);

    const addTargetSlot = useCallback(() => {
        if (targetSongs.length < MAX_TARGETS) setTargetSongs(prev => [...prev, '']);
    }, [targetSongs.length]);

    const removeTargetSlot = useCallback((i: number) => {
        setTargetSongs(prev => prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev);
    }, []);

    const updateTarget = useCallback((t: string, i: number) => {
        setTargetSongs(prev => { const n = [...prev]; n[i] = t; return n; });
    }, []);

    const handleStart = async () => {
        const urls = targetSongs
            .map(u => u.trim())
            .filter(u => u.length > 0)
            .map(normalizeSpotifyUrl);
        if (urls.length === 0) { Alert.alert('Eksik', 'En az bir hedef şarkı URL\'si girin.'); return; }
        setBotRunning(true); setCurrentStep('warmup');
        try {
            await spotifyBot.start({
                targetSongUrls: urls,
                fillerSongs: fillerSongs.filter(u => u.trim()).map(normalizeSpotifyUrl),
            });
        } catch {
            // start() artık throw etmemeli ama güvenlik için
        } finally {
            // Bot durduğunda UI'ı güncelle
            setBotRunning(spotifyBot.getStatus().isRunning);
            setCurrentStep(spotifyBot.getCurrentStep() || '');
        }
    };

    const handleStop = async () => {
        try { await spotifyBot.stop(); } catch { }
        setBotRunning(false); setCurrentStep('');
    };

    const fmt = (sec: number) => {
        const m = Math.floor(sec / 60), h = Math.floor(m / 60);
        return h > 0 ? `${h}s ${m % 60}dk` : `${m}dk`;
    };
    const fmtUptime = () => {
        if (!botStatus.sessionStartedAt) return '—';
        return fmt(Math.floor((Date.now() - new Date(botStatus.sessionStartedAt).getTime()) / 1000));
    };
    const fmtIP = () => {
        if (!botStatus.lastIPChange) return '—';
        const d = new Date(botStatus.lastIPChange);
        return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    };

    const stepInfo = STEP_LABELS[currentStep];
    const isTarget = currentStep === 'targetSong';

    // ─── Error Ekranı ───
    if (error) {
        return (
            <View style={s.container}>
                <StatusBar barStyle="light-content" backgroundColor="#0A0A0A" />
                <View style={s.errorWrap}>
                    <View style={s.errorCircle}><Icon name="warning" size={44} color="#FF453A" /></View>
                    <Text style={s.errorTitle}>Hata Oluştu</Text>
                    <Text style={s.errorMsg}>{error}</Text>
                    <TouchableOpacity style={s.retryBtn} onPress={() => setError(null)} activeOpacity={0.8}>
                        <Icon name="refresh" size={18} color="#fff" />
                        <Text style={s.retryBtnText}>Tekrar Dene</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    return (
        <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <StatusBar barStyle="light-content" backgroundColor="#0A0A0A" />

            {/* ─── Header ─── */}
            <View style={s.header}>
                <View style={s.logoBadge}><Icon name="musical-notes" size={16} color="#fff" /></View>
                <Text style={s.headerTitle}>SpotiBot</Text>
                <View style={s.versionBadge}><Text style={s.versionText}>v2.1</Text></View>
                <View style={s.flex1} />
                {botRunning && (
                    <View style={s.livePill}>
                        <Animated.View style={[s.liveDot, { opacity: pulseAnim }]} />
                        <Text style={s.liveText}>AKTİF</Text>
                    </View>
                )}
                {onLogout && (
                    <TouchableOpacity style={s.iconBtn} onPress={onLogout} activeOpacity={0.7}>
                        <Icon name="log-out-outline" size={16} color="#8E8E93" />
                    </TouchableOpacity>
                )}
            </View>

            <ScrollView style={s.scroll} contentContainerStyle={[s.scrollContent, { paddingBottom: Math.max(insets.bottom + 16, 24) }]}
                keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

                {/* ─── Durum Paneli ─── */}
                {botRunning && (
                    <View style={[s.card, s.dashCard, isTarget && s.dashCardTarget]}>
                        <View style={s.statsGrid}>
                            <View style={s.statBox}>
                                <Text style={s.statValue}>{botStatus.cycleCount}</Text>
                                <Text style={s.statLabel}>Döngü</Text>
                            </View>
                            <View style={s.statBox}>
                                <Text style={s.statValue}>{fmt(botStatus.totalListenTimeSec)}</Text>
                                <Text style={s.statLabel}>Dinleme</Text>
                            </View>
                            <View style={s.statBox}>
                                <Text style={s.statValue}>{fmtUptime()}</Text>
                                <Text style={s.statLabel}>Uptime</Text>
                            </View>
                            <View style={s.statBox}>
                                <Text style={s.statValue}>{fmtIP()}</Text>
                                <Text style={s.statLabel}>Son IP</Text>
                            </View>
                        </View>

                        {stepInfo && (
                            <View style={[s.stepChip, isTarget && s.stepChipTarget]}>
                                <Icon name={stepInfo.icon} size={13} color={stepInfo.color} />
                                <Text style={[s.stepChipText, { color: stepInfo.color }]}>{stepInfo.text}</Text>
                            </View>
                        )}

                        {botStatus.lastError && (
                            <View style={s.inlineError}>
                                <Icon name="alert-circle" size={12} color="#FF453A" />
                                <Text style={s.inlineErrorText} numberOfLines={1}>{botStatus.lastError}</Text>
                            </View>
                        )}
                    </View>
                )}



                {/* ─── Hedef Şarkılar ─── */}
                <View style={s.card}>
                    <View style={s.cardHead}>
                        <View style={s.cardBadge}><Icon name="star" size={12} color="#30D158" /></View>
                        <Text style={s.cardTitle}>Hedef Şarkılar</Text>
                        <View style={s.flex1} />
                        {targetSongs.length < MAX_TARGETS && !botRunning && (
                            <TouchableOpacity style={s.addChip} onPress={addTargetSlot} activeOpacity={0.7}>
                                <Icon name="add" size={13} color="#30D158" />
                                <Text style={s.addChipText}>Ekle</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                    <Text style={s.cardDesc}>Her döngüde biri rastgele çalınır ve tam dinlenir (max {MAX_TARGETS})</Text>

                    {targetSongs.map((url, i) => (
                        <View key={i} style={s.inputRow}>
                            <View style={s.inputBadge}><Text style={s.inputBadgeText}>{i + 1}</Text></View>
                            <TextInput style={s.input} value={url}
                                onChangeText={(t: string) => updateTarget(t, i)}
                                placeholder={`Hedef ${i + 1} URL`} placeholderTextColor="#48484A"
                                editable={!botRunning} autoCapitalize="none" autoCorrect={false}
                                selectionColor="#30D158" />
                            {!botRunning && targetSongs.length > 1 && (
                                <TouchableOpacity onPress={() => removeTargetSlot(i)} style={s.removeBtn}>
                                    <Icon name="close-circle" size={18} color="#FF453A" />
                                </TouchableOpacity>
                            )}
                        </View>
                    ))}
                </View>

                {/* ─── Ara Şarkılar ─── */}
                <View style={s.card}>
                    <View style={s.cardHead}>
                        <View style={[s.cardBadge, s.cardBadgeFiller]}>
                            <Icon name="list" size={12} color="#5E5CE6" />
                        </View>
                        <Text style={s.cardTitle}>Ara Şarkılar</Text>
                        <View style={s.flex1} />
                        {fillerSongs.length < MAX_PLAYLIST && !botRunning && (
                            <TouchableOpacity style={s.addChip} onPress={addSongSlot} activeOpacity={0.7}>
                                <Icon name="add" size={13} color="#30D158" />
                                <Text style={s.addChipText}>Ekle</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                    <Text style={s.cardDesc}>Önerilen: {MAX_TARGETS} hedef için 12-15 ara şarkı (bot algılaması düşer). Boş = 10 default kullanılır.</Text>

                    {fillerSongs.length === 0 && !botRunning && (
                        <View style={s.autoPill}>
                            <Icon name="checkmark-circle" size={16} color="#30D158" />
                            <Text style={s.autoPillText}>Otomatik • 6 ultra kısa şarkı ({'<'}1dk)</Text>
                        </View>
                    )}

                    {fillerSongs.map((url, i) => (
                        <View key={i} style={s.inputRow}>
                            <View style={[s.inputBadge, s.inputBadgeDark]}>
                                <Text style={[s.inputBadgeText, s.inputBadgeTextDark]}>{i + 1}</Text>
                            </View>
                            <TextInput style={s.input} value={url}
                                onChangeText={(t: string) => updateFiller(t, i)}
                                placeholder={`Şarkı ${i + 1}`} placeholderTextColor="#48484A"
                                editable={!botRunning} autoCapitalize="none" autoCorrect={false}
                                selectionColor="#5E5CE6" />
                            {!botRunning && (
                                <TouchableOpacity onPress={() => removeSongSlot(i)} style={s.removeBtn}>
                                    <Icon name="close-circle" size={18} color="#FF453A" />
                                </TouchableOpacity>
                            )}
                        </View>
                    ))}
                </View>

                {/* ─── Ana Buton ─── */}
                {!botRunning ? (
                    <TouchableOpacity style={s.startBtn} onPress={handleStart} activeOpacity={0.85}
                        hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}>
                        <Icon name="play" size={fp(20)} color="#fff" />
                        <Text style={s.btnText}>Başlat</Text>
                    </TouchableOpacity>
                ) : (
                    <TouchableOpacity style={s.stopBtn} onPress={handleStop} activeOpacity={0.85}
                        hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}>
                        <Icon name="stop" size={fp(20)} color="#fff" />
                        <Text style={s.btnText}>Durdur</Text>
                    </TouchableOpacity>
                )}
            </ScrollView>


        </KeyboardAvoidingView>
    );
};

// ─── Styles ───
const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0A0A0A' },
    flex1: { flex: 1 },
    bottomPad: { height: 16 },

    // Header
    header: {
        flexDirection: 'row', alignItems: 'center', gap: 8,
        paddingHorizontal: 16,
        paddingTop: Platform.OS === 'ios' ? 54 : (StatusBar.currentHeight || 24) + 8,
        paddingBottom: 12,
        backgroundColor: '#0A0A0A',
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: '#1C1C1E',
    },
    logoBadge: {
        width: 32, height: 32, borderRadius: 10,
        backgroundColor: '#1DB954', alignItems: 'center', justifyContent: 'center',
    },
    headerTitle: { color: '#fff', fontSize: 20, fontWeight: '800', letterSpacing: 0.2 },
    versionBadge: {
        backgroundColor: '#1C1C1E', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6,
    },
    versionText: { color: '#636366', fontSize: 10, fontWeight: '700' },
    livePill: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        backgroundColor: 'rgba(48,209,88,0.12)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20,
    },
    liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#30D158' },
    liveText: { color: '#30D158', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
    iconBtn: {
        width: 36, height: 36, borderRadius: 10,
        backgroundColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center',
    },

    // Scroll
    scroll: { flex: 1 },
    scrollContent: { padding: 16, paddingBottom: 24 },

    // Cards
    card: {
        backgroundColor: '#141414', borderRadius: 14, padding: 16, marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth, borderColor: '#1C1C1E',
    },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
    cardBadge: {
        width: 26, height: 26, borderRadius: 7,
        backgroundColor: 'rgba(48,209,88,0.12)', alignItems: 'center', justifyContent: 'center',
    },
    cardBadgeFiller: { backgroundColor: 'rgba(94,92,230,0.12)' },
    cardTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
    cardDesc: { color: '#636366', fontSize: 12, marginBottom: 12, marginLeft: 34, lineHeight: 17 },

    // Dashboard
    dashCard: {
        borderColor: 'rgba(48,209,88,0.15)', overflow: 'hidden',
    },
    dashCardTarget: {
        borderColor: 'rgba(48,209,88,0.3)', backgroundColor: 'rgba(48,209,88,0.03)',
    },
    statsGrid: {
        flexDirection: 'row', marginBottom: 12,
    },
    statBox: { flex: 1, alignItems: 'center' },
    statValue: { color: '#fff', fontSize: 17, fontWeight: '800' },
    statLabel: { color: '#636366', fontSize: 10, marginTop: 2, fontWeight: '500' },
    stepChip: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: '#1C1C1E', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7,
    },
    stepChipTarget: { backgroundColor: 'rgba(48,209,88,0.1)' },
    stepChipText: { fontSize: 12, fontWeight: '600' },
    inlineError: {
        flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8,
        backgroundColor: 'rgba(255,69,58,0.06)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5,
    },
    inlineErrorText: { color: '#FF453A', fontSize: 11, flex: 1 },

    // Toggle
    toggleRow: {
        flexDirection: 'row', alignItems: 'center', gap: 8,
        backgroundColor: '#141414', borderRadius: 10, padding: 12, marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth, borderColor: '#1C1C1E',
    },
    toggleIconWrap: {
        width: 24, height: 24, borderRadius: 6,
        backgroundColor: 'rgba(94,92,230,0.12)', alignItems: 'center', justifyContent: 'center',
    },
    toggleLabel: { color: '#8E8E93', fontSize: 13, fontWeight: '600', flex: 1 },
    webViewBox: {
        height: 360, borderRadius: 12, overflow: 'hidden',
        backgroundColor: '#000', marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth, borderColor: '#1C1C1E',
    },

    // Inputs
    inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
    inputBadge: {
        width: 24, height: 24, borderRadius: 12,
        backgroundColor: '#30D158', alignItems: 'center', justifyContent: 'center',
    },
    inputBadgeDark: { backgroundColor: '#1C1C1E' },
    inputBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
    inputBadgeTextDark: { color: '#8E8E93' },
    input: {
        flex: 1, backgroundColor: '#1C1C1E', borderRadius: 10,
        paddingHorizontal: 12, paddingVertical: 12, minHeight: 44,
        color: '#fff', fontSize: fp(12),
    },
    removeBtn: { padding: 8, minWidth: 36, minHeight: 36, alignItems: 'center' as const, justifyContent: 'center' as const },

    // Filler auto pill
    addChip: {
        flexDirection: 'row', alignItems: 'center', gap: 3,
        backgroundColor: 'rgba(48,209,88,0.1)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12,
    },
    addChipText: { color: '#30D158', fontSize: 11, fontWeight: '700' },
    autoPill: {
        flexDirection: 'row', alignItems: 'center', gap: 8,
        paddingVertical: 8, paddingHorizontal: 10,
        backgroundColor: 'rgba(48,209,88,0.06)', borderRadius: 8,
    },
    autoPillText: { color: '#30D158', fontSize: 11, fontWeight: '600', flex: 1 },

    // Buttons
    startBtn: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
        paddingVertical: 18, minHeight: 56, borderRadius: 14,
        backgroundColor: '#1DB954',
        elevation: 6,
    },
    stopBtn: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
        paddingVertical: 18, minHeight: 56, borderRadius: 14,
        backgroundColor: '#FF453A',
        elevation: 6,
    },
    btnText: { color: '#fff', fontSize: fp(16), fontWeight: '700' },

    // Error State
    errorWrap: { flex: 1, padding: 32, justifyContent: 'center', alignItems: 'center' },
    errorCircle: {
        width: 72, height: 72, borderRadius: 36,
        backgroundColor: 'rgba(255,69,58,0.1)', alignItems: 'center', justifyContent: 'center', marginBottom: 16,
    },
    errorTitle: { color: '#fff', fontSize: 18, fontWeight: '700', marginBottom: 6 },
    errorMsg: { color: '#8E8E93', fontSize: 13, textAlign: 'center', marginBottom: 20, lineHeight: 20 },
    retryBtn: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: '#1C1C1E', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10,
    },
    retryBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
});

export default BotScreen;

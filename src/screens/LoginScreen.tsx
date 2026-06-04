/**
 * LoginScreen — Spotify WebView giriş
 * Apple HIG dark design
 */
import React from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Platform,
    StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import SpotifyWebView from '../components/SpotifyWebView';
import { fp } from '../utils/responsive';

interface LoginScreenProps {
    onLogin: () => void;
}

const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin }) => {
    const insets = useSafeAreaInsets();
    const bottomPad = Math.max(insets.bottom + 12, 20);

    return (
        <View style={s.root}>
            <StatusBar barStyle="light-content" backgroundColor="#0A0A0A" />

            {/* Header */}
            <View style={s.header}>
                <View style={s.logoBadge}>
                    <Icon name="musical-notes" size={18} color="#fff" />
                </View>
                <View style={s.flex1}>
                    <Text style={s.title}>SpotiBot</Text>
                    <Text style={s.subtitle}>Spotify hesabınızla giriş yapın</Text>
                </View>
                <View style={s.stepPill}>
                    <Text style={s.stepText}>1/2</Text>
                </View>
            </View>

            {/* Info */}
            <View style={s.infoBanner}>
                <Icon name="shield-checkmark-outline" size={14} color="#5E5CE6" />
                <Text style={s.infoText}>Bilgileriniz cihazınızda kalır, sunucuya gönderilmez</Text>
            </View>

            {/* WebView */}
            <View style={s.webViewWrap}>
                <SpotifyWebView visible={true} onLoadEnd={() => { }} onError={() => { }} />
            </View>

            {/* Bottom */}
            <View style={[s.bottom, { paddingBottom: bottomPad }]}>
                <TouchableOpacity
                    style={s.primaryBtn}
                    onPress={onLogin}
                    activeOpacity={0.85}
                    hitSlop={{ top: 12, bottom: 12, left: 16, right: 16 }}
                >
                    <Icon name="checkmark-circle" size={fp(18)} color="#fff" />
                    <Text style={s.primaryBtnText}>Giriş yaptım, devam et</Text>
                    <Icon name="arrow-forward" size={fp(16)} color="rgba(255,255,255,0.5)" />
                </TouchableOpacity>
            </View>
        </View>
    );
};

const s = StyleSheet.create({
    root: { flex: 1, backgroundColor: '#0A0A0A' },
    flex1: { flex: 1 },
    header: {
        flexDirection: 'row', alignItems: 'center', gap: 10,
        paddingHorizontal: 16,
        paddingTop: Platform.OS === 'ios' ? 54 : (StatusBar.currentHeight || 24) + 10,
        paddingBottom: 12,
    },
    logoBadge: {
        width: 38, height: 38, borderRadius: 12,
        backgroundColor: '#1DB954', alignItems: 'center', justifyContent: 'center',
    },
    title: { color: '#fff', fontSize: 20, fontWeight: '800', letterSpacing: 0.2 },
    subtitle: { color: '#8E8E93', fontSize: 12, marginTop: 2 },
    stepPill: {
        backgroundColor: '#1C1C1E', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
    },
    stepText: { color: '#636366', fontSize: 11, fontWeight: '700' },

    infoBanner: {
        flexDirection: 'row', alignItems: 'center', gap: 8,
        marginHorizontal: 16, marginBottom: 8,
        backgroundColor: 'rgba(94,92,230,0.06)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
        borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(94,92,230,0.15)',
    },
    infoText: { color: '#5E5CE6', fontSize: 11, flex: 1, lineHeight: 16 },

    webViewWrap: {
        flex: 1, marginHorizontal: 12, borderRadius: 14, overflow: 'hidden',
        backgroundColor: '#000',
        borderWidth: StyleSheet.hairlineWidth, borderColor: '#1C1C1E',
    },

    bottom: { paddingHorizontal: 20, paddingTop: 12 },
    primaryBtn: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
        paddingVertical: 17, minHeight: 56, borderRadius: 30,
        backgroundColor: '#1DB954',
        elevation: 12,
        shadowColor: '#1DB954',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.45,
        shadowRadius: 14,
    },
    primaryBtnText: { color: '#fff', fontSize: fp(16), fontWeight: '700', letterSpacing: 0.3 },
});

export default LoginScreen;

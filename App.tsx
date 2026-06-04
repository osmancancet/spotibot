/**
 * SpotiBot — Bottom Tab Navigation
 * 3 tab: Bot (kontrol), Player (Spotify WebView), Konsol (loglar)
 * WebView her zaman mounted — tab değiştirse bile unmount edilmez.
 */
import React, { useState } from 'react';
import {
    StatusBar,
    View,
    StyleSheet,
    TouchableOpacity,
    Text,
    LogBox,
} from 'react-native';
import ErrorBoundary from './src/components/ErrorBoundary';

LogBox.ignoreAllLogs(true);

import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fp } from './src/utils/responsive';
import LoginScreen from './src/screens/LoginScreen';
import BotScreen from './src/screens/BotScreen';
import LogScreen from './src/screens/LogScreen';
import WebPlayerScreen from './src/screens/WebPlayerScreen';

type TabName = 'bot' | 'player' | 'konsol';

interface TabDef {
    key: TabName;
    label: string;
    icon: string;
    iconActive: string;
    color: string;
}

const TABS: TabDef[] = [
    { key: 'bot', label: 'Bot', icon: 'rocket-outline', iconActive: 'rocket', color: '#30D158' },
    { key: 'player', label: 'Player', icon: 'musical-notes-outline', iconActive: 'musical-notes', color: '#1DB954' },
    { key: 'konsol', label: 'Konsol', icon: 'terminal-outline', iconActive: 'terminal', color: '#5E5CE6' },
];

function AppContent() {
    const insets = useSafeAreaInsets();
    const [loggedIn, setLoggedIn] = useState(false);
    const [activeTab, setActiveTab] = useState<TabName>('bot');

    if (!loggedIn) {
        return (
            <>
                <StatusBar barStyle="light-content" backgroundColor="#0A0A0A" />
                <LoginScreen onLogin={() => setLoggedIn(true)} />
            </>
        );
    }

    return (
        <>
            <StatusBar barStyle="light-content" backgroundColor="#0A0A0A" />

            {/* ─── Tab İçerikleri (hepsi mounted, sadece display toggle) ─── */}
            <View style={styles.contentArea}>
                {/* Bot her zaman mounted */}
                <View style={[styles.tabContent, activeTab !== 'bot' && styles.hiddenTab]}>
                    <BotScreen onLogout={() => setLoggedIn(false)} />
                </View>

                {/* Player her zaman mounted — WebView unmount edilmez */}
                <View style={[styles.tabContent, activeTab !== 'player' && styles.hiddenTab]}>
                    <WebPlayerScreen />
                </View>

                {/* Konsol her zaman mounted */}
                <View style={[styles.tabContent, activeTab !== 'konsol' && styles.hiddenTab]}>
                    <LogScreen />
                </View>
            </View>

            {/* ─── Bottom Tab Bar ─── */}
            <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
                {TABS.map((tab) => {
                    const isActive = activeTab === tab.key;
                    return (
                        <TouchableOpacity
                            key={tab.key}
                            style={styles.tabItem}
                            onPress={() => setActiveTab(tab.key)}
                            activeOpacity={0.7}
                            hitSlop={{ top: 8, bottom: 8 }}
                        >
                            <View style={[styles.tabIconWrap, isActive && { backgroundColor: tab.color + '28' }]}>
                                <Icon
                                    name={isActive ? tab.iconActive : tab.icon}
                                    size={fp(22)}
                                    color={isActive ? tab.color : '#555558'}
                                />
                            </View>
                            {isActive && (
                                <Text style={[styles.tabLabel, { color: tab.color }]}>
                                    {tab.label}
                                </Text>
                            )}
                        </TouchableOpacity>
                    );
                })}
            </View>
        </>
    );
}

export default function App() {
    return (
        <ErrorBoundary>
            <GestureHandlerRootView style={styles.root}>
                <SafeAreaProvider>
                    <AppContent />
                </SafeAreaProvider>
            </GestureHandlerRootView>
        </ErrorBoundary>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
    contentArea: {
        flex: 1,
        backgroundColor: '#0A0A0A',
    },
    tabContent: {
        ...StyleSheet.absoluteFillObject,
    },
    hiddenTab: {
        // Ekrandan çıkar ama unmount etme — WebView yaşamaya devam eder
        opacity: 0,
        pointerEvents: 'none',
        zIndex: -1,
    },
    tabBar: {
        flexDirection: 'row',
        backgroundColor: '#111111',
        borderTopWidth: 1,
        borderTopColor: '#222224',
        paddingTop: 8,
        elevation: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -3 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
    },
    tabItem: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 6,
        minHeight: 54,
    },
    tabIconWrap: {
        width: 52,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    tabLabel: {
        fontSize: fp(10),
        fontWeight: '600',
        letterSpacing: 0.3,
        marginTop: 4,
    },
});

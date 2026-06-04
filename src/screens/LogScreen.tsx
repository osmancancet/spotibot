/**
 * LogScreen — Konsol ekranı
 * Gerçek zamanlı log akışı, filtre, temizleme
 */
import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    Platform,
    StatusBar,
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { errorHandler, LogEntry } from '../services/errorHandler';
import { fp } from '../utils/responsive';

interface LogScreenProps {
    onBack?: () => void;
}

type LogFilter = 'all' | 'error' | 'warn' | 'info';

// Gürültülü logları filtrele
const NOISE = ['TestIDs:', 'Buttons(', 'ReadyState:', '{tag:BUTTON', 'home-card|DIV', 'carousel-mwp', 'executeJS: WebView ref yok'];
const isNoisy = (m: string) => NOISE.some(p => m.includes(p));

const LEVEL_COLOR: Record<string, string> = { error: '#FF453A', warn: '#FFD60A', info: '#D1D1D6' };
const LEVEL_ICON: Record<string, string> = { error: '✕', warn: '▲', info: '›' };
const FILTER_INFO: Record<LogFilter, { label: string; icon: string }> = {
    all: { label: 'Tümü', icon: 'layers-outline' },
    error: { label: 'Hata', icon: 'close-circle-outline' },
    warn: { label: 'Uyarı', icon: 'warning-outline' },
    info: { label: 'Bilgi', icon: 'information-circle-outline' },
};

const MONO = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

// Log satırı — memo ile performans
const LogRow = React.memo(({ item }: { item: LogEntry }) => (
    <View style={s.logRow}>
        <Text style={[s.logIcon, { color: LEVEL_COLOR[item.level] || '#636366' }]}>
            {LEVEL_ICON[item.level] || '›'}
        </Text>
        <Text style={s.logTime}>{item.timestamp.slice(11, 19)}</Text>
        <Text style={[s.logMsg, { color: LEVEL_COLOR[item.level] || '#D1D1D6' }]}>{item.message}</Text>
    </View>
));

const LogScreen: React.FC<LogScreenProps> = ({ onBack }) => {
    const [logs, setLogs] = useState<LogEntry[]>(() => errorHandler.getLogs().filter(l => !isNoisy(l.message)));
    const [filter, setFilter] = useState<LogFilter>('all');
    const flatListRef = useRef<FlatList>(null);

    useEffect(() => {
        return errorHandler.onLog((entry) => {
            if (isNoisy(entry.message)) return;
            setLogs(prev => {
                const next = [...prev, entry];
                return next.length > 300 ? next.slice(-300) : next;
            });
        });
    }, []);

    // Auto scroll to bottom when new logs arrive
    useEffect(() => {
        if (logs.length > 0) {
            setTimeout(() => flatListRef.current?.scrollToEnd({ animated: false }), 50);
        }
    }, [logs.length]);

    const handleClear = useCallback(() => { errorHandler.clearLogs(); setLogs([]); }, []);

    const filtered = filter === 'all' ? logs : logs.filter(l => l.level === filter);

    const { errorCount, warnCount, infoCount } = useMemo(() => {
        let e = 0, w = 0;
        for (const l of logs) {
            if (l.level === 'error') e++;
            else if (l.level === 'warn') w++;
        }
        return { errorCount: e, warnCount: w, infoCount: logs.length - e - w };
    }, [logs]);

    const renderItem = useCallback(({ item }: { item: LogEntry }) => <LogRow item={item} />, []);
    const keyExtractor = useCallback((item: LogEntry, i: number) => `${item.timestamp}-${i}`, []);

    return (
        <View style={s.container}>
            <StatusBar barStyle="light-content" backgroundColor="#0A0A0A" />

            {/* Header */}
            <View style={s.header}>
                {onBack ? (
                    <TouchableOpacity style={s.backBtn} onPress={onBack} activeOpacity={0.7}>
                        <Icon name="chevron-back" size={16} color="#fff" />
                    </TouchableOpacity>
                ) : (
                    <View style={s.headerBadge}>
                        <Icon name="terminal" size={14} color="#5E5CE6" />
                    </View>
                )}
                <View style={s.termBadge}><Icon name="terminal" size={12} color="#30D158" /></View>
                <Text style={s.title}>Konsol</Text>
                {logs.length > 0 && (
                    <View style={s.countPill}><Text style={s.countText}>{logs.length}</Text></View>
                )}
                <View style={s.flex1} />
                <TouchableOpacity style={s.clearBtn} onPress={handleClear} activeOpacity={0.7}>
                    <Icon name="trash-outline" size={14} color="#FF453A" />
                </TouchableOpacity>
            </View>

            {/* Filter */}
            <View style={s.filterBar}>
                {(['all', 'error', 'warn', 'info'] as LogFilter[]).map(f => {
                    const active = filter === f;
                    const count = f === 'all' ? logs.length : f === 'error' ? errorCount : f === 'warn' ? warnCount : infoCount;
                    return (
                        <TouchableOpacity key={f} style={[s.filterChip, active && s.filterActive]}
                            onPress={() => setFilter(f)} activeOpacity={0.7}>
                            <Icon name={FILTER_INFO[f].icon} size={12} color={active ? '#30D158' : '#636366'} />
                            <Text style={[s.filterText, active && s.filterTextActive]}>{FILTER_INFO[f].label}</Text>
                            {count > 0 && (
                                <View style={[s.filterBadge, active && s.filterBadgeActive]}>
                                    <Text style={[s.filterBadgeNum, active && s.filterBadgeNumActive]}>{count}</Text>
                                </View>
                            )}
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Logs — FlatList for performance */}
            {filtered.length === 0 ? (
                <View style={s.empty}>
                    <View style={s.emptyIcon}><Icon name="document-text-outline" size={24} color="#3A3A3C" /></View>
                    <Text style={s.emptyTitle}>{filter !== 'all' ? 'Bu filtrede log yok' : 'Konsol boş'}</Text>
                    <Text style={s.emptySub}>Bot çalışınca loglar burada görünecek</Text>
                </View>
            ) : (
                <FlatList
                    ref={flatListRef}
                    data={filtered}
                    renderItem={renderItem}
                    keyExtractor={keyExtractor}
                    style={s.logArea}
                    contentContainerStyle={s.logContent}
                    showsVerticalScrollIndicator={false}
                    maxToRenderPerBatch={20}
                    windowSize={10}
                    removeClippedSubviews={true}
                    initialNumToRender={30}
                />
            )}

            {/* Bottom */}
            <View style={s.bottomBar}>
                <View style={[s.statusDot, filtered.length > 0 && s.statusDotActive]} />
                <Text style={s.bottomText}>{filtered.length} kayıt{filter !== 'all' ? ` · ${FILTER_INFO[filter].label}` : ''}</Text>
                <View style={s.flex1} />
                <Text style={s.bottomText}>SpotiBot v2.1</Text>
            </View>
        </View>
    );
};

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0A0A0A' },
    flex1: { flex: 1 },

    header: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        paddingHorizontal: 12,
        paddingTop: Platform.OS === 'ios' ? 54 : (StatusBar.currentHeight || 24) + 8,
        paddingBottom: 10,
        backgroundColor: '#0A0A0A',
        borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1C1C1E',
    },
    backBtn: {
        width: 36, height: 36, borderRadius: 10,
        backgroundColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center',
    },
    headerBadge: {
        width: 36, height: 36, borderRadius: 10,
        backgroundColor: 'rgba(94,92,230,0.12)', alignItems: 'center', justifyContent: 'center',
    },
    termBadge: {
        width: 24, height: 24, borderRadius: 7,
        backgroundColor: 'rgba(48,209,88,0.12)', alignItems: 'center', justifyContent: 'center',
    },
    title: { color: '#fff', fontSize: fp(16), fontWeight: '700' },
    countPill: {
        backgroundColor: 'rgba(48,209,88,0.12)', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6,
    },
    countText: { color: '#30D158', fontSize: 9, fontWeight: '800' },
    clearBtn: {
        width: 36, height: 36, borderRadius: 10,
        backgroundColor: 'rgba(255,69,58,0.06)', alignItems: 'center', justifyContent: 'center',
    },

    filterBar: {
        flexDirection: 'row', alignItems: 'center', gap: 4,
        paddingHorizontal: 10, paddingVertical: 6,
        backgroundColor: '#0A0A0A',
        borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1C1C1E',
    },
    filterChip: {
        flexDirection: 'row', alignItems: 'center', gap: 4,
        paddingHorizontal: 10, paddingVertical: 6, minHeight: 32, borderRadius: 10,
        backgroundColor: '#1C1C1E',
    },
    filterActive: {
        backgroundColor: 'rgba(48,209,88,0.1)',
        borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(48,209,88,0.25)',
    },
    filterText: { color: '#636366', fontSize: 10, fontWeight: '600' },
    filterTextActive: { color: '#30D158' },
    filterBadge: {
        backgroundColor: 'rgba(255,255,255,0.06)', paddingHorizontal: 3, paddingVertical: 0, borderRadius: 5,
    },
    filterBadgeActive: { backgroundColor: 'rgba(48,209,88,0.15)' },
    filterBadgeNum: { color: '#636366', fontSize: 8, fontWeight: '800' },
    filterBadgeNumActive: { color: '#30D158' },

    logArea: { flex: 1 },
    logContent: { paddingHorizontal: 6, paddingVertical: 4, paddingBottom: 16 },
    logRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, paddingVertical: 2, paddingHorizontal: 4 },
    logIcon: { fontSize: 10, width: 11, textAlign: 'center', marginTop: 2, fontFamily: MONO, fontWeight: '700' },
    logTime: { color: '#3A3A3C', fontSize: 9, fontFamily: MONO, width: 54, marginTop: 1 },
    logMsg: { fontSize: 10, flex: 1, lineHeight: 15, fontFamily: MONO },

    empty: { alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 4 },
    emptyIcon: {
        width: 48, height: 48, borderRadius: 14,
        backgroundColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center', marginBottom: 6,
    },
    emptyTitle: { color: '#636366', fontSize: 14, fontWeight: '600' },
    emptySub: { color: '#3A3A3C', fontSize: 12 },

    bottomBar: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        paddingHorizontal: 12, paddingVertical: 8,
        backgroundColor: '#0A0A0A',
        borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#1C1C1E',
    },
    statusDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#3A3A3C' },
    statusDotActive: { backgroundColor: '#30D158' },
    bottomText: { color: '#3A3A3C', fontSize: 9, fontWeight: '500' },
});

export default LogScreen;

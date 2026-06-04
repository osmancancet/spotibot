/**
 * ErrorBoundary — React class component to catch rendering crashes
 * Prevents white screen by showing a fallback UI
 */
import React, { Component, ErrorInfo, ReactNode } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Platform,
    StatusBar,
} from 'react-native';
import { errorHandler } from '../services/errorHandler';

interface Props {
    children: ReactNode;
}

interface State {
    hasError: boolean;
    error: Error | null;
    errorInfo: ErrorInfo | null;
}

class ErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error: Error): Partial<State> {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        this.setState({ errorInfo });
        console.error('[ErrorBoundary]', error, errorInfo);
    }

    handleReset = () => {
        errorHandler.clearLogs();
        this.setState({ hasError: false, error: null, errorInfo: null });
    };

    render() {
        if (this.state.hasError) {
            return (
                <View style={s.root}>
                    <StatusBar barStyle="light-content" backgroundColor="#050505" />
                    <View style={s.content}>
                        <View style={s.iconCircle}>
                            <Text style={s.iconText}>⚠️</Text>
                        </View>
                        <Text style={s.title}>Uygulama Hatası</Text>
                        <Text style={s.subtitle}>
                            Bir hata oluştu. Aşağıdaki bilgilerle sorun tespit edilebilir.
                        </Text>

                        <ScrollView style={s.detailBox} contentContainerStyle={s.detailBoxContent}>
                            <Text style={s.errorText}>
                                {this.state.error?.toString() || 'Bilinmeyen hata'}
                            </Text>
                            {this.state.errorInfo?.componentStack ? (
                                <Text style={s.stackText}>
                                    {this.state.errorInfo.componentStack.slice(0, 600)}
                                </Text>
                            ) : null}
                        </ScrollView>

                        <TouchableOpacity
                            style={s.retryBtn}
                            onPress={this.handleReset}
                            activeOpacity={0.85}
                        >
                            <Text style={s.retryText}>Tekrar Dene</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            );
        }

        return this.props.children;
    }
}

const s = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: '#050505',
    },
    content: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 32,
        paddingTop: Platform.OS === 'ios' ? 80 : (StatusBar.currentHeight || 28) + 40,
    },
    iconCircle: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: 'rgba(255,69,58,0.12)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 20,
    },
    iconText: { fontSize: 36 },
    title: {
        color: '#fff',
        fontSize: 22,
        fontWeight: '800',
        marginBottom: 8,
    },
    subtitle: {
        color: '#8E8E93',
        fontSize: 14,
        textAlign: 'center',
        lineHeight: 20,
        marginBottom: 20,
    },
    detailBox: {
        maxHeight: 200,
        width: '100%',
        backgroundColor: 'rgba(255,255,255,0.04)',
        borderRadius: 12,
        padding: 14,
        marginBottom: 24,
        borderWidth: 1,
        borderColor: 'rgba(255,69,58,0.15)',
    },
    detailBoxContent: { paddingBottom: 20 },
    errorText: {
        color: '#FF453A',
        fontSize: 13,
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
        lineHeight: 19,
    },
    stackText: {
        color: '#6B6B6B',
        fontSize: 11,
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
        marginTop: 8,
        lineHeight: 16,
    },
    retryBtn: {
        backgroundColor: '#1DB954',
        paddingHorizontal: 36,
        paddingVertical: 16,
        borderRadius: 14,
        shadowColor: '#1DB954',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 16,
        elevation: 10,
    },
    retryText: {
        color: '#fff',
        fontSize: 16,
        fontWeight: '700',
    },
});

export default ErrorBoundary;

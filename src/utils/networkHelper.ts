/**
 * Merkezi ağ yardımcısı — NetInfo önbelleği ve bağlantı bekleme
 * Sık NetInfo.fetch() çağrılarını azaltır, network sorunlarını hafifletir
 */

const CACHE_TTL_MS = 2500;
let netInfoModule: any = null;

function getNetInfo() {
    if (netInfoModule !== null) return netInfoModule;
    try {
        netInfoModule = require('@react-native-community/netinfo').default;
    } catch {
        netInfoModule = { fetch: async () => ({ isConnected: true }) };
    }
    return netInfoModule;
}

let cached: { isConnected: boolean; at: number } | null = null;

/**
 * İnternet bağlantısı var mı (kısa süreli önbellek ile)
 */
export async function isConnected(): Promise<boolean> {
    const now = Date.now();
    if (cached && now - cached.at < CACHE_TTL_MS) {
        return cached.isConnected;
    }
    try {
        const state = await getNetInfo().fetch();
        const connected = !!state?.isConnected;
        cached = { isConnected: connected, at: now };
        return connected;
    } catch {
        cached = { isConnected: false, at: now };
        return false;
    }
}

/**
 * Önbelleği geçersiz kılar (örn. uçak modu sonrası taze bilgi almak için)
 */
export function invalidateCache(): void {
    cached = null;
}

export interface WaitForConnectionOptions {
    timeoutMs?: number;
    pollIntervalMs?: number;
}

/**
 * Bağlantı gelene kadar bekler (uçak modu sonrası vb.)
 * @returns true bağlantı geldi, false timeout
 */
export async function waitForConnection(
    options: WaitForConnectionOptions = {}
): Promise<boolean> {
    const { timeoutMs = 35000, pollIntervalMs = 2500 } = options;
    invalidateCache();
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        invalidateCache(); // Her poll öncesi cache temizle — taze sonuç al
        if (await isConnected()) return true;
        await new Promise((r) => setTimeout(r, pollIntervalMs));
    }
    return false;
}

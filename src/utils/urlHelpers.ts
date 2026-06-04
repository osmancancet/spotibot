/**
 * Spotify URL yardımcıları
 */
export function normalizeSpotifyUrl(input: string): string {
    const trimmed = (input || '').trim();
    if (!trimmed) return '';
    try {
        const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
        const parsed = new URL(url);
        if (parsed.hostname.includes('spotify.com') && parsed.pathname) {
            // /intl-XX/ locale prefix'ini kaldır (ör: /intl-tr/track/... → /track/...)
            let pathname = parsed.pathname;
            pathname = pathname.replace(/\/intl-[a-z]{2}(-[a-z]{2})?\//i, '/');
            return `${parsed.origin}${pathname}`.split('?')[0];
        }
        return trimmed;
    } catch {
        return trimmed;
    }
}

export function isValidSpotifyTrackUrl(url: string): boolean {
    const normalized = normalizeSpotifyUrl(url);
    return /^https:\/\/open\.spotify\.com\/track\/[a-zA-Z0-9]+$/.test(normalized);
}

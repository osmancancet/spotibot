/**
 * Responsive Utility — Her ekran boyutunda doğru görünüm
 * Base: 375 x 812 (standart telefon)
 */
import { Dimensions, PixelRatio } from 'react-native';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const BASE_WIDTH = 375;
const BASE_HEIGHT = 812;

const wScale = SCREEN_WIDTH / BASE_WIDTH;
const hScale = SCREEN_HEIGHT / BASE_HEIGHT;

/** Genişlik bazlı ölçekleme — padding, margin, gap */
export const wp = (size: number): number =>
    Math.round(PixelRatio.roundToNearestPixel(size * wScale));

/** Yükseklik bazlı ölçekleme — vertical padding, button height */
export const hp = (size: number): number =>
    Math.round(PixelRatio.roundToNearestPixel(size * hScale));

/**
 * Font ölçekleme — moderate scale
 * factor: 0 = ölçeklemez, 1 = tam ölçekler (default 0.4)
 */
export const fp = (size: number, factor: number = 0.4): number => {
    const scaled = size + (wScale - 1) * size * factor;
    return Math.round(PixelRatio.roundToNearestPixel(scaled));
};

/** Minimum dokunma hedefi (Android Material: 48dp) */
export const MIN_TOUCH = 48;

/** Küçük cihaz: <360px genişlik (ör. iPhone SE 1.gen, eski Android) */
export const isSmallDevice = SCREEN_WIDTH < 360;

export { SCREEN_WIDTH, SCREEN_HEIGHT };

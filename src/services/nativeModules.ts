/**
 * Native Modules Bridge
 * Android sistem API'lerine erişim için native modüller
 */

import { NativeModules, Platform } from 'react-native';

interface AirplaneModeNative {
    toggleAirplaneMode(enabled: boolean): Promise<boolean>;
    isAirplaneModeOn(): Promise<boolean>;
}

interface AudioManagerNative {
    setVolume(volume: number): Promise<void>;
    getVolume(): Promise<number>;
}

interface DeviceInfoNative {
    getDeviceModel(): Promise<string>;
    getManufacturer(): Promise<string>;
    spoofDeviceInfo(model: string, manufacturer: string): Promise<void>;
    getSystemBrightness(): Promise<number>;
    setSystemBrightness(brightness: number): Promise<void>;
}

interface WebViewTouchNative {
    dispatchTouch(cssX: number, cssY: number, devicePixelRatio: number): Promise<boolean>;
}

const { AirplaneModeModule, AudioManagerModule, DeviceInfoModule, WebViewTouchModule } =
    NativeModules as {
        AirplaneModeModule?: AirplaneModeNative;
        AudioManagerModule?: AudioManagerNative;
        DeviceInfoModule?: DeviceInfoNative;
        WebViewTouchModule?: WebViewTouchNative;
    };

/**
 * Airplane Mode kontrolü
 * Hata durumunda THROW eder — çağıran taraf karar verir.
 */
export const airplaneMode = {
    async toggle(enabled: boolean): Promise<boolean> {
        if (Platform.OS !== 'android') {
            throw new Error('Airplane mode only supported on Android');
        }
        if (!AirplaneModeModule) {
            throw new Error('AirplaneModeModule not available — native modül bulunamadı');
        }
        // Hata varsa yukarı fırlat, sessizce yutma
        return await AirplaneModeModule.toggleAirplaneMode(enabled);
    },

    async isOn(): Promise<boolean> {
        if (Platform.OS !== 'android' || !AirplaneModeModule) {
            return false;
        }
        return await AirplaneModeModule.isAirplaneModeOn();
    },
};

/**
 * Audio Manager kontrolü
 */
export const audioManager = {
    async setVolume(volume: number): Promise<void> {
        if (Platform.OS !== 'android' || !AudioManagerModule) {
            console.warn('AudioManagerModule not available');
            return;
        }
        try {
            await AudioManagerModule.setVolume(volume);
        } catch (error) {
            console.error('AudioManager setVolume error:', error);
        }
    },

    async getVolume(): Promise<number> {
        if (Platform.OS !== 'android' || !AudioManagerModule) {
            return 0;
        }
        try {
            return await AudioManagerModule.getVolume();
        } catch (error) {
            console.error('AudioManager getVolume error:', error);
            return 0;
        }
    },
};

/**
 * Device Info kontrolü
 */
export const deviceInfo = {
    async getModel(): Promise<string> {
        if (Platform.OS !== 'android' || !DeviceInfoModule) {
            return Platform.OS;
        }
        try {
            return await DeviceInfoModule.getDeviceModel();
        } catch (error) {
            console.error('DeviceInfo getModel error:', error);
            return 'Unknown';
        }
    },

    async getManufacturer(): Promise<string> {
        if (Platform.OS !== 'android' || !DeviceInfoModule) {
            return 'Unknown';
        }
        try {
            return await DeviceInfoModule.getManufacturer();
        } catch (error) {
            console.error('DeviceInfo getManufacturer error:', error);
            return 'Unknown';
        }
    },

    async spoofInfo(model: string, manufacturer: string): Promise<void> {
        if (Platform.OS !== 'android' || !DeviceInfoModule) {
            console.warn('DeviceInfoModule not available');
            return;
        }
        try {
            await DeviceInfoModule.spoofDeviceInfo(model, manufacturer);
        } catch (error) {
            console.error('DeviceInfo spoofInfo error:', error);
        }
    },

    async setBrightness(brightness: number): Promise<void> {
        if (Platform.OS !== 'android' || !DeviceInfoModule) {
            console.warn('DeviceInfoModule not available');
            return;
        }
        try {
            await DeviceInfoModule.setSystemBrightness(brightness);
        } catch (error) {
            console.error('DeviceInfo setBrightness error:', error);
        }
    },

    async getBrightness(): Promise<number> {
        if (Platform.OS !== 'android' || !DeviceInfoModule) {
            return 50;
        }
        try {
            return await DeviceInfoModule.getSystemBrightness();
        } catch (error) {
            console.error('DeviceInfo getBrightness error:', error);
            return 50;
        }
    },
};

/**
 * WebView Native Touch — Trusted user gesture dispatch
 * DRM (Widevine) play butonu için gerekli — JS click isTrusted=false olduğundan çalışmaz
 */
export const webViewTouch = {
    async dispatchTouch(cssX: number, cssY: number, devicePixelRatio: number): Promise<boolean> {
        if (Platform.OS !== 'android' || !WebViewTouchModule) {
            return false;
        }
        try {
            return await WebViewTouchModule.dispatchTouch(cssX, cssY, devicePixelRatio);
        } catch (error) {
            console.error('WebViewTouch dispatchTouch error:', error);
            return false;
        }
    },

    isAvailable(): boolean {
        return Platform.OS === 'android' && !!WebViewTouchModule;
    },
};

package com.spotibot.modules

import android.content.Context
import android.provider.Settings
import android.os.Build
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise

class DeviceInfoModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private var spoofedModel: String? = null
    private var spoofedManufacturer: String? = null

    override fun getName(): String {
        return "DeviceInfoModule"
    }

    @ReactMethod
    fun getDeviceModel(promise: Promise) {
        try {
            val model = spoofedModel ?: Build.MODEL
            promise.resolve(model)
        } catch (e: Exception) {
            promise.reject("DEVICE_INFO_ERROR", "Failed to get device model", e)
        }
    }

    @ReactMethod
    fun getManufacturer(promise: Promise) {
        try {
            val manufacturer = spoofedManufacturer ?: Build.MANUFACTURER
            promise.resolve(manufacturer)
        } catch (e: Exception) {
            promise.reject("DEVICE_INFO_ERROR", "Failed to get manufacturer", e)
        }
    }

    @ReactMethod
    fun spoofDeviceInfo(model: String, manufacturer: String, promise: Promise) {
        try {
            spoofedModel = model
            spoofedManufacturer = manufacturer
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("DEVICE_INFO_ERROR", "Failed to spoof device info", e)
        }
    }

    @ReactMethod
    fun getSystemBrightness(promise: Promise) {
        try {
            val context = reactApplicationContext
            val brightness = Settings.System.getInt(
                context.contentResolver,
                Settings.System.SCREEN_BRIGHTNESS,
                125
            )
            // Brightness 0-255 arası, 0-100'e çevir
            val brightnessPercent = ((brightness / 255.0) * 100).toInt()
            promise.resolve(brightnessPercent)
        } catch (e: Exception) {
            promise.reject("DEVICE_INFO_ERROR", "Failed to get brightness", e)
        }
    }

    @ReactMethod
    fun setSystemBrightness(brightness: Int, promise: Promise) {
        try {
            val context = reactApplicationContext
            // Brightness 0-100 arası, 0-255'e çevir
            val brightnessValue = ((brightness / 100.0) * 255).toInt().coerceIn(0, 255)
            
            // Sistem parlaklığını %1'e çek
            val minBrightness = 1.coerceAtMost(255)
            Settings.System.putInt(
                context.contentResolver,
                Settings.System.SCREEN_BRIGHTNESS,
                minBrightness
            )
            
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("DEVICE_INFO_ERROR", "Failed to set brightness", e)
        }
    }
}

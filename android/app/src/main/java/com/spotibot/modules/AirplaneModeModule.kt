package com.spotibot.modules

import android.content.Context
import android.provider.Settings
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise

/**
 * AirplaneModeModule
 * 
 * NOT: Uçak modunu değiştirmek için WRITE_SECURE_SETTINGS izni gereklidir.
 * Bu izin normalde sistem uygulamalarına verilir. Test için ADB ile verilebilir:
 * adb shell pm grant com.spotibot android.permission.WRITE_SECURE_SETTINGS
 * 
 * Alternatif olarak, root erişimi veya sistem uygulaması olarak yüklenmesi gerekebilir.
 */
class AirplaneModeModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String {
        return "AirplaneModeModule"
    }

    @ReactMethod
    fun toggleAirplaneMode(enabled: Boolean, promise: Promise) {
        try {
            val context = reactApplicationContext.applicationContext
            val cr = context.contentResolver
            val isEnabled = Settings.Global.getInt(
                cr,
                Settings.Global.AIRPLANE_MODE_ON,
                0
            ) != 0

            if (isEnabled != enabled) {
                Settings.Global.putInt(
                    cr,
                    Settings.Global.AIRPLANE_MODE_ON,
                    if (enabled) 1 else 0
                )

                // Sistemin uçak modunu güncellemesi için broadcast zorunlu
                val broadcast = android.content.Intent(android.content.Intent.ACTION_AIRPLANE_MODE_CHANGED)
                broadcast.putExtra("state", enabled)
                context.sendBroadcast(broadcast)

                promise.resolve(true)
            } else {
                promise.resolve(false)
            }
        } catch (e: Exception) {
            // Try with root if normal way fails
            try {
                val value = if (enabled) 1 else 0
                val process = Runtime.getRuntime().exec(arrayOf("su", "-c", "settings put global airplane_mode_on $value; am broadcast -a android.intent.action.AIRPLANE_MODE --ez state $enabled"))
                process.waitFor()
                if (process.exitValue() == 0) {
                    promise.resolve(true)
                } else {
                    promise.reject("AIRPLANE_MODE_ERROR", "Failed to toggle airplane mode with root", e)
                }
            } catch (rootError: Exception) {
                promise.reject("AIRPLANE_MODE_ERROR", "Failed to toggle airplane mode (root failed too)", e)
            }
        }
    }

    @ReactMethod
    fun isAirplaneModeOn(promise: Promise) {
        try {
            val context = reactApplicationContext
            val isEnabled = Settings.Global.getInt(
                context.contentResolver,
                Settings.Global.AIRPLANE_MODE_ON,
                0
            ) != 0
            promise.resolve(isEnabled)
        } catch (e: Exception) {
            promise.reject("AIRPLANE_MODE_ERROR", "Failed to check airplane mode", e)
        }
    }
}

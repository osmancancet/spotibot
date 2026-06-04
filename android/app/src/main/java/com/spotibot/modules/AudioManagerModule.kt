package com.spotibot.modules

import android.content.Context
import android.media.AudioManager
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise

class AudioManagerModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private val audioManager: AudioManager by lazy {
        reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    }

    override fun getName(): String {
        return "AudioManagerModule"
    }

    @ReactMethod
    fun setVolume(volume: Int, promise: Promise) {
        try {
            // Volume 0-100 arası, AudioManager için 0-15 arasına çevir
            val maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            val targetVolume = ((volume / 100.0) * maxVolume).toInt().coerceIn(0, maxVolume)
            
            // Ses seviyesini 1 birime sabitle (duyulmayacak kadar az)
            val minVolume = 1.coerceAtMost(maxVolume)
            audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, minVolume, 0)
            
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("AUDIO_MANAGER_ERROR", "Failed to set volume", e)
        }
    }

    @ReactMethod
    fun getVolume(promise: Promise) {
        try {
            val currentVolume = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
            val maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            val volumePercent = ((currentVolume.toFloat() / maxVolume) * 100).toInt()
            promise.resolve(volumePercent)
        } catch (e: Exception) {
            promise.reject("AUDIO_MANAGER_ERROR", "Failed to get volume", e)
        }
    }
}

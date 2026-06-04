package com.spotibot.modules

import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.UiThreadUtil

/**
 * WebView Native Touch Module
 *
 * JavaScript'ten gelen CSS pixel koordinatlarına gerçek Android MotionEvent dispatch eder.
 * Chromium bu event'leri "trusted user gesture" olarak tanır — DRM (Widevine) lisans
 * alma işlemi için gerekli.
 *
 * JS dispatchEvent ile farkı: JS event'leri isTrusted=false, native event'ler trusted.
 */
class WebViewTouchModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "WebViewTouchModule"

    /**
     * WebView üzerinde gerçek native touch dispatch et.
     *
     * @param cssX  - getBoundingClientRect'ten gelen X (CSS pixel, viewport-relative)
     * @param cssY  - getBoundingClientRect'ten gelen Y (CSS pixel, viewport-relative)
     * @param devicePixelRatio - window.devicePixelRatio (CSS → fiziksel pixel çevirimi)
     * @param promise - başarılıysa true resolve eder
     */
    @ReactMethod
    fun dispatchTouch(cssX: Double, cssY: Double, devicePixelRatio: Double, promise: Promise) {
        // Activity referansını UI thread'e geçmeden önce al
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Current activity is null")
            return
        }

        UiThreadUtil.runOnUiThread {
            try {
                val rootView = activity.getWindow().decorView.rootView
                val webView = findWebView(rootView)
                if (webView == null) {
                    promise.reject("NO_WEBVIEW", "WebView not found in view hierarchy")
                    return@runOnUiThread
                }

                // CSS pixel → fiziksel pixel dönüşümü
                // getBoundingClientRect() viewport-relative CSS pixel döndürür
                // dispatchTouchEvent() View-relative fiziksel pixel bekler
                // WebView viewport = View alanı olduğu için doğrudan çarpım yeterli
                val physX = (cssX * devicePixelRatio).toFloat()
                val physY = (cssY * devicePixelRatio).toFloat()

                val downTime = SystemClock.uptimeMillis()

                // ACTION_DOWN dispatch
                val downEvent = MotionEvent.obtain(
                    downTime,   // downTime
                    downTime,   // eventTime
                    MotionEvent.ACTION_DOWN,
                    physX,
                    physY,
                    0           // metaState
                )
                webView.dispatchTouchEvent(downEvent)
                downEvent.recycle()

                // ACTION_UP — 50-120ms sonra (gerçek parmak tap süresi)
                val tapDuration = 50L + (Math.random() * 70).toLong()

                webView.postDelayed({
                    try {
                        val upEvent = MotionEvent.obtain(
                            downTime,                       // downTime (aynı gesture)
                            SystemClock.uptimeMillis(),      // eventTime
                            MotionEvent.ACTION_UP,
                            physX,
                            physY,
                            0
                        )
                        webView.dispatchTouchEvent(upEvent)
                        upEvent.recycle()
                        promise.resolve(true)
                    } catch (e: Exception) {
                        promise.reject("TOUCH_UP_ERROR", "ACTION_UP failed: ${e.message}", e)
                    }
                }, tapDuration)

            } catch (e: Exception) {
                promise.reject("TOUCH_ERROR", "Touch dispatch failed: ${e.message}", e)
            }
        }
    }

    /**
     * View hierarchy'de ilk WebView'u recursive olarak bul.
     * react-native-webview: RNCWebView extends android.webkit.WebView
     */
    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val found = findWebView(view.getChildAt(i))
                if (found != null) return found
            }
        }
        return null
    }
}

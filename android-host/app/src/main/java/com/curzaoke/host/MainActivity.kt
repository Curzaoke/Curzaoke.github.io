package com.curzaoke.host

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.lang.ref.WeakReference

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    companion object {
        const val HOST_URL = "https://curzaoke.github.io/?host=1"
        const val PREFS_NAME = "curzaoke_host_prefs"
        const val KEY_API_BASE = "api_base"
        const val KEY_GIG_ID = "gig_id"
        const val KEY_PASSKEY = "passkey"
        const val KEY_BUBBLE_ENABLED = "bubble_enabled"
        const val REQ_NOTIF_PERM = 5501

        @Volatile
        var isInForeground: Boolean = false

        @Volatile
        private var currentRef: WeakReference<MainActivity>? = null

        fun minimizeFromBubble() {
            val act = currentRef?.get() ?: return
            act.runOnUiThread {
                act.moveTaskToBack(true)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        currentRef = WeakReference(this)

        requestNotificationPermissionIfNeeded()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#03060F"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mediaPlaybackRequiresUserGesture = false
            settings.userAgentString = "${settings.userAgentString} CurzaokeHostAndroid/1.6.1"
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val url = request?.url?.toString() ?: return false
                    if (url.startsWith("https://curzaoke.github.io") ||
                        url.startsWith("https://curzaoke.oxtailnightmare.workers.dev")
                    ) {
                        return false
                    }
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    return true
                }
            }
            addJavascriptInterface(AndroidHostBridge(), "CurzaokeAndroidHost")
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        setContentView(webView)
        webView.loadUrl(HOST_URL)

        // Auto-start floating bubble + background notifications if user already enabled it & granted permission!
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        if (prefs.getBoolean(KEY_BUBBLE_ENABLED, true) && Settings.canDrawOverlays(this)) {
            startBubbleService()
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQ_NOTIF_PERM
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        currentRef = WeakReference(this)
        isInForeground = true

        // Keep the Messenger-style Curzaoke Pick bubble visible & synced even while open (so tapping it closes/minimizes!)
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        if (prefs.getBoolean(KEY_BUBBLE_ENABLED, false) && Settings.canDrawOverlays(this)) {
            startBubbleService()
        }
    }

    override fun onPause() {
        super.onPause()
        isInForeground = false
    }

    private fun startBubbleService(actionName: String = FloatingHostService.ACTION_SHOW) {
        val intent = Intent(this, FloatingHostService::class.java).apply {
            action = actionName
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
        } else {
            startService(intent)
        }
    }

    private fun toggleOrRequestBubble() {
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        if (!Settings.canDrawOverlays(this)) {
            prefs.edit().putBoolean(KEY_BUBBLE_ENABLED, true).apply()
            Toast.makeText(
                this,
                "Allow 'Display over other apps' for Curzaoke Host to turn on the floating bubble!",
                Toast.LENGTH_LONG
            ).show()
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            startActivity(intent)
            return
        }

        val nowEnabled = !FloatingHostService.isRunning
        prefs.edit().putBoolean(KEY_BUBBLE_ENABLED, nowEnabled).apply()
        if (nowEnabled) {
            startBubbleService()
            Toast.makeText(
                this,
                "Curzaoke Bubble ON! Tap the floating pick anytime to open or close Host.",
                Toast.LENGTH_SHORT
            ).show()
        } else {
            stopService(Intent(this, FloatingHostService::class.java))
            Toast.makeText(this, "Curzaoke Bubble turned OFF.", Toast.LENGTH_SHORT).show()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            moveTaskToBack(true)
        }
    }

    inner class AndroidHostBridge {
        @JavascriptInterface
        fun saveConfig(apiBase: String, gigId: String, passkey: String) {
            val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            prefs.edit()
                .putString(KEY_API_BASE, apiBase.ifBlank { "https://curzaoke.oxtailnightmare.workers.dev" })
                .putString(KEY_GIG_ID, gigId.ifBlank { "main" })
                .putString(KEY_PASSKEY, passkey)
                .apply()

            if (FloatingHostService.isRunning) {
                startBubbleService(FloatingHostService.ACTION_RELOAD_CONFIG)
            }
        }

        @JavascriptInterface
        fun clearConfig() {
            val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            prefs.edit().remove(KEY_PASSKEY).apply()
            if (FloatingHostService.isRunning) {
                startBubbleService(FloatingHostService.ACTION_RELOAD_CONFIG)
            }
        }

        @JavascriptInterface
        fun updateBadge(count: Int) {
            if (FloatingHostService.isRunning) {
                val intent = Intent(this@MainActivity, FloatingHostService::class.java).apply {
                    action = FloatingHostService.ACTION_UPDATE_BADGE
                    putExtra(FloatingHostService.EXTRA_BADGE_COUNT, count)
                }
                startService(intent)
            }
        }

        @JavascriptInterface
        fun openBubbleSettings() {
            runOnUiThread {
                toggleOrRequestBubble()
            }
        }
    }
}

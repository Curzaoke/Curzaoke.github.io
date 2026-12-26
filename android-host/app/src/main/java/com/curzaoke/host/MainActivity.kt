package com.curzaoke.host

import android.annotation.SuppressLint
import android.content.Intent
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

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var bubbleEnabled = false

    companion object {
        const val HOST_URL = "https://curzaoke.github.io/?host=1"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#03060F"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mediaPlaybackRequiresUserGesture = false
            settings.userAgentString = "${settings.userAgentString} CurzaokeHostAndroid/1.6"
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
    }

    override fun onResume() {
        super.onResume()
        // Hide floating bubble while user is already inside the full Host Remote screen
        if (FloatingHostService.isRunning) {
            val intent = Intent(this, FloatingHostService::class.java).apply {
                action = FloatingHostService.ACTION_HIDE_TEMP
            }
            startService(intent)
        }
    }

    override fun onPause() {
        super.onPause()
        // Automatically pop the floating Curzaoke Pick bubble when minimizing if permission granted!
        if (Settings.canDrawOverlays(this) && bubbleEnabled) {
            startBubbleService()
        }
    }

    private fun startBubbleService() {
        val intent = Intent(this, FloatingHostService::class.java).apply {
            action = FloatingHostService.ACTION_SHOW
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
        } else {
            startService(intent)
        }
    }

    private fun toggleOrRequestBubble() {
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(
                this,
                "Allow 'Display over other apps' for Curzaoke Host to enable the floating bubble!",
                Toast.LENGTH_LONG
            ).show()
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            startActivity(intent)
            bubbleEnabled = true
            return
        }

        bubbleEnabled = !bubbleEnabled
        if (bubbleEnabled) {
            startBubbleService()
            Toast.makeText(
                this,
                "Floating Curzaoke Pick ON! Minimize the app to see it float over any screen.",
                Toast.LENGTH_SHORT
            ).show()
        } else {
            stopService(Intent(this, FloatingHostService::class.java))
            Toast.makeText(this, "Floating Curzaoke Pick turned OFF.", Toast.LENGTH_SHORT).show()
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

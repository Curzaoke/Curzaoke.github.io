package com.curzaoke.host

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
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
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val ioExec = Executors.newSingleThreadExecutor()

    companion object {
        const val HOST_URL = "https://curzaoke.github.io/?host=1"
        const val CURRENT_VERSION = "1.7.0"
        const val RELEASES_API = "https://api.github.com/repos/Curzaoke/Curzaoke.github.io/releases/latest"
        const val PREFS_NAME = "curzaoke_host_prefs"
        const val KEY_API_BASE = "api_base"
        const val KEY_GIG_ID = "gig_id"
        const val KEY_PASSKEY = "passkey"
        const val KEY_BUBBLE_ENABLED = "bubble_enabled"
        const val REQ_NOTIF_PERM = 5501
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestNotificationPermissionIfNeeded()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#03060F"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mediaPlaybackRequiresUserGesture = false
            settings.userAgentString = "${settings.userAgentString} CurzaokeHostAndroid/$CURRENT_VERSION"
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

        // Check GitHub Releases quietly for newer Android Host APK updates (installs cleanly over top!)
        checkForSelfUpdate()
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
        // When user is actively inside the full app, hide the floating overlay temporarily
        if (FloatingHostService.isRunning) {
            startBubbleService(FloatingHostService.ACTION_HIDE_TEMP)
        }
    }

    override fun onPause() {
        super.onPause()
        // When user switches to WhatsApp / Spotify / Home, show the floating Curzaoke Pick bubble automatically!
        // (If the user is actually closing/finishing the app, onDestroy stops the service cleanly!)
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        if (!isFinishing && prefs.getBoolean(KEY_BUBBLE_ENABLED, true) && Settings.canDrawOverlays(this)) {
            startBubbleService(FloatingHostService.ACTION_SHOW)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        // Closing the app cleanly closes the floating pick overlay too!
        if (isFinishing) {
            stopService(Intent(this, FloatingHostService::class.java))
        }
        ioExec.shutdownNow()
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
                "Allow 'Display over other apps' for Curzaoke Host to enable the Messenger-style bubble!",
                Toast.LENGTH_LONG
            ).show()
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            startActivity(intent)
            return
        }

        val next = !prefs.getBoolean(KEY_BUBBLE_ENABLED, true)
        prefs.edit().putBoolean(KEY_BUBBLE_ENABLED, next).apply()
        if (next) {
            Toast.makeText(
                this,
                "Floating Curzaoke Pick ON! Minimize to float it over any app (tap to unfurl, drag to X to dismiss).",
                Toast.LENGTH_LONG
            ).show()
            moveTaskToBack(true)
            startBubbleService(FloatingHostService.ACTION_SHOW)
        } else {
            stopService(Intent(this, FloatingHostService::class.java))
            Toast.makeText(this, "Floating Curzaoke Pick turned OFF.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun compareSemver(a: String, b: String): Int {
        val pa = a.removePrefix("android-host-v").removePrefix("v").split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.removePrefix("android-host-v").removePrefix("v").split(".").map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }

    private fun checkForSelfUpdate() {
        ioExec.execute {
            try {
                val conn = (URL(RELEASES_API).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 6000
                    readTimeout = 6000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "CurzaokeHostAndroid/$CURRENT_VERSION")
                }
                if (conn.responseCode != 200) {
                    conn.disconnect()
                    return@execute
                }
                val body = BufferedReader(InputStreamReader(conn.inputStream)).use { it.readText() }
                conn.disconnect()

                val json = JSONObject(body)
                val tag = json.optString("tag_name", "")
                if (!tag.startsWith("android-host-v")) return@execute
                if (compareSemver(tag, CURRENT_VERSION) <= 0) return@execute

                val assets = json.optJSONArray("assets") ?: return@execute
                var apkUrl = ""
                for (i in 0 until assets.length()) {
                    val a = assets.optJSONObject(i) ?: continue
                    val name = a.optString("name", "")
                    if (name.endsWith(".apk", ignoreCase = true)) {
                        apkUrl = a.optString("browser_download_url", "")
                        break
                    }
                }
                if (apkUrl.isEmpty()) return@execute

                val cleanVer = tag.removePrefix("android-host-v")
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    AlertDialog.Builder(this)
                        .setTitle("Curzaoke Host Update Ready (v$cleanVer)")
                        .setMessage("A newer version of Curzaoke Host is ready. Install right over the top — your passkey stays saved!")
                        .setPositiveButton("Download & Update") { _, _ ->
                            downloadAndInstallApk(apkUrl, cleanVer)
                        }
                        .setNegativeButton("Later", null)
                        .show()
                }
            } catch (_: Exception) {
                // ignore offline checks
            }
        }
    }

    private fun downloadAndInstallApk(apkUrl: String, version: String) {
        Toast.makeText(this, "Downloading Curzaoke Host v$version…", Toast.LENGTH_SHORT).show()
        ioExec.execute {
            try {
                val dir = File(cacheDir, "updates").apply { mkdirs() }
                val outFile = File(dir, "Curzaoke-Host-$version.apk")
                val conn = (URL(apkUrl).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = 15000
                    readTimeout = 30000
                }
                conn.inputStream.use { input ->
                    FileOutputStream(outFile).use { output ->
                        input.copyTo(output)
                    }
                }
                conn.disconnect()

                val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", outFile)
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
                }
                runOnUiThread { startActivity(installIntent) }
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this, "Update download failed: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            // Back cleanly minimizes into the floating Curzaoke Pick bubble if enabled!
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

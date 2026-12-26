package com.curzaoke.host

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.hypot

class FloatingHostService : Service() {

    companion object {
        const val CHANNEL_BUBBLE = "curzaoke_host_bubble"
        const val CHANNEL_ALERTS = "curzaoke_new_requests"
        const val NOTIF_ID_SERVICE = 4401
        const val NOTIF_ID_REQUEST = 4402

        const val ACTION_SHOW = "com.curzaoke.host.SHOW"
        const val ACTION_HIDE_TEMP = "com.curzaoke.host.HIDE_TEMP"
        const val ACTION_UPDATE_BADGE = "com.curzaoke.host.UPDATE_BADGE"
        const val ACTION_RELOAD_CONFIG = "com.curzaoke.host.RELOAD_CONFIG"
        const val ACTION_STOP = "com.curzaoke.host.STOP"
        const val EXTRA_BADGE_COUNT = "badge_count"

        @Volatile
        var isRunning: Boolean = false
    }

    private var windowManager: WindowManager? = null

    // 1. Floating pure-pick bubble + preview pill
    private var rootContainer: LinearLayout? = null
    private var bubbleFrame: FrameLayout? = null
    private var badgeView: TextView? = null
    private var previewPill: TextView? = null
    private var bubbleParams: WindowManager.LayoutParams? = null

    // 2. Messenger-style bottom-center Drag-to-X dismiss target!
    private var dismissZoneView: FrameLayout? = null
    private var dismissCircle: TextView? = null
    private var isOverDismiss = false

    // 3. Messenger-style Unfurl Overlay Card (renders Host Remote right OVER WhatsApp / Spotify!)
    private var overlayRoot: FrameLayout? = null
    private var overlayCard: LinearLayout? = null
    private var overlayWebView: WebView? = null
    private var isOverlayExpanded = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private var poller: ScheduledExecutorService? = null
    private var hidePreviewRunnable: Runnable? = null

    private var lastBadgeCount: Int = 0
    private var seededInitialPoll: Boolean = false
    private val knownPendingIds = HashSet<String>()
    private val knownReplySigs = HashSet<String>()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        createNotificationChannels()
        startForeground(NOTIF_ID_SERVICE, buildForegroundNotification())
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        createDismissZone()
        createBubbleView()
        startBackgroundPoller()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        // Closing the app from Android Recents also closes the floating pick overlay cleanly!
        stopSelf()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_HIDE_TEMP -> {
                mainHandler.post {
                    collapseMessengerOverlay(immediate = true)
                    rootContainer?.visibility = View.GONE
                }
            }
            ACTION_UPDATE_BADGE -> {
                lastBadgeCount = intent.getIntExtra(EXTRA_BADGE_COUNT, 0)
                mainHandler.post { updateBadgeUi(lastBadgeCount) }
            }
            ACTION_RELOAD_CONFIG -> {
                seededInitialPoll = false
                knownPendingIds.clear()
                knownReplySigs.clear()
            }
            ACTION_SHOW, null -> {
                mainHandler.post {
                    rootContainer?.visibility = View.VISIBLE
                    updateBadgeUi(lastBadgeCount)
                }
            }
        }
        return START_STICKY
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun overlayWindowType(): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
    }

    private fun createDismissZone() {
        val wrapper = FrameLayout(this).apply {
            visibility = View.GONE
            alpha = 0f
        }
        val circleBg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#CC0B142C"))
            setStroke(dp(2), Color.parseColor("#94A3B8"))
        }
        val xCircle = TextView(this).apply {
            text = "✕"
            textSize = 24f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = circleBg
            elevation = dp(10).toFloat()
            layoutParams = FrameLayout.LayoutParams(dp(64), dp(64)).apply {
                gravity = Gravity.CENTER
            }
        }
        wrapper.addView(xCircle)

        val params = WindowManager.LayoutParams(
            dp(96),
            dp(96),
            overlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            y = dp(42)
        }
        dismissZoneView = wrapper
        dismissCircle = xCircle
        windowManager?.addView(wrapper, params)
    }

    private fun showDismissZone(show: Boolean) {
        val zone = dismissZoneView ?: return
        if (show) {
            zone.visibility = View.VISIBLE
            zone.translationY = dp(40).toFloat()
            zone.alpha = 0f
            zone.animate()
                .translationY(0f)
                .alpha(1f)
                .setDuration(170)
                .setInterpolator(DecelerateInterpolator())
                .start()
        } else {
            zone.animate()
                .translationY(dp(40).toFloat())
                .alpha(0f)
                .setDuration(140)
                .withEndAction { zone.visibility = View.GONE }
                .start()
        }
    }

    private fun highlightDismissZone(active: Boolean) {
        if (isOverDismiss == active) return
        isOverDismiss = active
        val circle = dismissCircle ?: return
        val bg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            if (active) {
                setColor(Color.parseColor("#E6DC2626"))
                setStroke(dp(2), Color.parseColor("#FECACA"))
            } else {
                setColor(Color.parseColor("#CC0B142C"))
                setStroke(dp(2), Color.parseColor("#94A3B8"))
            }
        }
        circle.background = bg
        circle.animate()
            .scaleX(if (active) 1.22f else 1f)
            .scaleY(if (active) 1.22f else 1f)
            .setDuration(120)
            .start()
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun createBubbleView() {
        if (rootContainer != null) return

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        // Messenger-style floating preview pill on new requests
        val pillBg = GradientDrawable().apply {
            cornerRadius = dp(18).toFloat()
            setColor(Color.parseColor("#F00B1638"))
            setStroke(dp(2), Color.parseColor("#F5DC86"))
        }
        val preview = TextView(this).apply {
            background = pillBg
            setTextColor(Color.WHITE)
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
            maxWidth = dp(210)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            visibility = View.GONE
            elevation = dp(8).toFloat()
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                setMargins(0, 0, dp(8), 0)
            }
            setOnClickListener {
                visibility = View.GONE
                expandMessengerOverlay()
            }
        }
        previewPill = preview
        container.addView(preview)

        // PURE Transparent Curzaoke Guitar Pick Icon (EXACT same pick shape as desktop EXE — zero dark circle!)
        val pickSize = dp(64)
        val bubble = FrameLayout(this)

        val pickImg = ImageView(this).apply {
            setImageResource(R.drawable.curzaoke_pick)
            scaleType = ImageView.ScaleType.FIT_CENTER
            elevation = dp(10).toFloat()
            layoutParams = FrameLayout.LayoutParams(pickSize, pickSize).apply {
                gravity = Gravity.BOTTOM or Gravity.START
                setMargins(dp(4), dp(8), dp(8), dp(4))
            }
        }
        bubble.addView(pickImg)

        val badgeBg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#EF4444"))
            setStroke(dp(2), Color.parseColor("#050814"))
        }
        val badge = TextView(this).apply {
            background = badgeBg
            setTextColor(Color.WHITE)
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            visibility = View.GONE
            elevation = dp(14).toFloat()
            layoutParams = FrameLayout.LayoutParams(dp(24), dp(24)).apply {
                gravity = Gravity.TOP or Gravity.END
            }
        }
        bubble.addView(badge)
        badgeView = badge
        bubbleFrame = bubble
        container.addView(bubble)

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.END
            x = dp(6)
            y = dp(140)
        }

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var moved = false

        bubble.setOnTouchListener { _, event ->
            val dm = resources.displayMetrics
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    moved = false
                    isOverDismiss = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (initialTouchX - event.rawX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (!moved && (abs(dx) > dp(8) || abs(dy) > dp(8))) {
                        moved = true
                        if (!isOverlayExpanded) {
                            showDismissZone(true)
                        }
                    }
                    if (moved) {
                        params.x = (initialX + dx).coerceAtLeast(0)
                        params.y = (initialY + dy).coerceAtLeast(dp(24))
                        windowManager?.updateViewLayout(container, params)

                        if (!isOverlayExpanded) {
                            // Check proximity to bottom-center X dismiss zone
                            val targetX = dm.widthPixels / 2f
                            val targetY = dm.heightPixels - dp(90).toFloat()
                            val dist = hypot(event.rawX - targetX, event.rawY - targetY)
                            highlightDismissZone(dist < dp(78))
                        }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (moved) {
                        val shouldDismiss = isOverDismiss && !isOverlayExpanded
                        showDismissZone(false)
                        highlightDismissZone(false)
                        if (shouldDismiss) {
                            stopSelf()
                            return@setOnTouchListener true
                        }
                        // Snap smoothly to nearest edge
                        val screenW = dm.widthPixels
                        val bubbleCenterFromRight = params.x + pickSize / 2
                        params.x = if (bubbleCenterFromRight > screenW / 2) {
                            (screenW - pickSize - dp(16)).coerceAtLeast(0)
                        } else {
                            dp(6)
                        }
                        windowManager?.updateViewLayout(container, params)
                    } else {
                        // Messenger-style SMOOTH UNFURL / COLLAPSE right OVER the user's current screen!
                        previewPill?.visibility = View.GONE
                        if (isOverlayExpanded) {
                            collapseMessengerOverlay()
                        } else {
                            expandMessengerOverlay()
                        }
                    }
                    true
                }
                else -> false
            }
        }

        rootContainer = container
        bubbleParams = params
        windowManager?.addView(container, params)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun ensureMessengerOverlay() {
        if (overlayRoot != null) return

        val dm = resources.displayMetrics
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#88020512"))
            alpha = 0f
            setOnClickListener { collapseMessengerOverlay() }
        }

        val cardBg = GradientDrawable().apply {
            cornerRadius = dp(24).toFloat()
            setColor(Color.parseColor("#040818"))
            setStroke(dp(2), Color.parseColor("#ECC968"))
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardBg
            clipToOutline = true
            elevation = dp(18).toFloat()
            layoutParams = FrameLayout.LayoutParams(
                (dm.widthPixels * 0.94f).toInt(),
                (dm.heightPixels * 0.80f).toInt()
            ).apply {
                gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                bottomMargin = dp(18)
            }
        }

        // Sleek Top Mini-Bar on the Unfurled Drawer (Pick Logo + "Curzaoke Host" + Minimize/Close)
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#0B1638"))
            setPadding(dp(14), dp(8), dp(12), dp(8))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(46)
            )
        }
        val hPick = ImageView(this).apply {
            setImageResource(R.drawable.curzaoke_pick)
            layoutParams = LinearLayout.LayoutParams(dp(26), dp(26)).apply {
                marginEnd = dp(8)
            }
        }
        val hTitle = TextView(this).apply {
            text = "Curzaoke Host"
            setTextColor(Color.parseColor("#F8E49C"))
            textSize = 15f
            typeface = Typeface.DEFAULT_BOLD
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val hClose = TextView(this).apply {
            text = "✕"
            setTextColor(Color.parseColor("#CBD5E1"))
            textSize = 17f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(4), dp(12), dp(4))
            setOnClickListener { collapseMessengerOverlay() }
        }
        header.addView(hPick)
        header.addView(hTitle)
        header.addView(hClose)
        card.addView(header)

        val wv = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#03060F"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.userAgentString = "${settings.userAgentString} CurzaokeHostAndroid/${MainActivity.CURRENT_VERSION}"
            webChromeClient = WebChromeClient()
            webViewClient = WebViewClient()
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true)
        wv.loadUrl(MainActivity.HOST_URL)
        card.addView(wv)

        root.addView(card)

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            overlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_DIM_BEHIND,
            PixelFormat.TRANSLUCENT
        ).apply {
            dimAmount = 0.35f
            softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
        }

        overlayRoot = root
        overlayCard = card
        overlayWebView = wv
        windowManager?.addView(root, params)

        // Ensure floating pick bubble stays ON TOP of the unfurled drawer so tapping it closes smoothly!
        rootContainer?.let { rc ->
            bubbleParams?.let { bp ->
                try {
                    windowManager?.removeView(rc)
                    bp.y = dp(32)
                    bp.x = dp(10)
                    windowManager?.addView(rc, bp)
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun expandMessengerOverlay() {
        if (isOverlayExpanded) return
        ensureMessengerOverlay()
        isOverlayExpanded = true

        val root = overlayRoot ?: return
        val card = overlayCard ?: return
        root.visibility = View.VISIBLE
        root.alpha = 0f
        card.scaleX = 0.86f
        card.scaleY = 0.86f
        card.translationY = -dp(24).toFloat()
        card.alpha = 0f

        root.animate().alpha(1f).setDuration(190).start()
        card.animate()
            .scaleX(1f)
            .scaleY(1f)
            .translationY(0f)
            .alpha(1f)
            .setDuration(240)
            .setInterpolator(OvershootInterpolator(0.75f))
            .start()
    }

    private fun collapseMessengerOverlay(immediate: Boolean = false) {
        if (!isOverlayExpanded) return
        isOverlayExpanded = false
        val root = overlayRoot ?: return
        val card = overlayCard ?: return

        if (immediate) {
            root.visibility = View.GONE
            return
        }

        root.animate().alpha(0f).setDuration(160).start()
        card.animate()
            .scaleX(0.86f)
            .scaleY(0.86f)
            .translationY(-dp(20).toFloat())
            .alpha(0f)
            .setDuration(170)
            .setInterpolator(DecelerateInterpolator())
            .withEndAction { root.visibility = View.GONE }
            .start()
    }

    private fun updateBadgeUi(count: Int) {
        val view = badgeView ?: return
        if (count > 0) {
            view.text = if (count > 99) "99+" else count.toString()
            view.visibility = View.VISIBLE
        } else {
            view.visibility = View.GONE
        }
    }

    private fun showBubbleToastPreview(message: String) {
        mainHandler.post {
            if (isOverlayExpanded) return@post
            val pill = previewPill ?: return@post
            pill.text = message
            pill.visibility = View.VISIBLE

            bubbleFrame?.let { bf ->
                bf.animate().scaleX(1.18f).scaleY(1.18f).setDuration(140).withEndAction {
                    bf.animate().scaleX(1f).scaleY(1f).setDuration(160).start()
                }.start()
            }

            hidePreviewRunnable?.let { mainHandler.removeCallbacks(it) }
            val r = Runnable { pill.visibility = View.GONE }
            hidePreviewRunnable = r
            mainHandler.postDelayed(r, 6500)
        }
    }

    private fun startBackgroundPoller() {
        poller?.shutdownNow()
        poller = Executors.newSingleThreadScheduledExecutor()
        poller?.scheduleWithFixedDelay({
            pollBoothSafely()
        }, 1, 4, TimeUnit.SECONDS)
    }

    private fun pollBoothSafely() {
        try {
            val prefs = getSharedPreferences(MainActivity.PREFS_NAME, MODE_PRIVATE)
            val passkey = prefs.getString(MainActivity.KEY_PASSKEY, "")?.trim() ?: ""
            if (passkey.isEmpty()) return

            val apiBase = (prefs.getString(MainActivity.KEY_API_BASE, "")
                ?.ifBlank { "https://curzaoke.oxtailnightmare.workers.dev" }
                ?: "https://curzaoke.oxtailnightmare.workers.dev").trimEnd('/')
            val gigId = prefs.getString(MainActivity.KEY_GIG_ID, "main")?.ifBlank { "main" } ?: "main"

            val url = URL("$apiBase/api/dj/poll?peek=1&gig=${URLEncoder.encode(gigId, "UTF-8")}")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 6000
                readTimeout = 6000
                setRequestProperty("Authorization", "Bearer $passkey")
            }

            if (conn.responseCode != 200) {
                conn.disconnect()
                return
            }

            val body = BufferedReader(InputStreamReader(conn.inputStream)).use { it.readText() }
            conn.disconnect()

            val json = JSONObject(body)
            val reqs = json.optJSONArray("requests") ?: return

            var pendingCount = 0
            val currentPendingIds = HashSet<String>()
            val newReqs = ArrayList<Pair<String, String>>()
            val currentReplySigs = HashSet<String>()
            val newReplies = ArrayList<String>()

            for (i in 0 until reqs.length()) {
                val obj = reqs.optJSONObject(i) ?: continue
                val id = obj.optString("id", "")
                val status = obj.optString("status", "")
                val singer = obj.optString("singerName", "Guest")
                val title = obj.optString("songTitle", "Karaoke Track")
                val djNote = obj.optString("djNote", "")

                if (status == "pending") {
                    pendingCount++
                    if (id.isNotEmpty()) {
                        currentPendingIds.add(id)
                        if (seededInitialPoll && !knownPendingIds.contains(id)) {
                            newReqs.add(Pair(singer, title))
                        }
                    }
                }

                if (djNote.startsWith("ON_MY_WAY::") || djNote.startsWith("NEED_MIN::")) {
                    val sig = "$id:$djNote"
                    currentReplySigs.add(sig)
                    if (seededInitialPoll && !knownReplySigs.contains(sig)) {
                        val msg = if (djNote.startsWith("NEED_MIN::")) {
                            "$singer tapped: Need 1 Min!"
                        } else {
                            "$singer is on their way to the stage!"
                        }
                        newReplies.add(msg)
                    }
                }
            }

            knownPendingIds.clear()
            knownPendingIds.addAll(currentPendingIds)
            knownReplySigs.clear()
            knownReplySigs.addAll(currentReplySigs)
            seededInitialPoll = true

            lastBadgeCount = pendingCount
            mainHandler.post { updateBadgeUi(pendingCount) }

            if (newReqs.isNotEmpty()) {
                val newest = newReqs.last()
                val titleText = if (newReqs.size == 1) {
                    "New Karaoke Request!"
                } else {
                    "${newReqs.size} New Karaoke Requests!"
                }
                val bodyText = "${newest.first} — ${newest.second}"
                showRequestAlertNotification(titleText, bodyText)
                showBubbleToastPreview("New: $bodyText")
            }

            if (newReplies.isNotEmpty()) {
                val replyMsg = newReplies.last()
                showRequestAlertNotification("Curzaoke Stage Update", replyMsg)
                showBubbleToastPreview(replyMsg)
            }
        } catch (_: Exception) {
        }
    }

    private fun showRequestAlertNotification(title: String, message: String) {
        val openIntent = PendingIntent.getActivity(
            this,
            10,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val notif = NotificationCompat.Builder(this, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.curzaoke_pick)
            .setContentTitle(title)
            .setContentText(message)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(openIntent)
            .build()

        val nm = getSystemService(NotificationManager::class.java)
        nm.notify(NOTIF_ID_REQUEST, notif)
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)

            val serviceChannel = NotificationChannel(
                CHANNEL_BUBBLE,
                "Curzaoke Floating Host Bubble",
                NotificationManager.IMPORTANCE_LOW
            )
            nm.createNotificationChannel(serviceChannel)

            val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val alertChannel = NotificationChannel(
                CHANNEL_ALERTS,
                "New Karaoke Requests",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                enableVibration(true)
                enableLights(true)
                lightColor = Color.parseColor("#F5DC86")
                setSound(
                    soundUri,
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .build()
                )
            }
            nm.createNotificationChannel(alertChannel)
        }
    }

    private fun buildForegroundNotification(): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, FloatingHostService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_BUBBLE)
            .setSmallIcon(R.drawable.curzaoke_pick)
            .setContentTitle("Curzaoke Host Bubble Active")
            .setContentText("Tap the floating Curzaoke Pick to unfurl over any app, or drag to X.")
            .setContentIntent(openIntent)
            .addAction(0, "Close Bubble", stopIntent)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        poller?.shutdownNow()
        poller = null
        hidePreviewRunnable?.let { mainHandler.removeCallbacks(it) }
        overlayWebView?.destroy()
        overlayWebView = null
        for (v in listOf(overlayRoot, dismissZoneView, rootContainer)) {
            if (v != null) {
                try {
                    windowManager?.removeView(v)
                } catch (_: Exception) {
                }
            }
        }
        overlayRoot = null
        dismissZoneView = null
        rootContainer = null
    }
}

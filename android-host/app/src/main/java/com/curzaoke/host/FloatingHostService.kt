package com.curzaoke.host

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

class FloatingHostService : Service() {

    companion object {
        const val CHANNEL_BUBBLE = "curzaoke_host_bubble"
        const val CHANNEL_ALERTS = "curzaoke_new_requests"
        const val NOTIF_ID_SERVICE = 4401
        const val NOTIF_ID_REQUEST = 4402

        const val ACTION_SHOW = "com.curzaoke.host.SHOW"
        const val ACTION_UPDATE_BADGE = "com.curzaoke.host.UPDATE_BADGE"
        const val ACTION_RELOAD_CONFIG = "com.curzaoke.host.RELOAD_CONFIG"
        const val ACTION_STOP = "com.curzaoke.host.STOP"
        const val EXTRA_BADGE_COUNT = "badge_count"

        @Volatile
        var isRunning: Boolean = false
    }

    private var windowManager: WindowManager? = null
    private var rootContainer: LinearLayout? = null
    private var bubbleFrame: FrameLayout? = null
    private var badgeView: TextView? = null
    private var previewPill: TextView? = null
    private var layoutParams: WindowManager.LayoutParams? = null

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
        createBubbleView()
        startBackgroundPoller()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                getSharedPreferences(MainActivity.PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putBoolean(MainActivity.KEY_BUBBLE_ENABLED, false)
                    .apply()
                stopSelf()
                return START_NOT_STICKY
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

    private fun createBubbleView() {
        if (rootContainer != null) return

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        // Messenger-style floating preview pill that pops out beside the Curzaoke Pick on new requests!
        val pillBg = GradientDrawable().apply {
            cornerRadius = dp(18).toFloat()
            setColor(Color.parseColor("#EE0B1638"))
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
                openHostActivity()
            }
        }
        previewPill = preview
        container.addView(preview)

        // Floating 3D Curzaoke Pick Crest + Live Badge
        val sizePx = dp(64)
        val bubble = FrameLayout(this)

        val circleBg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#0B1638"))
            setStroke(dp(2), Color.parseColor("#F5DC86"))
        }
        val pickWrap = FrameLayout(this).apply {
            background = circleBg
            elevation = dp(10).toFloat()
            layoutParams = FrameLayout.LayoutParams(sizePx, sizePx).apply {
                gravity = Gravity.BOTTOM or Gravity.START
                setMargins(dp(4), dp(8), dp(8), dp(4))
            }
        }
        val pickImg = ImageView(this).apply {
            setImageResource(R.drawable.curzaoke_pick)
            scaleType = ImageView.ScaleType.FIT_CENTER
            val pad = dp(9)
            setPadding(pad, pad, pad, pad)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        pickWrap.addView(pickImg)
        bubble.addView(pickWrap)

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
            elevation = dp(12).toFloat()
            layoutParams = FrameLayout.LayoutParams(dp(24), dp(24)).apply {
                gravity = Gravity.TOP or Gravity.END
            }
        }
        bubble.addView(badge)
        badgeView = badge
        bubbleFrame = bubble
        container.addView(bubble)

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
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
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    // Since gravity is TOP|END, dragging left increases x from the right edge!
                    val dx = (initialTouchX - event.rawX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (abs(dx) > dp(6) || abs(dy) > dp(6)) {
                        moved = true
                    }
                    params.x = (initialX + dx).coerceAtLeast(0)
                    params.y = (initialY + dy).coerceAtLeast(dp(24))
                    windowManager?.updateViewLayout(container, params)
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        // Messenger-style TOGGLE: tap opens Host Remote when minimized, closes/minimizes it when open!
                        previewPill?.visibility = View.GONE
                        if (MainActivity.isInForeground) {
                            MainActivity.minimizeFromBubble()
                        } else {
                            openHostActivity()
                        }
                    } else {
                        // Snap smoothly to nearest edge (right or left)
                        val screenW = resources.displayMetrics.widthPixels
                        val bubbleCenterFromRight = params.x + sizePx / 2
                        params.x = if (bubbleCenterFromRight > screenW / 2) {
                            (screenW - sizePx - dp(16)).coerceAtLeast(0)
                        } else {
                            dp(6)
                        }
                        windowManager?.updateViewLayout(container, params)
                    }
                    true
                }
                else -> false
            }
        }

        rootContainer = container
        layoutParams = params
        windowManager?.addView(container, params)
    }

    private fun openHostActivity() {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        }
        startActivity(openIntent)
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
            val pill = previewPill ?: return@post
            pill.text = message
            pill.visibility = View.VISIBLE

            // Subtle Messenger-style pop animation on the Curzaoke Pick!
            bubbleFrame?.let { bf ->
                bf.animate().scaleX(1.16f).scaleY(1.16f).setDuration(140).withEndAction {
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

            val code = conn.responseCode
            if (code != 200) {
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
                if (!MainActivity.isInForeground) {
                    showBubbleToastPreview("New: $bodyText")
                }
            }

            if (newReplies.isNotEmpty()) {
                val replyMsg = newReplies.last()
                showRequestAlertNotification("Curzaoke Stage Update", replyMsg)
                if (!MainActivity.isInForeground) {
                    showBubbleToastPreview(replyMsg)
                }
            }
        } catch (_: Exception) {
            // Network hiccup — retry on next tick silently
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
            ).apply {
                description = "Keeps the Curzaoke Pick bubble floating for quick DJ booth access."
            }
            nm.createNotificationChannel(serviceChannel)

            val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val alertChannel = NotificationChannel(
                CHANNEL_ALERTS,
                "New Karaoke Requests",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Instant alerts when guests submit a karaoke song or tap On My Way."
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
            .setContentText("Tap the floating Curzaoke Pick to open or close Host Remote.")
            .setContentIntent(openIntent)
            .addAction(0, "Turn Off", stopIntent)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        poller?.shutdownNow()
        poller = null
        hidePreviewRunnable?.let { mainHandler.removeCallbacks(it) }
        rootContainer?.let {
            try {
                windowManager?.removeView(it)
            } catch (_: Exception) {
            }
        }
        rootContainer = null
    }
}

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
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.core.app.NotificationCompat
import kotlin.math.abs

class FloatingHostService : Service() {

    companion object {
        const val CHANNEL_ID = "curzaoke_host_bubble"
        const val NOTIF_ID = 4401
        const val ACTION_SHOW = "com.curzaoke.host.SHOW"
        const val ACTION_HIDE_TEMP = "com.curzaoke.host.HIDE_TEMP"
        const val ACTION_UPDATE_BADGE = "com.curzaoke.host.UPDATE_BADGE"
        const val ACTION_STOP = "com.curzaoke.host.STOP"
        const val EXTRA_BADGE_COUNT = "badge_count"

        @Volatile
        var isRunning: Boolean = false
    }

    private var windowManager: WindowManager? = null
    private var bubbleRoot: FrameLayout? = null
    private var badgeView: TextView? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var lastBadgeCount: Int = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        createNotificationChannel()
        startForeground(NOTIF_ID, buildNotification())
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        createBubbleView()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_HIDE_TEMP -> {
                bubbleRoot?.visibility = View.GONE
            }
            ACTION_UPDATE_BADGE -> {
                lastBadgeCount = intent.getIntExtra(EXTRA_BADGE_COUNT, 0)
                updateBadgeUi(lastBadgeCount)
            }
            ACTION_SHOW, null -> {
                bubbleRoot?.visibility = View.VISIBLE
                updateBadgeUi(lastBadgeCount)
            }
        }
        return START_STICKY
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    private fun createBubbleView() {
        if (bubbleRoot != null) return

        val sizePx = dp(66)
        val root = FrameLayout(this)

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
        root.addView(pickWrap)

        val badgeBg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#F59E0B"))
            setStroke(dp(2), Color.parseColor("#050814"))
        }

        val badge = TextView(this).apply {
            background = badgeBg
            setTextColor(Color.parseColor("#050814"))
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(dp(24), dp(24)).apply {
                gravity = Gravity.TOP or Gravity.END
            }
        }
        root.addView(badge)
        badgeView = badge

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
            gravity = Gravity.TOP or Gravity.START
            x = resources.displayMetrics.widthPixels - dp(84)
            y = dp(180)
        }

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var moved = false

        root.setOnTouchListener { _, event ->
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
                    val dx = (event.rawX - initialTouchX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (abs(dx) > dp(6) || abs(dy) > dp(6)) {
                        moved = true
                    }
                    params.x = initialX + dx
                    params.y = initialY + dy
                    windowManager?.updateViewLayout(root, params)
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        val openIntent = Intent(this, MainActivity::class.java).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                                Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                        }
                        startActivity(openIntent)
                    } else {
                        // Snap smoothly to nearest screen edge
                        val screenW = resources.displayMetrics.widthPixels
                        params.x = if (params.x + sizePx / 2 > screenW / 2) {
                            screenW - dp(80)
                        } else {
                            dp(4)
                        }
                        windowManager?.updateViewLayout(root, params)
                    }
                    true
                }
                else -> false
            }
        }

        bubbleRoot = root
        layoutParams = params
        windowManager?.addView(root, params)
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

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Curzaoke Floating Host Bubble",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps the Curzaoke Pick bubble floating for quick DJ booth access."
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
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

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.curzaoke_pick)
            .setContentTitle("Curzaoke Host Bubble Active")
            .setContentText("Tap the floating Curzaoke Pick anytime to control VirtualDJ.")
            .setContentIntent(openIntent)
            .addAction(0, "Hide Bubble", stopIntent)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        bubbleRoot?.let {
            try {
                windowManager?.removeView(it)
            } catch (_: Exception) {
            }
        }
        bubbleRoot = null
    }
}

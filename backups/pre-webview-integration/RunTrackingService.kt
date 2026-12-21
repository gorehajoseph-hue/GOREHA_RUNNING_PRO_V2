package com.goreha.runningpro

import android.app.*
import android.content.*
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.*
import java.util.Locale

class RunTrackingService : Service(), LocationListener {

    private lateinit var locationManager: LocationManager
    private val handler = Handler(Looper.getMainLooper())

    private var lastLocation: Location? = null
    private var distanceMeters = 0.0
    private var startedAt = 0L
    private var elapsedBefore = 0L
    private var paused = true
    private var currentSpeed = 0.0

    companion object {
        const val CHANNEL_ID = "goreha_running_tracking"
        const val ACTION_START = "goreha.START"
        const val ACTION_PAUSE = "goreha.PAUSE"
        const val ACTION_STOP = "goreha.STOP"

        const val PREFS = "goreha_running_data"
        const val KEY_DISTANCE = "distance"
        const val KEY_TIME = "elapsed"
        const val KEY_RUNNING = "running"
        const val KEY_COMPLETED = "completed"
    }

    private val ticker = object : Runnable {
        override fun run() {
            if (!paused) {
                saveState()
                handler.postDelayed(this, 1000L)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        locationManager =
            getSystemService(LOCATION_SERVICE) as LocationManager

        val saved = getSharedPreferences(PREFS, MODE_PRIVATE)
        distanceMeters = saved.getFloat(KEY_DISTANCE, 0f).toDouble()
        elapsedBefore = saved.getLong(KEY_TIME, 0L)
        currentSpeed = saved.getFloat("speed", 0f).toDouble()
        paused = true

        createNotificationChannel()
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {
        when (intent?.action) {
            ACTION_START -> startTracking()
            ACTION_PAUSE -> pauseTracking()
            ACTION_STOP -> stopTracking()
        }
        return START_NOT_STICKY
    }

    private fun startTracking() {
        if (!paused) return

        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)

        if (prefs.getBoolean(KEY_COMPLETED, false)) {
            distanceMeters = 0.0
            elapsedBefore = 0L
            currentSpeed = 0.0

            prefs.edit()
                .putBoolean(KEY_COMPLETED, false)
                .putFloat(KEY_DISTANCE, 0f)
                .putLong(KEY_TIME, 0L)
                .putBoolean(KEY_RUNNING, false)
                .putFloat("speed", 0f)
                .putFloat("pace", 0f)
                .apply()
        }

        startForeground(10, notification("GPS tracking is active"))

        paused = false
        startedAt = SystemClock.elapsedRealtime()
        lastLocation = null

        try {
            locationManager.requestLocationUpdates(
                LocationManager.GPS_PROVIDER,
                1000L,
                1f,
                this,
                Looper.getMainLooper()
            )

            handler.removeCallbacks(ticker)
            handler.post(ticker)
            saveState()

        } catch (_: SecurityException) {
            paused = true
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        } catch (_: Exception) {
            paused = true
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    private fun pauseTracking() {
        if (paused) return

        elapsedBefore +=
            SystemClock.elapsedRealtime() - startedAt

        paused = true
        lastLocation = null

        handler.removeCallbacks(ticker)
        locationManager.removeUpdates(this)

        saveState()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun stopTracking() {
        val wasActive = !paused

        if (wasActive) {
            elapsedBefore +=
                SystemClock.elapsedRealtime() - startedAt
        }

        paused = true
        handler.removeCallbacks(ticker)
        locationManager.removeUpdates(this)

        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putFloat(KEY_DISTANCE, distanceMeters.toFloat())
            .putLong(KEY_TIME, elapsedBefore)
            .putBoolean(KEY_RUNNING, false)
            .putBoolean(KEY_COMPLETED, true)
            .putFloat("speed", currentSpeed.toFloat())
            .putFloat(
                "pace",
                if (currentSpeed > 0) {
                      (60.0 / currentSpeed).toFloat()
                  } else 0f
            )
            .apply()

        lastLocation = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onLocationChanged(location: Location) {
        if (paused || location.accuracy > 25f) return

        val previous = lastLocation

        if (previous != null) {
            val delta = previous.distanceTo(location)
            val seconds =
                (location.time - previous.time) / 1000.0

            if (delta >= 2.0 && delta <= 100.0 && seconds > 0) {
                distanceMeters += delta
            }
        }

        lastLocation = location

        val elapsed = getElapsedTime()
        val km = distanceMeters / 1000.0

        currentSpeed = if (location.hasSpeed() &&
            location.speed >= 0f
        ) {
            location.speed * 3.6
        } else if (elapsed > 0) {
            km / (elapsed / 3600000.0)
        } else {
            0.0
        }

        val pace = if (currentSpeed > 0) {
            60.0 / currentSpeed
        } else {
            0.0
        }

        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putFloat("speed", currentSpeed.toFloat())
            .putFloat("pace", pace.toFloat())
            .apply()

        saveState()

        updateNotification(
            String.format(
                Locale.US,
                "%.2f km • %.1f km/h",
                km,
                currentSpeed
            )
        )
    }

    private fun getElapsedTime(): Long {
        return elapsedBefore +
            if (!paused) {
                SystemClock.elapsedRealtime() - startedAt
            } else {
                0L
            }
    }

    private fun saveState() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putFloat(KEY_DISTANCE, distanceMeters.toFloat())
            .putLong(KEY_TIME, getElapsedTime())
            .putBoolean(KEY_RUNNING, !paused)
            .apply()
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Running GPS Tracking",
            NotificationManager.IMPORTANCE_LOW
        )

        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(channel)
    }

    private fun notification(message: String): Notification {
        return Notification.Builder(this, CHANNEL_ID)
            .setContentTitle("GOREHA RUNNING PRO")
            .setContentText(message)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .build()
    }

    private fun updateNotification(message: String) {
        getSystemService(NotificationManager::class.java)
            .notify(10, notification(message))
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onProviderEnabled(provider: String) {}

    override fun onProviderDisabled(provider: String) {
        if (provider == LocationManager.GPS_PROVIDER) {
            pauseTracking()
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(ticker)
        locationManager.removeUpdates(this)
        super.onDestroy()
    }
}

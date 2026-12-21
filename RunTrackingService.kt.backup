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
    private var lastLocation: Location? = null
    private var distanceMeters = 0.0
    private var startedAt = 0L
    private var elapsedBefore = 0L
    private var paused = true

    companion object {
        const val CHANNEL_ID = "goreha_running_tracking"
        const val ACTION_START = "goreha.START"
        const val ACTION_PAUSE = "goreha.PAUSE"
        const val ACTION_STOP = "goreha.STOP"

        const val PREFS = "goreha_running_data"
        const val KEY_DISTANCE = "distance"
        const val KEY_TIME = "elapsed"
        const val KEY_RUNNING = "running"
    }

    override fun onCreate() {
        super.onCreate()
        locationManager = getSystemService(LOCATION_SERVICE) as LocationManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> startTracking()
            ACTION_PAUSE -> pauseTracking()
            ACTION_STOP -> stopTracking()
        }
        return START_STICKY
    }

    private fun startTracking() {
        startForeground(10, notification("GPS tracking is active"))
        if (!paused) return

        paused = false
        startedAt = SystemClock.elapsedRealtime()

        try {
            locationManager.requestLocationUpdates(
                LocationManager.GPS_PROVIDER,
                1000L,
                1f,
                this,
                Looper.getMainLooper()
            )
        } catch (_: SecurityException) {
            paused = true
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }

        saveState()
    }

    private fun pauseTracking() {
        if (paused) return

        elapsedBefore += SystemClock.elapsedRealtime() - startedAt
        paused = true
        locationManager.removeUpdates(this)
        saveState()
        stopForeground(STOP_FOREGROUND_REMOVE)
    }

    private fun stopTracking() {
        locationManager.removeUpdates(this)
        paused = true
        elapsedBefore += if (startedAt > 0L && !paused) {
            SystemClock.elapsedRealtime() - startedAt
        } else 0L

        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putFloat(KEY_DISTANCE, distanceMeters.toFloat())
            .putLong(KEY_TIME, elapsedBefore)
            .putBoolean(KEY_RUNNING, false)
            .apply()

        lastLocation = null
        distanceMeters = 0.0
        elapsedBefore = 0L
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onLocationChanged(location: Location) {
        if (paused || location.accuracy > 25f) return

        val previous = lastLocation
        if (previous != null) {
            val delta = previous.distanceTo(location)
            val seconds = (location.time - previous.time) / 1000.0

            if (delta >= 2.0 && delta <= 100.0 && seconds > 0) {
                distanceMeters += delta
            }
        }

        lastLocation = location
        saveState()

        val km = distanceMeters / 1000.0
        val elapsed = elapsedBefore +
            SystemClock.elapsedRealtime() - startedAt

        val speed = if (elapsed > 0) {
            km / (elapsed / 3600000.0)
        } else 0.0

        val pace = if (speed > 0) 60.0 / speed else 0.0

        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putFloat("speed", speed.toFloat())
            .putFloat("pace", pace.toFloat())
            .apply()

        updateNotification(
            String.format(Locale.US, "%.2f km • %.1f km/h", km, speed)
        )
    }

    private fun saveState() {
        val elapsed = elapsedBefore +
            if (!paused) SystemClock.elapsedRealtime() - startedAt else 0L

        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putFloat(KEY_DISTANCE, distanceMeters.toFloat())
            .putLong(KEY_TIME, elapsed)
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
    override fun onProviderDisabled(provider: String) {}
}

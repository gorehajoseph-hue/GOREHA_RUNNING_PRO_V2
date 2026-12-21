package com.goreha.runningpro

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.widget.*
import android.speech.tts.TextToSpeech
import android.media.MediaPlayer
import android.net.Uri
import java.util.Locale

class MainActivity : Activity() {

    private val bg = Color.rgb(10, 15, 24)
    private val gold = Color.rgb(245, 190, 65)
    private val cyan = Color.rgb(35, 220, 205)
    private val white = Color.WHITE

    private lateinit var distanceText: TextView
    private lateinit var timerText: TextView
    private lateinit var speedText: TextView
    private lateinit var paceText: TextView
    private lateinit var statusText: TextView

    private var voiceCoach: TextToSpeech? = null
    private var voiceEnabled = true
    private var coachLanguage = "sw"
    private var mediaPlayer: MediaPlayer? = null
    private var selectedSong = "No song selected"
    private lateinit var musicStatus: TextView

    private val prefs by lazy {
        getSharedPreferences(RunTrackingService.PREFS, MODE_PRIVATE)
    }

    private val handler = Handler(Looper.getMainLooper())

    private val refreshTask = object : Runnable {
        override fun run() {
            updateMetrics()
            handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        showHome()
        initializeVoiceCoach()
        updateMetrics()
    }

    override fun onResume() {
        super.onResume()
        handler.post(refreshTask)
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(refreshTask)
    }

    private fun showHome() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(24, 28, 24, 20)
            setBackgroundColor(bg)
        }

        val scroll = ScrollView(this)
        scroll.addView(root)

        root.addView(label("GOREHA", 32f, gold, true))
        root.addView(label("RUNNING PRO", 17f, cyan, true))
        root.addView(space(25))
        root.addView(label("RUN BEYOND LIMITS", 23f, white, true))
        root.addView(label("YOUR JOURNEY. YOUR POWER.", 12f, cyan, true))
        root.addView(space(30))

        root.addView(label("DISTANCE", 13f, cyan, true))
        distanceText = label("0.00 KM", 46f, white, true)
        root.addView(distanceText)
        root.addView(space(18))

        root.addView(label("RUNNING TIME", 13f, cyan, true))
        timerText = label("00:00:00", 36f, gold, true)
        root.addView(timerText)
        root.addView(space(22))

        val stats = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }

        speedText = label("0.0 KM/H", 20f, white, true)
        paceText = label("--:-- MIN/KM", 20f, white, true)

        stats.addView(statCard("SPEED", speedText))
        stats.addView(statCard("PACE", paceText))
        root.addView(stats)

        addCoachAndMusic(root)

        root.addView(space(25))
        root.addView(actionButton("START RUN", cyan).apply {
            setOnClickListener { requestGpsAndStart() }
        })
        root.addView(actionButton("PAUSE RUN", gold).apply {
            setOnClickListener { sendServiceAction(RunTrackingService.ACTION_PAUSE) }
        })
        root.addView(actionButton("STOP RUN", Color.rgb(190, 65, 65)).apply {
            setOnClickListener { sendServiceAction(RunTrackingService.ACTION_STOP) }
        })

        statusText = label("READY TO RUN", 13f, cyan, true)
        root.addView(space(12))
        root.addView(statusText)
        root.addView(space(28))
        root.addView(label("GOREHA GLOBAL TECHNOLOGIES", 12f, white, true))
        root.addView(label("FOUNDER: GOREHA ROBERT JOSEPH", 10f, gold, false))

        setContentView(scroll)
    }

    private fun requestGpsAndStart() {
        val permissions = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION
        )

        if (Build.VERSION.SDK_INT >= 33) {
            permissions.add(Manifest.permission.POST_NOTIFICATIONS)
        }

        val missing = permissions.filter {
            checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
        }

        if (missing.isNotEmpty()) {
            requestPermissions(missing.toTypedArray(), 100)
            return
        }

        startGpsService()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)

        if (requestCode == 100) {
            val fineGranted =
                checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
                    PackageManager.PERMISSION_GRANTED

            if (fineGranted) {
                startGpsService()
            } else {
                statusText.text = "PRECISE GPS PERMISSION REQUIRED"
            }
        }
    }

    private fun startGpsService() {
        val locationManager = getSystemService(LOCATION_SERVICE) as LocationManager

        if (!locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            statusText.text = "PLEASE TURN ON PHONE LOCATION"
            return
        }

        val intent = Intent(this, RunTrackingService::class.java).apply {
            action = RunTrackingService.ACTION_START
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
            statusText.text = "GPS STARTING..."
        } catch (e: Exception) {
            statusText.text = "COULD NOT START GPS"
        }
    }

    private fun sendServiceAction(action: String) {
        val intent = Intent(this, RunTrackingService::class.java).apply {
            this.action = action
        }

        try {
            startService(intent)
            statusText.text = when (action) {
                RunTrackingService.ACTION_PAUSE -> "PAUSE REQUESTED"
                else -> "RUN STOPPED"
            }
        } catch (e: Exception) {
            statusText.text = "NO ACTIVE RUN"
        }
    }

    private fun updateMetrics() {
        val meters = prefs.getFloat(RunTrackingService.KEY_DISTANCE, 0f).toDouble()
        val elapsed = prefs.getLong(RunTrackingService.KEY_TIME, 0L)
        val isRunning = prefs.getBoolean(RunTrackingService.KEY_RUNNING, false)
        val speed = prefs.getFloat("speed", 0f)
        val pace = prefs.getFloat("pace", 0f)

        distanceText.text = String.format("%.2f KM", meters / 1000.0)

        val seconds = elapsed / 1000
        timerText.text = String.format(
            "%02d:%02d:%02d",
            seconds / 3600,
            (seconds % 3600) / 60,
            seconds % 60
        )

        speedText.text = String.format("%.1f KM/H", speed)

        paceText.text = if (pace > 0 && pace.isFinite()) {
            val paceMinutes = pace.toInt()
            val paceSeconds = ((pace - paceMinutes) * 60).toInt()
            String.format("%d:%02d MIN/KM", paceMinutes, paceSeconds)
        } else {
            "--:-- MIN/KM"
        }

        if (isRunning) statusText.text = "GPS TRACKING ACTIVE"

        announceDistance(meters, isRunning)
    }


    private fun initializeVoiceCoach() {
        voiceCoach = TextToSpeech(this) { result ->
            if (result == TextToSpeech.SUCCESS) {
                setCoachLanguage()
            }
        }
    }

    private fun setCoachLanguage() {
        val locale = if (coachLanguage == "sw") {
            Locale("sw", "TZ")
        } else {
            Locale.US
        }

        voiceCoach?.language = locale
    }

    private fun announceDistance(meters: Double, running: Boolean) {
        if (!running || !voiceEnabled || voiceCoach == null) return

        val milestone = (meters / 500.0).toInt()
        val previous = prefs.getInt("last_coach_milestone", 0)

        if (milestone < previous) {
            prefs.edit().putInt("last_coach_milestone", 0).apply()
            return
        }

        if (milestone <= previous || milestone == 0) return

        prefs.edit().putInt("last_coach_milestone", milestone).apply()

        val km = milestone / 2.0
        val elapsed = prefs.getLong(RunTrackingService.KEY_TIME, 0L)
        val seconds = elapsed / 1000
        val time = String.format(
            Locale.US, "%d minutes %d seconds",
            seconds / 60, seconds % 60
        )
        val speed = prefs.getFloat("speed", 0f)

        val message = if (coachLanguage == "sw") {
            "Hongera! Umefika kilomita ${String.format("%.1f", km)}. " +
            "Muda wako ni $time. Kasi yako ni " +
            "${String.format("%.1f", speed)} kilomita kwa saa. Endelea!"
        } else {
            "Well done! You have reached ${String.format("%.1f", km)} kilometers. " +
            "Your time is $time. Your speed is " +
            "${String.format("%.1f", speed)} kilometers per hour. Keep going!"
        }

        voiceCoach?.speak(
            message,
            TextToSpeech.QUEUE_FLUSH,
            null,
            "goreha_coach"
        )
    }

    private fun addCoachAndMusic(root: LinearLayout) {
        root.addView(space(24))
        root.addView(label("VOICE RUNNING COACH", 20f, gold, true))

        val voiceSwitch = Switch(this).apply {
            text = "Enable Voice Coach"
            setTextColor(white)
            isChecked = voiceEnabled
            setOnCheckedChangeListener { _, checked ->
                voiceEnabled = checked
                if (!checked) voiceCoach?.stop()
            }
        }
        root.addView(voiceSwitch)

        val languages = LinearLayout(this).apply {
            gravity = Gravity.CENTER
        }

        languages.addView(actionButton("KISWAHILI", cyan).apply {
            setOnClickListener {
                coachLanguage = "sw"
                setCoachLanguage()
                voiceCoach?.speak(
                    "Kocha wa GOREHA yuko tayari.",
                    TextToSpeech.QUEUE_FLUSH,
                    null,
                    "coach_test"
                )
            }
        })

        languages.addView(actionButton("ENGLISH", gold).apply {
            setOnClickListener {
                coachLanguage = "en"
                setCoachLanguage()
                voiceCoach?.speak(
                    "GOREHA running coach is ready.",
                    TextToSpeech.QUEUE_FLUSH,
                    null,
                    "coach_test"
                )
            }
        })

        root.addView(languages)

        root.addView(space(20))
        root.addView(label("RUNNING MUSIC", 20f, gold, true))

        musicStatus = label(selectedSong, 13f, cyan, false)
        root.addView(musicStatus)

        root.addView(actionButton("CHOOSE MUSIC", cyan).apply {
            setOnClickListener { chooseMusic() }
        })

        root.addView(actionButton("PLAY / PAUSE", gold).apply {
            setOnClickListener { toggleMusic() }
        })

        root.addView(actionButton("NEXT SONG", cyan).apply {
            setOnClickListener { chooseMusic() }
        })
    }

    private fun chooseMusic() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "audio/*"
        }
        startActivityForResult(intent, 201)
    }

    override fun onActivityResult(
        requestCode: Int,
        resultCode: Int,
        data: Intent?
    ) {
        super.onActivityResult(requestCode, resultCode, data)

        if (requestCode == 201 && resultCode == RESULT_OK) {
            val uri: Uri = data?.data ?: return

            try {
                contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            } catch (_: Exception) {}

            try {
                mediaPlayer?.release()
                mediaPlayer = MediaPlayer()

                mediaPlayer?.setDataSource(this, uri)
                mediaPlayer?.setOnPreparedListener { player ->
                    player.start()
                    musicStatus.text = "PLAYING: $selectedSong"
                }
                mediaPlayer?.setOnCompletionListener {
                    musicStatus.text = "SONG FINISHED"
                }
                mediaPlayer?.prepareAsync()

                selectedSong = uri.lastPathSegment ?: "Selected music"
                musicStatus.text = "LOADING: $selectedSong"
            } catch (e: Exception) {
                musicStatus.text = "CANNOT PLAY THIS FILE"
            }
        }
    }

    private fun toggleMusic() {
        val player = mediaPlayer

        if (player == null) {
            musicStatus.text = "CHOOSE A SONG FIRST"
            return
        }

        if (player.isPlaying) {
            player.pause()
            musicStatus.text = "PAUSED: $selectedSong"
        } else {
            player.start()
            musicStatus.text = "PLAYING: $selectedSong"
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(refreshTask)
        voiceCoach?.stop()
        voiceCoach?.shutdown()
        mediaPlayer?.release()
        mediaPlayer = null
        super.onDestroy()
    }

    private fun label(
        text: String,
        size: Float,
        color: Int,
        bold: Boolean
    ): TextView {
        return TextView(this).apply {
            this.text = text
            textSize = size
            setTextColor(color)
            gravity = Gravity.CENTER
            typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
            setPadding(5, 7, 5, 7)
        }
    }

    private fun space(height: Int): View {
        return View(this).apply {
            layoutParams = LinearLayout.LayoutParams(1, height)
        }
    }

    private fun statCard(title: String, value: TextView): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(10, 12, 10, 12)
            addView(label(title, 12f, cyan, true))
            addView(value)
            layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
        }
    }

    private fun actionButton(text: String, color: Int): Button {
        return Button(this).apply {
            this.text = text
            textSize = 15f
            setTextColor(Color.BLACK)
            setBackgroundColor(color)
            typeface = Typeface.DEFAULT_BOLD
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 58
            ).apply {
                setMargins(0, 7, 0, 7)
            }
        }
    }
}

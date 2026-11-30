package com.welivethisway.routedriver.location

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Binder
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.welivethisway.routedriver.MainActivity
import com.welivethisway.routedriver.R
import com.welivethisway.routedriver.data.ApiClient
import com.welivethisway.routedriver.data.SecureStore
import java.text.DateFormat
import java.util.Date
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class LocationShareService : Service(), LocationListener {

    private val binder = LocalBinder()
    private lateinit var store: SecureStore
    private lateinit var api: ApiClient
    private var locationManager: LocationManager? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var scheduler: ScheduledExecutorService? = null
    private var periodic: ScheduledFuture<*>? = null
    @Volatile private var lastLocation: Location? = null
    private val running = AtomicBoolean(false)

    inner class LocalBinder : Binder() {
        fun service(): LocationShareService = this@LocationShareService
    }

    override fun onCreate() {
        super.onCreate()
        store = SecureStore(this)
        api = ApiClient(baseUrl = { store.serverUrl }, token = { store.driverToken })
        instance = this
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSharing()
                return START_NOT_STICKY
            }
            else -> startSharing()
        }
        return START_STICKY
    }

    private fun startSharing() {
        if (!hasFineLocation()) {
            publish("Location permission is missing")
            stopSelf()
            return
        }
        val routeId = store.routeId
        if (routeId.isBlank() || !store.isConfigured()) {
            publish("Set the server, token, and route before sharing")
            stopSelf()
            return
        }
        running.set(true)
        val notification = buildNotification(getString(R.string.share_notification_text))
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else {
            startForeground(NOTIF_ID, notification)
        }
        acquireWakeLock()
        startLocationUpdates()
        startPeriodicPosts()
        publish(null)
        SharingState.set(true, store.lastSentAt, store.lastError)
    }

    private fun stopSharing() {
        running.set(false)
        periodic?.cancel(false)
        periodic = null
        scheduler?.shutdownNow()
        scheduler = null
        try {
            locationManager?.removeUpdates(this)
        } catch (_: Exception) {
        }
        releaseWakeLock()
        SharingState.set(false, store.lastSentAt, store.lastError)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun startLocationUpdates() {
        val lm = getSystemService(LOCATION_SERVICE) as LocationManager
        locationManager = lm
        val minTime = INTERVAL_MS
        val minDist = 0f
        try {
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, minTime, minDist, this)
            }
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, minTime, minDist, this)
            }
            val last = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                ?: lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
            if (last != null) lastLocation = last
        } catch (se: SecurityException) {
            publish("Location permission was denied: ${se.message}")
        }
    }

    private fun startPeriodicPosts() {
        if (scheduler == null || scheduler!!.isShutdown) {
            scheduler = Executors.newSingleThreadScheduledExecutor { r ->
                Thread(r, "route-driver-loc").apply { isDaemon = true }
            }
        }
        periodic?.cancel(false)
        periodic = scheduler!!.scheduleAtFixedRate(
            { postOnce() },
            0,
            INTERVAL_MS,
            TimeUnit.MILLISECONDS,
        )
    }

    private fun postOnce() {
        if (!running.get()) return
        val loc = lastLocation
        val routeId = store.routeId
        if (loc == null) {
            publish("Waiting for a GPS fix…")
            return
        }
        if (routeId.isBlank()) {
            publish("No route selected")
            return
        }
        try {
            val heading = if (loc.hasBearing()) loc.bearing.toDouble() else null
            val accuracy = if (loc.hasAccuracy()) loc.accuracy.toDouble() else null
            val speed = if (loc.hasSpeed()) loc.speed.toDouble() else null
            api.postLocation(routeId, loc.latitude, loc.longitude, heading, accuracy, speed)
            val now = System.currentTimeMillis()
            store.lastSentAt = now
            store.lastError = ""
            publish(null)
            val whenText = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(now))
            updateNotification("Last sent $whenText")
        } catch (t: Throwable) {
            val msg = t.message ?: t.javaClass.simpleName
            store.lastError = msg
            publish(msg)
            updateNotification("Error: $msg")
        }
    }

    override fun onLocationChanged(location: Location) {
        val prev = lastLocation
        if (prev == null || isBetter(location, prev)) {
            lastLocation = location
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onLocationChanged(locations: MutableList<Location>) {
        for (location in locations) onLocationChanged(location)
    }

    @Deprecated("Deprecated in Java")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit

    override fun onProviderEnabled(provider: String) = Unit

    override fun onProviderDisabled(provider: String) = Unit

    private fun isBetter(candidate: Location, current: Location): Boolean {
        val timeDelta = candidate.time - current.time
        val accuracyDelta = candidate.accuracy - current.accuracy
        val newer = timeDelta > 0
        val moreAccurate = accuracyDelta < 0
        val muchNewer = timeDelta > INTERVAL_MS
        val significantlyWorse = accuracyDelta > 200f
        if (moreAccurate) return true
        if (newer && !significantlyWorse) return true
        if (muchNewer) return true
        // Prefer GPS over network when the fix is fresh.
        if (candidate.provider == LocationManager.GPS_PROVIDER &&
            SystemClock.elapsedRealtime() - candidate.elapsedRealtimeNanos / 1_000_000 < 30_000
        ) {
            return true
        }
        return false
    }

    private fun hasFineLocation(): Boolean {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val pm = getSystemService(POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "routedriver:share").apply {
            setReferenceCounted(false)
            acquire()
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {
        }
        wakeLock = null
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < 26) return
        val mgr = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Location sharing",
            NotificationManager.IMPORTANCE_LOW,
        )
        channel.description = "Shown while Route Driver is posting your live location"
        channel.setShowBadge(false)
        mgr.createNotificationChannel(channel)
    }

    private fun buildNotification(text: String): Notification {
        ensureChannel()
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val stop = PendingIntent.getService(
            this,
            1,
            Intent(this, LocationShareService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_share)
            .setContentTitle(getString(R.string.share_notification_title))
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            .addAction(0, getString(R.string.share_notification_stop), stop)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private fun updateNotification(text: String) {
        val mgr = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        mgr.notify(NOTIF_ID, buildNotification(text))
    }

    private fun publish(error: String?) {
        SharingState.set(running.get(), store.lastSentAt, error ?: "")
    }

    override fun onDestroy() {
        running.set(false)
        periodic?.cancel(false)
        scheduler?.shutdownNow()
        try {
            locationManager?.removeUpdates(this)
        } catch (_: Exception) {
        }
        releaseWakeLock()
        if (instance === this) instance = null
        SharingState.set(false, store.lastSentAt, store.lastError)
        super.onDestroy()
    }

    companion object {
        const val ACTION_STOP = "com.welivethisway.routedriver.STOP_SHARE"
        const val CHANNEL_ID = "location_share"
        const val NOTIF_ID = 42
        const val INTERVAL_MS = 15_000L

        @Volatile var instance: LocationShareService? = null

        fun start(context: Context) {
            val intent = Intent(context, LocationShareService::class.java)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            val intent = Intent(context, LocationShareService::class.java).setAction(ACTION_STOP)
            context.startService(intent)
        }

        fun isRunning(): Boolean = instance?.running?.get() == true
    }
}

object SharingState {
    data class Snapshot(val running: Boolean, val lastSentAt: Long, val error: String)

    @Volatile private var snapshot: Snapshot = Snapshot(false, 0L, "")
    private val listeners = mutableListOf<(Snapshot) -> Unit>()

    @Synchronized
    fun set(running: Boolean, lastSentAt: Long, error: String) {
        val next = Snapshot(running, lastSentAt, error)
        snapshot = next
        listeners.toList().forEach { it(next) }
    }

    @Synchronized
    fun current(): Snapshot = snapshot

    @Synchronized
    fun addListener(listener: (Snapshot) -> Unit) {
        listeners.add(listener)
        listener(snapshot)
    }

    @Synchronized
    fun removeListener(listener: (Snapshot) -> Unit) {
        listeners.remove(listener)
    }
}

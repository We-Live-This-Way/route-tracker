package com.welivethisway.routedriver

import android.Manifest
import android.app.NotificationManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.welivethisway.routedriver.location.LocationShareService
import com.welivethisway.routedriver.ui.RouteDriverScreen
import com.welivethisway.routedriver.ui.RouteDriverTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.BufferedReader
import java.io.InputStreamReader

class MainActivity : ComponentActivity() {

    private val viewModel: MainViewModel by viewModels()
    private var pendingStartShare = false
    private var askedBackground = false
    private var askedNotifications = false

    private val pickCsv = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) readCsvUri(uri)
    }

    private val requestFine = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { granted ->
        val fine = granted[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        if (!fine) {
            Toast.makeText(this, "Fine location is required to share your position", Toast.LENGTH_LONG).show()
            pendingStartShare = false
            return@registerForActivityResult
        }
        continuePermissionChain()
    }

    private val requestBackground = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) {
        continuePermissionChain()
    }

    private val requestNotifications = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) {
        continuePermissionChain()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val state by viewModel.state.collectAsState()
            RouteDriverTheme {
                RouteDriverScreen(
                    state = state,
                    onServerUrl = viewModel::setServerUrl,
                    onToken = viewModel::setDriverToken,
                    onSaveConnect = viewModel::saveAndConnect,
                    onOpenSettings = viewModel::openSettings,
                    onCloseSettings = viewModel::closeSettings,
                    onRefresh = { viewModel.refresh() },
                    onSelectRoute = viewModel::selectRoute,
                    onCreateRoute = viewModel::createRoute,
                    onPickCsv = {
                        pickCsv.launch(arrayOf("text/*", "text/csv", "text/plain", "application/csv", "*/*"))
                    },
                    onConfirmImport = viewModel::confirmImport,
                    onCancelImport = viewModel::cancelCsv,
                    onShare = { stop ->
                        val link = viewModel.fullLink(stop)
                        if (link.isNullOrBlank()) {
                            Toast.makeText(this, "This stop does not have a short link yet", Toast.LENGTH_SHORT).show()
                        } else {
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, link)
                                putExtra(Intent.EXTRA_SUBJECT, "Your delivery map")
                            }
                            startActivity(Intent.createChooser(send, "Share customer link"))
                        }
                    },
                    onCopyShort = { stop ->
                        val link = viewModel.shortLink(stop)
                        if (link.isNullOrBlank()) {
                            Toast.makeText(this, "This stop does not have a short link yet", Toast.LENGTH_SHORT).show()
                        } else {
                            val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                            clipboard.setPrimaryClip(ClipData.newPlainText("Short customer link", link))
                            Toast.makeText(this, "Copied short link (no code)", Toast.LENGTH_SHORT).show()
                        }
                    },
                    onNewWord = { stop, first, last, zip -> viewModel.newWord(stop, first, last, zip) },
                    onToggleDone = viewModel::toggleDone,
                    onStartShare = { beginShareFlow() },
                    onStopShare = { LocationShareService.stop(this) },
                    onBatteryHint = { openBatteryExemption() },
                    onMessageShown = viewModel::consumeMessage,
                )
            }
        }
        handleIncoming(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncoming(intent)
    }

    private fun handleIncoming(intent: Intent?) {
        if (intent == null) return
        when (intent.action) {
            Intent.ACTION_SEND -> {
                val stream = if (Build.VERSION.SDK_INT >= 33) {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_STREAM)
                }
                val text = intent.getStringExtra(Intent.EXTRA_TEXT)
                when {
                    stream != null -> readCsvUri(stream)
                    !text.isNullOrBlank() -> viewModel.offerCsv("shared.txt", text)
                }
            }
            Intent.ACTION_VIEW -> {
                intent.data?.let { readCsvUri(it) }
            }
        }
    }

    private fun readCsvUri(uri: Uri) {
        lifecycleScope.launch {
            val text = withContext(Dispatchers.IO) {
                try {
                    contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                } catch (_: Exception) {
                }
                contentResolver.openInputStream(uri)?.use { input ->
                    BufferedReader(InputStreamReader(input, Charsets.UTF_8)).readText()
                }
            }
            if (text == null) {
                Toast.makeText(this@MainActivity, "Could not read that file", Toast.LENGTH_LONG).show()
            } else {
                val name = uri.lastPathSegment
                viewModel.offerCsv(name, text)
            }
        }
    }

    private fun beginShareFlow() {
        pendingStartShare = true
        askedBackground = false
        askedNotifications = false
        continuePermissionChain()
    }

    private fun continuePermissionChain() {
        if (!pendingStartShare) return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            requestFine.launch(
                arrayOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION,
                ),
            )
            return
        }
        if (Build.VERSION.SDK_INT >= 29 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_BACKGROUND_LOCATION) !=
            PackageManager.PERMISSION_GRANTED &&
            !askedBackground
        ) {
            askedBackground = true
            requestBackground.launch(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
            // A location foreground service can still run on "while in use".
            // We ask for background as well, then continue even if it's denied.
            return
        }
        if (Build.VERSION.SDK_INT >= 33 && !notificationsAllowed() && !askedNotifications) {
            askedNotifications = true
            requestNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        pendingStartShare = false
        LocationShareService.start(this)
    }

    private fun notificationsAllowed(): Boolean {
        if (Build.VERSION.SDK_INT < 33) return true
        val mgr = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        return mgr.areNotificationsEnabled() &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun openBatteryExemption() {
        val pm = getSystemService(POWER_SERVICE) as PowerManager
        if (pm.isIgnoringBatteryOptimizations(packageName)) {
            Toast.makeText(this, "Battery optimization is already off for Route Driver", Toast.LENGTH_SHORT).show()
            return
        }
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:$packageName")
            }
            startActivity(intent)
        } catch (_: Exception) {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }
}

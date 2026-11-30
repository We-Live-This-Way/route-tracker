package com.welivethisway.routedriver.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.welivethisway.routedriver.UiState
import com.welivethisway.routedriver.data.Stop
import com.welivethisway.routedriver.data.TextValues
import java.text.DateFormat
import java.util.Date

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RouteDriverScreen(
    state: UiState,
    onServerUrl: (String) -> Unit,
    onToken: (String) -> Unit,
    onSaveConnect: () -> Unit,
    onOpenSettings: () -> Unit,
    onCloseSettings: () -> Unit,
    onRefresh: () -> Unit,
    onSelectRoute: (String) -> Unit,
    onCreateRoute: (String) -> Unit,
    onPickCsv: () -> Unit,
    onConfirmImport: () -> Unit,
    onCancelImport: () -> Unit,
    onShare: (Stop) -> Unit,
    onCopyShort: (Stop) -> Unit,
    onNewWord: (Stop, String?, String?, String?) -> Unit,
    onToggleDone: (Stop) -> Unit,
    onStartShare: () -> Unit,
    onStopShare: () -> Unit,
    onBatteryHint: () -> Unit,
    onMessageShown: () -> Unit,
) {
    val snackbar = remember { SnackbarHostState() }
    var showCreate by remember { mutableStateOf(false) }
    var newTitle by remember { mutableStateOf("") }
    var codePartsStop by remember { mutableStateOf<Stop?>(null) }
    var partsFirst by remember { mutableStateOf("") }
    var partsLast by remember { mutableStateOf("") }
    var partsZip by remember { mutableStateOf("") }

    LaunchedEffect(state.message) {
        val msg = state.message
        if (msg.isBlank()) return@LaunchedEffect
        if (msg.startsWith("NEED_CODE_PARTS:")) {
            val id = msg.removePrefix("NEED_CODE_PARTS:")
            codePartsStop = state.route?.stops?.find { it.id == id }
            onMessageShown()
            return@LaunchedEffect
        }
        snackbar.showSnackbar(msg)
        onMessageShown()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Route Driver", fontWeight = FontWeight.SemiBold) },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    titleContentColor = MaterialTheme.colorScheme.onPrimary,
                    actionIconContentColor = MaterialTheme.colorScheme.onPrimary,
                ),
                actions = {
                    IconButton(onClick = onRefresh, enabled = !state.busy) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh")
                    }
                    IconButton(onClick = onOpenSettings) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings")
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        if (state.showSettings || state.serverUrl.isBlank() || state.driverToken.isBlank()) {
            SettingsPane(
                padding = padding,
                state = state,
                onServerUrl = onServerUrl,
                onToken = onToken,
                onSaveConnect = onSaveConnect,
                onClose = if (state.serverUrl.isNotBlank() && state.driverToken.isNotBlank()) onCloseSettings else null,
                onBatteryHint = onBatteryHint,
            )
        } else {
            MainPane(
                padding = padding,
                state = state,
                onSelectRoute = onSelectRoute,
                onCreateRouteRequest = { showCreate = true },
                onPickCsv = onPickCsv,
                onShare = onShare,
                onCopyShort = onCopyShort,
                onNewWord = { stop -> onNewWord(stop, null, null, null) },
                onToggleDone = onToggleDone,
                onStartShare = onStartShare,
                onStopShare = onStopShare,
                onBatteryHint = onBatteryHint,
            )
        }
    }

    if (showCreate) {
        AlertDialog(
            onDismissRequest = { showCreate = false },
            title = { Text("New route") },
            text = {
                OutlinedTextField(
                    value = newTitle,
                    onValueChange = { newTitle = it },
                    label = { Text("Title") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showCreate = false
                    onCreateRoute(newTitle)
                    newTitle = ""
                }) { Text("Create") }
            },
            dismissButton = {
                TextButton(onClick = { showCreate = false }) { Text("Cancel") }
            },
        )
    }

    if (state.pendingCsvText != null) {
        AlertDialog(
            onDismissRequest = onCancelImport,
            title = { Text("Import CSV") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Ready to upload ${state.pendingCsvPreviewCount} stop(s) from ${state.pendingCsvName ?: "the file"} to this route. Addresses will be geocoded on the server.")
                    if (state.pendingCsvMissingCodes > 0) {
                        Text(
                            "${state.pendingCsvMissingCodes} of those rows are missing initials or a 5-digit ZIP, so they will be added without a customer code. After import, tap New word on each and enter the initials and ZIP.",
                        )
                    }
                }
            },
            confirmButton = { TextButton(onClick = onConfirmImport) { Text("Upload") } },
            dismissButton = { TextButton(onClick = onCancelImport) { Text("Cancel") } },
        )
    }

    val partsStop = codePartsStop
    if (partsStop != null) {
        AlertDialog(
            onDismissRequest = { codePartsStop = null },
            title = { Text("New word") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Enter the customer's initials and ZIP so a new code can be generated. The previous word is replaced.")
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = partsFirst,
                            onValueChange = { partsFirst = it.take(2) },
                            label = { Text("First") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                        )
                        OutlinedTextField(
                            value = partsLast,
                            onValueChange = { partsLast = it.take(2) },
                            label = { Text("Last") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                        )
                        OutlinedTextField(
                            value = partsZip,
                            onValueChange = { partsZip = it.filter { ch -> ch.isDigit() }.take(5) },
                            label = { Text("ZIP") },
                            singleLine = true,
                            modifier = Modifier.weight(1.4f),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val stop = partsStop
                    codePartsStop = null
                    onNewWord(stop, partsFirst, partsLast, partsZip)
                }) { Text("Generate") }
            },
            dismissButton = {
                TextButton(onClick = { codePartsStop = null }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun SettingsPane(
    padding: PaddingValues,
    state: UiState,
    onServerUrl: (String) -> Unit,
    onToken: (String) -> Unit,
    onSaveConnect: () -> Unit,
    onClose: (() -> Unit)?,
    onBatteryHint: () -> Unit,
) {
    var showToken by remember { mutableStateOf(false) }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Connect to your route server", style = MaterialTheme.typography.titleMedium)
        Text(
            "For the current demo, use the public demo URL and the token demo-boca, then pick the boca-demo route. Later, switch this to your real host and driver token.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        OutlinedTextField(
            value = state.serverUrl,
            onValueChange = onServerUrl,
            label = { Text("Server URL") },
            placeholder = { Text("https://track.example.com") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
        )
        OutlinedTextField(
            value = state.driverToken,
            onValueChange = onToken,
            label = { Text("Driver token") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            visualTransformation = if (showToken) VisualTransformation.None else PasswordVisualTransformation(),
            trailingIcon = {
                TextButton(onClick = { showToken = !showToken }) {
                    Text(if (showToken) "Hide" else "Show")
                }
            },
        )
        Button(onClick = onSaveConnect, enabled = !state.busy, modifier = Modifier.fillMaxWidth()) {
            Text("Save and connect")
        }
        if (onClose != null) {
            TextButton(onClick = onClose, modifier = Modifier.align(Alignment.End)) { Text("Back") }
        }
        OutlinedButton(onClick = onBatteryHint, modifier = Modifier.fillMaxWidth()) {
            Text("Exempt from battery optimization")
        }
        Text(
            "Android may pause location if this app is battery-optimized. Exempt Route Driver so sharing keeps working with the screen off.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (state.busy) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MainPane(
    padding: PaddingValues,
    state: UiState,
    onSelectRoute: (String) -> Unit,
    onCreateRouteRequest: () -> Unit,
    onPickCsv: () -> Unit,
    onShare: (Stop) -> Unit,
    onCopyShort: (Stop) -> Unit,
    onNewWord: (Stop) -> Unit,
    onToggleDone: (Stop) -> Unit,
    onStartShare: () -> Unit,
    onStopShare: () -> Unit,
    onBatteryHint: () -> Unit,
) {
    var routeMenu by remember { mutableStateOf(false) }
    val sentText = if (state.lastSentAt > 0) {
        "Last sent " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(state.lastSentAt))
    } else {
        "Location not sent yet"
    }
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        if (state.sharing) "Sharing location" else "Location sharing off",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(sentText, style = MaterialTheme.typography.bodyMedium)
                    if (state.lastError.isNotBlank()) {
                        Text("Error: ${state.lastError}", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                    }
                    if (state.sharing) {
                        Button(onClick = onStopShare, modifier = Modifier.fillMaxWidth()) { Text("Stop sharing") }
                    } else {
                        Button(onClick = onStartShare, modifier = Modifier.fillMaxWidth(), enabled = state.routeId.isNotBlank()) {
                            Text("Start sharing location")
                        }
                    }
                    TextButton(onClick = onBatteryHint) { Text("Exempt from battery optimization") }
                }
            }
        }
        item {
            Card(shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Route", style = MaterialTheme.typography.titleMedium)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = { routeMenu = true }) {
                            Text(state.route?.title ?: state.routes.find { it.id == state.routeId }?.title ?: "Pick a route")
                        }
                        DropdownMenu(expanded = routeMenu, onDismissRequest = { routeMenu = false }) {
                            state.routes.forEach { route ->
                                DropdownMenuItem(
                                    text = { Text(route.title) },
                                    onClick = {
                                        routeMenu = false
                                        onSelectRoute(route.id)
                                    },
                                )
                            }
                        }
                        Spacer(Modifier.weight(1f))
                        if (state.role != "demo") {
                            TextButton(onClick = onCreateRouteRequest) { Text("New route") }
                        }
                    }
                    if (state.role == "demo") {
                        Text(
                            "Demo login can only use the sample route.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    OutlinedButton(onClick = onPickCsv, modifier = Modifier.fillMaxWidth(), enabled = state.routeId.isNotBlank()) {
                        Text("Import CSV")
                    }
                }
            }
        }
        if (state.busy) {
            item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
        }
        val stops = state.route?.stops.orEmpty()
        if (stops.isEmpty() && !state.busy) {
            item { Text("No stops yet. Import a CSV or add them on the web driver page.") }
        }
        items(stops, key = { it.id }) { stop ->
            StopCard(
                stop = stop,
                code = state.codes[stop.id]?.code,
                onShare = { onShare(stop) },
                onCopyShort = { onCopyShort(stop) },
                onNewWord = { onNewWord(stop) },
                onToggleDone = { onToggleDone(stop) },
            )
        }
        item { Spacer(Modifier.height(24.dp)) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun StopCard(
    stop: Stop,
    code: String?,
    onShare: () -> Unit,
    onCopyShort: () -> Unit,
    onNewWord: () -> Unit,
    onToggleDone: () -> Unit,
) {
    val done = stop.status == "done"
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (done) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.surface,
        ),
        onClick = onToggleDone,
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "${stop.position}.",
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.width(28.dp),
                )
                Column(Modifier.weight(1f)) {
                    val address = TextValues.clean(stop.address)
                    val label = TextValues.clean(stop.label)
                    Text(label ?: address?.substringBefore(",") ?: "Stop", fontWeight = FontWeight.SemiBold)
                    if (!address.isNullOrBlank() && address != label) {
                        Text(address, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                FilterChip(
                    selected = done,
                    onClick = onToggleDone,
                    label = { Text(if (done) "Done" else "Pending") },
                    leadingIcon = if (done) {
                        { Icon(Icons.Default.Check, contentDescription = null) }
                    } else {
                        null
                    },
                )
            }
            val codeText = TextValues.codeLabel(code, stop.hasCode)
            Text(codeText, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Medium)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                FilledTonalButton(onClick = onShare, enabled = !stop.shortId.isNullOrBlank()) {
                    Icon(Icons.Default.Share, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Share link")
                }
                OutlinedButton(onClick = onCopyShort, enabled = !stop.shortId.isNullOrBlank()) {
                    Text("Copy short link")
                }
                OutlinedButton(onClick = onNewWord) { Text("New word") }
            }
            Text("Tap the card to mark this stop done or pending.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

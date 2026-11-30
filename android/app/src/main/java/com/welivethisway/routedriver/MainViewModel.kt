package com.welivethisway.routedriver

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.welivethisway.routedriver.data.ApiClient
import com.welivethisway.routedriver.data.ApiException
import com.welivethisway.routedriver.data.CachedCode
import com.welivethisway.routedriver.data.CsvParser
import com.welivethisway.routedriver.data.DriverRoute
import com.welivethisway.routedriver.data.RouteSummary
import com.welivethisway.routedriver.data.SecureStore
import com.welivethisway.routedriver.data.Stop
import com.welivethisway.routedriver.data.TextValues
import com.welivethisway.routedriver.location.LocationShareService
import com.welivethisway.routedriver.location.SharingState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class UiState(
    val serverUrl: String = "",
    val driverToken: String = "",
    val role: String = "",
    val routes: List<RouteSummary> = emptyList(),
    val routeId: String = "",
    val route: DriverRoute? = null,
    val codes: Map<String, CachedCode> = emptyMap(),
    val sharing: Boolean = false,
    val lastSentAt: Long = 0L,
    val lastError: String = "",
    val message: String = "",
    val busy: Boolean = false,
    val showSettings: Boolean = false,
    val pendingCsvName: String? = null,
    val pendingCsvPreviewCount: Int = 0,
    val pendingCsvMissingCodes: Int = 0,
    val pendingCsvText: String? = null,
)

class MainViewModel(app: Application) : AndroidViewModel(app) {
    val store = SecureStore(app)
    private val api = ApiClient(baseUrl = { store.serverUrl }, token = { store.driverToken })

    private val _state = MutableStateFlow(
        UiState(
            serverUrl = store.serverUrl,
            driverToken = store.driverToken,
            role = store.role,
            routeId = store.routeId,
            codes = store.loadCodes(),
            sharing = LocationShareService.isRunning(),
            lastSentAt = store.lastSentAt,
            lastError = store.lastError,
            showSettings = !store.isConfigured(),
        ),
    )
    val state: StateFlow<UiState> = _state

    private val shareListener: (SharingState.Snapshot) -> Unit = { snap ->
        _state.update {
            it.copy(sharing = snap.running, lastSentAt = snap.lastSentAt, lastError = snap.error)
        }
    }

    init {
        SharingState.addListener(shareListener)
        if (store.isConfigured()) {
            refresh(showErrors = false)
        }
    }

    override fun onCleared() {
        SharingState.removeListener(shareListener)
        super.onCleared()
    }

    fun setServerUrl(value: String) = _state.update { it.copy(serverUrl = value) }
    fun setDriverToken(value: String) = _state.update { it.copy(driverToken = value) }
    fun openSettings() = _state.update { it.copy(showSettings = true) }
    fun closeSettings() = _state.update { it.copy(showSettings = false) }
    fun consumeMessage() = _state.update { it.copy(message = "") }

    fun saveAndConnect() {
        val url = _state.value.serverUrl.trim().trimEnd('/')
        val token = _state.value.driverToken.trim()
        if (url.isBlank() || token.isBlank()) {
            _state.update { it.copy(message = "Enter the server URL and driver token") }
            return
        }
        store.serverUrl = url
        store.driverToken = token
        _state.update { it.copy(serverUrl = store.serverUrl, driverToken = store.driverToken, busy = true, message = "") }
        viewModelScope.launch {
            try {
                val login = withContext(Dispatchers.IO) { api.login() }
                store.role = login.role
                if (!login.publicBaseUrl.isNullOrBlank()) store.publicBaseUrl = login.publicBaseUrl
                val listed = withContext(Dispatchers.IO) { api.listRoutes() }
                if (!listed.publicBaseUrl.isNullOrBlank()) store.publicBaseUrl = listed.publicBaseUrl
                var routeId = store.routeId
                if (routeId.isBlank() || listed.routes.none { it.id == routeId }) {
                    routeId = listed.demoRouteId ?: listed.routes.firstOrNull()?.id.orEmpty()
                    store.routeId = routeId
                }
                val route = if (routeId.isNotBlank()) {
                    withContext(Dispatchers.IO) { api.getRoute(routeId) }
                } else {
                    null
                }
                _state.update {
                    it.copy(
                        busy = false,
                        showSettings = false,
                        role = login.role,
                        routes = listed.routes,
                        routeId = routeId,
                        route = route,
                        message = "Connected as ${login.role}",
                    )
                }
            } catch (t: Throwable) {
                _state.update { it.copy(busy = false, showSettings = true, message = t.pretty()) }
            }
        }
    }

    fun refresh(showErrors: Boolean = true) {
        if (!store.isConfigured()) return
        _state.update { it.copy(busy = true) }
        viewModelScope.launch {
            try {
                val listed = withContext(Dispatchers.IO) { api.listRoutes() }
                store.role = listed.role
                if (!listed.publicBaseUrl.isNullOrBlank()) store.publicBaseUrl = listed.publicBaseUrl
                var routeId = store.routeId
                if (routeId.isBlank() || listed.routes.none { it.id == routeId }) {
                    routeId = listed.demoRouteId ?: listed.routes.firstOrNull()?.id.orEmpty()
                    store.routeId = routeId
                }
                val route = if (routeId.isNotBlank()) {
                    withContext(Dispatchers.IO) { api.getRoute(routeId) }
                } else {
                    null
                }
                _state.update {
                    it.copy(
                        busy = false,
                        role = listed.role,
                        routes = listed.routes,
                        routeId = routeId,
                        route = route,
                        codes = store.loadCodes(),
                    )
                }
            } catch (t: Throwable) {
                _state.update {
                    it.copy(busy = false, message = if (showErrors) t.pretty() else it.message)
                }
            }
        }
    }

    fun selectRoute(routeId: String) {
        store.routeId = routeId
        _state.update { it.copy(routeId = routeId, busy = true) }
        viewModelScope.launch {
            try {
                val route = withContext(Dispatchers.IO) { api.getRoute(routeId) }
                _state.update { it.copy(busy = false, route = route) }
            } catch (t: Throwable) {
                _state.update { it.copy(busy = false, message = t.pretty()) }
            }
        }
    }

    fun createRoute(title: String) {
        val name = title.trim().ifBlank { "Today's route" }
        _state.update { it.copy(busy = true) }
        viewModelScope.launch {
            try {
                val created = withContext(Dispatchers.IO) { api.createRoute(name) }
                store.routeId = created.id
                val listed = withContext(Dispatchers.IO) { api.listRoutes() }
                _state.update {
                    it.copy(busy = false, route = created, routeId = created.id, routes = listed.routes, message = "Created ${created.title}")
                }
            } catch (t: Throwable) {
                _state.update { it.copy(busy = false, message = t.pretty()) }
            }
        }
    }

    fun offerCsv(name: String?, text: String) {
        val preview = try {
            CsvParser.parseStopCsv(text)
        } catch (t: Throwable) {
            _state.update { it.copy(message = "Could not read CSV: ${t.message}") }
            return
        }
        if (preview.isEmpty()) {
            _state.update { it.copy(message = "No address rows found in that CSV") }
            return
        }
        val missing = preview.count { !it.hasCodeParts() }
        _state.update {
            it.copy(
                pendingCsvName = name ?: "stops.csv",
                pendingCsvPreviewCount = preview.size,
                pendingCsvMissingCodes = missing,
                pendingCsvText = text,
            )
        }
    }

    fun cancelCsv() = _state.update { it.copy(pendingCsvName = null, pendingCsvText = null, pendingCsvPreviewCount = 0, pendingCsvMissingCodes = 0) }

    fun confirmImport() {
        val csv = _state.value.pendingCsvText ?: return
        val routeId = store.routeId
        if (routeId.isBlank()) {
            _state.update { it.copy(message = "Pick a route first") }
            return
        }
        _state.update { it.copy(busy = true, pendingCsvName = null, pendingCsvText = null, pendingCsvMissingCodes = 0) }
        viewModelScope.launch {
            try {
                val result = withContext(Dispatchers.IO) { api.importCsv(routeId, csv) }
                val cached = result.added.map { row ->
                    val parts = row.code?.let { ApiClient.parseCodeParts(it) }
                    CachedCode(
                        stopId = row.stop.id,
                        code = row.code,
                        first = parts?.first,
                        last = parts?.last,
                        zip = parts?.zip,
                        shortId = row.stop.shortId,
                    )
                }
                store.putCodes(cached)
                val route = result.route ?: withContext(Dispatchers.IO) { api.getRoute(routeId) }
                val errNote = if (result.errors.isNotEmpty()) {
                    " ${result.errors.size} row(s) failed: " + result.errors.joinToString("; ") { "${it.address}: ${it.error}" }
                } else {
                    ""
                }
                val missingCodes = result.added.count { TextValues.clean(it.code) == null }
                val codeNote = if (missingCodes > 0) {
                    " $missingCodes stop(s) have no customer code yet. Tap New word on each and enter initials and ZIP."
                } else {
                    ""
                }
                _state.update {
                    it.copy(
                        busy = false,
                        route = route,
                        codes = store.loadCodes(),
                        message = "Imported ${result.added.size} stop(s).$codeNote$errNote",
                    )
                }
            } catch (t: Throwable) {
                _state.update { it.copy(busy = false, message = t.pretty()) }
            }
        }
    }

    fun newWord(stop: Stop, firstOverride: String? = null, lastOverride: String? = null, zipOverride: String? = null) {
        val routeId = store.routeId
        val cached = store.getCode(stop.id)
        val partsFromCode = TextValues.clean(cached?.code)?.let { ApiClient.parseCodeParts(it) }
        val first = TextValues.clean(firstOverride)
            ?: TextValues.clean(cached?.first)
            ?: partsFromCode?.first
        val last = TextValues.clean(lastOverride)
            ?: TextValues.clean(cached?.last)
            ?: partsFromCode?.last
        val zip = TextValues.clean(zipOverride)
            ?: TextValues.clean(cached?.zip)
            ?: partsFromCode?.zip
        if (first.isNullOrBlank() || last.isNullOrBlank() || zip.isNullOrBlank()) {
            _state.update { it.copy(message = "NEED_CODE_PARTS:${stop.id}") }
            return
        }
        _state.update { it.copy(busy = true) }
        viewModelScope.launch {
            try {
                val words = withContext(Dispatchers.IO) { api.words() }
                val word = words.word ?: words.words.randomOrNull()
                    ?: throw IllegalStateException("The server did not return a word")
                val result = withContext(Dispatchers.IO) {
                    api.setCode(routeId, stop.id, first, last, zip, word)
                }
                store.putCode(
                    CachedCode(
                        stopId = stop.id,
                        code = result.code,
                        first = first,
                        last = last,
                        zip = zip,
                        shortId = result.shortId ?: stop.shortId,
                    ),
                )
                _state.update {
                    it.copy(
                        busy = false,
                        route = result.route ?: it.route,
                        codes = store.loadCodes(),
                        message = "New code: ${result.code}",
                    )
                }
            } catch (t: Throwable) {
                _state.update { it.copy(busy = false, message = t.pretty()) }
            }
        }
    }

    fun toggleDone(stop: Stop) {
        val routeId = store.routeId
        val makeDone = stop.status != "done"
        _state.update { it.copy(busy = true) }
        viewModelScope.launch {
            try {
                val route = withContext(Dispatchers.IO) { api.markStop(routeId, stop.id, makeDone) }
                _state.update {
                    it.copy(
                        busy = false,
                        route = route,
                        message = if (makeDone) "Marked done" else "Marked pending",
                    )
                }
            } catch (t: Throwable) {
                _state.update { it.copy(busy = false, message = t.pretty()) }
            }
        }
    }

    fun fullLink(stop: Stop): String? {
        val shortId = stop.shortId ?: store.getCode(stop.id)?.shortId ?: return null
        val code = store.getCode(stop.id)?.code
        return ApiClient.fullCustomerLink(store.linkBase(), shortId, code)
    }

    fun shortLink(stop: Stop): String? {
        val shortId = stop.shortId ?: store.getCode(stop.id)?.shortId ?: return null
        return ApiClient.shortCustomerLink(store.linkBase(), shortId)
    }

    private fun Throwable.pretty(): String {
        return when (this) {
            is ApiException -> message ?: "Request failed ($status)"
            else -> message ?: javaClass.simpleName
        }
    }
}

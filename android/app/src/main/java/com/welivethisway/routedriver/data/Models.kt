package com.welivethisway.routedriver.data

data class LoginResult(
    val ok: Boolean,
    val role: String,
    val publicBaseUrl: String?,
    val demoRouteId: String?,
)

data class RouteSummary(
    val id: String,
    val title: String,
    val privacy: String?,
    val stopCount: Int?,
    val doneCount: Int?,
)

data class RouteListResult(
    val routes: List<RouteSummary>,
    val role: String,
    val publicBaseUrl: String?,
    val demoRouteId: String?,
)

data class DriverLocation(
    val lat: Double,
    val lng: Double,
    val heading: Double?,
    val accuracy: Double?,
    val speed: Double?,
    val updatedAt: Long?,
)

data class Stop(
    val id: String,
    val position: Int,
    val address: String?,
    val label: String?,
    val lat: Double?,
    val lng: Double?,
    val status: String,
    val doneAt: Long?,
    val hasCode: Boolean,
    val shortId: String?,
)

data class DriverRoute(
    val id: String,
    val title: String,
    val privacy: String?,
    val stops: List<Stop>,
    val location: DriverLocation?,
)

data class CachedCode(
    val stopId: String,
    val code: String?,
    val first: String?,
    val last: String?,
    val zip: String?,
    val shortId: String?,
)

data class ImportResult(
    val added: List<ImportedStop>,
    val errors: List<ImportError>,
    val route: DriverRoute?,
)

data class ImportedStop(
    val stop: Stop,
    val code: String?,
)

data class ImportError(
    val address: String?,
    val error: String,
)

data class CodeResult(
    val code: String,
    val shortId: String?,
    val path: String?,
    val route: DriverRoute?,
)

data class WordsResult(
    val word: String?,
    val words: List<String>,
)

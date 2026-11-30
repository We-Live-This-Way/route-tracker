package com.welivethisway.routedriver.data

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, message: String) : IOException(message)

class ApiClient(
    private val baseUrl: () -> String,
    private val token: () -> String,
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    private val jsonType = "application/json; charset=utf-8".toMediaType()

    fun login(): LoginResult {
        val tok = token()
        val body = JSONObject().put("token", tok)
        val obj = request("POST", "/api/login", body)
        return LoginResult(
            ok = obj.optBoolean("ok", true),
            role = obj.optString("role"),
            publicBaseUrl = obj.optionalText("publicBaseUrl"),
            demoRouteId = obj.optionalText("demoRouteId"),
        )
    }

    fun listRoutes(): RouteListResult {
        val obj = request("GET", "/api/routes")
        val routes = obj.optJSONArray("routes") ?: JSONArray()
        val list = buildList {
            for (i in 0 until routes.length()) {
                val r = routes.getJSONObject(i)
                add(
                    RouteSummary(
                        id = r.getString("id"),
                        title = r.optString("title", r.getString("id")),
                        privacy = r.optionalText("privacy"),
                        stopCount = r.optIntOrNull("stop_count") ?: r.optIntOrNull("stopCount"),
                        doneCount = r.optIntOrNull("done_count") ?: r.optIntOrNull("doneCount"),
                    ),
                )
            }
        }
        return RouteListResult(
            routes = list,
            role = obj.optString("role"),
            publicBaseUrl = obj.optionalText("publicBaseUrl"),
            demoRouteId = obj.optionalText("demoRouteId"),
        )
    }

    fun createRoute(title: String, privacy: String = "approximate"): DriverRoute {
        val obj = request("POST", "/api/routes", JSONObject().put("title", title).put("privacy", privacy))
        return parseDriverRoute(obj)
    }

    fun getRoute(routeId: String): DriverRoute {
        return parseDriverRoute(request("GET", "/api/routes/${enc(routeId)}"))
    }

    fun importCsv(routeId: String, csv: String): ImportResult {
        val obj = request(
            "POST",
            "/api/routes/${enc(routeId)}/stops/import",
            JSONObject().put("csv", csv),
        )
        val addedArr = obj.optJSONArray("added") ?: JSONArray()
        val errArr = obj.optJSONArray("errors") ?: JSONArray()
        val added = buildList {
            for (i in 0 until addedArr.length()) {
                val row = addedArr.getJSONObject(i)
                val stopObj = row.optJSONObject("stop") ?: JSONObject()
                add(ImportedStop(stop = parseStop(stopObj), code = row.optionalText("code")))
            }
        }
        val errors = buildList {
            for (i in 0 until errArr.length()) {
                val row = errArr.getJSONObject(i)
                add(ImportError(address = row.optionalText("address"), error = row.optionalText("error") ?: "Unknown error"))
            }
        }
        val route = obj.optJSONObject("route")?.let { parseDriverRoute(it) }
        return ImportResult(added, errors, route)
    }

    fun setCode(routeId: String, stopId: String, first: String, last: String, zip: String, word: String): CodeResult {
        val body = JSONObject()
            .put("first", first)
            .put("last", last)
            .put("zip", zip)
            .put("word", word)
        val obj = request("POST", "/api/routes/${enc(routeId)}/stops/${enc(stopId)}/code", body)
        return CodeResult(
            code = obj.getString("code"),
            shortId = obj.optionalText("shortId"),
            path = obj.optionalText("path"),
            route = obj.optJSONObject("route")?.let { parseDriverRoute(it) },
        )
    }

    fun markStop(routeId: String, stopId: String, done: Boolean): DriverRoute {
        val status = if (done) "done" else "pending"
        val obj = request(
            "PATCH",
            "/api/routes/${enc(routeId)}/stops/${enc(stopId)}",
            JSONObject().put("status", status),
        )
        return obj.optJSONObject("route")?.let { parseDriverRoute(it) }
            ?: getRoute(routeId)
    }

    fun postLocation(
        routeId: String,
        lat: Double,
        lng: Double,
        heading: Double?,
        accuracy: Double?,
        speed: Double?,
    ) {
        val body = JSONObject().put("lat", lat).put("lng", lng)
        if (heading != null && !heading.isNaN()) body.put("heading", heading)
        if (accuracy != null && !accuracy.isNaN()) body.put("accuracy", accuracy)
        if (speed != null && !speed.isNaN()) body.put("speed", speed)
        request("POST", "/api/routes/${enc(routeId)}/location", body)
    }

    fun words(): WordsResult {
        val obj = request("GET", "/api/words")
        val arr = obj.optJSONArray("words") ?: JSONArray()
        val list = buildList {
            for (i in 0 until arr.length()) add(arr.getString(i))
        }
        return WordsResult(word = obj.optionalText("word"), words = list)
    }

    private fun request(method: String, path: String, json: JSONObject? = null): JSONObject {
        val root = baseUrl().trim().trimEnd('/')
        if (root.isBlank()) throw ApiException(0, "Set the server URL first")
        val url = root + path
        val builder = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .header("Authorization", "Bearer ${token()}")
            .header("X-Driver-Token", token())
        if (json != null) {
            builder.method(method, json.toString().toRequestBody(jsonType))
            builder.header("Content-Type", "application/json; charset=utf-8")
        } else {
            builder.method(method, if (method == "GET" || method == "DELETE") null else "".toRequestBody(jsonType))
        }
        client.newCall(builder.build()).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                val msg = try {
                    JSONObject(text).optString("error").ifBlank { text }
                } catch (_: Exception) {
                    text.ifBlank { "HTTP ${resp.code}" }
                }
                throw ApiException(resp.code, msg)
            }
            if (text.isBlank()) return JSONObject()
            return JSONObject(text)
        }
    }

    private fun parseDriverRoute(obj: JSONObject): DriverRoute {
        val stopsArr = obj.optJSONArray("stops") ?: JSONArray()
        val stops = buildList {
            for (i in 0 until stopsArr.length()) add(parseStop(stopsArr.getJSONObject(i)))
        }
        val loc = obj.optJSONObject("location")
        return DriverRoute(
            id = obj.getString("id"),
            title = obj.optString("title", obj.getString("id")),
            privacy = obj.optionalText("privacy"),
            stops = stops,
            location = loc?.let {
                if (!it.has("lat") || !it.has("lng")) null
                else DriverLocation(
                    lat = it.getDouble("lat"),
                    lng = it.getDouble("lng"),
                    heading = it.optDoubleOrNull("heading"),
                    accuracy = it.optDoubleOrNull("accuracy"),
                    speed = it.optDoubleOrNull("speed"),
                    updatedAt = it.optLongOrNull("updated_at") ?: it.optLongOrNull("updatedAt"),
                )
            },
        )
    }

    private fun parseStop(obj: JSONObject): Stop {
        return Stop(
            id = obj.getString("id"),
            position = obj.optInt("position", obj.optInt("n", 0)),
            address = obj.optionalText("address"),
            label = obj.optionalText("label"),
            lat = obj.optDoubleOrNull("lat"),
            lng = obj.optDoubleOrNull("lng"),
            status = obj.optString("status", "pending"),
            doneAt = obj.optLongOrNull("done_at") ?: obj.optLongOrNull("doneAt"),
            hasCode = obj.optBoolean("hasCode", false),
            shortId = obj.optionalText("shortId") ?: obj.optionalText("short_id"),
        )
    }

    companion object {
        fun fullCustomerLink(base: String, shortId: String, code: String?): String {
            val root = base.trim().trimEnd('/')
            val url = "$root/t/$shortId"
            return if (!code.isNullOrBlank()) "$url#$code" else url
        }

        fun shortCustomerLink(base: String, shortId: String): String {
            return "${base.trim().trimEnd('/')}/t/$shortId"
        }

        /** JD33431CAT -> first, last, zip, word */
        fun parseCodeParts(code: String): CodeParts? {
            val n = code.uppercase().replace(Regex("[\\s-]+"), "")
            val m = Regex("^([A-Z])([A-Z])(\\d{5})([A-Z]{3})$").matchEntire(n) ?: return null
            return CodeParts(m.groupValues[1], m.groupValues[2], m.groupValues[3], m.groupValues[4])
        }
    }
}

data class CodeParts(val first: String, val last: String, val zip: String, val word: String)

private fun enc(s: String): String = java.net.URLEncoder.encode(s, Charsets.UTF_8.name()).replace("+", "%20")

private fun JSONObject.optDoubleOrNull(key: String): Double? {
    if (!has(key) || isNull(key)) return null
    val v = optDouble(key, Double.NaN)
    return if (v.isNaN()) null else v
}

private fun JSONObject.optLongOrNull(key: String): Long? {
    if (!has(key) || isNull(key)) return null
    return try {
        getLong(key)
    } catch (_: Exception) {
        null
    }
}

private fun JSONObject.optIntOrNull(key: String): Int? {
    if (!has(key) || isNull(key)) return null
    return try {
        getInt(key)
    } catch (_: Exception) {
        null
    }
}


/** Treats missing, JSON null, and the literal text "null" as absent. */
private fun JSONObject.optionalText(key: String): String? {
    if (!has(key) || isNull(key)) return null
    val raw = opt(key)
    if (raw == null || raw == JSONObject.NULL) return null
    return TextValues.clean(raw.toString())
}

package com.welivethisway.routedriver.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import org.json.JSONObject

/**
 * Driver token, server URL, selected route, and the last-known plaintext
 * customer codes (the server only stores hashes).
 */
class SecureStore(context: Context) {
    private val prefs: SharedPreferences

    init {
        val app = context.applicationContext
        val masterKey = MasterKey.Builder(app)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        prefs = EncryptedSharedPreferences.create(
            app,
            PREFS_NAME,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    var serverUrl: String
        get() = prefs.getString(KEY_SERVER, "")?.trim().orEmpty()
        set(value) = prefs.edit().putString(KEY_SERVER, value.trim().trimEnd('/')).apply()

    var driverToken: String
        get() = prefs.getString(KEY_TOKEN, "")?.trim().orEmpty()
        set(value) = prefs.edit().putString(KEY_TOKEN, value.trim()).apply()

    var routeId: String
        get() = prefs.getString(KEY_ROUTE, "")?.orEmpty() ?: ""
        set(value) = prefs.edit().putString(KEY_ROUTE, value).apply()

    var role: String
        get() = prefs.getString(KEY_ROLE, "")?.orEmpty() ?: ""
        set(value) = prefs.edit().putString(KEY_ROLE, value).apply()

    var publicBaseUrl: String
        get() = prefs.getString(KEY_PUBLIC_BASE, "")?.trim()?.trimEnd('/') ?: ""
        set(value) {
            val cleaned = value.trim().trimEnd('/')
            // A loopback URL is only useful on this machine, never as a customer link.
            if (isLoopbackUrl(cleaned)) return
            prefs.edit().putString(KEY_PUBLIC_BASE, cleaned).apply()
        }

    var lastSentAt: Long
        get() = prefs.getLong(KEY_LAST_SENT, 0L)
        set(value) = prefs.edit().putLong(KEY_LAST_SENT, value).apply()

    var lastError: String
        get() = prefs.getString(KEY_LAST_ERROR, "")?.orEmpty() ?: ""
        set(value) = prefs.edit().putString(KEY_LAST_ERROR, value).apply()

    fun linkBase(): String {
        val pub = publicBaseUrl
        if (pub.isNotBlank() && !isLoopbackUrl(pub)) return pub
        return serverUrl
    }

    companion object {
        private const val PREFS_NAME = "route_driver_secure"
        private const val KEY_SERVER = "server_url"
        private const val KEY_TOKEN = "driver_token"
        private const val KEY_ROUTE = "route_id"
        private const val KEY_ROLE = "role"
        private const val KEY_PUBLIC_BASE = "public_base"
        private const val KEY_LAST_SENT = "last_sent"
        private const val KEY_LAST_ERROR = "last_error"
        private const val KEY_CODES = "codes"

        fun isLoopbackUrl(url: String): Boolean {
            val lower = url.lowercase()
            return lower.contains("://127.0.0.1") ||
                lower.contains("://localhost") ||
                lower.contains("://[::1]") ||
                lower.contains("://0.0.0.0")
        }
    }

    fun putCode(cached: CachedCode) {
        val all = loadCodes().toMutableMap()
        val cleaned = cached.cleaned()
        if (cleaned.code == null && cleaned.first == null && cleaned.last == null && cleaned.zip == null && cleaned.shortId == null) {
            all.remove(cached.stopId)
        } else {
            all[cached.stopId] = cleaned
        }
        saveCodes(all)
    }

    fun putCodes(items: Collection<CachedCode>) {
        val all = loadCodes().toMutableMap()
        for (item in items) {
            val cleaned = item.cleaned()
            if (cleaned.code == null && cleaned.first == null && cleaned.last == null && cleaned.zip == null && cleaned.shortId == null) {
                all.remove(item.stopId)
            } else {
                all[item.stopId] = cleaned
            }
        }
        saveCodes(all)
    }

    fun getCode(stopId: String): CachedCode? = loadCodes()[stopId]

    fun loadCodes(): Map<String, CachedCode> {
        val raw = prefs.getString(KEY_CODES, "{}") ?: "{}"
        val obj = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return emptyMap()
        }
        val out = mutableMapOf<String, CachedCode>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val id = keys.next()
            val row = obj.optJSONObject(id) ?: continue
            out[id] = CachedCode(
                stopId = id,
                code = TextValues.clean(row.optString("code")),
                first = TextValues.clean(row.optString("first")),
                last = TextValues.clean(row.optString("last")),
                zip = TextValues.clean(row.optString("zip")),
                shortId = TextValues.clean(row.optString("shortId")),
            )
        }
        return out
    }

    fun clearCode(stopId: String) {
        val all = loadCodes().toMutableMap()
        all.remove(stopId)
        saveCodes(all)
    }

    private fun saveCodes(all: Map<String, CachedCode>) {
        val obj = JSONObject()
        for ((id, c) in all) {
            val row = JSONObject()
            if (c.code != null) row.put("code", c.code)
            if (c.first != null) row.put("first", c.first)
            if (c.last != null) row.put("last", c.last)
            if (c.zip != null) row.put("zip", c.zip)
            if (c.shortId != null) row.put("shortId", c.shortId)
            obj.put(id, row)
        }
        prefs.edit().putString(KEY_CODES, obj.toString()).apply()
    }

    fun isConfigured(): Boolean = serverUrl.isNotBlank() && driverToken.isNotBlank()
}

private fun CachedCode.cleaned(): CachedCode = CachedCode(
    stopId = stopId,
    code = TextValues.clean(code),
    first = TextValues.clean(first),
    last = TextValues.clean(last),
    zip = TextValues.clean(zip),
    shortId = TextValues.clean(shortId),
)

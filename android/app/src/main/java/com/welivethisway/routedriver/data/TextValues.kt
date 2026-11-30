package com.welivethisway.routedriver.data

/**
 * JSON and cache values sometimes arrive as the literal text "null"
 * (Android's JSONObject.optString does that when the field is JSON null).
 */
object TextValues {
    fun clean(value: String?): String? {
        val s = value?.trim().orEmpty()
        if (
            s.isEmpty() ||
            s.equals("null", ignoreCase = true) ||
            s.equals("undefined", ignoreCase = true) ||
            s.equals("n/a", ignoreCase = true)
        ) {
            return null
        }
        return s
    }

    fun codeLabel(code: String?, hasCode: Boolean): String {
        val cleaned = clean(code)
        return when {
            cleaned != null -> cleaned
            hasCode -> "Code set on server — tap New word to make a visible one"
            else -> "No customer code yet — tap New word"
        }
    }
}

package com.welivethisway.routedriver.data

/**
 * Minimal RFC-style CSV parser plus stop-column mapping.
 * Mirrors /workspace/route-map/lib/csv.mjs so a file that works on the
 * driver web page also previews the same way in this app. The server still
 * parses the uploaded text itself.
 */
object CsvParser {
    fun parseCsv(text: String): List<List<String>> {
        val rows = mutableListOf<List<String>>()
        val src = text.removePrefix("\uFEFF")
        val row = mutableListOf<String>()
        val field = StringBuilder()
        var inQuotes = false
        var i = 0
        while (i < src.length) {
            val c = src[i]
            if (inQuotes) {
                if (c == '"') {
                    if (i + 1 < src.length && src[i + 1] == '"') {
                        field.append('"')
                        i++
                    } else {
                        inQuotes = false
                    }
                } else {
                    field.append(c)
                }
            } else if (c == '"') {
                inQuotes = true
            } else if (c == ',') {
                row.add(field.toString())
                field.clear()
            } else if (c == '\n' || c == '\r') {
                if (c == '\r' && i + 1 < src.length && src[i + 1] == '\n') i++
                row.add(field.toString())
                field.clear()
                if (row.any { it.trim().isNotEmpty() }) rows.add(row.toList())
                row.clear()
            } else {
                field.append(c)
            }
            i++
        }
        if (inQuotes) throw IllegalArgumentException("CSV has an unclosed quote")
        row.add(field.toString())
        if (row.any { it.trim().isNotEmpty() }) rows.add(row.toList())
        return rows
    }

    data class StopRow(
        val address: String,
        val first: String,
        val last: String,
        val initials: String,
        val zip: String,
        val order: String,
    ) {
        fun hasCodeParts(): Boolean {
            val letters = initials.filter { it.isLetter() }
            val hasInitials =
                (first.filter { it.isLetter() }.isNotEmpty() && last.filter { it.isLetter() }.isNotEmpty()) ||
                    letters.length >= 2
            val hasZip = zip.filter { it.isDigit() }.length >= 5
            return hasInitials && hasZip
        }
    }

    private val headerAliases = mapOf(
        // NOTE: "stop" is NOT an address alias — a "Stop" column is the stop
        // number/sequence (e.g. a route export with Stop,Type,Name,Street
        // Address,City,Full Address). "street_address"/"full_address" are
        // the real address columns in that format.
        "address" to listOf("address", "addr", "street_address", "full_address", "location"),
        "first" to listOf("first", "first_initial", "firstinitial", "first_name", "firstname"),
        "last" to listOf("last", "last_initial", "lastinitial", "last_name", "lastname"),
        "initials" to listOf("initials", "init", "name", "customer"),
        "zip" to listOf("zip", "zipcode", "zip_code", "postal", "postcode"),
        "order" to listOf("order", "order_number", "ordernumber", "order", "order_no", "orderid", "order_id"),
    )

    private fun normHeader(s: String): String =
        s.trim().lowercase().replace(Regex("[\\s-]+"), "_").replace("#", "")

    private fun headerMap(cells: List<String>): Map<String, Int> {
        val map = mutableMapOf<String, Int>()
        cells.forEachIndexed { i, cell ->
            val n = normHeader(cell)
            for ((key, aliases) in headerAliases) {
                if (n in aliases) map[key] = i
            }
        }
        return map
    }

    private fun looksLikeHeader(cells: List<String>): Boolean = headerMap(cells).containsKey("address")

    /** Returns rows as address + optional initials / zip / order. Header is optional. */
    fun parseStopCsv(text: String): List<StopRow> {
        val rows = parseCsv(text)
        if (rows.isEmpty()) return emptyList()
        var start = 0
        var map = mapOf("address" to 0, "first" to 1, "last" to 2, "zip" to 3, "order" to 4)
        if (looksLikeHeader(rows[0])) {
            map = headerMap(rows[0]).toMutableMap().also { if ("address" !in it) it["address"] = 0 }
            start = 1
        }
        val out = mutableListOf<StopRow>()
        for (i in start until rows.size) {
            val r = rows[i]
            fun get(k: String): String {
                val idx = map[k] ?: return ""
                return r.getOrNull(idx)?.trim().orEmpty()
            }
            val address = get("address")
            if (address.isEmpty()) continue
            out.add(
                StopRow(
                    address = address,
                    first = get("first"),
                    last = get("last"),
                    initials = get("initials"),
                    zip = get("zip"),
                    order = get("order"),
                ),
            )
        }
        return out
    }
}

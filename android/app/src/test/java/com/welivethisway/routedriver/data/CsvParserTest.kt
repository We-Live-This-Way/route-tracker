package com.welivethisway.routedriver.data

import com.google.common.truth.Truth.assertThat
import org.junit.Assert.assertThrows
import org.junit.Test

class CsvParserTest {

    @Test
    fun sampleFileWithHeader() {
        val csv = """
            address,first,last,zip,order
            "Boca Raton Museum of Art, 501 Plaza Real, Boca Raton, FL 33432",A,M,33432,2201
            "Gumbo Limbo Nature Center, 1801 N Ocean Blvd, Boca Raton, FL 33432",K,T,33432,7740
            "Sugar Sand Park, 300 S Military Trail, Boca Raton, FL 33486",R,L,33486,
        """.trimIndent()
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(3)
        assertThat(rows[0].address).startsWith("Boca Raton Museum of Art")
        assertThat(rows[0].first).isEqualTo("A")
        assertThat(rows[0].last).isEqualTo("M")
        assertThat(rows[0].zip).isEqualTo("33432")
        assertThat(rows[0].order).isEqualTo("2201")
        assertThat(rows[1].first).isEqualTo("K")
        assertThat(rows[2].zip).isEqualTo("33486")
        assertThat(rows[2].order).isEmpty()
    }

    @Test
    fun noHeaderDefaultColumnOrder() {
        val csv = """
            200 NW 2nd Ave Boca Raton FL,J,D,33431,4821
            300 S Military Trail,R,L,33486
        """.trimIndent()
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(2)
        assertThat(rows[0].address).contains("200 NW")
        assertThat(rows[0].first).isEqualTo("J")
        assertThat(rows[0].last).isEqualTo("D")
        assertThat(rows[0].zip).isEqualTo("33431")
        assertThat(rows[0].order).isEqualTo("4821")
        assertThat(rows[1].order).isEmpty()
    }

    @Test
    fun quotedCommaAndEscapedQuote() {
        val csv = """
            address,first,last,zip
            "City Hall, ""Annex"", Boca",J,D,33431
        """.trimIndent()
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(1)
        assertThat(rows[0].address).isEqualTo("City Hall, \"Annex\", Boca")
    }

    @Test
    fun initialsColumnAlias() {
        val csv = """
            location,initials,zipcode
            1 Park Ave,JD,33431
        """.trimIndent()
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(1)
        assertThat(rows[0].address).isEqualTo("1 Park Ave")
        assertThat(rows[0].initials).isEqualTo("JD")
        assertThat(rows[0].zip).isEqualTo("33431")
        assertThat(rows[0].first).isEmpty()
        assertThat(rows[0].last).isEmpty()
    }

    @Test
    fun bomAndBlankLinesSkipped() {
        val csv = "\uFEFFaddress,first,last,zip\n\n\n100 Main,A,B,33432\n   ,,,\n"
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(1)
        assertThat(rows[0].address).isEqualTo("100 Main")
    }

    @Test
    fun rowsWithoutAddressAreSkipped() {
        val csv = """
            address,first,last,zip
            ,J,D,33431
            Real place,K,T,33432
        """.trimIndent()
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(1)
        assertThat(rows[0].address).isEqualTo("Real place")
    }

    @Test
    fun unclosedQuoteThrows() {
        assertThrows(IllegalArgumentException::class.java) {
            CsvParser.parseCsv("\"oops, still open")
        }
    }

    @Test
    fun emptyInput() {
        assertThat(CsvParser.parseStopCsv("")).isEmpty()
        assertThat(CsvParser.parseStopCsv("address,first,last,zip\n")).isEmpty()
    }

    @Test
    fun crlfAndHeaderAliases() {
        val csv = "addr,first_name,last_name,postal,order_no\r\nTown Hall,C,H,33431,99\r\n"
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(1)
        assertThat(rows[0].first).isEqualTo("C")
        assertThat(rows[0].last).isEqualTo("H")
        assertThat(rows[0].zip).isEqualTo("33431")
        assertThat(rows[0].order).isEqualTo("99")
    }
}

class CustomerLinkTest {
    @Test
    fun fullAndShortLinks() {
        val full = ApiClient.fullCustomerLink("https://example.com/", "abc123xy", "JD33431CAT")
        assertThat(full).isEqualTo("https://example.com/t/abc123xy#JD33431CAT")
        val short = ApiClient.shortCustomerLink("https://example.com/", "abc123xy")
        assertThat(short).isEqualTo("https://example.com/t/abc123xy")
        val noCode = ApiClient.fullCustomerLink("https://example.com", "abc123xy", null)
        assertThat(noCode).isEqualTo("https://example.com/t/abc123xy")
    }

    @Test
    fun parseCodeParts() {
        val parts = ApiClient.parseCodeParts("jd-33431-cat")
        assertThat(parts).isNotNull()
        assertThat(parts!!.first).isEqualTo("J")
        assertThat(parts.last).isEqualTo("D")
        assertThat(parts.zip).isEqualTo("33431")
        assertThat(parts.word).isEqualTo("CAT")
        assertThat(ApiClient.parseCodeParts("nope")).isNull()
    }
}

class TextValuesTest {
    @Test
    fun treatsLiteralNullAsMissing() {
        assertThat(TextValues.clean(null)).isNull()
        assertThat(TextValues.clean("")).isNull()
        assertThat(TextValues.clean("   ")).isNull()
        assertThat(TextValues.clean("null")).isNull()
        assertThat(TextValues.clean("NULL")).isNull()
        assertThat(TextValues.clean("undefined")).isNull()
        assertThat(TextValues.clean("n/a")).isNull()
        assertThat(TextValues.clean("JD33431CAT")).isEqualTo("JD33431CAT")
    }

    @Test
    fun codeLabelForMissingAndHashedCodes() {
        assertThat(TextValues.codeLabel(null, false)).isEqualTo("No customer code yet — tap New word")
        assertThat(TextValues.codeLabel("null", false)).isEqualTo("No customer code yet — tap New word")
        assertThat(TextValues.codeLabel("  ", false)).isEqualTo("No customer code yet — tap New word")
        assertThat(TextValues.codeLabel(null, true)).isEqualTo("Code set on server — tap New word to make a visible one")
        assertThat(TextValues.codeLabel("null", true)).isEqualTo("Code set on server — tap New word to make a visible one")
        assertThat(TextValues.codeLabel("JD33431CAT", false)).isEqualTo("JD33431CAT")
        assertThat(TextValues.codeLabel("JD33431CAT", true)).isEqualTo("JD33431CAT")
    }
}

class AddressOnlyCsvTest {
    @Test
    fun addressOnlyHeaderDoesNotInventCodeParts() {
        val csv = """
            address
            Boca Raton Museum of Art, 501 Plaza Real, Boca Raton, FL 33432
            Gumbo Limbo Nature Center, 1801 N Ocean Blvd, Boca Raton, FL 33432
        """.trimIndent()
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(2)
        assertThat(rows.all { !it.hasCodeParts() }).isTrue()
        assertThat(rows[0].first).isEmpty()
        assertThat(rows[0].zip).isEmpty()
    }

    @Test
    fun completeRowsHaveCodeParts() {
        val csv = """
            address,first,last,zip
            "Boca Raton Museum of Art, 501 Plaza Real, Boca Raton, FL 33432",A,M,33432
        """.trimIndent()
        val rows = CsvParser.parseStopCsv(csv)
        assertThat(rows).hasSize(1)
        assertThat(rows[0].hasCodeParts()).isTrue()
    }
}

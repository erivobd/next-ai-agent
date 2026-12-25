package com.erivobd.motionstudio.data

import androidx.compose.ui.graphics.Color

data class SrtWord(
    val index: Int,
    val start: Double,
    val end: Double,
    val text: String
)

data class SceneVariant(
    val templateId: String,
    val params: Map<String, String>,
    val mediaPath: String? = null
)

data class LoomScene(
    val id: String,
    val startSec: Double,
    val endSec: Double,
    val templateId: String,
    val params: Map<String, String>,
    val mediaPath: String? = null,
    val alt: SceneVariant? = null,
    val useAlt: Boolean = false
) {
    val activeTemplateId: String
        get() = if (useAlt && alt != null) alt.templateId else templateId
    val activeParams: Map<String, String>
        get() = if (useAlt && alt != null) alt.params else params
    val editorialTemplate: String get() = activeParams["template"] ?: "editorial"
    val editorialTone: String get() = activeParams["tone"] ?: "white"
    val editorialKicker: String? get() = activeParams["kicker"]
    val archiveLabel: String? get() = activeParams["archiveLabel"]
    val sourceCredit: String? get() = activeParams["credit"]
    val editorialDataJson: String? get() = activeParams["data"]
}

data class ParsedLoomProject(
    val projectId: String,
    val words: List<SrtWord>,
    val scenes: List<LoomScene>,
    val durationSec: Double,
    val errors: List<String>
)

data class EditingStyle(
    val id: String,
    val name: String,
    val bnName: String,
    val badge: String,
    val sampleText: String,
    val bgStart: Color,
    val bgEnd: Color,
    val cardBg: Color,
    val cardText: Color,
    val accent: Color
)

object StudioCatalog {
    val styles: List<EditingStyle> = listOf(
        EditingStyle("bizgist-editorial", "BizGist Editorial", "বিজগিস্ট ডকু", "Flagship Editorial", "সময় মাত্র ৪ মাস", Color(0xFF18222B), Color(0xFF080B0D), Color(0xFF111820), Color(0xFFFFFFFF), Color(0xFFEAB308)),
        EditingStyle("vox-editorial", "Vox Editorial", "ভক্স এডিটোরিয়াল", "Editorial", "তথ্যের আড়ালে আসল গল্প", Color(0xFF24211A), Color(0xFF080A0B), Color(0xFF171A19), Color(0xFFF8F4E8), Color(0xFFF5D547)),
        EditingStyle("lemmino-noir", "LEMMiNO Noir", "লেমিনো নোয়ার", "Cinematic Noir", "নীরবতার পেছনের রহস্য", Color(0xFF17191D), Color(0xFF020304), Color(0xFF101114), Color(0xFFFFFFFF), Color(0xFFE8E8E8)),
        EditingStyle("magnates-cinema", "Magnates Cinema", "ম্যাগনেটস সিনেমা", "Dark Gold", "একটি সাম্রাজ্যের উত্থান", Color(0xFF302315), Color(0xFF090607), Color(0xFF1A1110), Color(0xFFFFF8E8), Color(0xFFF5B841)),
        EditingStyle("kurz-motion", "Kurz Motion", "কুর্জ মোশন", "Motion Graphics", "বিজ্ঞানের অজানা জগৎ", Color(0xFF171B50), Color(0xFF050817), Color(0xFF111A3A), Color(0xFFF5F7FF), Color(0xFF8BE9FD)),
        EditingStyle("fern-investigative", "Fern Thriller", "ফার্ন থ্রিলার", "Investigative", "একটি অমীমাংসিত ঘটনা", Color(0xFF123236), Color(0xFF031315), Color(0xFF0B2528), Color(0xFFF4F2E9), Color(0xFFD7A45B)),
        EditingStyle("second-look-classic", "Clean Bangla Docu", "ক্লিন বাংলা ডকু", "Clean Documentary", "সত্যের খোঁজে", Color(0xFF252525), Color(0xFF080808), Color(0xFF151515), Color(0xFFFFFFFF), Color(0xFFE8B84B))
    )

    private val fallbackStyle = EditingStyle(
        "bizgist-editorial", "BizGist Editorial", "বিজগিস্ট ডকু", "Flagship Editorial",
        "সত্যের খোঁজে", Color(0xFF252525), Color(0xFF080808), Color(0xFF151515),
        Color(0xFFFFFFFF), Color(0xFFE8B84B)
    )

    fun styleById(id: String): EditingStyle =
        styles.firstOrNull { it.id == when (id) { "documentary-pro" -> "second-look-classic"; "editorial-vox" -> "vox-editorial"; "creator-pop" -> "second-look-classic"; else -> id } }
            ?: styles.firstOrNull()
            ?: fallbackStyle

    val demoLoom: String = """
        @SRT
        0.000 0.450 সকালে
        0.450 0.920 ঘুম
        0.920 1.380 থেকে
        1.380 1.850 উঠতে
        1.850 2.350 পারেন
        2.350 2.900 না?
        3.200 3.700 এর
        3.700 4.200 ফলে
        4.200 4.800 সময়
        4.800 5.300 নষ্ট
        5.300 5.750 হয়,
        5.900 6.500 শরীর
        6.500 7.100 ক্লান্ত
        7.100 7.600 লাগে।
        7.900 8.500 ৭০
        8.500 9.100 শতাংশ
        9.100 9.650 মানুষ
        9.650 10.200 ফোন
        10.200 10.700 হাতে
        10.700 11.400 ঘুমান।
        11.700 12.250 তাই
        12.250 12.800 রাতে
        12.800 13.400 ফোন
        13.400 14.000 দূরে
        14.000 14.700 রাখুন।
        @ENDSRT
        @LOOM v1 #prj:DEMO
        S1 00:00.0-00:03.1 X401 kicker="আজকের বিষয়" title="সকালে *উঠতে* পারেন না?" stamp="সত্যি ঘটনা"
        @ALT S1 X415 kicker="সত্যি কথা" title="সকালে *উঠতে* কষ্ট হয়?"
        S2 00:03.1-00:07.7 X448 title="এতে *কী হয়*?" items=["clock:সময় নষ্ট@0.9","battery-low:শরীর ক্লান্ত@2.8"]
        @ALT S2 X451 wrong="রাত জাগা" right="আগে ঘুম"
        S3 00:07.7-00:11.6 X427 value=70 label="মানুষ ফোন হাতে ঘুমান"
        @ALT S3 X421 value="৭০%" label="মানুষ ফোন হাতে ঘুমান" sub="গবেষণার তথ্য"
        S4 00:11.6-00:15.0 X496 title="ফোন *দূরে* রাখুন" label="টিপস" icon="smartphone"
        @ALT S4 X498 title="আরও *টিপস* পেতে" button="ফলো করুন"
        @END
    """.trimIndent()
}
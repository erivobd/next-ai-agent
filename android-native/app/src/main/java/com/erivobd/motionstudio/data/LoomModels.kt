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
        EditingStyle("documentary-pro", "Documentary Pro", "ডকুমেন্টারি প্রো", "Video + AI + Motion", "তথ্যের আড়ালে আসল গল্প", Color(0xFF2A1014), Color(0xFF09090B), Color(0xFF171114), Color(0xFFF8F4F1), Color(0xFFDC2626)),
        EditingStyle("poster-collage", "Poster Collage", "পোস্টার কোলাজ", "X401–X500", "৩০ দিনে বই পড়ার অভ্যাস", Color(0xFF991B1B), Color(0xFF560909), Color(0xFFF6F0DF), Color(0xFF111111), Color(0xFFDC2626)),
        EditingStyle("editorial-vox", "Second Look Editorial", "সেকেন্ড লুক এডিটোরিয়াল", "Vox / Archival", "আসল সত্যটা কী?", Color(0xFF1E293B), Color(0xFF020617), Color(0xFFFAF8F2), Color(0xFF0F172A), Color(0xFFFACC15)),
        EditingStyle("dark-tech", "Dark Tech / AI", "ডার্ক টেক / AI", "Cyber Grid", "AI কীভাবে কাজ করে?", Color(0xFF0F2942), Color(0xFF02040A), Color(0xFF0F172A), Color(0xFFF8FAFC), Color(0xFF06B6D4)),
        EditingStyle("minimal-swiss", "Minimal Swiss", "সুইস মিনিমাল", "Clean Grid", "কম জিনিস, বেশি জীবন", Color(0xFFF4F4F0), Color(0xFFE5E5DF), Color(0xFFFFFFFF), Color(0xFF111111), Color(0xFFE11D48)),
        EditingStyle("neon-cyber", "Neon Cyber", "নিয়ন নাইট", "Electric Glow", "রাতের শহরে নতুন ক্যাফে", Color(0xFF3B0764), Color(0xFF05020A), Color(0xFF120824), Color(0xFFFAF5FF), Color(0xFFE879F9)),
        EditingStyle("newspaper-archive", "Newspaper Archive", "খবরের কাগজ", "Broadsheet", "বিশেষ প্রতিবেদন ১৯৭১", Color(0xFFE7DCC6), Color(0xFFB8A482), Color(0xFFF6EFE0), Color(0xFF1C1917), Color(0xFF991B1B)),
        EditingStyle("kinetic-gold", "Kinetic Gold", "ব্ল্যাক গোল্ড", "Luxury Dark", "সময়ের সেরা উপহার", Color(0xFF272219), Color(0xFF050504), Color(0xFF14120E), Color(0xFFFAF7F0), Color(0xFFD4AF37)),
        EditingStyle("chalkboard-edu", "Chalkboard Explainer", "ব্ল্যাকবোর্ড", "Education", "আকাশ নীল কেন?", Color(0xFF1E4638), Color(0xFF0A1813), Color(0xFF0D1F19), Color(0xFFF8FAF8), Color(0xFFFACC15)),
        EditingStyle("whiteboard-clean", "Whiteboard Studio", "হোয়াইটবোর্ড", "Marker Look", "ছোট ব্যবসা বড় করুন", Color(0xFFFFFFFF), Color(0xFFEEF2FF), Color(0xFFFFFFFF), Color(0xFF0F172A), Color(0xFF4F46E5)),
        EditingStyle("kinetic-pop", "Creator Kinetic Pop", "ক্রিয়েটর পপ", "Shorts Viral", "ছুটির ঘণ্টা!", Color(0xFF312E81), Color(0xFF4C1D95), Color(0xFFFFFFFF), Color(0xFF0F172A), Color(0xFFF97316))
    )

    fun styleById(id: String): EditingStyle = styles.firstOrNull { it.id == id } ?: styles.first()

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
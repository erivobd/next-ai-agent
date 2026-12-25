package com.erivobd.motionstudio.data

import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt

object LoomParser {
    private val srtRegex = Regex("""^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(.+)$""")
    private val sceneRegex = Regex("""^(S\d+)\s+([0-9:.]+)-([0-9:.]+)\s+([A-Z]\d+)\s*(.*)$""")
    private val altRegex = Regex("""^@ALT\s+(S\d+)\s+([A-Z]\d+)\s*(.*)$""")
    private val paramRegex = Regex("""([a-zA-Z0-9_]+)\s*=\s*(\[(?:[^\]"\\]|"(?:\\.|[^"\\])*")*\]|"(?:\\.|[^"\\])*"|\S+)""")
    private val prjRegex = Regex("""#prj:([A-Za-z0-9_-]+)""")

    fun parseTimeToSec(raw: String): Double {
        val cleaned = raw.trim()
        if (cleaned.contains(":")) {
            val parts = cleaned.split(":").mapNotNull { it.toDoubleOrNull() }
            if (parts.size == 2) return parts[0] * 60.0 + parts[1]
            if (parts.size == 3) return parts[0] * 3600.0 + parts[1] * 60.0 + parts[2]
        }
        return cleaned.toDoubleOrNull() ?: 0.0
    }

    private fun parseParams(str: String): Map<String, String> {
        val map = linkedMapOf<String, String>()
        paramRegex.findAll(str).forEach { m ->
            val key = m.groupValues[1]
            var v = m.groupValues[2].trim()
            if (v.startsWith("\"") && v.endsWith("\"") && v.length >= 2) {
                v = v.substring(1, v.length - 1).replace("\\\"", "\"")
            }
            map[key] = v
        }
        return map
    }

    fun parse(rawInput: String): ParsedLoomProject {
        val cleaned = rawInput
            .replace(Regex("""^```[a-zA-Z]*\r?\n?""", RegexOption.MULTILINE), "")
            .replace(Regex("""```$""", RegexOption.MULTILINE), "")
            .trim()

        val words = mutableListOf<SrtWord>()
        val scenes = mutableListOf<LoomScene>()
        val errors = mutableListOf<String>()
        var projectId = "DEMO"
        var mode = 0 // 0=none, 1=srt, 2=loom
        val pendingEditorial = linkedMapOf<String, String>()

        for (rawLine in cleaned.lines()) {
            val line = rawLine.trim()
            if (line.isEmpty() || line.startsWith("#")) continue
            when {
                line == "@SRT" -> mode = 1
                line == "@ENDSRT" -> mode = 0
                line.startsWith("@LOOM") -> {
                    mode = 2
                    prjRegex.find(line)?.let { projectId = it.groupValues[1] }
                }
                line == "@END" || line == "@MORE" -> mode = 0
                mode == 1 -> {
                    val pipe = line.split('|', limit = 3)
                    if (pipe.size == 3) {
                        words.add(SrtWord(
                            index = words.size,
                            start = parseTimeToSec(pipe[0]),
                            end = parseTimeToSec(pipe[1]),
                            text = pipe[2].trim()
                        ))
                    } else {
                        srtRegex.matchEntire(line)?.let { m ->
                            words.add(SrtWord(
                                index = words.size,
                                start = parseTimeToSec(m.groupValues[1]),
                                end = parseTimeToSec(m.groupValues[2]),
                                text = m.groupValues[3].trim()
                            ))
                        }
                    }
                }
                mode == 2 -> {
                    if (line.startsWith("@STYLE") || line.startsWith("@NEED")) continue
                    val directiveKey = when {
                        line.startsWith("@TEMPLATE ") -> "template"
                        line.startsWith("@TONE ") -> "tone"
                        line.startsWith("@KICKER ") -> "kicker"
                        line.startsWith("@ARCHIVE_LABEL ") -> "archiveLabel"
                        line.startsWith("@CREDIT ") -> "credit"
                        line.startsWith("@DATA ") -> "data"
                        else -> null
                    }
                    if (directiveKey != null) {
                        val rawValue = line.substringAfter(' ').trim().removePrefix("\"").removeSuffix("\"")
                        val lastIndex = scenes.lastIndex
                        if (lastIndex >= 0) scenes[lastIndex] = scenes[lastIndex].copy(params = scenes[lastIndex].params + (directiveKey to rawValue))
                        else pendingEditorial[directiveKey] = rawValue
                        continue
                    }
                    if (line.startsWith("@ALT")) {
                        val pipeLine = line.removePrefix("@ALT").trim().removePrefix("|")
                        val pipe = pipeLine.split('|', limit = 6)
                        if (pipe.size >= 6) {
                            val targetId = pipe[0].trim()
                            val idx = scenes.indexOfFirst { it.id.equals(targetId, ignoreCase = true) }
                            if (idx >= 0) {
                                val mediaPath = pipe[5].trim().takeIf { it.isNotBlank() }
                                scenes[idx] = scenes[idx].copy(alt = SceneVariant(
                                    templateId = pipe[1].trim(),
                                    mediaPath = mediaPath,
                                    params = mapOf("title" to pipe[2].trim(), "sub" to pipe[3].trim(), "extra" to pipe[4].trim()) +
                                        (mediaPath?.let { mapOf("mediaPath" to it) } ?: emptyMap())
                                ))
                            }
                        } else {
                            altRegex.matchEntire(line)?.let { m ->
                                val targetId = m.groupValues[1]
                                val idx = scenes.indexOfFirst { it.id == targetId }
                                if (idx >= 0) scenes[idx] = scenes[idx].copy(
                                    alt = SceneVariant(templateId = m.groupValues[2], params = parseParams(m.groupValues[3]))
                                )
                            }
                        }
                        continue
                    }
                    val pipe = line.split('|', limit = 8)
                    if (pipe.size >= 8) {
                        val id = pipe[0].trim()
                        val start = parseTimeToSec(pipe[1])
                        val end = parseTimeToSec(pipe[2])
                        val templateId = pipe[3].trim()
                        val headline = pipe[4].trim()
                        val subtext = pipe[5].trim()
                        val extra = pipe[6].trim()
                        val mediaPath = pipe[7].trim().takeIf { it.isNotBlank() }
                        if (end > start) scenes.add(LoomScene(
                            id = id, startSec = start, endSec = end, templateId = templateId,
                            params = pendingEditorial.toMap() + mapOf("title" to headline, "sub" to subtext, "extra" to extra) +
                                (mediaPath?.let { mapOf("mediaPath" to it) } ?: emptyMap()),
                            mediaPath = mediaPath
                        ))
                        pendingEditorial.clear()
                    } else {
                        sceneRegex.matchEntire(line)?.let { m ->
                            val start = parseTimeToSec(m.groupValues[2])
                            val end = parseTimeToSec(m.groupValues[3])
                            if (end > start) scenes.add(LoomScene(
                                id = m.groupValues[1], startSec = start, endSec = end,
                                templateId = m.groupValues[4], params = pendingEditorial.toMap() + parseParams(m.groupValues[5])
                            ))
                            pendingEditorial.clear()
                        }
                    }
                }
            }
        }

        if (scenes.isEmpty()) {
            errors.add("সঠিক @LOOM সিন পাওয়া যায়নি।")
        }

        val maxScene = scenes.maxOfOrNull { it.endSec } ?: 0.0
        val maxWord = words.maxOfOrNull { it.end } ?: 0.0
        return ParsedLoomProject(
            projectId = projectId,
            words = words,
            scenes = scenes,
            durationSec = max(max(maxScene, maxWord), 5.0),
            errors = errors
        )
    }

    fun buildDirectorPrompt(
        durationSec: Double,
        styleName: String,
        projectId: String = "MS01",
        scriptHint: String = ""
    ): String {
        val dur = String.format(Locale.US, "%.1f", durationSec)
        val targetScenes = max(2, (durationSec / 3.2).roundToInt())
        val base = """
            You are the DIRECTOR of a motion-graphics explainer video. The user has ATTACHED THE VOICE-OVER AUDIO ($dur seconds, Bangla / বাংলা).
            Reply with ONE code block (```text ... ```) and nothing before or after it.
            Inside it: PART 1 (@SRT ... @ENDSRT), then PART 2 (@LOOM v1 #prj:$projectId ... @END).

            PART 1 — EVERY SPOKEN WORD WITH ITS TIME:
            - ONE LINE PER WORD: start end word (plain seconds with 3 decimals, e.g. 0.415 0.902 ব্যবহার).
            - Cover 0.000 to $dur seconds accurately without skipping or reordering any word.

            PART 2 — SCENE PLAN ($styleName STYLE):
            - Cover 00:00.0 to ${dur}s in about $targetScenes scenes (2–5s each, no gaps, no overlaps).
            - Keep on-screen text short (2–5 Bangla words). Mark ONE key word with *stars* to highlight.
            - Right after EVERY scene line, add one backup line: @ALT S<n> <DIFFERENT_ID> params...

            EDITORIAL DIRECTIVES (place after each scene line):
            @TEMPLATE editorial|dot-matrix|comparison-bars|route-map|stamp-debunk
            @TONE white|gold|crimson
            @KICKER "short kicker"
            @ARCHIVE_LABEL "archival context"
            @CREDIT "source credit"
            @DATA {"total":1000,"highlight":125} or the template-specific JSON payload.

            ALLOWED TEMPLATES:
            X401|title,kicker,stamp|Opening headline
            X402|title,no,sub|Chapter/step
            X408|title,cover|Reveal truth
            X415|title,kicker|Question card
            X421|value,label,sub|Big number stat
            X427|value,label|Percentage bar
            X433|value,label,sub|Money/Taka stat
            X448|items,title|Icon list [icon:label@sec]
            X451|wrong,right|Wrong vs Right
            X452|before,after|Before vs After
            X481|icon,label,sub|Big icon spotlight
            X496|title,label,icon|Tip / advice card
            X498|title,button|Follow / CTA outro
            X500|title,sub,stamp|Final goodbye
        """.trimIndent()
        return if (scriptHint.isNotBlank()) {
            "$base\n\nUSER SCRIPT REFERENCE:\n${scriptHint.trim()}"
        } else {
            base
        }
    }

    fun buildDocumentaryZipPrompt(styleName: String, aspectRatio: String, scriptHint: String = "", showCaptions: Boolean = true): String {
        val scriptSection = if (scriptHint.isBlank()) "" else "\\n\\nDOCUMENTARY SCRIPT / REFERENCE:\\n${scriptHint.trim()}"
        return """
You are a senior Bangla documentary film director and motion-graphics editor. The attached Bangla voice-over audio is the single source of truth.

Create a complete downloadable ZIP named project.zip, ready for MotionStudio v2.2.1.
- Include loom.txt, meta.json, audio.mp3, optional bgm.mp3 and media/.
- Transcribe every spoken word in order with millisecond-accurate start/end times in @SRT ... @ENDSRT using start|end|word.
- Create continuous @LOOM v1 scenes with sceneId|start|end|templateId|headline|subtext|extra|mediaPath and an @ALT backup for every scene.
- Media mix is mandatory: use copyright-free HD stock/archival VIDEO clips for 30–50% of scenes, sourced from Pexels, Pixabay, Wikimedia Commons, NASA, Internet Archive or equivalent public-domain/CC sources. Download and include these clips inside project.zip as media/S1.mp4, media/S2.mp4, etc., matching the scene IDs.
- For the remaining 50–70% of scenes, create distinct high-resolution AI-generated still images and include them as media/S<n>.jpg (or .png). Do not use a still image in place of an available relevant stock video for the required 30–50% video share.
- Include a copyright-free background music file named bgm.mp3 at the ZIP root. Keep the narration as audio.mp3. Ensure project.zip physically contains loom.txt, meta.json, audio.mp3, bgm.mp3, and the media/ folder with the referenced MP4/JPG assets. Never provide only URLs or instructions instead of the actual media files.
- No watermarks, repeated assets, blank media, raw template IDs, channel labels, chapter labels, or production notes on the rendered canvas.
- Choose visual direction: "$styleName". Supported styles: bizgist-editorial (BizGist flagship full-bleed cinematic editorial with archival labels, tone colors, kicker pills and data graphics), vox-editorial, lemmino-noir, magnates-cinema, kurz-motion, fern-investigative, second-look-classic.
- Default style when no style is specified: bizgist-editorial (বিজগিস্ট ডকু).
- For each scene, optionally append @TEMPLATE editorial|dot-matrix|comparison-bars|route-map|stamp-debunk, @TONE white|gold|crimson, @KICKER "short text", @ARCHIVE_LABEL "context", @CREDIT "source" and @DATA {JSON payload} lines immediately after the scene line.
- For meta.json, keep styleId/aspectRatio/showCaptions and optionally include scenes as an array or object keyed by scene ID, with template/tone/kicker/archiveLabel/credit/data fields.
- Render aspect ratio: "$aspectRatio". Captions preference: ${if (showCaptions) "ON" else "OFF"}.
- meta.json must include these required keys: {"styleId":"$styleName","aspectRatio":"$aspectRatio","showCaptions":$showCaptions}. It may also include an optional scenes array or object keyed by scene ID, with per-scene template, tone, kicker, archiveLabel, credit and data values.
- Keep all visible copy concise, natural Bengali, and synchronized to narration. The media must remain full-bleed and broadcast-ready.
$scriptSection
        """.trimIndent()
    }

}
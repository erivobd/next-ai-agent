package com.erivobd.motionstudio.data

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.FileInputStream
import java.util.zip.ZipInputStream

data class ImportedZipProject(
    val loomText: String,
    val styleId: String?,
    val aspectRatio: String?,
    val audioFile: File?,
    val bgmFile: File? = null,
    val audioDurationSec: Double?,
    val mediaFiles: Map<String, File>,
    val sourceZipFile: File? = null,
    val originalZipName: String = "MotionStudio.zip"
)

object ZipProjectImporter {
    suspend fun importZip(context: Context, uri: Uri): Result<ImportedZipProject> = withContext(Dispatchers.IO) {
        runCatching {
            val originalZipName = context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val index = cursor.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
                if (index >= 0 && cursor.moveToFirst()) cursor.getString(index) else null
            }?.takeIf { it.isNotBlank() } ?: "MotionStudio.zip"
            val sourceZip = File(context.cacheDir, "motionstudio-imported-project.zip")
            context.contentResolver.openInputStream(uri)?.use { input -> FileOutputStream(sourceZip).use { output -> input.copyTo(output, 8192) } }
                ?: error("ZIP ফাইল খোলা যায়নি")
            val workDir = File(context.cacheDir, "imported_project")
            if (workDir.exists()) workDir.deleteRecursively()
            workDir.mkdirs()
            val canonicalRoot = workDir.canonicalPath + File.separator
            FileInputStream(sourceZip).use { rawIn ->
                ZipInputStream(rawIn).use { zis ->
                    var entry = zis.nextEntry
                    while (entry != null) {
                        val outFile = File(workDir, entry.name)
                        if (!outFile.canonicalPath.startsWith(canonicalRoot)) {
                            throw SecurityException("Invalid ZIP entry path: ${entry.name}")
                        }
                        if (entry.isDirectory) outFile.mkdirs() else {
                            outFile.parentFile?.mkdirs()
                            FileOutputStream(outFile).use { fos -> zis.copyTo(fos) }
                        }
                        zis.closeEntry()
                        entry = zis.nextEntry
                    }
                }
            } ?: error("ZIP ফাইল খোলা যায়নি")
            val allFiles = workDir.walkTopDown().filter { it.isFile }.toList()
            val loomFile = allFiles.firstOrNull { it.name.equals("loom.txt", ignoreCase = true) }
                ?: error("ZIP-এর ভেতর loom.txt পাওয়া যায়নি")
            val loomText = loomFile.readText(Charsets.UTF_8)
            var styleId: String? = null
            var aspectRatio: String? = null
            var metaDurationSec: Double? = null
            allFiles.firstOrNull { it.name.equals("meta.json", ignoreCase = true) }?.let { metaFile ->
                runCatching {
                    val json = JSONObject(metaFile.readText(Charsets.UTF_8))
                    styleId = json.optString("styleId").takeIf { it.isNotBlank() }
                    aspectRatio = json.optString("aspectRatio").takeIf { it.isNotBlank() }
                    val rawDuration = json.opt("duration") ?: json.opt("durationSec")
                    metaDurationSec = when (rawDuration) {
                        is Number -> rawDuration.toDouble()
                        is String -> rawDuration.toDoubleOrNull()
                        else -> null
                    }?.takeIf { it > 0.0 }
                }
            }
            val audioFile = allFiles.firstOrNull { f ->
                val lower = f.name.lowercase()
                (lower.startsWith("audio.") || lower.startsWith("voice.")) &&
                    (lower.endsWith(".mp3") || lower.endsWith(".wav") || lower.endsWith(".m4a") || lower.endsWith(".ogg"))
            }
            val bgmFile = allFiles.firstOrNull { it.name.equals("bgm.mp3", true) || it.name.equals("bgm.wav", true) }
            var audioDurationSec: Double? = null
            if (audioFile != null) {
                val mmr = MediaMetadataRetriever()
                try {
                    mmr.setDataSource(audioFile.absolutePath)
                    val ms = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
                    if (ms != null && ms > 0) audioDurationSec = ms / 1000.0
                } catch (_: Exception) {
                } finally { runCatching { mmr.release() } }
            }
            val parsedLoom = LoomParser.parse(loomText)
            val lastSceneEnd = parsedLoom.scenes.maxOfOrNull { it.endSec }?.takeIf { it > 0.0 }
            if (audioDurationSec == null || audioDurationSec!! <= 0.0) {
                audioDurationSec = metaDurationSec ?: lastSceneEnd
            }
            if ((audioFile != null || parsedLoom.scenes.isNotEmpty()) && (audioDurationSec == null || audioDurationSec!! <= 0.0)) {
                audioDurationSec = lastSceneEnd ?: 5.0
            }

            val mediaFiles = linkedMapOf<String, File>()
            val mediaExts = setOf("jpg", "jpeg", "png", "webp", "mp4")
            for (f in allFiles) {
                val ext = f.extension.lowercase()
                if (ext in mediaExts) {
                    val base = f.nameWithoutExtension.uppercase()
                    if (base.matches(Regex("""S\d+"""))) mediaFiles[base] = f
                }
            }
            ImportedZipProject(loomText, styleId, aspectRatio, audioFile, bgmFile, audioDurationSec, mediaFiles, sourceZip, originalZipName)
        }
    }
}

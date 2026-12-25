package com.erivobd.motionstudio.data

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.util.Base64
import com.erivobd.motionstudio.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.FileNotFoundException
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.net.URL
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class RenderedVideo(val assetId: Long, val name: String, val sizeBytes: Long, val downloadUrl: String, val updatedAt: String) {
    val sizeMb: Double get() = sizeBytes.toDouble() / 1048576.0
}
data class RenderQueueJob(val jobId: String, val queueAssetId: Long, val zipUrl: String, val outputName: String)
data class RenderJobResult(val jobId: String, val video: RenderedVideo?)

object CloudRenderer {
    private const val OWNER = "erivobd"
    private const val REPO = "next-ai-agent"
    private const val API = "https://api.github.com/repos/$OWNER/$REPO"
    val defaultWorkflowUrl: String = "https://github.com/$OWNER/$REPO/actions/workflows/render-video.yml"

    private const val PREFS = "motionstudio_render_state"
    private const val ACTIVE_JOB_ID = "active_render_job_id"
    private const val ACTIVE_JOB_STARTED = "active_render_job_started_at"
    private const val MAX_RENDER_AGE_MS = 20 * 60 * 1000L

    private suspend fun <T> withNetworkRetry(
        maxAttempts: Int = 4,
        initialDelayMs: Long = 2000L,
        block: suspend () -> T
    ): T {
        var waitMs = initialDelayMs
        repeat(maxAttempts) { attempt ->
            try {
                return block()
            } catch (error: Exception) {
                val retryable = error is UnknownHostException ||
                    error is SocketTimeoutException ||
                    error is ConnectException ||
                    (error is IOException && error !is FileNotFoundException)
                if (!retryable || attempt == maxAttempts - 1) throw error
                delay(waitMs)
                waitMs *= 2
            }
        }
        error("Network retry exhausted")
    }

    private fun saveActiveJob(context: Context, jobId: String, startedAt: Long) {
        runCatching {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString(ACTIVE_JOB_ID, jobId)
                .putLong(ACTIVE_JOB_STARTED, startedAt)
                .apply()
        }
    }

    private fun clearActiveJob(context: Context) {
        runCatching {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .remove(ACTIVE_JOB_ID).remove(ACTIVE_JOB_STARTED).apply()
        }
    }

    fun getActiveRenderJob(context: Context): Pair<String, Long>? = runCatching {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val id = prefs.getString(ACTIVE_JOB_ID, null) ?: return@runCatching null
        val started = prefs.getLong(ACTIVE_JOB_STARTED, 0L)
        if (started <= 0L || System.currentTimeMillis() - started >= MAX_RENDER_AGE_MS) {
            clearActiveJob(context)
            null
        } else {
            id to started
        }
    }.getOrNull()

    suspend fun resumeActiveRender(context: Context, onStatus: (String) -> Unit = {}): RenderedVideo? {
        val active = getActiveRenderJob(context) ?: return null
        return pollRenderJob(context, active.first, active.second, onStatus)
    }

    private fun token(): String = runCatching {
        val encoded = BuildConfig.RENDER_TOKEN_B64
        if (encoded.isBlank()) throw IllegalStateException("বিল্ড টোকেন কনফিগার করা নেই")
        String(Base64.decode(encoded, Base64.DEFAULT), Charsets.UTF_8).trim().also {
            if (it.isBlank()) throw IllegalStateException("বিল্ড টোকেন কনফিগার করা নেই")
        }
    }.getOrElse { error ->
        throw IllegalStateException("Render token decode failed; check MOTIONSTUDIO_RENDER_TOKEN.", error)
    }

    private fun connection(url: String, method: String, auth: Boolean = true, readTimeoutMs: Int = 120000): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 30000
            readTimeout = readTimeoutMs
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
            setRequestProperty("User-Agent", "MotionStudio-Android")
            if (auth) setRequestProperty("Authorization", "Bearer ${token()}")
        }

    private fun responseBody(c: HttpURLConnection): String =
        (if (c.responseCode in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()

    private fun prepareProjectZip(
        context: Context,
        loomText: String,
        styleId: String,
        aspectRatio: String,
        showCaptions: Boolean = true,
        audioUri: Uri?,
        sourceZipFile: File?,
        bgmFile: File?,
        mediaFiles: Map<String, File>
    ): File {
        if (sourceZipFile?.exists() == true && sourceZipFile.length() > 0L) return sourceZipFile
        val zipFile = File(context.cacheDir, "motionstudio-project-${System.currentTimeMillis()}.zip")
        ZipOutputStream(BufferedOutputStream(FileOutputStream(zipFile))).use { zip ->
            fun addBytes(name: String, bytes: ByteArray) {
                zip.putNextEntry(ZipEntry(name))
                zip.write(bytes)
                zip.closeEntry()
            }
            addBytes("loom.txt", loomText.toByteArray(Charsets.UTF_8))
            addBytes("meta.json", JSONObject().put("styleId", styleId).put("aspectRatio", aspectRatio).put("showCaptions", showCaptions).toString(2).toByteArray(Charsets.UTF_8))
            if (audioUri != null) {
                val pathExtension = audioUri.lastPathSegment?.substringAfterLast('.', "")?.lowercase().orEmpty()
                val mimeExtension = when (context.contentResolver.getType(audioUri)?.lowercase()) {
                    "audio/wav", "audio/x-wav" -> "wav"
                    "audio/mp4", "audio/x-m4a" -> "m4a"
                    "audio/ogg" -> "ogg"
                    else -> "mp3"
                }
                val extension = pathExtension.takeIf { it.matches(Regex("[a-z0-9]{2,5}")) } ?: mimeExtension
                context.contentResolver.openInputStream(audioUri)?.use { input ->
                    zip.putNextEntry(ZipEntry("audio.$extension"))
                    input.copyTo(zip, 8192)
                    zip.closeEntry()
                } ?: throw IllegalStateException("অডিও ফাইল পড়া যায়নি")
            }
            if (bgmFile?.exists() == true) {
                zip.putNextEntry(ZipEntry("bgm.${bgmFile.extension.lowercase()}"))
                FileInputStream(bgmFile).use { it.copyTo(zip, 8192) }
                zip.closeEntry()
            }
            mediaFiles.forEach { (sceneId, file) ->
                if (file.exists() && file.isFile) {
                    zip.putNextEntry(ZipEntry("media/$sceneId.${file.extension.lowercase()}"))
                    FileInputStream(file).use { it.copyTo(zip, 8192) }
                    zip.closeEntry()
                }
            }
        }
        return zipFile
    }

    suspend fun uploadAndTriggerRender(
        context: Context,
        loomText: String,
        styleId: String,
        aspectRatio: String,
        showCaptions: Boolean = true,
        audioUri: Uri?,
        sourceZipFile: File?,
        bgmFile: File?,
        mediaFiles: Map<String, File>,
        originalZipName: String = "MotionStudio.zip",
        onStatus: (String) -> Unit,
        onUploadProgress: (Long, Long) -> Unit = { _, _ -> }
    ): RenderQueueJob = withContext(Dispatchers.IO) {
        token()
        onStatus("প্রজেক্ট ZIP প্রস্তুত হচ্ছে...")
        val zipFile = prepareProjectZip(context, loomText, styleId, aspectRatio, showCaptions, audioUri, sourceZipFile, bgmFile, mediaFiles)
        val jobStartedAt = System.currentTimeMillis()
        val jobId = "job-$jobStartedAt"
        val safeBase = originalZipName.substringAfterLast('/').substringAfterLast('\\').substringBeforeLast('.', originalZipName).replace(Regex("[^\\p{L}\\p{N}._-]+"), "-").trim('-', '.', '_').take(72).ifBlank { "MotionStudio" }
        val outputName = "$safeBase.mp4"
        val assetName = "$jobId.zip"

        onStatus("GitHub-এ ZIP আপলোড হচ্ছে...")
        val releaseUrl = "$API/releases/tags/render-queue"
        var releaseCode: Int = 0
        var releaseJson: JSONObject
        releaseJson = withNetworkRetry {
            val releaseConnection = connection(releaseUrl, "GET")
            try {
                releaseCode = releaseConnection.responseCode
                val body = responseBody(releaseConnection)
                if (releaseCode !in 200..299 && releaseCode != 404) {
                    if (releaseCode == 429 || releaseCode >= 500) throw IOException("GitHub release lookup HTTP $releaseCode")
                    throw IllegalStateException("GitHub queue release পাওয়া যায়নি: HTTP $releaseCode")
                }
                if (releaseCode == 404) JSONObject() else JSONObject(body)
            } finally { releaseConnection.disconnect() }
        }

        if (releaseCode == 404) {
            releaseJson = withNetworkRetry {
                val create = connection("$API/releases", "POST")
                try {
                    create.doOutput = true
                    create.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    val body = JSONObject().put("tag_name", "render-queue")
                        .put("name", "Render Queue (Temporary)")
                        .put("body", "Temporary upload queue for MotionStudio renders.")
                        .put("prerelease", true).toString()
                    create.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                    val code = create.responseCode
                    val response = responseBody(create)
                    if (code !in 200..299) {
                        if (code == 429 || code >= 500) throw IOException("GitHub queue release create HTTP $code")
                        throw IllegalStateException("GitHub queue release তৈরি হয়নি: HTTP $code $response")
                    }
                    JSONObject(response)
                } finally { create.disconnect() }
            }
        } else if (releaseCode !in 200..299) {
            throw IllegalStateException("GitHub queue release পাওয়া যায়নি: HTTP $releaseCode")
        }

        val uploadTemplate = releaseJson.optString("upload_url")
        if (uploadTemplate.isBlank()) throw IllegalStateException("GitHub upload URL পাওয়া যায়নি")
        val uploadUrl = uploadTemplate.substringBefore("{") + "?name=" + java.net.URLEncoder.encode(assetName, "UTF-8")
        val uploaded = withNetworkRetry {
            val upload = connection(uploadUrl, "POST", readTimeoutMs = 300000)
            upload.doOutput = true
            upload.setRequestProperty("Content-Type", "application/zip")
            upload.setFixedLengthStreamingMode(zipFile.length())
            try {
                val totalBytes = zipFile.length().coerceAtLeast(1L); var sentBytes = 0L
                onUploadProgress(0L, totalBytes)
                BufferedInputStream(FileInputStream(zipFile), 64 * 1024).use { input -> BufferedOutputStream(upload.outputStream, 64 * 1024).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) { val count = input.read(buffer); if (count < 0) break; output.write(buffer, 0, count); sentBytes += count; onUploadProgress(sentBytes.coerceAtMost(totalBytes), totalBytes) }
                    output.flush()
                } }
                val code = upload.responseCode
                val body = responseBody(upload)
                if (code !in 200..299) {
                    if (code == 429 || code >= 500) throw IOException("ZIP upload HTTP $code")
                    throw IllegalStateException("ZIP আপলোড ব্যর্থ: HTTP $code $body")
                }
                JSONObject(body)
            } finally { upload.disconnect() }
        }
        val assetId = uploaded.optLong("id", 0L)
        val zipUrl = uploaded.optString("browser_download_url")
        if (assetId <= 0L || zipUrl.isBlank()) throw IllegalStateException("আপলোডের ZIP asset তথ্য পাওয়া যায়নি")
        onStatus("কিউতে আছে...")
        withNetworkRetry {
            val dispatch = connection("$API/actions/workflows/render-video.yml/dispatches", "POST")
            try {
                dispatch.doOutput = true
                dispatch.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                val payload = JSONObject().put("ref", "main").put("inputs",
                    JSONObject().put("job_id", jobId).put("zip_url", zipUrl)
                        .put("queue_asset_id", assetId.toString()).put("style_id", styleId)
                        .put("aspect_ratio", aspectRatio).put("output_name", outputName)).toString()
                dispatch.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val dispatchCode = dispatch.responseCode
                val dispatchBody = responseBody(dispatch)
                if (dispatchCode !in 200..299) {
                    if (dispatchCode == 429 || dispatchCode >= 500) throw IOException("Workflow dispatch HTTP $dispatchCode")
                    throw IllegalStateException("Cloud render চালু হয়নি: HTTP $dispatchCode $dispatchBody")
                }
            } finally { dispatch.disconnect() }
        }
        saveActiveJob(context, jobId, jobStartedAt)
        RenderQueueJob(jobId, assetId, zipUrl, outputName)
    }

    suspend fun resolveDirectStreamUrl(video: RenderedVideo): String = withContext(Dispatchers.IO) {
        withNetworkRetry { val c = connection(API + "/releases/assets/" + video.assetId, "GET"); try { if (c.responseCode !in 200..299) throw IOException("MP4 stream URL HTTP " + c.responseCode); JSONObject(responseBody(c)).optString("browser_download_url").takeIf { it.startsWith("https://") } ?: video.downloadUrl } finally { c.disconnect() } }
    }

    suspend fun fetchRenderedVideos(): List<RenderedVideo> = withContext(Dispatchers.IO) {
        withNetworkRetry {
            val c = connection("$API/releases/tags/renders-latest", "GET", auth = false)
            try {
                if (c.responseCode !in 200..299) {
                    if (c.responseCode == 429 || c.responseCode >= 500) throw IOException("MP4 gallery HTTP ${c.responseCode}")
                    return@withNetworkRetry emptyList()
                }
                val assets = JSONObject(responseBody(c)).optJSONArray("assets") ?: return@withNetworkRetry emptyList()
                buildList {
                    for (i in 0 until assets.length()) {
                        val asset = assets.optJSONObject(i) ?: continue
                        val name = asset.optString("name")
                        val url = asset.optString("browser_download_url")
                        if (name.endsWith(".mp4", true) && url.isNotBlank()) {
                            add(RenderedVideo(asset.optLong("id"), name, asset.optLong("size"), url, asset.optString("updated_at")))
                        }
                    }
                }.sortedByDescending { it.updatedAt }
            } finally { c.disconnect() }
        }
    }

    suspend fun deleteRenderedVideo(assetId: Long): Boolean = withContext(Dispatchers.IO) {
        require(assetId > 0L) { "Invalid GitHub release asset ID" }
        withNetworkRetry {
            val c = connection("$API/releases/assets/$assetId", "DELETE")
            try {
                val code = c.responseCode
                val body = responseBody(c)
                if (code == 204 || code in 200..299) true
                else {
                    if (code == 429 || code >= 500) throw IOException("GitHub asset delete HTTP $code")
                    throw IllegalStateException("ভিডিও মুছতে ব্যর্থ: HTTP $code $body")
                }
            } finally { c.disconnect() }
        }
    }

    suspend fun deleteAllRenderedVideos(assetIds: List<Long>): Int = withContext(Dispatchers.IO) {
        var deleted = 0
        assetIds.distinct().forEach { id ->
            if (deleteRenderedVideo(id)) deleted++
        }
        deleted
    }

    suspend fun pollRenderJob(
        context: Context,
        jobId: String,
        startedAt: Long = System.currentTimeMillis(),
        onStatus: (String) -> Unit,
        onProgress: (Int, String) -> Unit = { _, _ -> },
        expectedOutputName: String? = null
    ): RenderedVideo? = withContext(Dispatchers.IO) {
        val deadline = startedAt + MAX_RENDER_AGE_MS
        var lastStatus = ""
        while (System.currentTimeMillis() < deadline) {
            try {
                val videos = fetchRenderedVideos()
                videos.firstOrNull { if (expectedOutputName.isNullOrBlank()) it.name.contains(jobId, ignoreCase = true) else it.name.equals(expectedOutputName, ignoreCase = true) }?.let {
                    clearActiveJob(context)
                    onStatus("সম্পন্ন!")
                    onProgress(100, "রেন্ডার সম্পন্ন")
                    return@withContext it
                }
                val runStatus = withNetworkRetry {
                    val runsConnection = connection("$API/actions/workflows/render-video.yml/runs?branch=main&per_page=5", "GET")
                    try {
                        val code = runsConnection.responseCode
                        if (code !in 200..299) {
                            if (code == 429 || code >= 500) throw IOException("Workflow status HTTP $code")
                            return@withNetworkRetry ""
                        }
                        val runs = JSONObject(responseBody(runsConnection)).optJSONArray("workflow_runs")
                        var status = ""; var runId = 0L
                        if (runs != null) for (i in 0 until runs.length()) { val run = runs.optJSONObject(i) ?: continue; status = run.optString("status"); runId = run.optLong("id"); if (status == "completed" && run.optString("conclusion") != "success") status = "failed"; break }
                        if (runId > 0L) runCatching {
                            val jc = connection(API + "/actions/runs/" + runId + "/jobs?per_page=20", "GET")
                            try { if (jc.responseCode in 200..299) { val jobs = JSONObject(responseBody(jc)).optJSONArray("jobs"); val steps = jobs?.optJSONObject(0)?.optJSONArray("steps"); if (steps != null && steps.length() > 0) { var total=0; var done=0; var active="GitHub Actions কাজ করছে..."; for (j in 0 until steps.length()) { val step=steps.optJSONObject(j) ?: continue; if (step.optString("status")!="skipped") { total++; if(step.optString("status")=="completed") done++; if(step.optString("status")=="in_progress") active=step.optString("name",active) } }; onProgress(if(total>0)(done*100/total).coerceIn(1,96) else 5,active) } } } finally { jc.disconnect() }
                        }
                        status
                    } finally { runsConnection.disconnect() }
                }
                val status = when (runStatus) {
                    "queued" -> "কিউতে আছে..."
                    "in_progress" -> "ক্লাউডে MP4 রেন্ডার হচ্ছে..."
                    "completed" -> "রেন্ডার শেষ, MP4 প্রকাশের অপেক্ষায়..."
                    "failed" -> "ক্লাউড রেন্ডার ব্যর্থ হয়েছে"
                    else -> "ক্লাউডে MP4 রেন্ডার হচ্ছে..."
                }
                if (status != lastStatus) { onStatus(status); lastStatus = status }
            } catch (error: IOException) {
                onStatus("নেটওয়ার্ক অপেক্ষা করছে... ক্লাউডে রেন্ডার চলছে")
            }
            delay(10_000)
        }
        clearActiveJob(context)
        onStatus("২০ মিনিট পার হয়েছে: MP4 এখনো পাওয়া যায়নি")
        onProgress(0, "রেন্ডার সময়সীমা শেষ")
        null
    }

    fun downloadMp4ToDevice(context: Context, url: String, fileName: String): Boolean = try {
        val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val request = DownloadManager.Request(Uri.parse(url)).apply {
            setTitle(fileName)
            setDescription("MotionStudio MP4")
            setMimeType("video/mp4")
            setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "MotionStudio/$fileName")
            setAllowedOverMetered(true)
            setAllowedOverRoaming(true)
        }
        manager.enqueue(request)
        true
    } catch (_: Exception) { false }
}

package com.erivobd.motionstudio.data

import android.app.DownloadManager
import android.content.Context
import android.content.ContentValues
import android.os.Build
import android.provider.MediaStore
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
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class RenderedVideo(val assetId: Long, val name: String, val sizeBytes: Long, val downloadUrl: String, val updatedAt: String) {
    val sizeMb: Double get() = sizeBytes.toDouble() / 1048576.0
}
data class RenderQueueJob(val jobId: String, val queueAssetId: Long, val zipUrl: String, val outputName: String, val dispatchStartedMs: Long = 0L)
data class RenderJobResult(val jobId: String, val video: RenderedVideo?)
data class WorkerRenderProgress(val name: String, val percent: Int, val status: String, val failedAt: String? = null)

object CloudRenderer {
    @Volatile var lastGalleryError: String? = null
        private set
    private const val OWNER = "erivobd"
    private const val REPO = "next-ai-agent"
    private const val API = "https://api.github.com/repos/$OWNER/$REPO"
    val defaultWorkflowUrl: String = "https://github.com/$OWNER/$REPO/actions/workflows/render-video.yml"

    private const val PREFS = "motionstudio_render_state"
    private const val ACTIVE_JOB_ID = "active_render_job_id"
    private const val ACTIVE_JOB_STARTED = "active_render_job_started_at"
    private const val ACTIVE_DISPATCH_STARTED = "active_render_dispatch_started_at"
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

    private fun saveActiveJob(context: Context, jobId: String, startedAt: Long, dispatchStartedMs: Long = startedAt) {
        runCatching {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString(ACTIVE_JOB_ID, jobId)
                .putLong(ACTIVE_JOB_STARTED, startedAt)
                .putLong(ACTIVE_DISPATCH_STARTED, dispatchStartedMs)
                .apply()
        }
    }

    private fun clearActiveJob(context: Context) {
        runCatching {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .remove(ACTIVE_JOB_ID).remove(ACTIVE_JOB_STARTED).remove(ACTIVE_DISPATCH_STARTED).apply()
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

    fun redactSensitive(value: String): String = runCatching { value.replace(token(), "[REDACTED]") }.getOrDefault(value)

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
        onUploadProgress: (Long, Long) -> Unit = { _, _ -> },
        autoDirect: Boolean = false,
        renderMode: String = "documentary"
    ): RenderQueueJob = withContext(Dispatchers.IO) {
        token()
        onStatus("প্রজেক্ট ZIP প্রস্তুত হচ্ছে...")
        val zipFile = prepareProjectZip(context, loomText, styleId, aspectRatio, showCaptions, audioUri, sourceZipFile, bgmFile, mediaFiles)
        val jobStartedAt = System.currentTimeMillis()
        val jobId = "job-$jobStartedAt-${UUID.randomUUID().toString().take(8)}"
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
        runCatching { UploadKeepAliveService.start(context) }
        val uploaded = try { withNetworkRetry {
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
        } } finally { runCatching { UploadKeepAliveService.stop(context) } }
        val assetId = uploaded.optLong("id", 0L)
        val zipUrl = uploaded.optString("browser_download_url")
        if (assetId <= 0L || zipUrl.isBlank()) throw IllegalStateException("আপলোডের ZIP asset তথ্য পাওয়া যায়নি")
        onStatus("কিউতে আছে...")
        val dispatchTimeMs = System.currentTimeMillis()
        runCatching { context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong(ACTIVE_DISPATCH_STARTED, dispatchTimeMs).apply() }
        withNetworkRetry {
            val dispatch = connection("$API/actions/workflows/render-video.yml/dispatches", "POST")
            try {
                dispatch.doOutput = true
                dispatch.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                val payload = JSONObject().put("ref", "main").put("inputs",
                    JSONObject().put("job_id", jobId).put("zip_url", zipUrl)
                        .put("queue_asset_id", assetId.toString()).put("style_id", styleId)
                        .put("aspect_ratio", aspectRatio).put("output_name", outputName)
                        .put("auto_direct", autoDirect).put("render_mode", when (renderMode) { "crimson_investigative" -> "crimson_investigative"; "motion-explainer", "motion_explainer" -> "motion-explainer"; else -> "documentary" })).toString()
                dispatch.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val dispatchCode = dispatch.responseCode
                val dispatchBody = responseBody(dispatch)
                if (dispatchCode !in 200..299) {
                    if (dispatchCode == 429 || dispatchCode >= 500) throw IOException("Workflow dispatch HTTP $dispatchCode")
                    throw IllegalStateException("Cloud render চালু হয়নি: HTTP $dispatchCode $dispatchBody")
                }
            } finally { dispatch.disconnect() }
        }
        saveActiveJob(context, jobId, jobStartedAt, dispatchTimeMs)
        RenderQueueJob(jobId, assetId, zipUrl, outputName, dispatchTimeMs)
    }

    suspend fun resolveDirectStreamUrl(video: RenderedVideo): String = withContext(Dispatchers.IO) {
        val assetUrl = if (video.assetId <= 0L) video.downloadUrl else withNetworkRetry { val c = connection(API + "/releases/assets/" + video.assetId, "GET"); try { if (c.responseCode !in 200..299) throw IOException("MP4 stream URL HTTP " + c.responseCode); JSONObject(responseBody(c)).optString("browser_download_url").takeIf { it.startsWith("https://") } ?: video.downloadUrl } finally { c.disconnect() } }
        runCatching { (URL(assetUrl).openConnection() as HttpURLConnection).apply { instanceFollowRedirects = true; requestMethod = "HEAD"; connectTimeout = 15000; readTimeout = 30000 }.let { conn -> try { conn.responseCode; conn.url.toString() } finally { conn.disconnect() } } }.getOrDefault(assetUrl)
    }

    suspend fun fetchRenderedVideos(): List<RenderedVideo> = withContext(Dispatchers.IO) {
        lastGalleryError = null
        val remote = runCatching {
            withNetworkRetry {
                val url = "$API/releases/tags/renders-latest"
                fun request(auth: Boolean): Pair<Int, String> {
                    val c = connection(url, "GET", auth = auth)
                    return try { c.responseCode to responseBody(c) } finally { c.disconnect() }
                }
                val first = request(auth = runCatching { token() }.isSuccess)
                val response = if (first.first == 401 || first.first == 403) request(auth = false) else first
                if (response.first !in 200..299) throw IOException("MP4 gallery HTTP ${response.first}")
                val assets = JSONObject(response.second).optJSONArray("assets")
                buildList {
                    if (assets != null) for (i in 0 until assets.length()) {
                        val asset = assets.optJSONObject(i) ?: continue
                        val name = asset.optString("name"); val urlValue = asset.optString("browser_download_url")
                        val internalJobAsset = name.matches(Regex("^job-[A-Za-z0-9-]+\\.mp4$", RegexOption.IGNORE_CASE))
                        if (name.endsWith(".mp4", true) && !internalJobAsset && urlValue.isNotBlank()) add(RenderedVideo(asset.optLong("id"), name, asset.optLong("size"), urlValue, asset.optString("updated_at")))
                    }
                }.sortedByDescending { it.updatedAt }
            }
        }.onFailure { lastGalleryError = it.message ?: "GitHub Library load failed" }.getOrDefault(emptyList())
        val localDir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "MotionStudio")
        val local = localDir.listFiles()?.filter { it.isFile && it.extension.equals("mp4", true) }?.map { file ->
            RenderedVideo(0L, file.name, file.length(), Uri.fromFile(file).toString(),
                SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(java.util.Date(file.lastModified())))
        }.orEmpty()
        (remote + local.filterNot { item -> remote.any { it.name.equals(item.name, true) } }).sortedByDescending { it.updatedAt }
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
        assetIds.filter { it > 0L }.distinct().forEach { id ->
            if (deleteRenderedVideo(id)) deleted++
        }
        deleted
    }

    private fun parseIsoUtcToMillis(iso: String): Long = runCatching {
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.parse(iso)?.time ?: 0L
    }.getOrDefault(0L)

    private suspend fun findPublishedJobVideo(jobId: String, expectedOutputName: String, dispatchTimeMs: Long): RenderedVideo? = withContext(Dispatchers.IO) {
        withNetworkRetry {
            val c = connection("$API/releases/tags/renders-latest", "GET")
            try {
                if (c.responseCode !in 200..299) throw IOException("MP4 release lookup HTTP ${c.responseCode}")
                val assets = JSONObject(responseBody(c)).optJSONArray("assets") ?: return@withNetworkRetry null
                val jobAssetName = "$jobId.mp4"
                for (i in 0 until assets.length()) {
                    val asset = assets.optJSONObject(i) ?: continue
                    val name = asset.optString("name")
                    if (name.equals(jobAssetName, ignoreCase = true) &&
                        parseIsoUtcToMillis(asset.optString("updated_at")) >= dispatchTimeMs - 15_000L &&
                        asset.optLong("id") > 0L &&
                        asset.optString("browser_download_url").startsWith("https://")) {
                        return@withNetworkRetry RenderedVideo(
                            asset.optLong("id"), expectedOutputName, asset.optLong("size"),
                            asset.optString("browser_download_url"), asset.optString("updated_at")
                        )
                    }
                }
                null
            } finally { c.disconnect() }
        }
    }

    suspend fun pollRenderJob(
        context: Context,
        jobId: String,
        startedAt: Long = System.currentTimeMillis(),
        onStatus: (String) -> Unit,
        onProgress: (Int, String) -> Unit = { _, _ -> },
        expectedOutputName: String? = null,
        audioDurationSec: Double = 60.0,
        onWorkers: (List<WorkerRenderProgress>) -> Unit = {}
    ): RenderedVideo? = withContext(Dispatchers.IO) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val dispatchStartedMs = prefs.getLong(ACTIVE_DISPATCH_STARTED, startedAt)
        val deadline = startedAt + MAX_RENDER_AGE_MS
        var lastPercent = 15
        var matchedRunId = 0L
        var renderStartedMs = 0L
        var lastStatus = ""
        while (System.currentTimeMillis() < deadline) {
            try {
                val expectedName = expectedOutputName ?: "$jobId.mp4"
                val published = findPublishedJobVideo(jobId, expectedName, dispatchStartedMs)
                if (published != null) {
                    clearActiveJob(context)
                    onStatus("সম্পন্ন!")
                    onProgress(100, "রেন্ডার সম্পন্ন")
                    return@withContext published
                }
                if (matchedRunId == 0L) {
                    val rc = connection("$API/actions/workflows/render-video.yml/runs?per_page=5", "GET")
                    val runs = try {
                        if (rc.responseCode !in 200..299) throw IOException("Workflow runs HTTP ${rc.responseCode}")
                        JSONObject(responseBody(rc)).optJSONArray("workflow_runs")
                    } finally { rc.disconnect() }
                    if (runs != null) for (i in 0 until runs.length()) {
                        val run = runs.optJSONObject(i) ?: continue
                        val createdAtMs = parseIsoUtcToMillis(run.optString("created_at"))
                        val runIdentity = run.optString("display_title") + " " + run.optString("name")
                        if (createdAtMs >= dispatchStartedMs - 15_000L &&
                            runIdentity.contains(jobId, ignoreCase = true)) {
                            matchedRunId = run.optLong("id")
                            if (matchedRunId > 0L) break
                        }
                    }
                    if (matchedRunId == 0L) { lastPercent = maxOf(lastPercent, 15); onProgress(lastPercent, "GitHub কিউ"); onStatus("কিউতে যুক্ত হচ্ছে..."); delay(4_000); continue }
                }
                val runConn = connection("$API/actions/runs/$matchedRunId", "GET")
                val run = try {
                    if (runConn.responseCode !in 200..299) throw IOException("Workflow run HTTP ${runConn.responseCode}")
                    JSONObject(responseBody(runConn))
                } finally { runConn.disconnect() }
                val runStatus = run.optString("status")
                val conclusion = run.optString("conclusion")
                val jobsConn = connection("$API/actions/runs/$matchedRunId/jobs?per_page=30", "GET")
                val jobs = try {
                    if (jobsConn.responseCode !in 200..299) throw IOException("Workflow jobs HTTP " + jobsConn.responseCode)
                    JSONObject(responseBody(jobsConn)).optJSONArray("jobs")
                } finally { jobsConn.disconnect() }
                val jobList = buildList {
                    if (jobs != null) for (jobIndex in 0 until jobs.length()) jobs.optJSONObject(jobIndex)?.let { add(it) }
                }
                val workerStates = jobList.filter { it.optString("name").contains("render-chunk", true) }.map { job ->
                    val steps = job.optJSONArray("steps")
                    val stepCount = steps?.length() ?: 0
                    val completedSteps = if (steps == null) 0 else (0 until steps.length()).count { steps.optJSONObject(it)?.optString("status") == "completed" }
                    val inProgress = if (steps == null) 0 else (0 until steps.length()).count { steps.optJSONObject(it)?.optString("status") == "in_progress" }
                    val conclusion = job.optString("conclusion")
                    val status = when {
                        conclusion == "success" -> "100%"
                        conclusion in listOf("failure", "timed_out", "action_required") -> "Fail"
                        job.optString("status") == "in_progress" -> "Run"
                        else -> "Wait"
                    }
                    val failedStep = if (steps == null) null else (0 until steps.length()).firstNotNullOfOrNull { index ->
                        val step = steps.optJSONObject(index) ?: return@firstNotNullOfOrNull null
                        if (step.optString("conclusion") in listOf("failure", "timed_out", "action_required")) step.optString("name") else null
                    }
                    val percent = when (status) {
                        "100%" -> 100
                        "Fail" -> 0
                        else -> if (stepCount == 0) 0 else ((completedSteps + if (inProgress > 0) 0.5 else 0.0) * 100.0 / stepCount).toInt().coerceIn(0, 99)
                    }
                    WorkerRenderProgress(job.optString("name"), percent, status, failedStep)
                }
                onWorkers(workerStates)
                var failedDetail = ""
                for (job in jobList) {
                    val jobName = job.optString("name")
                    val jobConclusion = job.optString("conclusion")
                    val failedJob = jobConclusion in listOf("failure", "timed_out", "action_required")
                    if (!failedJob) continue
                    val steps = job.optJSONArray("steps")
                    if (steps != null) for (stepIndex in 0 until steps.length()) {
                        val step = steps.optJSONObject(stepIndex) ?: continue
                        if (step.optString("conclusion") in listOf("failure", "timed_out", "action_required")) {
                            failedDetail = "Failed at: " + step.optString("name") + " (" + jobName + ")"
                            break
                        }
                    }
                    if (failedDetail.isBlank()) failedDetail = "Failed at: " + jobName
                    break
                }
                if (failedDetail.isNotBlank() || (runStatus == "completed" && conclusion != "success")) {
                    val alreadyPublished = findPublishedJobVideo(jobId, expectedName, dispatchStartedMs)
                    if (alreadyPublished != null) {
                        clearActiveJob(context)
                        lastPercent = 100
                        onStatus("সম্পন্ন!")
                        onProgress(100, "রেন্ডার সম্পন্ন")
                        return@withContext alreadyPublished
                    }
                    val detail = failedDetail.ifBlank { "GitHub Actions conclusion: " + conclusion + " (run #" + matchedRunId + ")" }
                    clearActiveJob(context)
                    val safeDetail = detail.replace(token(), "[REDACTED]")
                    onStatus("রেন্ডার সম্পন্ন হয়নি")
                    onProgress(lastPercent, "রেন্ডার ব্যর্থ হয়েছে")
                    throw IllegalStateException(safeDetail)
                }
                if (runStatus == "queued") {
                    lastPercent = maxOf(lastPercent, 12)
                    onProgress(lastPercent, "GitHub কিউ")
                    onStatus("GitHub কিউতে যুক্ত হচ্ছে...")
                } else if (runStatus == "in_progress") {
                    val prepareJob = jobList.firstOrNull { it.optString("name").equals("prepare", true) }
                    val chunkJobs = jobList.filter { it.optString("name").contains("render-chunk", true) }
                    val mergeJob = jobList.firstOrNull { it.optString("name").contains("merge-and-publish", true) }
                    when {
                        prepareJob?.optString("status") == "in_progress" -> {
                            val steps = prepareJob.optJSONArray("steps")
                            val stepCount = steps?.length() ?: 0
                            val completedSteps = if (steps == null) 0 else (0 until steps.length()).count {
                                steps.optJSONObject(it)?.optString("status") == "completed"
                            }
                            val preparePercent = 15 + if (stepCount == 0) 0 else completedSteps * 9 / stepCount
                            lastPercent = maxOf(lastPercent, preparePercent.coerceIn(15,24))
                            onProgress(lastPercent, "GitHub কিউ")
                            onStatus("প্রজেক্ট প্রস্তুত হচ্ছে...")
                        }
                        mergeJob != null && mergeJob.optString("status") in listOf("queued", "in_progress") &&
                            chunkJobs.isNotEmpty() && chunkJobs.all {
                                it.optString("status") == "completed" && it.optString("conclusion") == "success"
                            } -> {
                            val steps = mergeJob.optJSONArray("steps")
                            val stepCount = steps?.length() ?: 0
                            val completedSteps = if (steps == null) 0 else (0 until steps.length()).count {
                                steps.optJSONObject(it)?.optString("status") == "completed"
                            }
                            val mergePercent = 86 + if (stepCount == 0) 0 else completedSteps * 12 / stepCount
                            lastPercent = maxOf(lastPercent, mergePercent.coerceIn(86,98))
                            onProgress(lastPercent, "MP4 প্রকাশ")
                            onStatus("MP4 প্রকাশ করা হচ্ছে...")
                        }
                        chunkJobs.isNotEmpty() -> {
                            val totalChunks = chunkJobs.size
                            val completedChunks = chunkJobs.count {
                                it.optString("status") == "completed" && it.optString("conclusion") == "success"
                            }
                            val workerPercent = 25 + completedChunks * 60 / totalChunks.coerceAtLeast(1)
                            lastPercent = maxOf(lastPercent, workerPercent.coerceIn(25,85))
                            val workerStatus = "${totalChunks}টি ওয়ার্কার কাজ করছে (${completedChunks}/${totalChunks} সম্পন্ন)"
                            onProgress(lastPercent, workerStatus)
                            onStatus(workerStatus)
                        }
                        mergeJob != null -> {
                            val steps = mergeJob.optJSONArray("steps")
                            val stepCount = steps?.length() ?: 0
                            val completedSteps = if (steps == null) 0 else (0 until steps.length()).count {
                                steps.optJSONObject(it)?.optString("status") == "completed"
                            }
                            val mergePercent = 86 + if (stepCount == 0) 0 else completedSteps * 12 / stepCount
                            lastPercent = maxOf(lastPercent, mergePercent.coerceIn(86,98))
                            onProgress(lastPercent, "MP4 প্রকাশ")
                            onStatus("MP4 প্রকাশ করা হচ্ছে...")
                        }
                        else -> {
                            lastPercent = maxOf(lastPercent,15)
                            onProgress(lastPercent,"GitHub কিউ")
                            onStatus("ওয়ার্কার প্রস্তুত হচ্ছে...")
                        }
                    }
                } else if (runStatus == "completed" && conclusion == "success") {
                    lastPercent = 100
                    onProgress(100,"রেন্ডার সম্পন্ন")
                    onStatus("রেন্ডার সম্পন্ন")
                }
            } catch (error: IOException) {
                onStatus("নেটওয়ার্ক অপেক্ষা করছে: ${error.message ?: "সংযোগ সমস্যা"}")
            }
            delay(4_000)
        }
        clearActiveJob(context); onStatus("২০ মিনিট পার হয়েছে: MP4 পাওয়া যায়নি"); onProgress(lastPercent, "রেন্ডার সময়সীমা শেষ"); null
    }

    suspend fun cancelActiveRender(context: Context): Boolean = withContext(Dispatchers.IO) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val dispatchStartedMs = prefs.getLong(ACTIVE_DISPATCH_STARTED, 0L)
        val activeJobId = prefs.getString(ACTIVE_JOB_ID, null).orEmpty()
        if (dispatchStartedMs <= 0L || activeJobId.isBlank()) return@withContext false
        val runsConnection = connection("$API/actions/workflows/render-video.yml/runs?per_page=10", "GET")
        val runId = try {
            if (runsConnection.responseCode !in 200..299) throw IOException("Workflow runs HTTP ${runsConnection.responseCode}")
            val runs = JSONObject(responseBody(runsConnection)).optJSONArray("workflow_runs")
            var found = 0L
            if (runs != null) for (i in 0 until runs.length()) {
                val run = runs.optJSONObject(i) ?: continue
                val runIdentity = run.optString("display_title") + " " + run.optString("name")
                if (parseIsoUtcToMillis(run.optString("created_at")) >= dispatchStartedMs - 15_000L &&
                    runIdentity.contains(activeJobId, ignoreCase = true)) {
                    found = run.optLong("id")
                    if (found > 0L) break
                }
            }
            found
        } finally { runsConnection.disconnect() }
        if (runId <= 0L) return@withContext false
        val cancel = connection("$API/actions/runs/$runId/cancel", "POST")
        try {
            val code = cancel.responseCode
            val body = responseBody(cancel)
            if (code !in 200..299 && code != 409) throw IOException("Render cancel HTTP $code $body")
            clearActiveJob(context)
            true
        } finally { cancel.disconnect() }
    }

    fun downloadMp4ToDevice(context: Context, url: String, fileName: String): Boolean = try {
        val safeBase = fileName.substringAfterLast('/').substringBeforeLast('.', fileName)
            .replace(Regex("[^A-Za-z0-9._-]+"), "-").trim('-', '.', '_').ifBlank { "MotionStudio" }
        val safeName = safeBase + ".mp4"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/MotionStudio")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val itemUri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: throw IOException("MediaStore insert failed")
            Thread {
                var connection: HttpURLConnection? = null
                try {
                    val conn = URL(url).openConnection() as HttpURLConnection
                    connection = conn
                    conn.connectTimeout = 30000
                    conn.readTimeout = 120000
                    conn.instanceFollowRedirects = true
                    conn.connect()
                    if (conn.responseCode !in 200..299) throw IOException("MP4 download HTTP " + conn.responseCode)
                    BufferedInputStream(conn.inputStream).use { input ->
                        resolver.openOutputStream(itemUri, "w")?.use { output ->
                            val buffer = ByteArray(64 * 1024)
                            while (true) {
                                val count = input.read(buffer)
                                if (count < 0) break
                                output.write(buffer, 0, count)
                            }
                            output.flush()
                        } ?: throw IOException("Could not open MediaStore output")
                    }
                    val ready = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
                    resolver.update(itemUri, ready, null, null)
                    lastGalleryError = null
                } catch (error: Exception) {
                    resolver.delete(itemUri, null, null)
                    lastGalleryError = error.localizedMessage ?: "MediaStore save failed"
                } finally {
                    connection?.disconnect()
                }
            }.apply { name = "MotionStudio-MediaStore-Save"; isDaemon = true }.start()
        } else {
            val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                setTitle(safeName)
                setDescription("MotionStudio MP4")
                setMimeType("video/mp4")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_MOVIES, "MotionStudio/$safeName")
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
            }
            manager.enqueue(request)
        }
        true
    } catch (error: Exception) {
        lastGalleryError = error.localizedMessage
        false
    }
}

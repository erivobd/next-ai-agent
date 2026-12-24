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
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class RenderedVideo(val name: String, val sizeMb: Double, val downloadUrl: String, val updatedAt: String)
data class RenderQueueJob(val jobId: String, val queueAssetId: Long, val zipUrl: String)
data class RenderJobResult(val jobId: String, val video: RenderedVideo?)

object CloudRenderer {
    private const val OWNER = "erivobd"
    private const val REPO = "next-ai-agent"
    private const val API = "https://api.github.com/repos/$OWNER/$REPO"
    val defaultWorkflowUrl: String = "https://github.com/$OWNER/$REPO/actions/workflows/render-video.yml"

    private fun token(): String {
        val encoded = BuildConfig.RENDER_TOKEN_B64
        if (encoded.isBlank()) throw IllegalStateException("বিল্ড টোকেন কনফিগার করা নেই")
        return String(Base64.decode(encoded, Base64.DEFAULT), Charsets.UTF_8).trim().also {
            if (it.isBlank()) throw IllegalStateException("বিল্ড টোকেন কনফিগার করা নেই")
        }
    }

    private fun connection(url: String, method: String, auth: Boolean = true): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 30000
            readTimeout = 60000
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
            addBytes("meta.json", JSONObject().put("styleId", styleId).put("aspectRatio", aspectRatio).toString(2).toByteArray(Charsets.UTF_8))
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
        audioUri: Uri?,
        sourceZipFile: File?,
        bgmFile: File?,
        mediaFiles: Map<String, File>,
        onStatus: (String) -> Unit
    ): RenderQueueJob = withContext(Dispatchers.IO) {
        token()
        onStatus("প্রজেক্ট ZIP প্রস্তুত হচ্ছে...")
        val zipFile = prepareProjectZip(context, loomText, styleId, aspectRatio, audioUri, sourceZipFile, bgmFile, mediaFiles)
        val jobId = "job-${System.currentTimeMillis()}"
        val assetName = "$jobId.zip"

        onStatus("GitHub-এ ZIP আপলোড হচ্ছে...")
        val releaseUrl = "$API/releases/tags/render-queue"
        var releaseConnection = connection(releaseUrl, "GET")
        var releaseCode: Int
        var releaseJson: JSONObject
        try {
            releaseCode = releaseConnection.responseCode
            releaseJson = JSONObject(responseBody(releaseConnection))
        } finally { releaseConnection.disconnect() }

        if (releaseCode == 404) {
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
                if (code !in 200..299) throw IllegalStateException("GitHub queue release তৈরি হয়নি: HTTP $code $response")
                releaseJson = JSONObject(response)
            } finally { create.disconnect() }
        } else if (releaseCode !in 200..299) {
            throw IllegalStateException("GitHub queue release পাওয়া যায়নি: HTTP $releaseCode")
        }

        val uploadTemplate = releaseJson.optString("upload_url")
        if (uploadTemplate.isBlank()) throw IllegalStateException("GitHub upload URL পাওয়া যায়নি")
        val uploadUrl = uploadTemplate.substringBefore("{") + "?name=" + java.net.URLEncoder.encode(assetName, "UTF-8")
        val upload = connection(uploadUrl, "POST")
        upload.doOutput = true
        upload.setRequestProperty("Content-Type", "application/zip")
        upload.setFixedLengthStreamingMode(zipFile.length())
        try {
            BufferedInputStream(FileInputStream(zipFile), 8192).use { input ->
                BufferedOutputStream(upload.outputStream, 8192).use { output -> input.copyTo(output, 8192) }
            }
            val code = upload.responseCode
            val body = responseBody(upload)
            if (code !in 200..299) throw IllegalStateException("ZIP আপলোড ব্যর্থ: HTTP $code $body")
            val asset = JSONObject(body)
            val assetId = asset.optLong("id", 0L)
            val zipUrl = asset.optString("browser_download_url")
            if (assetId <= 0L || zipUrl.isBlank()) throw IllegalStateException("আপলোডের ZIP asset তথ্য পাওয়া যায়নি")
            onStatus("কিউতে আছে...")
            val dispatch = connection("$API/actions/workflows/render-video.yml/dispatches", "POST")
            try {
                dispatch.doOutput = true
                dispatch.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                val payload = JSONObject().put("ref", "main").put("inputs",
                    JSONObject().put("job_id", jobId).put("zip_url", zipUrl)
                        .put("queue_asset_id", assetId.toString()).put("style_id", styleId)
                        .put("aspect_ratio", aspectRatio)).toString()
                dispatch.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val dispatchCode = dispatch.responseCode
                val dispatchBody = responseBody(dispatch)
                if (dispatchCode !in 200..299) throw IllegalStateException("Cloud render চালু হয়নি: HTTP $dispatchCode $dispatchBody")
            } finally { dispatch.disconnect() }
            RenderQueueJob(jobId, assetId, zipUrl)
        } finally { upload.disconnect() }
    }

    suspend fun fetchRenderedVideos(): List<RenderedVideo> = withContext(Dispatchers.IO) {
        val c = connection("$API/releases/tags/renders-latest", "GET", auth = false)
        try {
            if (c.responseCode !in 200..299) return@withContext emptyList()
            val assets = JSONObject(responseBody(c)).optJSONArray("assets") ?: return@withContext emptyList()
            buildList {
                for (i in 0 until assets.length()) {
                    val asset = assets.optJSONObject(i) ?: continue
                    val name = asset.optString("name")
                    val url = asset.optString("browser_download_url")
                    if (name.endsWith(".mp4", true) && url.isNotBlank()) {
                        add(RenderedVideo(name, asset.optLong("size").toDouble() / 1048576.0, url, asset.optString("updated_at")))
                    }
                }
            }.sortedByDescending { it.updatedAt }
        } finally { c.disconnect() }
    }

    suspend fun pollRenderJob(jobId: String, onStatus: (String) -> Unit): RenderedVideo? = withContext(Dispatchers.IO) {
        val deadline = System.currentTimeMillis() + 15 * 60 * 1000L
        var lastStatus = ""
        while (System.currentTimeMillis() < deadline) {
            val videos = fetchRenderedVideos()
            videos.firstOrNull { it.name.contains(jobId, ignoreCase = true) }?.let {
                onStatus("সম্পন্ন!")
                return@withContext it
            }
            val runsConnection = connection("$API/actions/workflows/render-video.yml/runs?branch=main&per_page=5", "GET")
            var runStatus = ""
            try {
                if (runsConnection.responseCode in 200..299) {
                    val runs = JSONObject(responseBody(runsConnection)).optJSONArray("workflow_runs")
                    if (runs != null) {
                        for (i in 0 until runs.length()) {
                            val run = runs.optJSONObject(i) ?: continue
                            if (i == 0) {
                                runStatus = run.optString("status")
                                if (runStatus == "completed" && run.optString("conclusion") != "success") {
                                    runStatus = "failed"
                                }
                                break
                            }
                        }
                    }
                }
            } finally { runsConnection.disconnect() }
            val status = when (runStatus) {
                "queued" -> "কিউতে আছে..."
                "in_progress" -> "ক্লাউডে MP4 রেন্ডার হচ্ছে..."
                "completed" -> "রেন্ডার শেষ, MP4 প্রকাশের অপেক্ষায়..."
                "failed" -> "ক্লাউড রেন্ডার ব্যর্থ হয়েছে"
                else -> "ক্লাউডে MP4 রেন্ডার হচ্ছে..."
            }
            if (status != lastStatus) { onStatus(status); lastStatus = status }
            delay(10_000)
        }
        onStatus("সময় শেষ: MP4 এখনো পাওয়া যায়নি")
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

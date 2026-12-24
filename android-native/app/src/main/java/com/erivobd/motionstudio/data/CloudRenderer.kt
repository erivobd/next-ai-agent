package com.erivobd.motionstudio.data

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import com.erivobd.motionstudio.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class RenderedVideo(
    val name: String,
    val sizeMb: Double,
    val downloadUrl: String,
    val updatedAt: String
)

object CloudRenderer {
    val defaultWorkflowUrl: String =
        "https://github.com/" + BuildConfig.GITHUB_OWNER + "/" + BuildConfig.GITHUB_REPO + "/actions/workflows/render-video.yml"

    suspend fun fetchRenderedVideos(): List<RenderedVideo> = withContext(Dispatchers.IO) {
        val apiUrl = "https://api.github.com/repos/" + BuildConfig.GITHUB_OWNER + "/" +
            BuildConfig.GITHUB_REPO + "/releases/tags/renders-latest"
        val connection = (URL(apiUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 20000
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
            setRequestProperty("User-Agent", "MotionStudio-Android")
        }

        try {
            val code = connection.responseCode
            if (code !in 200..299) return@withContext emptyList()
            val body = connection.inputStream.bufferedReader().use { it.readText() }
            val assets = JSONObject(body).optJSONArray("assets") ?: return@withContext emptyList()
            buildList {
                for (index in 0 until assets.length()) {
                    val asset = assets.optJSONObject(index) ?: continue
                    val name = asset.optString("name", "")
                    val downloadUrl = asset.optString("browser_download_url", "")
                    if (!name.endsWith(".mp4", ignoreCase = true) || downloadUrl.isBlank()) continue
                    val bytes = asset.optLong("size", 0L)
                    add(
                        RenderedVideo(
                            name = name,
                            sizeMb = bytes.toDouble() / (1024.0 * 1024.0),
                            downloadUrl = downloadUrl,
                            updatedAt = asset.optString("updated_at", "")
                        )
                    )
                }
            }.sortedByDescending { it.updatedAt }
        } finally {
            connection.disconnect()
        }
    }

    fun downloadMp4(context: Context, video: RenderedVideo): Boolean {
        return try {
            val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val request = DownloadManager.Request(Uri.parse(video.downloadUrl)).apply {
                setTitle(video.name)
                setDescription("MotionStudio MP4")
                setMimeType("video/mp4")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, video.name)
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
            }
            manager.enqueue(request)
            true
        } catch (_: Exception) {
            try {
                val viewIntent = Intent(Intent.ACTION_VIEW, Uri.parse(video.downloadUrl)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    setDataAndType(Uri.parse(video.downloadUrl), "video/mp4")
                }
                context.startActivity(viewIntent)
                true
            } catch (_: Exception) {
                false
            }
        }
    }
}

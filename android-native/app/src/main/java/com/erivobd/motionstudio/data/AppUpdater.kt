package com.erivobd.motionstudio.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Base64
import androidx.core.content.FileProvider
import com.erivobd.motionstudio.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

data class ReleaseUpdate(
    val version: String,
    val apkUrl: String,
    val notes: String
)

object AppUpdater {
    private val semanticVersion = Regex("""^(\\d+)\\.(\\d+)\\.(\\d+)$""")

    private fun versionParts(value: String): List<Int>? {
        val match = semanticVersion.matchEntire(value.removePrefix("v").removePrefix("V")) ?: return null
        return (1..3).map { match.groupValues[it].toIntOrNull() ?: return null }
    }

    private fun isNewer(latest: String, current: String): Boolean {
        val a = versionParts(latest) ?: return false
        val b = versionParts(current) ?: return false
        for (i in 0..2) {
            if (a[i] > b[i]) return true
            if (a[i] < b[i]) return false
        }
        return false
    }

    private fun renderToken(): String = runCatching {
        val encoded = BuildConfig.RENDER_TOKEN_B64
        if (encoded.isBlank()) "" else String(Base64.decode(encoded, Base64.DEFAULT), Charsets.UTF_8)
    }.getOrDefault("")

    suspend fun checkForUpdate(): ReleaseUpdate? = withContext(Dispatchers.IO) {
        var conn: HttpURLConnection? = null
        try {
            val url = URL("https://api.github.com/repos/${BuildConfig.GITHUB_OWNER}/${BuildConfig.GITHUB_REPO}/releases?per_page=25")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "MotionStudio-Android/${BuildConfig.VERSION_NAME}")
                renderToken().takeIf { it.isNotBlank() }?.let { setRequestProperty("Authorization", "Bearer $it") }
                connectTimeout = 15000
                readTimeout = 20000
            }
            if (conn.responseCode != HttpURLConnection.HTTP_OK) return@withContext null
            val releases = JSONArray(conn.inputStream.bufferedReader().use { it.readText() })
            var best: ReleaseUpdate? = null
            for (i in 0 until releases.length()) {
                val release = releases.optJSONObject(i) ?: continue
                if (release.optBoolean("draft", true)) continue
                val tag = release.optString("tag_name", "")
                if (!tag.startsWith("v") || !isNewer(tag, BuildConfig.VERSION_NAME)) continue
                val assets = release.optJSONArray("assets") ?: continue
                var apkUrl = ""
                for (j in 0 until assets.length()) {
                    val asset = assets.optJSONObject(j) ?: continue
                    if (asset.optString("name").lowercase().endsWith(".apk")) {
                        apkUrl = asset.optString("browser_download_url")
                        if (apkUrl.isNotBlank()) break
                    }
                }
                if (apkUrl.isBlank()) continue
                val candidate = ReleaseUpdate(
                    version = tag.removePrefix("v"),
                    apkUrl = apkUrl,
                    notes = release.optString("body").takeIf { it.isNotBlank() }
                        ?: release.optString("name", "নতুন আপডেট")
                )
                if (best == null || isNewer(candidate.version, best!!.version)) best = candidate
            }
            best
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    fun canInstallPackages(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()

    fun installPermissionIntent(context: Context): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))

    suspend fun downloadAndInstall(
        context: Context,
        apkUrl: String,
        onProgress: (Float) -> Unit
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            require(canInstallPackages(context)) { "এই অ্যাপের জন্য APK install permission প্রয়োজন" }
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            val apkFile = File(updatesDir, "MotionStudio-update.apk")
            val conn = (URL(apkUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 30000
                readTimeout = 120000
            }
            try {
                if (conn.responseCode !in 200..299) error("APK download failed: HTTP ${conn.responseCode}")
                val total = conn.contentLengthLong.coerceAtLeast(1L)
                var downloaded = 0L
                conn.inputStream.use { input ->
                    FileOutputStream(apkFile).use { output ->
                        val buffer = ByteArray(8192)
                        while (true) {
                            val read = input.read(buffer)
                            if (read == -1) break
                            output.write(buffer, 0, read)
                            downloaded += read
                            withContext(Dispatchers.Main) {
                                onProgress((downloaded.toFloat() / total.toFloat()).coerceIn(0f, 1f))
                            }
                        }
                        output.flush()
                    }
                }
            } finally {
                conn.disconnect()
            }
            withContext(Dispatchers.Main) {
                val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apkFile)
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(installIntent)
            }
        }
    }
}

package com.erivobd.motionstudiolite

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.WebView
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

object UpdateInstaller {
    fun downloadAndInstall(activity: Activity, webView: WebView, apkUrl: String) {
        thread(name = "lite-apk-updater") {
            webView.post { webView.evaluateJavascript("window.__onUpdateProgress && window.__onUpdateProgress(0)", null) }
            try {
                require(apkUrl.startsWith("https://")) { "নিরাপদ HTTPS APK লিংক প্রয়োজন" }
                val folder = File(activity.cacheDir, "updates").apply { mkdirs() }
                val apkFile = File(folder, "motionstudio-lite-update.apk")
                var current = URL(apkUrl)
                var connection: HttpURLConnection? = null
                var redirects = 0
                while (true) {
                    val conn = (current.openConnection() as HttpURLConnection).apply {
                        instanceFollowRedirects = false
                        connectTimeout = 20000
                        readTimeout = 120000
                        requestMethod = "GET"
                        setRequestProperty("Accept", "application/vnd.android.package-archive,application/octet-stream")
                    }
                    val code = conn.responseCode
                    if (code in 300..399) {
                        val location = conn.getHeaderField("Location") ?: error("APK download redirect পাওয়া যায়নি")
                        conn.disconnect()
                        require(++redirects <= 8) { "অতিরিক্ত redirect পাওয়া গেছে" }
                        val next = URL(current, location)
                        require(next.protocol == "https" || next.protocol == "http") { "অবৈধ download redirect" }
                        current = next
                        continue
                    }
                    if (code !in 200..299) error("APK download ব্যর্থ (HTTP $code)")
                    connection = conn
                    break
                }
                val conn = connection ?: error("Download connection তৈরি হয়নি")
                val total = conn.contentLengthLong
                conn.inputStream.use { input ->
                    apkFile.outputStream().use { output ->
                        val buffer = ByteArray(64 * 1024)
                        var copied = 0L
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            output.write(buffer, 0, count)
                            copied += count
                            val pct = if (total > 0) ((copied * 100 / total).toInt()).coerceIn(0, 100) else 0
                            webView.post { webView.evaluateJavascript("window.__onUpdateProgress && window.__onUpdateProgress($pct)", null) }
                        }
                    }
                }
                conn.disconnect()
                webView.post { webView.evaluateJavascript("window.__onUpdateProgress && window.__onUpdateProgress(100)", null) }
                require(apkFile.length() > 0L) { "ডাউনলোড করা APK ফাঁকা" }
                activity.runOnUiThread {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
                        webView.evaluateJavascript("window.__onUpdateNeedsPermission && window.__onUpdateNeedsPermission()", null)
                        val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
                        activity.startActivity(intent)
                    } else {
                        val contentUri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", apkFile)
                        val intent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(contentUri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        activity.startActivity(intent)
                    }
                }
            } catch (e: Exception) {
                val message = e.message ?: "আপডেট ডাউনলোড করা যায়নি"
                webView.post { webView.evaluateJavascript("window.__onUpdateError && window.__onUpdateError(" + JSONObject.quote(message) + ")", null) }
            }
        }
    }
}

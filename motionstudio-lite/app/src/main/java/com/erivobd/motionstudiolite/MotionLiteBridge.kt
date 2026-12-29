package com.erivobd.motionstudiolite

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Base64
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors

class MotionLiteBridge(private val context: Context, private val webView: WebView) {
    private val prefs = context.getSharedPreferences("motion_lite_private_keys", Context.MODE_PRIVATE)
    private val appPrefs = context.getSharedPreferences("motion_lite_app", Context.MODE_PRIVATE)
    private val io = Executors.newCachedThreadPool()
    private val exporter by lazy { Mp4Exporter(context) }
    private val allowedHosts = setOf("api.cloudflare.com", "generativelanguage.googleapis.com", "pixabay.com", "api.unsplash.com", "api.pexels.com", "identitytoolkit.googleapis.com", "securetoken.googleapis.com", "firestore.googleapis.com", "github.com")
    @JavascriptInterface fun saveKey(keyId: String, value: String) { if (keyId in setOf("gemini", "cf_acc", "cf_tok", "pixabay", "unsplash", "pexels")) prefs.edit().putString(keyId, value.trim()).apply() }
    @JavascriptInterface fun getKey(keyId: String): String = if (keyId in setOf("gemini", "cf_acc", "cf_tok", "pixabay", "unsplash", "pexels")) prefs.getString(keyId, "") ?: "" else ""
    @JavascriptInterface fun deleteAllKeys() { prefs.edit().clear().apply() }
    @JavascriptInterface fun savePref(key: String, value: String) { if (key in setOf("fb_auth")) appPrefs.edit().putString(key, value).apply() }
    @JavascriptInterface fun getPref(key: String): String = if (key in setOf("fb_auth")) appPrefs.getString(key, "") ?: "" else ""
    @JavascriptInterface fun httpRequest(reqId: String, url: String, method: String, headersJson: String, body: String) {
        io.execute {
            var status = 0; var responseBody = ""; var isBase64 = false; var mimeType = "image/png"
            try {
                val parsed = URL(url)
                require(parsed.protocol == "https" && allowedHosts.any { parsed.host.lowercase() == it || parsed.host.lowercase().endsWith("." + it) }) { "Blocked API host" }
                val conn = (parsed.openConnection() as HttpURLConnection).apply { requestMethod = method.uppercase(); connectTimeout = 20000; readTimeout = 60000; instanceFollowRedirects = true; doInput = true }
                val headers = JSONObject(headersJson.ifBlank { "{}" }); val names = headers.keys()
                while (names.hasNext()) { val name = names.next(); conn.setRequestProperty(name, headers.optString(name)) }
                if (method.uppercase() !in setOf("GET", "HEAD") && body.isNotEmpty()) { conn.doOutput = true; conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) } }
                status = conn.responseCode
                val bytes = (if (status >= 400) conn.errorStream else conn.inputStream)?.use { it.readBytes() } ?: ByteArray(0)
                val contentType = conn.contentType.orEmpty().substringBefore(";").trim().lowercase()
                if (contentType.startsWith("image/") || contentType in setOf("application/octet-stream", "application/binary", "binary/octet-stream")) {
                    mimeType = if (contentType.startsWith("image/")) contentType else "image/png"
                    responseBody = Base64.getEncoder().encodeToString(bytes)
                    isBase64 = true
                } else responseBody = bytes.toString(Charsets.UTF_8)
                conn.disconnect()
            } catch (e: Exception) { status = -1; responseBody = JSONObject().put("nativeError", e.message ?: "Network request failed").toString() }
            val result = JSONObject().put("reqId", reqId).put("status", status).put("body", responseBody).put("isBase64", isBase64).put("mimeType", mimeType)
            webView.post { webView.evaluateJavascript("window.__motionLiteHttpResult && window.__motionLiteHttpResult(" + JSONObject.quote(result.toString()) + ")", null) }
        }
    }
    @JavascriptInterface fun getAppVersionCode(): Int = try { if (Build.VERSION.SDK_INT >= 28) context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode.toInt() else context.packageManager.getPackageInfo(context.packageName, 0).versionCode } catch (_: Exception) { 0 }
    @JavascriptInterface fun getAppVersionName(): String = try { context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "" } catch (_: Exception) { "" }
    @JavascriptInterface fun downloadAndInstallUpdate(apkUrl: String) { val activity = context as? Activity ?: return; UpdateInstaller.downloadAndInstall(activity, webView, apkUrl) }
    @JavascriptInterface fun saveTempAudioChunk(base64Chunk: String, reset: Boolean, fileExtension: String): String {
        val extension = fileExtension.lowercase().removePrefix(".").takeIf { it in setOf("mp3", "wav", "m4a", "aac", "ogg", "opus") } ?: "mp3"
        val file = File(context.cacheDir, "export_voiceover." + extension)
        synchronized(file.absolutePath.intern()) {
            if (reset) file.delete()
            FileOutputStream(file, true).use { it.write(Base64.getDecoder().decode(base64Chunk)); it.fd.sync() }
        }
        return file.absolutePath
    }
    @JavascriptInterface fun exportMp4(jobJson: String) { exportProjectNative(jobJson) }
    @JavascriptInterface fun exportProjectNative(manifestJson: String) { val activity = context as? Activity ?: return; exporter.exportProjectNative(activity, webView, manifestJson) }
    @JavascriptInterface fun cancelExport() { exporter.cancelExport() }
    @JavascriptInterface fun openExternalUrl(url: String) { try { val uri = Uri.parse(url); if (uri.scheme == "https") context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {} }
}

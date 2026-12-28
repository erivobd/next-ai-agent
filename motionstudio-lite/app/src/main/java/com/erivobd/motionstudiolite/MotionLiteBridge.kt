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
import java.util.concurrent.Executors

class MotionLiteBridge(private val context: Context, private val webView: WebView) {
    private val prefs = context.getSharedPreferences("motion_lite_private_keys", Context.MODE_PRIVATE)
    private val appPrefs = context.getSharedPreferences("motion_lite_app", Context.MODE_PRIVATE)
    private val io = Executors.newCachedThreadPool()
    private val allowedHosts = setOf("api.cloudflare.com", "generativelanguage.googleapis.com", "pixabay.com", "api.unsplash.com", "api.pexels.com", "identitytoolkit.googleapis.com", "securetoken.googleapis.com", "firestore.googleapis.com", "github.com")
    @JavascriptInterface fun saveKey(keyId: String, value: String) {
        if (keyId in setOf("gemini", "cf_acc", "cf_tok", "pixabay", "unsplash", "pexels")) prefs.edit().putString(keyId, value.trim()).apply()
    }
    @JavascriptInterface fun getKey(keyId: String): String = if (keyId in setOf("gemini", "cf_acc", "cf_tok", "pixabay", "unsplash", "pexels")) prefs.getString(keyId, "") ?: "" else ""
    @JavascriptInterface fun deleteAllKeys() { prefs.edit().clear().apply() }
    @JavascriptInterface fun savePref(key: String, value: String) {
        if (key in setOf("fb_auth")) appPrefs.edit().putString(key, value).apply()
    }
    @JavascriptInterface fun getPref(key: String): String =
        if (key in setOf("fb_auth")) appPrefs.getString(key, "") ?: "" else ""
    @JavascriptInterface fun httpRequest(reqId: String, url: String, method: String, headersJson: String, body: String) {
        io.execute {
            var status = 0; var responseBody = ""; var isBase64 = false; var mimeType = "image/png"
            try {
                val parsed = URL(url)
                require(parsed.protocol == "https" && allowedHosts.any { parsed.host.lowercase() == it || parsed.host.lowercase().endsWith("." + it) }) { "Blocked API host" }
                val conn = (parsed.openConnection() as HttpURLConnection).apply {
                    requestMethod = method.uppercase(); connectTimeout = 20000; readTimeout = 60000; instanceFollowRedirects = true; doInput = true
                }
                val headers = JSONObject(headersJson.ifBlank { "{}" }); val names = headers.keys()
                while (names.hasNext()) { val name = names.next(); conn.setRequestProperty(name, headers.optString(name)) }
                if (method.uppercase() !in setOf("GET", "HEAD") && body.isNotEmpty()) {
                    conn.doOutput = true; conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                }
                status = conn.responseCode
                val bytes = (if (status >= 400) conn.errorStream else conn.inputStream)?.use { it.readBytes() } ?: ByteArray(0)
                if (conn.contentType.orEmpty().startsWith("image/")) { mimeType = conn.contentType.substringBefore(";"); responseBody = Base64.getEncoder().encodeToString(bytes); isBase64 = true }
                else responseBody = bytes.toString(Charsets.UTF_8)
                conn.disconnect()
            } catch (e: Exception) { status = -1; responseBody = JSONObject().put("nativeError", e.message ?: "Network request failed").toString() }
            val result = JSONObject().put("reqId", reqId).put("status", status).put("body", responseBody).put("isBase64", isBase64).put("mimeType", mimeType)
            webView.post { webView.evaluateJavascript("window.__motionLiteHttpResult && window.__motionLiteHttpResult(" + JSONObject.quote(result.toString()) + ")", null) }
        }
    }
    @JavascriptInterface fun getAppVersionCode(): Int = try {
        if (Build.VERSION.SDK_INT >= 28) context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode.toInt()
        else @Suppress("DEPRECATION") context.packageManager.getPackageInfo(context.packageName, 0).versionCode
    } catch (_: Exception) { 0 }
    @JavascriptInterface fun getAppVersionName(): String = try {
        context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: ""
    } catch (_: Exception) { "" }
    @JavascriptInterface fun downloadAndInstallUpdate(apkUrl: String) {
        val activity = context as? Activity ?: return
        UpdateInstaller.downloadAndInstall(activity, webView, apkUrl)
    }
    @JavascriptInterface fun exportMp4(jobJson: String) {
        io.execute {
            try { Mp4Exporter(context).export(jobJson) { progress ->
                val payload = JSONObject(progress)
                webView.post { webView.evaluateJavascript("window.__motionLiteExportProgress && window.__motionLiteExportProgress(" + JSONObject.quote(payload.toString()) + ")", null) }
            } } catch (e: Exception) {
                val payload = JSONObject().put("percent", 0).put("stage", "error").put("done", true).put("error", e.message ?: "Export failed").put("savedName", "")
                webView.post { webView.evaluateJavascript("window.__motionLiteExportProgress && window.__motionLiteExportProgress(" + JSONObject.quote(payload.toString()) + ")", null) }
            }
        }
    }
    @JavascriptInterface fun openExternalUrl(url: String) {
        try { val uri = Uri.parse(url); if (uri.scheme == "https") context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) { }
    }
}

package com.erivobd.motionstudio.data

import android.content.Context
import android.net.Uri
import android.util.Base64
import com.erivobd.motionstudio.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class RenderResponse(
    val ok: Boolean,
    val message: String,
    val actionsUrl: String
)

object CloudRenderer {
    val defaultWorkflowUrl: String =
        "https://github.com/${BuildConfig.GITHUB_OWNER}/${BuildConfig.GITHUB_REPO}/actions/workflows/render-video.yml"

    val hasBridge: Boolean
        get() = BuildConfig.RENDER_BRIDGE_URL.isNotBlank()

    suspend fun triggerRender(
        context: Context,
        jobId: String,
        aspectRatio: String,
        styleId: String,
        loomText: String,
        audioUri: Uri?,
        audioExt: String = "mp3"
    ): RenderResponse = withContext(Dispatchers.IO) {
        val bridge = BuildConfig.RENDER_BRIDGE_URL.trim().trimEnd('/')
        if (bridge.isBlank()) {
            return@withContext RenderResponse(
                ok = false,
                message = "ব্রিজ URL সেট করা নেই—সরাসরি GitHub Actions ওপেন করো।",
                actionsUrl = defaultWorkflowUrl
            )
        }

        try {
            val payload = JSONObject().apply {
                put("jobId", jobId.ifBlank { "video" })
                put("aspectRatio", aspectRatio)
                put("styleId", styleId)
                put("loomText", loomText)
                if (audioUri != null) {
                    val bytes = context.contentResolver.openInputStream(audioUri)?.use { it.readBytes() }
                    if (bytes != null && bytes.isNotEmpty()) {
                        put("audioBase64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                        put("audioExt", audioExt)
                    }
                }
            }

            val conn = (URL("$bridge/render").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                connectTimeout = 15000
                readTimeout = 30000
            }
            conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(text)

            if (code in 200..299 && json.optBoolean("ok", false)) {
                RenderResponse(
                    ok = true,
                    message = "ক্লাউড MP4 রেন্ডার শুরু হয়েছে! ১–৩ মিনিটে ডাউনলোড রেডি হবে।",
                    actionsUrl = json.optString("actionsUrl", defaultWorkflowUrl)
                )
            } else {
                RenderResponse(
                    ok = false,
                    message = json.optString("error", "রেন্ডার শুরু করা যায়নি ($code)"),
                    actionsUrl = defaultWorkflowUrl
                )
            }
        } catch (e: Exception) {
            RenderResponse(
                ok = false,
                message = e.message ?: "নেটওয়ার্ক সমস্যা হয়েছে",
                actionsUrl = defaultWorkflowUrl
            )
        }
    }
}
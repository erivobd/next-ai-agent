package com.erivo.nextai

import android.app.Activity
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.graphics.Color
import android.view.Gravity
import android.view.ViewGroup
import android.widget.*
import android.text.InputType
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val apiBase = "https://delicate-resonance-b996next-ai-render-gateway.rdridoybd.workers.dev"
    private val executor = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private val selectedFiles = mutableMapOf<String, Uri>()
    private var pickingKind = ""
    private var activeJobId: String? = null

    private lateinit var topic: EditText
    private lateinit var script: EditText
    private lateinit var channel: EditText
    private lateinit var token: EditText
    private lateinit var voice: EditText
    private lateinit var music: EditText
    private lateinit var footage: EditText
    private lateinit var image: EditText
    private lateinit var prompts: EditText
    private lateinit var status: TextView
    private lateinit var stock: CheckBox
    private lateinit var renderButton: Button
    private lateinit var statusButton: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(10, 18, 32)
        window.navigationBarColor = Color.rgb(10, 18, 32)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(10, 18, 32))
            setPadding(22, 24, 22, 24)
        }
        val scroll = ScrollView(this)
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        content.addView(label("NEXT AI AGENT", 25f, Color.WHITE))
        content.addView(label("Documentary Studio • Full HD cloud render"))

        content.addView(label("App Access Token"))
        token = field("Cloudflare APP_ACCESS_TOKEN", false)
        token.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        content.addView(token)
        content.addView(label("Token শুধু এই ফোনে সেভ থাকবে। APK-তে রাখা নেই।"))

        topic = field("ডকুমেন্টারির Topic")
        script = field("সম্পূর্ণ বাংলা Script", true)
        channel = field("Channel Name", false, "তথ্য দিগন্ত")
        voice = field("Voice-over HTTPS URL (optional)")
        music = field("Background music HTTPS URL (optional)")
        footage = field("Footage HTTPS URL (optional)")
        image = field("Image HTTPS URL (optional)")
        prompts = field("AI Image Prompts (প্রতি লাইনে একটি)", true)
        listOf(topic, script, channel, voice, music, footage, image, prompts).forEach { content.addView(it) }

        content.addView(label("ফোন থেকে মিডিয়া আপলোড (প্রতি ফাইল সর্বোচ্চ 25 MB)"))
        content.addView(pickButton("Voice-over ফাইল বাছাই", "voiceover"))
        content.addView(pickButton("Background music বাছাই", "music"))
        content.addView(pickButton("Footage ভিডিও বাছাই", "footage"))
        content.addView(pickButton("Image বাছাই", "image"))

        stock = CheckBox(this).apply {
            text = "Automatically find free stock footage"
            setTextColor(Color.WHITE)
            isChecked = true
        }
        content.addView(stock)

        renderButton = Button(this).apply {
            text = "START CLOUD RENDER"
            setOnClickListener { startRender() }
        }
        content.addView(renderButton)

        statusButton = Button(this).apply {
            text = "CHECK RENDER STATUS"
            setOnClickListener { checkStatus() }
        }
        content.addView(statusButton)

        status = label("Gateway সংযুক্ত। Topic ও Script দিয়ে Render শুরু করো।")
        content.addView(status)
        content.addView(label("Render GitHub Actions-এ চলবে। MP4 Preview/Download পরবর্তী ধাপে যুক্ত হবে।"))

        scroll.addView(content)
        root.addView(scroll, ViewGroup.LayoutParams(-1, -1))
        setContentView(root)
        restore()
    }

    private fun pickButton(title: String, kind: String): Button {
        return Button(this).apply {
            text = title
            setOnClickListener {
                pickingKind = kind
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = when (kind) {
                        "voiceover", "music" -> "audio/*"
                        "footage" -> "video/*"
                        else -> "image/*"
                    }
                }
                startActivityForResult(intent, 4101)
            }
        }
    }

    @Deprecated("Deprecated by Android, retained for broad device compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 4101 && resultCode == RESULT_OK) {
            data?.data?.let { uri ->
                selectedFiles[pickingKind] = uri
                status.text = "$pickingKind ফাইল নির্বাচন করা হয়েছে।"
            }
        }
    }

    private fun startRender() {
        val accessToken = token.text.toString().trim()
        if (accessToken.isBlank()) {
            status.text = "APP_ACCESS_TOKEN বসাও।"
            return
        }
        if (topic.text.isNullOrBlank() || script.text.isNullOrBlank()) {
            status.text = "Topic এবং Script দিতে হবে।"
            return
        }

        save()
        renderButton.isEnabled = false
        status.text = "মিডিয়া আপলোড ও Render request পাঠানো হচ্ছে..."
        executor.execute {
            try {
                val mediaUrls = mutableMapOf(
                    "voiceover_url" to voice.text.toString().trim(),
                    "music_url" to music.text.toString().trim(),
                    "footage_url" to footage.text.toString().trim(),
                    "image_url" to image.text.toString().trim()
                )
                for (kind in listOf("voiceover", "music", "footage", "image")) {
                    val uri = selectedFiles[kind] ?: continue
                    val uploaded = uploadMedia(kind, uri, accessToken)
                    mediaUrls["${kind}_url"] = uploaded
                }

                val payload = JSONObject()
                    .put("topic", topic.text.toString().trim())
                    .put("script", script.text.toString().trim())
                    .put("channel_name", channel.text.toString().trim())
                    .put("voiceover_url", mediaUrls["voiceover_url"])
                    .put("music_url", mediaUrls["music_url"])
                    .put("footage_url", mediaUrls["footage_url"])
                    .put("image_url", mediaUrls["image_url"])
                    .put("subtitle_language", "bn")
                    .put("auto_stock_footage", stock.isChecked)
                    .put("ai_image_prompts", prompts.text.toString())

                val result = apiRequest("/render", "POST", accessToken, payload.toString())
                val jobId = result.optString("job_id")
                if (jobId.isBlank()) throw Exception(result.optString("error", "Render request failed"))
                activeJobId = jobId
                getPreferences(MODE_PRIVATE).edit().putString("job_id", jobId).apply()
                runOnUiThread {
                    status.text = "Render request সফল! Job ID: $jobId\nStatus দেখা হচ্ছে..."
                    renderButton.isEnabled = true
                    checkStatus()
                }
            } catch (e: Exception) {
                runOnUiThread {
                    status.text = "সমস্যা: ${e.message ?: "Request failed"}"
                    renderButton.isEnabled = true
                }
            }
        }
    }

    private fun uploadMedia(kind: String, uri: Uri, accessToken: String): String {
        val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw Exception("ফাইল পড়া যায়নি: $kind")
        if (bytes.isEmpty() || bytes.size > 25 * 1024 * 1024) {
            throw Exception("$kind ফাইল 25 MB-এর মধ্যে হতে হবে। বড় ফাইলের জন্য HTTPS URL ব্যবহার করো।")
        }
        val mime = contentResolver.getType(uri) ?: when (kind) {
            "voiceover", "music" -> "audio/mpeg"
            "footage" -> "video/mp4"
            else -> "image/jpeg"
        }
        val encodedKind = URLEncoder.encode(kind, "UTF-8")
        val result = apiRequest("/upload?kind=$encodedKind", "POST", accessToken, bytes, mime)
        val mediaUrl = result.optString("media_url")
        if (mediaUrl.isBlank()) throw Exception(result.optString("error", "Upload failed"))
        return mediaUrl
    }

    private fun apiRequest(
        path: String,
        method: String,
        accessToken: String,
        body: String
    ): JSONObject = apiRequest(path, method, accessToken, body.toByteArray(Charsets.UTF_8), "application/json")

    private fun apiRequest(
        path: String,
        method: String,
        accessToken: String,
        body: ByteArray,
        contentType: String
    ): JSONObject {
        val connection = (URL(apiBase + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 30000
            readTimeout = 120000
            doInput = true
            doOutput = method != "GET"
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", contentType)
        }
        try {
            if (method != "GET") connection.outputStream.use { it.write(body) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val responseText = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(responseText)
            if (code !in 200..299) {
                throw Exception(json.optString("error", "HTTP $code"))
            }
            return json
        } finally {
            connection.disconnect()
        }
    }

    private fun checkStatus() {
        val jobId = activeJobId ?: getPreferences(MODE_PRIVATE).getString("job_id", null)
        val accessToken = token.text.toString().trim()
        if (jobId.isNullOrBlank()) {
            status.text = "এখনও কোনো Render Job নেই।"
            return
        }
        if (accessToken.isBlank()) {
            status.text = "APP_ACCESS_TOKEN বসাও।"
            return
        }
        activeJobId = jobId
        statusButton.isEnabled = false
        executor.execute {
            try {
                val encoded = URLEncoder.encode(jobId, "UTF-8")
                val result = apiRequest("/status?id=$encoded", "GET", accessToken, ByteArray(0), "application/json")
                val state = result.optString("status", "unknown")
                val conclusion = result.optString("conclusion", "")
                val runUrl = result.optString("progress_url", "")
                runOnUiThread {
                    status.text = "Render Status: $state" +
                        (if (conclusion.isNotBlank() && conclusion != "null") "\nResult: $conclusion" else "") +
                        (if (runUrl.isNotBlank()) "\nGitHub: $runUrl" else "")
                    statusButton.isEnabled = true
                    if (state == "queued" || state == "in_progress") {
                        handler.postDelayed({ checkStatus() }, 15000)
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    status.text = "Status check সমস্যা: ${e.message}"
                    statusButton.isEnabled = true
                }
            }
        }
    }

    private fun save() {
        getPreferences(MODE_PRIVATE).edit()
            .putString("token", token.text.toString())
            .putString("topic", topic.text.toString())
            .putString("script", script.text.toString())
            .putString("channel", channel.text.toString())
            .putString("voice", voice.text.toString())
            .putString("music", music.text.toString())
            .putString("footage", footage.text.toString())
            .putString("image", image.text.toString())
            .putString("prompts", prompts.text.toString())
            .putBoolean("stock", stock.isChecked)
            .apply()
    }

    private fun restore() {
        val p = getPreferences(MODE_PRIVATE)
        token.setText(p.getString("token", ""))
        topic.setText(p.getString("topic", ""))
        script.setText(p.getString("script", ""))
        channel.setText(p.getString("channel", "তথ্য দিগন্ত"))
        voice.setText(p.getString("voice", ""))
        music.setText(p.getString("music", ""))
        footage.setText(p.getString("footage", ""))
        image.setText(p.getString("image", ""))
        prompts.setText(p.getString("prompts", ""))
        stock.isChecked = p.getBoolean("stock", true)
        activeJobId = p.getString("job_id", null)
    }

    private fun label(value: String, size: Float = 14f, color: Int = Color.rgb(178, 195, 220)) =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            setPadding(2, 12, 2, 12)
        }

    private fun field(hintText: String, multiline: Boolean = false, default: String = "") =
        EditText(this).apply {
            hint = hintText
            setText(default)
            textSize = 15f
            setTextColor(Color.WHITE)
            setHintTextColor(Color.rgb(130, 148, 174))
            setPadding(16, 12, 16, 12)
            setBackgroundColor(Color.rgb(25, 38, 58))
            inputType = if (multiline)
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            else InputType.TYPE_CLASS_TEXT
            if (multiline) {
                minLines = 4
                gravity = Gravity.TOP
            }
            val params = LinearLayout.LayoutParams(-1, if (multiline) 150 else 58)
            params.bottomMargin = 12
            layoutParams = params
        }

    override fun onDestroy() {
        super.onDestroy()
        executor.shutdown()
    }
}

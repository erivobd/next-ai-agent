package com.erivo.nextai

import android.app.Activity
import android.os.Bundle
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.content.Context
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val gateway = "https://billowing-king-9f47next-ai-public-chat.rdridoybd.workers.dev/v1/chat/completions"
    private val executor = Executors.newSingleThreadExecutor()
    private var messages = JSONArray()
    private lateinit var chat: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var composer: EditText
    private lateinit var send: ImageButton
    private lateinit var welcome: LinearLayout
    private var waiting = false

    private val bg = Color.rgb(250, 248, 244)
    private val ink = Color.rgb(38, 37, 34)
    private val muted = Color.rgb(125, 121, 113)
    private val accent = Color.rgb(190, 91, 55)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bg)
        }
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(20, 12, 16, 12)
        }
        val brand = TextView(this).apply {
            text = "next ai"
            textSize = 23f
            setTextColor(ink)
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        top.addView(brand, LinearLayout.LayoutParams(0, -2, 1f))
        val newChat = TextView(this).apply {
            text = "＋  New chat"
            textSize = 14f
            setTextColor(ink)
            setPadding(14, 10, 14, 10)
            setBackground(round(Color.rgb(239, 235, 228), 22))
            setOnClickListener { resetChat() }
        }
        top.addView(newChat)
        root.addView(top)

        val line = View(this).apply { setBackgroundColor(Color.rgb(232, 228, 220)) }
        root.addView(line, LinearLayout.LayoutParams(-1, 1))

        scroll = ScrollView(this).apply { isFillViewport = true }
        chat = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(20, 22, 20, 18)
        }
        welcome = welcomeView()
        chat.addView(welcome)
        scroll.addView(chat)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))

        val composerWrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(14, 10, 14, 10)
            setBackgroundColor(bg)
        }
        val composerCard = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.BOTTOM
            setPadding(14, 8, 8, 8)
            background = round(Color.WHITE, 22)
            elevation = dp(2).toFloat()
        }
        composer = EditText(this).apply {
            hint = "Message Next AI..."
            textSize = 16f
            setTextColor(ink)
            setHintTextColor(Color.rgb(158, 153, 144))
            setBackgroundColor(Color.TRANSPARENT)
            minLines = 1
            maxLines = 5
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
            imeOptions = EditorInfo.IME_ACTION_SEND
            setPadding(2, 10, 8, 10)
            setOnEditorActionListener { _, action, _ ->
                if (action == EditorInfo.IME_ACTION_SEND) { sendMessage(); true } else false
            }
        }
        composerCard.addView(composer, LinearLayout.LayoutParams(0, -2, 1f))
        send = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_menu_send)
            imageTintList = android.content.res.ColorStateList.valueOf(Color.WHITE)
            background = round(accent, 18)
            contentDescription = "Send message"
            setPadding(dp(12), dp(12), dp(12), dp(12))
            setOnClickListener { sendMessage() }
        }
        composerCard.addView(send, LinearLayout.LayoutParams(dp(46), dp(46)))
        composerWrap.addView(composerCard)
        val foot = TextView(this).apply {
            text = "Next AI can make mistakes. Check important information."
            textSize = 11f
            setTextColor(muted)
            gravity = Gravity.CENTER
            setPadding(4, 8, 4, 2)
        }
        composerWrap.addView(foot)
        root.addView(composerWrap)
        setContentView(root)
    }

    private fun welcomeView(): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(4, dp(78), 4, 0)
            val mark = TextView(this@MainActivity).apply {
                text = "✳"
                textSize = 38f
                setTextColor(accent)
                gravity = Gravity.CENTER
            }
            addView(mark)
            addView(TextView(this@MainActivity).apply {
                text = "What can I help you with?"
                textSize = 25f
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                setTextColor(ink)
                gravity = Gravity.CENTER
                setPadding(0, 12, 0, 8)
            })
            addView(TextView(this@MainActivity).apply {
                text = "Ask anything, explore an idea, or create something great."
                textSize = 14f
                setTextColor(muted)
                gravity = Gravity.CENTER
            })
            val suggestions = listOf("একটি নতুন আইডিয়া খুঁজে দাও", "আমার জন্য একটি ডকুমেন্টারি স্ক্রিপ্ট লেখো", "কঠিন বিষয় সহজভাবে বুঝিয়ে দাও")
            suggestions.forEach { prompt ->
                val item = TextView(this@MainActivity).apply {
                    text = prompt + "   ↗"
                    textSize = 14f
                    setTextColor(ink)
                    setPadding(dp(16), dp(14), dp(16), dp(14))
                    background = round(Color.WHITE, 14)
                    setOnClickListener { composer.setText(prompt); composer.setSelection(composer.text.length); sendMessage() }
                }
                val lp = LinearLayout.LayoutParams(-1, -2)
                lp.topMargin = dp(12)
                addView(item, lp)
            }
        }
    }

    private fun sendMessage() {
        val prompt = composer.text.toString().trim()
        if (prompt.isEmpty() || waiting) return
        if (messages.length() == 0) chat.removeView(welcome)
        messages.put(JSONObject().put("role", "user").put("content", prompt))
        addBubble(prompt, true)
        composer.setText("")
        hideKeyboard()
        waiting = true
        send.isEnabled = false
        val loading = addBubble("Thinking…", false)
        executor.execute {
            try {
                val body = JSONObject()
                    .put("model", "openrouter/free")
                    .put("messages", messages)
                    .put("temperature", 0.7)
                    .put("stream", false)
                val connection = (URL(gateway).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 20000
                    readTimeout = 120000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                }
                val response: String
                try {
                    connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                    val code = connection.responseCode
                    val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                    response = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
                    if (code !in 200..299) {
                        val error = JSONObject(response).optJSONObject("error")?.optString("message")
                        throw Exception(error ?: "Server returned HTTP $code")
                    }
                } finally { connection.disconnect() }
                val answer = JSONObject(response).optJSONArray("choices")
                    ?.optJSONObject(0)?.optJSONObject("message")?.optString("content")
                    ?.takeIf { it.isNotBlank() } ?: throw Exception("AI returned an empty response")
                messages.put(JSONObject().put("role", "assistant").put("content", answer))
                runOnUiThread {
                    chat.removeView(loading)
                    addBubble(answer, false)
                    waiting = false
                    send.isEnabled = true
                }
            } catch (e: Exception) {
                runOnUiThread {
                    chat.removeView(loading)
                    addBubble("সংযোগে সমস্যা হয়েছে: ${e.message ?: "Unknown error"}\n\nPublic Chat Worker বা Gateway সংযোগ পরীক্ষা করো।", false)
                    waiting = false
                    send.isEnabled = true
                }
            }
        }
    }

    private fun addBubble(text: String, user: Boolean): View {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = if (user) Gravity.END else Gravity.START
            setPadding(0, dp(8), 0, dp(8))
        }
        val bubble = TextView(this).apply {
            this.text = text
            textSize = 15.5f
            setTextColor(ink)
            setPadding(dp(15), dp(12), dp(15), dp(12))
            background = round(if (user) Color.rgb(239, 231, 222) else Color.WHITE, 16)
        }
        val lp = LinearLayout.LayoutParams(if (user) -2 else -1, -2)
        lp.width = if (user) (resources.displayMetrics.widthPixels * 0.78).toInt() else -1
        row.addView(bubble, lp)
        chat.addView(row)
        scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
        return row
    }

    private fun resetChat() {
        messages = JSONArray()
        chat.removeAllViews()
        welcome = welcomeView()
        chat.addView(welcome)
    }

    private fun hideKeyboard() {
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
            .hideSoftInputFromWindow(composer.windowToken, 0)
    }

    private fun round(color: Int, radius: Int) = android.graphics.drawable.GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    override fun onDestroy() {
        executor.shutdown()
        super.onDestroy()
    }
}

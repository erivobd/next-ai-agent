package com.erivo.nextai

import android.app.Activity
import android.os.Bundle
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.content.Intent
import android.net.Uri
import android.text.InputType
import android.widget.*
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors
import com.google.firebase.auth.FirebaseAuth
import com.google.android.gms.tasks.Tasks

class MainActivity : Activity() {
    private val bg = Color.rgb(0, 31, 24)
    private val panel = Color.rgb(7, 48, 38)
    private val panel2 = Color.rgb(12, 61, 49)
    private val lime = Color.rgb(218, 242, 0)
    private val cyan = Color.rgb(169, 198, 176)
    private val muted = Color.rgb(151, 178, 166)
    private val white = Color.rgb(240, 247, 237)
    private val apiBase = "https://delicate-resonance-b996next-ai-render-gateway.rdridoybd.workers.dev"
    private val executor = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private val selectedFiles = mutableMapOf<String, Uri>()
    private var pickingKind = ""
    private var activeJobId: String? = null
    private lateinit var root: LinearLayout
    private lateinit var page: LinearLayout
    private lateinit var nav: LinearLayout
    private lateinit var topic: EditText
    private lateinit var script: EditText
    private lateinit var channel: EditText
    private lateinit var voice: EditText
    private lateinit var music: EditText
    private lateinit var footage: EditText
    private lateinit var image: EditText
    private lateinit var prompts: EditText
    private lateinit var status: TextView
    private lateinit var stock: CheckBox
    private lateinit var renderButton: TextView
    private lateinit var statusButton: TextView
    private var currentTab = "Home"
    private var selectedStyle = "Modern Motion"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (FirebaseAuth.getInstance().currentUser == null) { showAuthScreen(); return }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) window.setDecorFitsSystemWindows(true)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bg)
        }
        page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            clipToPadding = false
            setPadding(dp(20), dp(12), dp(20), dp(24))
            addView(page)
        }
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        nav = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(8), dp(8), dp(8))
            minimumHeight = dp(64)
            background = rounded(panel, 22f)
        }
        val navWrap = LinearLayout(this).apply {
            setPadding(dp(12), dp(6), dp(12), dp(10))
            setBackgroundColor(bg)
            addView(nav, LinearLayout.LayoutParams(-1, dp(64)))
        }
        root.addView(navWrap)
        setContentView(root)
        restore()
        showTab("Home")
    }

    private fun showTab(tab: String) {
        currentTab = tab
        page.removeAllViews()
        when (tab) {
            "Home" -> homePage()
            "Create" -> createPage()
            "Projects" -> projectsPage()
            "AI Chat" -> chatPage()
            else -> settingsPage()
        }
        buildNav()
    }

    private fun buildNav() {
        nav.removeAllViews()
        listOf("Home", "Create", "Projects", "AI Chat", "Settings").forEach { item ->
            val active = currentTab == item
            val label = TextView(this).apply {
                text = when(item) { "AI Chat" -> "✦\nAI"; "Projects" -> "▣\nProjects"; "Create" -> "＋\nCreate"; "Settings" -> "⚙\nSettings"; else -> "⌂\nHome" }
                gravity = Gravity.CENTER
                textSize = if (active) 11f else 10f
                setTextColor(if (active) lime else muted)
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                setPadding(dp(4), dp(2), dp(4), dp(2))
                setOnClickListener { showTab(item) }
            }
            nav.addView(label, LinearLayout.LayoutParams(0, -1, 1f))
        }
    }

    private fun homePage() {
        page.addView(rowHeader())
        page.addView(space(18))
        val hero = card()
        hero.addView(kicker("NEXT AI  /  CREATIVE STUDIO", lime))
        hero.addView(text("Make something\nextraordinary.", 30f, white, true))
        hero.addView(space(8))
        hero.addView(text("অডিও বা স্ক্রিপ্ট দাও, স্টাইল বেছে নাও। বাকিটা AI সামলাবে।", 14f, muted))
        hero.addView(space(18))
        val cta = action("＋   অ্যানিমেশন বানাও", lime, bg) { showTab("Create") }
        hero.addView(cta)
        page.addView(hero)
        page.addView(space(14))
        val stats = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        stats.addView(statCard("01", "New project", "Start creating"), LinearLayout.LayoutParams(0, -2, 1f))
        stats.addView(spaceView(10))
        stats.addView(statCard("AI", "AI Studio", "Ideas to video"), LinearLayout.LayoutParams(0, -2, 1f))
        page.addView(stats)
        page.addView(space(22))
        page.addView(sectionTitle("তৈরি শুরু করো", "তোমার পরের ভিডিওর জন্য একটি পথ বেছে নাও"))
        page.addView(space(10))
        page.addView(quickAction("✦", "AI Studio", "অডিও, স্ক্রিপ্ট ও স্টাইল দিয়ে ভিডিও বানাও") { showTab("AI Chat") })
        page.addView(space(8))
        page.addView(quickAction("▣", "Template Library", "তোমার পছন্দের ভিডিও ডিজাইন বেছে নাও") { showTab("Projects") })
        page.addView(space(20))
        page.addView(sectionTitle("Cloud workspace", "তোমার মিডিয়া ও রেন্ডার সার্ভিস"))
        page.addView(space(10))
        val info = card()
        info.addView(rowText("Render engine", "GitHub Actions", lime))
        info.addView(space(10))
        info.addView(rowText("Cloudflare", "Connection setup", lime))
        info.addView(space(10))
        info.addView(text("নোট: সার্ভার সংযোগ যাচাই না হওয়া পর্যন্ত কোনো Render-কে সম্পন্ন দেখানো হবে না।", 12f, muted))
        page.addView(info)
    }

    private fun rowHeader(): View {
        val wrap = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val left = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        left.addView(kicker("NEXT AI  /  STUDIO", cyan))
        left.addView(text("হ্যালো, Creator 👋", 22f, white, true))
        wrap.addView(left, LinearLayout.LayoutParams(0, -2, 1f))
        val pill = TextView(this).apply {
            text = "●  BETA"
            textSize = 10f
            setTextColor(lime)
            setPadding(12, 8, 12, 8)
            background = rounded(panel2, 30f)
        }
        wrap.addView(pill)
        return wrap
    }

    private fun createPage() {
        page.addView(pageHeading("অ্যানিমেশন বানাও", "দুইভাবে শুরু করা যায়। যেটা সহজ লাগে সেটাই বেছে নাও।"))
        page.addView(space(14))
        page.addView(sectionTitle("শুরু করার পদ্ধতি", "Cloudflare একবার যুক্ত করো, অথবা AI দিয়ে নির্দেশনা তৈরি করো"))
        page.addView(space(10))
        page.addView(quickAction("☁", "এক ক্লিকে Cloudflare", "একবার সংযোগ, পরে স্বয়ংক্রিয় ব্যবহার") { showTab("Settings") })
        page.addView(space(8))
        page.addView(quickAction("✦", "AI Chat দিয়ে", "Prompt তৈরি করে Studio-তে নিয়ে আসো") { showTab("AI Chat") })
        page.addView(space(18))
        page.addView(sectionTitle("ভিডিওর স্টাইল বেছে নাও", "স্টাইল বদলালে AI Director-এর নির্দেশনাও বদলাবে"))
        page.addView(space(10))
        val styleLabel = text("নির্বাচিত: $selectedStyle", 13f, lime, true)
        page.addView(styleLabel)
        page.addView(space(8))
        listOf("Modern Motion", "Poster Collage", "Cinematic", "Minimal").forEach { style ->
            val styleCard = quickAction("✧", style, when(style) {
                "Poster Collage" -> "কোলাজ, পোস্টার ও কাগজের টেক্সচার"
                "Cinematic" -> "সিনেমাটিক দৃশ্য ও মুড"
                "Minimal" -> "পরিষ্কার, মিনিমাল মোশন"
                else -> "আধুনিক টাইপোগ্রাফি ও ট্রানজিশন"
            }) {
                selectedStyle = style
                styleLabel.text = "নির্বাচিত: $selectedStyle"
            }
            page.addView(styleCard)
            page.addView(space(7))
        }
        page.addView(space(10))
        val form = card()
        form.addView(kicker("01  /  PROJECT DETAILS", lime))
        topic = input("ভিডিওর বিষয় বা Topic", false)
        script = input("সম্পূর্ণ Script এখানে পেস্ট করো", true)
        channel = input("Channel name", false)
        channel.setText("তথ্য দিগন্ত")
        form.addView(fieldLabel("ভিডিওর বিষয়"))
        form.addView(topic)
        form.addView(space(10))
        form.addView(fieldLabel("ভিডিও স্ক্রিপ্ট"))
        form.addView(script)
        form.addView(space(10))
        form.addView(fieldLabel("চ্যানেলের নাম"))
        form.addView(channel)
        page.addView(form)
        page.addView(space(12))
        val media = card()
        media.addView(kicker("02  /  MEDIA INPUTS", lime))
        media.addView(text("Voice, music ও footage যোগ করো", 17f, white, true))
        media.addView(space(6))
        voice = input("Voice-over URL (optional)", false)
        music = input("Background music URL (optional)", false)
        footage = input("Footage URL (optional)", false)
        image = input("Image URL (optional)", false)
        prompts = input("AI image prompts, প্রতি লাইনে একটি", true)
        listOf(voice, music, footage, image, prompts).forEach { media.addView(it); media.addView(space(7)) }
        media.addView(pickButton("＋  Voice-over ফাইল", "voiceover"))
        media.addView(pickButton("＋  Background music", "music"))
        media.addView(pickButton("＋  Video footage", "footage"))
        media.addView(pickButton("＋  Image", "image"))
        stock = CheckBox(this).apply { text = "Free stock footage অটো খুঁজবে"; setTextColor(white); buttonTintList = android.content.res.ColorStateList.valueOf(lime); isChecked = true }
        media.addView(stock)
        page.addView(media)
        page.addView(space(12))
        val render = card()
        render.addView(kicker("03  /  GENERATE", lime))
        render.addView(text("Ready to create?", 20f, white, true))
        render.addView(space(8))
        status = text("Topic ও Script দিলে Render request পাঠাতে পারবে।", 13f, muted)
        render.addView(status)
        render.addView(space(14))
        renderButton = action("START RENDER  ↗", lime, bg) { startRender() }
        render.addView(renderButton)
        render.addView(space(8))
        statusButton = action("CHECK STATUS", panel2, white) { checkStatus() }
        render.addView(statusButton)
        page.addView(render)
        page.addView(space(18))
    }

    private fun projectsPage() {
        page.addView(pageHeading("আমার Projects", "তোমার সব ভিডিও ও Render-এর অবস্থা"))
        page.addView(space(16))
        val active = card()
        active.addView(kicker("LATEST RENDER", cyan))
        active.addView(text("তোমার সাম্প্রতিক কাজ", 18f, white, true))
        active.addView(space(8))
        val job = activeJobId ?: getPreferences(MODE_PRIVATE).getString("job_id", null)
        active.addView(text(if (job.isNullOrBlank()) "এখনও কোনো Render job তৈরি হয়নি।" else "Job ID: $job", 13f, muted))
        active.addView(space(12))
        active.addView(action("Render status দেখো", lime, bg) { checkStatus() })
        page.addView(active)
        page.addView(space(12))
        val note = card()
        note.addView(text("Project library", 18f, white, true))
        note.addView(space(8))
        note.addView(text("ভিডিও Preview, Download এবং পুরোনো Render history এই অংশে যুক্ত হবে। বর্তমানে backend থেকে MP4 asset প্রকাশ ও preview যাচাই সম্পূর্ণ হয়নি, তাই এখানে ভুয়া project দেখানো হচ্ছে না।", 13f, muted))
        page.addView(note)
        page.addView(space(12))
        page.addView(action("＋  নতুন Project", lime, bg) { showTab("Create") })
    }

    private fun chatPage() {
        page.addView(pageHeading("AI Director", "তোমার ভিডিওর পরিকল্পনা তৈরি করো"))
        page.addView(space(16))
        val box = card()
        box.addView(kicker("NEXT AI  /  ASSISTANT", cyan))
        box.addView(text("তোমার পরের ভিডিওর আইডিয়া কী?", 21f, white, true))
        box.addView(space(8))
        box.addView(text("এখানে AI chat interface-এর নতুন ডিজাইন রাখা হয়েছে। Live model connection এখনো যুক্ত হয়নি।", 13f, muted))
        box.addView(space(14))
        box.addView(action("ভিডিও তৈরি শুরু করো  ↗", lime, bg) { showTab("Create") })
        page.addView(box)
        page.addView(space(12))
        page.addView(quickAction("✦", "Documentary ideas", "রিসার্চ-ভিত্তিক বিষয় নির্বাচন") { showTab("Create") })
        page.addView(space(8))
        page.addView(quickAction("✎", "Script workspace", "স্ক্রিপ্ট লিখে Create-এ পাঠাও") { showTab("Create") })
    }

    private fun firebaseIdToken(): String {
        val user = FirebaseAuth.getInstance().currentUser ?: throw Exception("Not signed in")
        return Tasks.await(user.getIdToken(false)).token ?: throw Exception("Firebase ID token পাওয়া যায়নি")
    }

    private fun showAuthScreen() {
        val shell = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(24), dp(28), dp(24), dp(28))
            setBackgroundColor(bg)
        }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(22))
            background = rounded(panel, 22f)
        }
        content.addView(kicker("NEXT AI  /  SECURE ACCESS", cyan))
        content.addView(space(10))
        content.addView(text("Welcome back.", 28f, white, true))
        content.addView(text("তোমার অ্যাকাউন্টে Login করো অথবা নতুন অ্যাকাউন্ট তৈরি করো।", 13f, muted))
        content.addView(space(18))
        val email = input("Email address", false).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
        }
        val password = input("Password (কমপক্ষে ৬ অক্ষর)", false).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        content.addView(email)
        content.addView(space(10))
        content.addView(password)
        content.addView(space(14))
        val message = text("Firebase Authentication দিয়ে নিরাপদ সংযোগ।", 12f, muted)
        content.addView(message)
        content.addView(space(12))
        lateinit var login: TextView
        login = action("LOGIN  ↗", lime, bg) {
            val mail = email.text.toString().trim()
            val pass = password.text.toString()
            if (mail.isBlank() || pass.isBlank()) { message.text = "Email ও Password দুটোই দিতে হবে।"; return@action }
            login.isEnabled = false
            executor.execute {
                try {
                    Tasks.await(FirebaseAuth.getInstance().signInWithEmailAndPassword(mail, pass))
                    runOnUiThread { recreate() }
                } catch (e: Exception) {
                    runOnUiThread { message.text = "Login হয়নি: ${e.cause?.message ?: e.message}"; login.isEnabled = true }
                }
            }
        }
        content.addView(login)
        content.addView(space(8))
        lateinit var register: TextView
        register = action("CREATE ACCOUNT", panel2, white) {
            val mail = email.text.toString().trim()
            val pass = password.text.toString()
            if (mail.isBlank() || pass.length < 6) { message.text = "সঠিক Email এবং কমপক্ষে ৬ অক্ষরের Password দাও।"; return@action }
            register.isEnabled = false
            executor.execute {
                try {
                    Tasks.await(FirebaseAuth.getInstance().createUserWithEmailAndPassword(mail, pass))
                    runOnUiThread { recreate() }
                } catch (e: Exception) {
                    runOnUiThread { message.text = "Account তৈরি হয়নি: ${e.cause?.message ?: e.message}"; register.isEnabled = true }
                }
            }
        }
        content.addView(register)
        shell.addView(content, LinearLayout.LayoutParams(-1, -2))
        setContentView(shell)
    }

    private fun settingsPage() {
        page.addView(pageHeading("Cloudflare Setup", "একবার সংযোগ করো, এরপর স্বয়ংক্রিয়ভাবে ব্যবহার করো"))
        page.addView(space(16))
        val account = card()
        account.addView(kicker("ACCOUNT  /  SECURITY", lime))
        account.addView(text("Firebase account", 19f, white, true))
        account.addView(space(8))
        account.addView(text(FirebaseAuth.getInstance().currentUser?.email ?: "Signed in", 13f, muted))
        account.addView(space(12))
        account.addView(action("Sign out", panel2, white) {
            FirebaseAuth.getInstance().signOut()
            getPreferences(MODE_PRIVATE).edit().remove("job_id").apply()
            activeJobId = null
            showAuthScreen()
        })
        page.addView(account)
        page.addView(space(12))
        val about = card()
        about.addView(text("Cloudflare connection", 18f, white, true))
        about.addView(space(6))
        about.addView(text("Firebase Authentication • Dark creative workspace\nBuild: 0.3.0", 13f, muted))
        page.addView(about)
    }

    private fun pageHeading(title: String, subtitle: String): View {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(kicker("NEXT AI  /  WORKSPACE", cyan))
            addView(text(title, 27f, white, true))
            addView(text(subtitle, 13f, muted))
        }
    }

    private fun sectionTitle(title: String, sub: String): View {
        val v = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        v.addView(text(title, 18f, white, true))
        v.addView(text(sub, 12f, muted))
        return v
    }

    private fun quickAction(icon: String, title: String, sub: String, click: () -> Unit): View {
        val box = card()
        val line = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val glyph = TextView(this).apply { text = icon; textSize = 22f; setTextColor(lime); gravity = Gravity.CENTER; background = rounded(panel2, 14f); }
        line.addView(glyph, LinearLayout.LayoutParams(48, 48))
        val labels = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(12, 0, 0, 0) }
        labels.addView(text(title, 15f, white, true))
        labels.addView(text(sub, 11f, muted))
        line.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        line.addView(text("›", 25f, muted))
        box.addView(line)
        box.setOnClickListener { click() }
        return box
    }

    private fun statCard(value: String, title: String, sub: String): View {
        val box = card()
        box.addView(text(value, 24f, lime, true))
        box.addView(text(title, 14f, white, true))
        box.addView(text(sub, 11f, muted))
        return box
    }

    private fun rowText(left: String, right: String, color: Int): View {
        val line = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        line.addView(text(left, 13f, white), LinearLayout.LayoutParams(0, -2, 1f))
        line.addView(text(right, 12f, color))
        return line
    }

    private fun card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(17, 17, 17, 17)
        background = rounded(panel, 20f)
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = 2 }
    }

    private fun input(hintText: String, multiline: Boolean): EditText = EditText(this).apply {
        hint = hintText
        textSize = 14f
        setTextColor(white)
        setHintTextColor(muted)
        setPadding(14, 12, 14, 12)
        background = rounded(panel2, 13f)
        inputType = if (multiline) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE else InputType.TYPE_CLASS_TEXT
        if (multiline) { minLines = 5; gravity = Gravity.TOP }
        layoutParams = LinearLayout.LayoutParams(-1, if (multiline) 150 else 52)
    }

    private fun fieldLabel(s: String) = text(s, 12f, muted, true)
    private fun kicker(s: String, color: Int = cyan) = text(s, 10f, color, true)
    private fun text(s: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
        text = s; textSize = size; setTextColor(color)
        if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        setLineSpacing(2f, 1.05f)
    }
    private fun space(h: Int) = View(this).apply { layoutParams = LinearLayout.LayoutParams(1, h) }
    private fun spaceView(w: Int) = View(this).apply { layoutParams = LinearLayout.LayoutParams(w, 1) }
    private fun rounded(color: Int, radius: Float) = GradientDrawable().apply { setColor(color); cornerRadius = radius }
    private fun action(label: String, color: Int, textColor: Int, click: () -> Unit) = TextView(this).apply {
        text = label; textSize = 13f; gravity = Gravity.CENTER; typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        setTextColor(textColor); setPadding(14, 15, 14, 15); background = rounded(color, 14f)
        setOnClickListener { click() }
    }
    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density + 0.5f).toInt()

    private fun pickButton(title: String, kind: String): TextView = action(title, panel2, white) {
        pickingKind = kind
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = when (kind) { "voiceover", "music" -> "audio/*"; "footage" -> "video/*"; else -> "image/*" }
        }
        startActivityForResult(intent, 4101)
    }

    @Deprecated("Deprecated by Android, retained for broad device compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 4101 && resultCode == RESULT_OK) data?.data?.let { uri ->
            selectedFiles[pickingKind] = uri
            toast("$pickingKind ফাইল নির্বাচন করা হয়েছে")
        }
    }

    private fun startRender() {
        if (topic.text.isNullOrBlank() || script.text.isNullOrBlank()) { toast("Topic এবং Script দিতে হবে"); return }
        save()
        renderButton.isEnabled = false
        status.text = "মিডিয়া আপলোড ও Render request পাঠানো হচ্ছে..."
        executor.execute {
            try {
                val accessToken = firebaseIdToken()
                val mediaUrls = mutableMapOf("voiceover_url" to voice.text.toString().trim(), "music_url" to music.text.toString().trim(), "footage_url" to footage.text.toString().trim(), "image_url" to image.text.toString().trim())
                for (kind in listOf("voiceover", "music", "footage", "image")) {
                    val uri = selectedFiles[kind] ?: continue
                    mediaUrls["${kind}_url"] = uploadMedia(kind, uri, accessToken)
                }
                val payload = JSONObject()
                    .put("topic", topic.text.toString().trim()).put("script", script.text.toString().trim())
                    .put("channel_name", channel.text.toString().trim())
                    .put("voiceover_url", mediaUrls["voiceover_url"]).put("music_url", mediaUrls["music_url"])
                    .put("footage_url", mediaUrls["footage_url"]).put("image_url", mediaUrls["image_url"])
                    .put("subtitle_language", "bn").put("auto_stock_footage", stock.isChecked)
                    .put("ai_image_prompts", prompts.text.toString()).put("visual_style", selectedStyle)
                val result = apiRequest("/render", "POST", accessToken, payload.toString())
                val jobId = result.optString("job_id")
                if (jobId.isBlank()) throw Exception(result.optString("error", "Render request failed"))
                activeJobId = jobId
                getPreferences(MODE_PRIVATE).edit().putString("job_id", jobId).apply()
                runOnUiThread { status.text = "Render job queued\n$jobId"; renderButton.isEnabled = true; checkStatus() }
            } catch (e: Exception) {
                runOnUiThread { status.text = "Render error: ${e.message}"; renderButton.isEnabled = true; if (FirebaseAuth.getInstance().currentUser == null) showAuthScreen() }
            }
        }
    }

    private fun uploadMedia(kind: String, uri: Uri, accessToken: String): String {
        val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: throw Exception("ফাইল পড়া যায়নি")
        if (bytes.isEmpty() || bytes.size > 25 * 1024 * 1024) throw Exception("ফাইল 25 MB-এর মধ্যে হতে হবে")
        val mime = contentResolver.getType(uri) ?: when(kind) { "voiceover", "music" -> "audio/mpeg"; "footage" -> "video/mp4"; else -> "image/jpeg" }
        val result = apiRequest("/upload?kind=${URLEncoder.encode(kind, "UTF-8")}", "POST", accessToken, bytes, mime)
        val url = result.optString("media_url")
        if (url.isBlank()) throw Exception(result.optString("error", "Upload failed"))
        return url
    }

    private fun apiRequest(path: String, method: String, accessToken: String, body: String): JSONObject =
        apiRequest(path, method, accessToken, body.toByteArray(Charsets.UTF_8), "application/json")

    private fun apiRequest(path: String, method: String, accessToken: String, body: ByteArray, contentType: String): JSONObject {
        val c = (URL(apiBase + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method; connectTimeout = 30000; readTimeout = 120000; doInput = true; doOutput = method != "GET"
            setRequestProperty("Authorization", "Bearer $accessToken"); setRequestProperty("Content-Type", contentType)
        }
        try {
            if (method != "GET") c.outputStream.use { it.write(body) }
            val code = c.responseCode
            val stream = if (code in 200..299) c.inputStream else c.errorStream
            val json = JSONObject(stream?.bufferedReader()?.use { it.readText() } ?: "{}")
            if (code !in 200..299) throw Exception(json.optString("error", "HTTP $code"))
            return json
        } finally { c.disconnect() }
    }

    private fun checkStatus() {
        val jobId = activeJobId ?: getPreferences(MODE_PRIVATE).getString("job_id", null)
        val accessToken = try { firebaseIdToken() } catch (e: Exception) { toast("আবার Login করো"); showAuthScreen(); return }
        if (jobId.isNullOrBlank()) { toast("এখনও কোনো Render job নেই"); return }
        executor.execute {
            try {
                val result = apiRequest("/status?id=${URLEncoder.encode(jobId, "UTF-8")}", "GET", accessToken, ByteArray(0), "application/json")
                val state = result.optString("status", "unknown")
                val conclusion = result.optString("conclusion", "")
                runOnUiThread {
                    if (::status.isInitialized) status.text = "Render status: $state" + if (conclusion.isNotBlank() && conclusion != "null") "\nResult: $conclusion" else ""
                    if (state == "queued" || state == "in_progress") handler.postDelayed({ checkStatus() }, 15000)
                }
            } catch (e: Exception) { runOnUiThread { if (::status.isInitialized) status.text = "Status check: ${e.message}"; if (FirebaseAuth.getInstance().currentUser == null) showAuthScreen() } }
        }
    }

    private fun save() {
        getPreferences(MODE_PRIVATE).edit().putString("topic", topic.text.toString()).putString("script", script.text.toString())
            .putString("channel", channel.text.toString()).putString("voice", voice.text.toString()).putString("music", music.text.toString())
            .putString("footage", footage.text.toString()).putString("image", image.text.toString()).putString("prompts", prompts.text.toString())
            .putBoolean("stock", stock.isChecked).apply()
    }

    private fun restore() {
        val p = getPreferences(MODE_PRIVATE)
        activeJobId = p.getString("job_id", null)
    }

    override fun onDestroy() { super.onDestroy(); executor.shutdown() }
}

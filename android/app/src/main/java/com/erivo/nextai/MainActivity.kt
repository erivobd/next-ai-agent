package com.erivo.nextai

import android.app.Activity
import android.os.Bundle
import android.graphics.Color
import android.view.Gravity
import android.view.ViewGroup
import android.widget.*
import android.text.InputType

class MainActivity : Activity() {
    private lateinit var topic: EditText
    private lateinit var script: EditText
    private lateinit var channel: EditText
    private lateinit var voice: EditText
    private lateinit var music: EditText
    private lateinit var footage: EditText
    private lateinit var image: EditText
    private lateinit var prompts: EditText
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(10, 18, 32)
        window.navigationBarColor = Color.rgb(10, 18, 32)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(10, 18, 32))
            setPadding(22, 28, 22, 24)
        }
        val scroll = ScrollView(this)
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val title = TextView(this).apply {
            text = "NEXT AI AGENT"
            textSize = 25f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER_VERTICAL
        }
        content.addView(title)
        content.addView(label("Documentary Studio • Full HD render"))
        topic = field("ডকুমেন্টারির Topic")
        script = field("সম্পূর্ণ বাংলা Script", true)
        channel = field("Channel Name", false, "তথ্য দিগন্ত")
        voice = field("Voice-over URL (optional)")
        music = field("Background music URL (optional)")
        footage = field("Footage URL (optional)")
        image = field("Image URL (optional)")
        prompts = field("AI Image Prompts (প্রতি লাইনে একটি)", true)
        listOf(topic, script, channel, voice, music, footage, image, prompts).forEach { content.addView(it) }
        val stock = CheckBox(this).apply {
            text = "Automatically find free stock footage"
            setTextColor(Color.WHITE)
            isChecked = true
        }
        content.addView(stock)
        val button = Button(this).apply {
            text = "SAVE DOCUMENTARY DETAILS"
            setOnClickListener {
                if (topic.text.isNullOrBlank() || script.text.isNullOrBlank()) {
                    status.text = "Topic এবং Script দিতে হবে।"
                } else {
                    getPreferences(MODE_PRIVATE).edit()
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
                    status.text = "তথ্য ফোনে সেভ হয়েছে। Render সংযোগ পরবর্তী ধাপে যুক্ত হবে।"
                }
            }
        }
        content.addView(button)
        status = label("এখনও কোনো তথ্য সেভ করা হয়নি।")
        content.addView(status)
        content.addView(label("নোট: এই প্রাথমিক APK-তে তথ্য ফোনে সেভ হয়। Cloud Render/Upload/Preview সংযোগ এখনও যুক্ত হয়নি।"))
        scroll.addView(content)
        root.addView(scroll, ViewGroup.LayoutParams(-1, -1))
        setContentView(root)
        restore()
    }

    private fun restore() {
        val p = getPreferences(MODE_PRIVATE)
        topic.setText(p.getString("topic", ""))
        script.setText(p.getString("script", ""))
        channel.setText(p.getString("channel", "তথ্য দিগন্ত"))
        voice.setText(p.getString("voice", ""))
        music.setText(p.getString("music", ""))
        footage.setText(p.getString("footage", ""))
        image.setText(p.getString("image", ""))
        prompts.setText(p.getString("prompts", ""))
    }

    private fun label(value: String) = TextView(this).apply {
        text = value
        textSize = 14f
        setTextColor(Color.rgb(178, 195, 220))
        setPadding(2, 12, 2, 12)
    }

    private fun field(hintText: String, multiline: Boolean = false, default: String = "") = EditText(this).apply {
        hint = hintText
        setText(default)
        textSize = 15f
        setTextColor(Color.WHITE)
        setHintTextColor(Color.rgb(130, 148, 174))
        setPadding(16, 12, 16, 12)
        setBackgroundColor(Color.rgb(25, 38, 58))
        inputType = if (multiline) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE else InputType.TYPE_CLASS_TEXT
        if (multiline) {
            minLines = 4
            gravity = Gravity.TOP
        }
        val params = LinearLayout.LayoutParams(-1, if (multiline) 150 else 58)
        params.bottomMargin = 12
        layoutParams = params
    }
}

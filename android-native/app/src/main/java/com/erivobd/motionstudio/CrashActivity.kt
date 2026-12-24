package com.erivobd.motionstudio

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * Deliberately uses only platform Android Views. This activity runs in a separate
 * process so it can remain visible after the crashed Compose process is terminated.
 */
class CrashActivity : Activity() {
    companion object {
        const val EXTRA_STACK_TRACE = "com.erivobd.motionstudio.extra.STACK_TRACE"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val report = intent.getStringExtra(EXTRA_STACK_TRACE) ?: "No crash stack trace was supplied."

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(18))
            setBackgroundColor(Color.rgb(12, 18, 16))
        }

        val heading = TextView(this).apply {
            text = "MotionStudio crash report"
            textSize = 20f
            setTextColor(Color.WHITE)
            setPadding(0, 0, 0, dp(12))
        }
        val copy = Button(this).apply {
            text = "Copy Error"
            setOnClickListener {
                val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                clipboard.setPrimaryClip(ClipData.newPlainText("MotionStudio crash", report))
                Toast.makeText(this@CrashActivity, "Crash report copied", Toast.LENGTH_SHORT).show()
            }
        }
        val details = TextView(this).apply {
            text = report
            textSize = 12f
            setTextColor(Color.rgb(230, 238, 234))
            typeface = android.graphics.Typeface.MONOSPACE
            setTextIsSelectable(true)
            setPadding(0, dp(12), 0, dp(20))
        }
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            addView(details, ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ))
        }

        root.addView(heading, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ))
        root.addView(copy, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ))
        root.addView(scroll, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        ))
        setContentView(root)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}

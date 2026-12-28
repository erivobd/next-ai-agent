package com.erivobd.motionstudiolite

import android.content.ContentValues
import android.content.Context
import android.graphics.*
import android.media.*
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.view.Surface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Base64
import kotlin.math.max

class Mp4Exporter(private val context: Context) {
    @Volatile private var cancelled = false
    fun cancelExport() { cancelled = true }

    fun exportProjectNative(activity: android.app.Activity, webView: WebView, manifestJson: String) {
        cancelled = false
        Thread {
            try {
                val result = export(manifestJson) { pct, label ->
                    webView.post { webView.evaluateJavascript("window.__onExportProgress && window.__onExportProgress(" + pct + ", " + JSONObject.quote(label) + ")", null) }
                }
                webView.post { webView.evaluateJavascript("window.__onExportDone && window.__onExportDone(" + JSONObject.quote(result.first) + ", " + JSONObject.quote(result.second) + ")", null) }
            } catch (e: Exception) {
                if (!cancelled) webView.post { webView.evaluateJavascript("window.__onExportError && window.__onExportError(" + JSONObject.quote(e.message ?: "Export ব্যর্থ হয়েছে") + ")", null) }
            }
        }.start()
    }

    private data class Clip(val json: JSONObject, val start: Double, val end: Double, val transition: String, val transitionDuration: Double, var textBlock: TextBlock? = null)
    private val framePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val previousPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val burnPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val frameMatrix = Matrix()
    private var burnShader: Shader? = null
    private var scrimShader: Shader? = null
    private data class TextBlock(val headline: StaticLayout, val subline: StaticLayout?, val headlinePaint: TextPaint, val sublinePaint: TextPaint)
    private fun export(raw: String, progress: (Int, String) -> Unit): Pair<String, String> {
        val job = JSONObject(raw)
        val width = even(job.optInt("width", 1280).coerceIn(320, 1920))
        val height = even(job.optInt("height", 720).coerceIn(320, 1920))
        val fps = job.optInt("fps", 30).coerceIn(12, 60)
        val array = job.optJSONArray("clips") ?: JSONArray()
        require(array.length() > 0) { "টাইমলাইনে কোনো ক্লিপ নেই" }
        var cursor = 0.0
        val clips = (0 until array.length()).map { i ->
            val j = array.getJSONObject(i)
            val start = j.optDouble("startSec", cursor)
            val end = j.optDouble("endSec", start + j.optDouble("duration", 5.0))
            cursor = max(cursor, end)
            Clip(j, start, max(start + 0.1, end), j.optString("transition", "fade"), j.optDouble("transitionDuration", 0.45).coerceIn(0.0, 2.0))
        }
        val duration = job.optDouble("durationSec", clips.maxOf { it.end }).coerceIn(0.1, 3600.0)
        val frames = max(1, (duration * fps).toInt())
        scrimShader = LinearGradient(0f, height * 0.5f, 0f, height.toFloat(), Color.TRANSPARENT, 0xE8050711.toInt(), Shader.TileMode.CLAMP)
        burnShader = LinearGradient(0f, 0f, width.toFloat(), height.toFloat(), intArrayOf(0x00F59E0B, 0xCCFFF3C4.toInt(), 0x00F59E0B), null, Shader.TileMode.CLAMP)
        clips.forEach { it.textBlock = createTextBlock(it, width) }
        val temp = File(context.cacheDir, "mslite-" + System.currentTimeMillis() + ".mp4")
        val audioTemp = File(context.cacheDir, "mslite-audio-" + System.currentTimeMillis())
        val cache = LinkedHashMap<String, Bitmap>()
        var codec: MediaCodec? = null
        var input: Surface? = null
        var muxer: MediaMuxer? = null
        var muxStarted = false
        var videoTrack = -1
        try {
            val sources = clips.map { it.json.optString("mediaUrl", it.json.optString("imageDataUrlOrPath", "")) }.filter { it.isNotBlank() }.distinct()
            sources.forEachIndexed { index, source ->
                checkCancel()
                cache[source] = try { loadBitmap(source, width, height) } catch (_: Exception) { fallback(width, height) }
                progress(5 + (index + 1) * 15 / max(1, sources.size), "মিডিয়া প্রস্তুত হচ্ছে")
            }
            if (sources.isEmpty()) progress(20, "দৃশ্য প্রস্তুত হচ্ছে")
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, 4_500_000)
                setInteger(MediaFormat.KEY_FRAME_RATE, fps)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            }
            val encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            codec = encoder
            encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            val inputSurface = encoder.createInputSurface()
            input = inputSurface
            encoder.start()
            val mediaMuxer = MediaMuxer(temp.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = mediaMuxer
            val info = MediaCodec.BufferInfo()
            var eos = false
            for (i in 0 until frames) {
                checkCancel()
                val sec = i.toDouble() / fps
                val clipIndex = clips.indexOfLast { sec >= it.start && sec < it.end }.let { if (it < 0) clips.lastIndex else it }
                val clip = clips[clipIndex]
                val src = clip.json.optString("mediaUrl", clip.json.optString("imageDataUrlOrPath", ""))
                val bitmap = cache[src] ?: fallback(width, height).also { cache[src] = it }
                val previousBitmap = if (clipIndex > 0) {
                    val prev = clips[clipIndex - 1]
                    val prevSrc = prev.json.optString("mediaUrl", prev.json.optString("imageDataUrlOrPath", ""))
                    cache[prevSrc] ?: fallback(width, height).also { cache[prevSrc] = it }
                } else null
                val canvas = try { inputSurface.lockHardwareCanvas() } catch (_: Exception) { inputSurface.lockCanvas(null) }
                try { drawScene(canvas, bitmap, previousBitmap, width, height, clip, (sec - clip.start).coerceAtLeast(0.0), clip.end - clip.start) }
                finally { inputSurface.unlockCanvasAndPost(canvas) }
                drain(encoder, mediaMuxer, info) { track ->
                    if (!muxStarted) { videoTrack = track; mediaMuxer.start(); muxStarted = true }
                }
                if (i % 15 == 0 || i == frames - 1) progress(20 + (i + 1) * 72 / frames, "হার্ডওয়্যার এনকোডিং")
            }
            encoder.signalEndOfInputStream()
            while (!eos) {
                checkCancel()
                when (val index = encoder.dequeueOutputBuffer(info, 10_000)) {
                    MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        check(!muxStarted) { "Encoder format পরিবর্তন হয়েছে" }
                        videoTrack = mediaMuxer.addTrack(encoder.outputFormat); mediaMuxer.start(); muxStarted = true
                    }
                    MediaCodec.INFO_TRY_AGAIN_LATER -> Unit
                    else -> if (index >= 0) {
                        val out = encoder.getOutputBuffer(index)
                        if (out != null && info.size > 0 && muxStarted && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                            out.position(info.offset); out.limit(info.offset + info.size); mediaMuxer.writeSampleData(videoTrack, out, info)
                        }
                        eos = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                        encoder.releaseOutputBuffer(index, false)
                    }
                }
            }
            if (muxStarted) mediaMuxer.stop()
            mediaMuxer.release(); muxer = null
            encoder.stop(); encoder.release(); codec = null
            inputSurface.release(); input = null
            progress(94, "অডিও ও ফাইল প্রস্তুত হচ্ছে")
            val audio = if (job.optString("audioUri").isNotBlank()) job.optString("audioUri") else job.optString("audioBase64")
            val audioPath = when {
                audio.startsWith("content://") -> audio
                audio.isNotBlank() -> {
                    val b64 = audio.substringAfter("base64,", audio)
                    audioTemp.writeBytes(Base64.getDecoder().decode(b64)); audioTemp.absolutePath
                }
                else -> ""
            }
            val finalVideo = if (audioPath.isNotBlank()) muxAacAudio(temp, audioPath) ?: temp else temp
            checkCancel()
            progress(97, "গ্যালারিতে সেভ হচ্ছে")
            val title = job.optString("title", "MotionStudio-Lite").replace(Regex("[^\\p{L}\\p{N} _-]"), "").trim().ifBlank { "MotionStudio-Lite" }.take(70)
            val name = title + "_" + System.currentTimeMillis() + ".mp4"
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, name)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                if (Build.VERSION.SDK_INT >= 29) {
                    put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/MotionStudioLite")
                    put(MediaStore.Video.Media.IS_PENDING, 1)
                }
            }
            val uri = context.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: error("Gallery-তে ফাইল তৈরি করা যায়নি")
            try {
                context.contentResolver.openOutputStream(uri)?.use { output -> finalVideo.inputStream().use { it.copyTo(output) } } ?: error("Gallery output stream পাওয়া যায়নি")
                if (Build.VERSION.SDK_INT >= 29) context.contentResolver.update(uri, ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }, null, null)
            } catch (e: Exception) { context.contentResolver.delete(uri, null, null); throw e }
            if (finalVideo != temp) finalVideo.delete()
            progress(100, "সম্পন্ন")
            return name to uri.toString()
        } finally {
            try { muxer?.release() } catch (_: Exception) {}
            try { codec?.stop() } catch (_: Exception) {}
            try { codec?.release() } catch (_: Exception) {}
            try { input?.release() } catch (_: Exception) {}
            cache.values.forEach { if (!it.isRecycled) it.recycle() }
            temp.delete(); audioTemp.delete()
        }
    }

    private fun drain(codec: MediaCodec, muxer: MediaMuxer, info: MediaCodec.BufferInfo, onFormat: (Int) -> Unit) {
        while (true) {
            when (val index = codec.dequeueOutputBuffer(info, 0)) {
                MediaCodec.INFO_TRY_AGAIN_LATER -> return
                MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> onFormat(muxer.addTrack(codec.outputFormat))
                else -> if (index >= 0) {
                    val buffer = codec.getOutputBuffer(index)
                    if (buffer != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                        buffer.position(info.offset); buffer.limit(info.offset + info.size)
                        try { muxer.writeSampleData(0, buffer, info) } catch (_: Exception) {}
                    }
                    codec.releaseOutputBuffer(index, false)
                }
            }
        }
    }

    private fun loadBitmap(source: String, width: Int, height: Int): Bitmap {
        val bytes = when {
            source.startsWith("data:image/") -> Base64.getDecoder().decode(source.substringAfter("base64,"))
            source.startsWith("content://") -> context.contentResolver.openInputStream(Uri.parse(source))!!.use { it.readBytes() }
            source.startsWith("file://") -> File(Uri.parse(source).path!!).readBytes()
            source.startsWith("/") -> File(source).readBytes()
            source.startsWith("http://") || source.startsWith("https://") -> {
                val c = URL(source).openConnection() as HttpURLConnection
                try { c.connectTimeout = 15000; c.readTimeout = 30000; c.instanceFollowRedirects = true; c.inputStream.use { it.readBytes() } } finally { c.disconnect() }
            }
            else -> error("ছবির ঠিকানা সঠিক নয়")
        }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= width && bounds.outHeight / (sample * 2) >= height) sample *= 2
        val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = Bitmap.Config.ARGB_8888 }) ?: error("ছবি decode করা যায়নি")
        val result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val scale = max(width.toFloat() / decoded.width, height.toFloat() / decoded.height)
        val dw = decoded.width * scale; val dh = decoded.height * scale
        Canvas(result).drawBitmap(decoded, null, RectF((width - dw) / 2f, (height - dh) / 2f, (width + dw) / 2f, (height + dh) / 2f), Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
        decoded.recycle()
        return result
    }

    private fun fallback(width: Int, height: Int): Bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { bitmap ->
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { shader = LinearGradient(0f, 0f, width.toFloat(), height.toFloat(), Color.rgb(12, 15, 29), Color.rgb(45, 37, 82), Shader.TileMode.CLAMP) }
        Canvas(bitmap).drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)
    }

    private fun easeInOutCubic(value: Float): Float {
        val x = value.coerceIn(0f, 1f)
        return if (x < 0.5f) 4f * x * x * x else 1f - Math.pow((-2f * x + 2f).toDouble(), 3.0).toFloat() / 2f
    }

    private fun drawBitmap(canvas: Canvas, bitmap: Bitmap, w: Int, h: Int, scale: Float, dx: Float = 0f, alpha: Int = 255, paint: Paint = framePaint) {
        paint.alpha = alpha.coerceIn(0, 255)
        frameMatrix.setScale(scale, scale, w / 2f, h / 2f)
        frameMatrix.postTranslate(dx, 0f)
        canvas.drawBitmap(bitmap, frameMatrix, paint)
    }

    private fun drawScene(canvas: Canvas, bitmap: Bitmap, previous: Bitmap?, w: Int, h: Int, clip: Clip, local: Double, duration: Double) {
        canvas.drawColor(Color.rgb(12, 15, 29))
        val transDuration = clip.transitionDuration
        val transitioning = previous != null && clip.transition != "none" && transDuration > 0.0 && local < transDuration
        val p = if (transitioning) easeInOutCubic((local / transDuration).toFloat()) else 1f
        val zoom = 1f + 0.07f * (local / duration.coerceAtLeast(0.1)).toFloat().coerceIn(0f, 1f)
        if (transitioning) {
            when (clip.transition) {
                "fade" -> {
                    drawBitmap(canvas, previous!!, w, h, 1f, alpha = 255, paint = previousPaint)
                    drawBitmap(canvas, bitmap, w, h, 1f, alpha = (p * 255).toInt())
                }
                "zoom_in" -> {
                    drawBitmap(canvas, previous!!, w, h, 1.07f + 0.11f * p, alpha = ((1f - p) * 255).toInt(), paint = previousPaint)
                    drawBitmap(canvas, bitmap, w, h, 1.12f - 0.12f * p, alpha = (p * 255).toInt())
                }
                "slide_left" -> {
                    drawBitmap(canvas, previous!!, w, h, 1f, dx = -w * 0.35f * p, alpha = (255 - p * 35).toInt(), paint = previousPaint)
                    drawBitmap(canvas, bitmap, w, h, 1f, dx = w * (1f - p), alpha = 255)
                }
                "dip_black" -> {
                    if (p < 0.5f) drawBitmap(canvas, previous!!, w, h, 1f, alpha = ((1f - 2f * p) * 255).toInt(), paint = previousPaint)
                    else drawBitmap(canvas, bitmap, w, h, 1f, alpha = ((2f * p - 1f) * 255).toInt())
                }
                "flash_burn" -> {
                    drawBitmap(canvas, previous!!, w, h, 1f, alpha = ((1f - p) * 255).toInt(), paint = previousPaint)
                    drawBitmap(canvas, bitmap, w, h, 1f, alpha = (p * 255).toInt())
                    burnPaint.alpha = (kotlin.math.sin(p * Math.PI).toFloat() * 170f).toInt()
                    burnPaint.shader = burnShader
                    canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), burnPaint)
                }
                else -> drawBitmap(canvas, bitmap, w, h, zoom)
            }
        } else drawBitmap(canvas, bitmap, w, h, zoom)

        scrimPaint.shader = scrimShader
        scrimPaint.alpha = if (transitioning) (p * 255).toInt().coerceAtLeast(100) else 255
        canvas.drawRect(0f, h * 0.48f, w.toFloat(), h.toFloat(), scrimPaint)
        val block = clip.textBlock ?: return
        block.headlinePaint.alpha = if (transitioning) (p * 255).toInt() else 255
        block.sublinePaint.alpha = if (transitioning) (p * 255).toInt() else 255
        val total = block.headline.height + (block.subline?.height ?: 0)
        val maxWidth = (w * 0.88f).toInt()
        canvas.save(); canvas.translate((w - maxWidth) / 2f, h * 0.76f - total / 2f)
        block.headline.draw(canvas)
        if (block.subline != null) { canvas.translate(0f, block.headline.height + w * 0.012f); block.subline.draw(canvas) }
        canvas.restore()
    }

    private fun createTextBlock(clip: Clip, width: Int): TextBlock? {
        val headline = clip.json.optString("headline", clip.json.optString("headlineBn", ""))
        if (headline.isBlank()) return null
        val subline = clip.json.optString("subline", clip.json.optString("subtitle", clip.json.optString("sub", "")))
        val maxWidth = (width * 0.88f).toInt()
        val headlinePaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            color = try { Color.parseColor(clip.json.optString("headlineColor", "#FFFFFF")) } catch (_: Exception) { Color.WHITE }
            textSize = width * 0.052f; typeface = Typeface.create("sans-serif", Typeface.BOLD); setShadowLayer(3f, 0f, 2f, Color.BLACK)
        }
        val headlineLayout = StaticLayout.Builder.obtain(headline, 0, headline.length, headlinePaint, maxWidth)
            .setAlignment(Layout.Alignment.ALIGN_CENTER).setIncludePad(false).build()
        val subPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = width * 0.027f; setShadowLayer(2f, 0f, 1f, Color.BLACK) }
        val subLayout = if (subline.isNotBlank()) StaticLayout.Builder.obtain(subline, 0, subline.length, subPaint, maxWidth)
            .setAlignment(Layout.Alignment.ALIGN_CENTER).setIncludePad(false).build() else null
        return TextBlock(headlineLayout, subLayout, headlinePaint, subPaint)
    }

    private fun muxAacAudio(video: File, audioPath: String): File? {
        val extractor = MediaExtractor()
        val output = File(context.cacheDir, "mslite-audio-mux-" + System.currentTimeMillis() + ".mp4")
        try {
            if (audioPath.startsWith("content://")) extractor.setDataSource(context, Uri.parse(audioPath), null) else extractor.setDataSource(audioPath)
            val aTrack = (0 until extractor.trackCount).firstOrNull { extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_AUDIO_AAC } ?: return null
            val videoExtractor = MediaExtractor()
            val muxer = MediaMuxer(output.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            try {
                videoExtractor.setDataSource(video.absolutePath)
                val vTrack = (0 until videoExtractor.trackCount).first { videoExtractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true }
                val outV = muxer.addTrack(videoExtractor.getTrackFormat(vTrack))
                val outA = muxer.addTrack(extractor.getTrackFormat(aTrack))
                muxer.start()
                copySamples(videoExtractor, vTrack, muxer, outV)
                copySamples(extractor, aTrack, muxer, outA)
                muxer.stop()
                return output
            } finally { try { muxer.release() } catch (_: Exception) {}; videoExtractor.release() }
        } catch (_: Exception) { output.delete(); return null }
        finally { extractor.release() }
    }

    private fun copySamples(extractor: MediaExtractor, track: Int, muxer: MediaMuxer, outTrack: Int) {
        extractor.selectTrack(track)
        val buffer = java.nio.ByteBuffer.allocate(2 * 1024 * 1024)
        val info = MediaCodec.BufferInfo()
        while (true) {
            buffer.clear()
            val size = extractor.readSampleData(buffer, 0)
            if (size < 0) break
            info.offset = 0; info.size = size; info.flags = extractor.sampleFlags; info.presentationTimeUs = extractor.sampleTime
            buffer.position(0); buffer.limit(size); muxer.writeSampleData(outTrack, buffer, info)
            extractor.advance()
        }
        extractor.unselectTrack(track)
    }

    private fun even(n: Int) = if (n % 2 == 0) n else n - 1
    private fun checkCancel() { if (cancelled || Thread.currentThread().isInterrupted) throw InterruptedException("Export বাতিল করা হয়েছে") }
}

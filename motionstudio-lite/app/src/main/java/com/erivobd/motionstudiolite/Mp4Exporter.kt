package com.erivobd.motionstudiolite

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.media.MediaFormat
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import java.util.Base64
import kotlin.math.max
import kotlin.math.min

class Mp4Exporter(private val context: Context) {
    private val timeoutUs = 10_000L

    fun export(jobJson: String, progress: (String) -> Unit) {
        val job = JSONObject(jobJson)
        val width = job.optInt("width", 1280).coerceIn(320, 1920).let { if (it % 2 == 0) it else it - 1 }
        val height = job.optInt("height", 720).coerceIn(320, 1920).let { if (it % 2 == 0) it else it - 1 }
        val fps = job.optInt("fps", 30).coerceIn(12, 60)
        val clips = job.optJSONArray("clips") ?: JSONArray()
        require(clips.length() > 0) { "টাইমলাইনে কোনো ক্লিপ নেই" }
        val durations = (0 until clips.length()).map { clips.getJSONObject(it).optDouble("duration", 4.0).coerceIn(0.5, 60.0) }
        val totalSeconds = durations.sum()
        val totalFrames = max(1, (totalSeconds * fps).toInt())
        val temp = File(context.cacheDir, "motionlite-${System.currentTimeMillis()}.mp4")
        val (codec, format) = findEncoder()
        val mediaFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
            setInteger(MediaFormatKeys.COLOR_FORMAT, format)
            setInteger(MediaFormatKeys.BIT_RATE, max(1_500_000, width * height * fps / 7))
            setInteger(MediaFormatKeys.FRAME_RATE, fps)
            setInteger(MediaFormatKeys.I_FRAME_INTERVAL, 2)
        }
        var muxer: MediaMuxer? = null
        var muxerStarted = false
        var track = -1
        var frameIndex = 0
        var clipIndex = 0
        var clipStart = 0.0
        val retrievers = HashMap<Int, MediaMetadataRetriever>()
        val imageCache = HashMap<Int, Bitmap?>()
        try {
            codec.configure(mediaFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            muxer = MediaMuxer(temp.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val info = MediaCodec.BufferInfo()
            while (frameIndex < totalFrames) {
                val seconds = frameIndex.toDouble() / fps
                while (clipIndex < durations.size - 1 && seconds >= clipStart + durations[clipIndex]) {
                    clipStart += durations[clipIndex]; clipIndex++
                }
                val clip = clips.getJSONObject(clipIndex)
                val bitmap = drawFrame(width, height, clip, seconds - clipStart, durations[clipIndex], imageCache, retrievers, clipIndex)
                val yuv = bitmapToYuv420(bitmap, format == MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar)
                bitmap.recycle()
                var inputIndex = codec.dequeueInputBuffer(timeoutUs)
                while (inputIndex < 0) {
                    drain(codec, muxer!!, info) { newTrack, started -> if (!started) { track = newTrack; muxer!!.start(); muxerStarted = true } }
                    inputIndex = codec.dequeueInputBuffer(timeoutUs)
                }
                val input = codec.getInputBuffer(inputIndex) ?: error("Encoder input buffer unavailable")
                input.clear(); input.put(yuv)
                codec.queueInputBuffer(inputIndex, 0, yuv.size, frameIndex * 1_000_000L / fps, 0)
                drain(codec, muxer!!, info) { newTrack, started -> if (!started) { track = newTrack; muxer!!.start(); muxerStarted = true } }
                frameIndex++
                if (frameIndex % max(1, fps) == 0 || frameIndex == totalFrames) {
                    progress(JSONObject().put("percent", (frameIndex * 92 / totalFrames)).put("stage", "এনকোডিং").put("done", false).put("error", "").put("savedName", "").toString())
                }
            }
            var inputIndex = codec.dequeueInputBuffer(timeoutUs)
            while (inputIndex < 0) { drain(codec, muxer!!, info) { newTrack, started -> if (!started) { track = newTrack; muxer!!.start(); muxerStarted = true } }; inputIndex = codec.dequeueInputBuffer(timeoutUs) }
            codec.queueInputBuffer(inputIndex, 0, 0, totalFrames * 1_000_000L / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            var eos = false
            while (!eos) {
                val outIndex = codec.dequeueOutputBuffer(info, timeoutUs)
                when {
                    outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        check(!muxerStarted) { "Encoder format changed twice" }
                        track = muxer!!.addTrack(codec.outputFormat); muxer!!.start(); muxerStarted = true
                    }
                    outIndex >= 0 -> {
                        val out = codec.getOutputBuffer(outIndex)
                        if (out != null && info.size > 0 && muxerStarted && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                            out.position(info.offset); out.limit(info.offset + info.size); muxer.writeSampleData(track, out, info)
                        }
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) eos = true
                        codec.releaseOutputBuffer(outIndex, false)
                    }
                }
            }
            if (muxerStarted) muxer!!.stop()
            muxer!!.release(); muxer = null
            codec.stop(); codec.release()
            retrievers.values.forEach { try { it.release() } catch (_: Exception) {} }
            retrievers.keys.forEach { File(context.cacheDir, "motion-video-$it.mp4").delete() }
            imageCache.values.forEach { it?.recycle() }
            progress(JSONObject().put("percent", 96).put("stage", "Gallery-তে সেভ হচ্ছে").put("done", false).put("error", "").put("savedName", "").toString())
            val title = job.optString("title", "MotionStudio-Lite").replace(Regex("[^\\p{L}\\p{N} _-]"), "").trim().ifBlank { "MotionStudio-Lite" }.take(70)
            val name = "${title}_${System.currentTimeMillis()}.mp4"
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, name)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                if (Build.VERSION.SDK_INT >= 29) { put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/MotionStudioLite"); put(MediaStore.Video.Media.IS_PENDING, 1) }
            }
            val uri = context.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: error("Gallery media insert failed")
            context.contentResolver.openOutputStream(uri)?.use { output -> temp.inputStream().use { it.copyTo(output) } } ?: error("Gallery output stream unavailable")
            if (Build.VERSION.SDK_INT >= 29) context.contentResolver.update(uri, ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }, null, null)
            temp.delete()
            progress(JSONObject().put("percent", 100).put("stage", "সম্পন্ন").put("done", true).put("error", "").put("savedName", name).toString())
        } catch (e: Exception) {
            try { codec.stop() } catch (_: Exception) {}; try { codec.release() } catch (_: Exception) {}
            try { muxer?.release() } catch (_: Exception) {}; temp.delete()
            retrievers.values.forEach { try { it.release() } catch (_: Exception) {} }
            retrievers.keys.forEach { File(context.cacheDir, "motion-video-$it.mp4").delete() }
            imageCache.values.forEach { it?.recycle() }
            throw e
        }
    }

    private fun findEncoder(): Pair<MediaCodec, Int> {
        val list = MediaCodecList(MediaCodecList.REGULAR_CODECS)
        for (info in list.codecInfos) {
            if (!info.isEncoder || info.supportedTypes.none { it.equals("video/avc", true) }) continue
            val formats = info.getCapabilitiesForType("video/avc").colorFormats
            val selected = when {
                formats.contains(MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar) -> MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar
                formats.contains(MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar) -> MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar
                else -> 0
            }
            if (selected != 0) return MediaCodec.createByCodecName(info.name) to selected
        }
        error("এই ডিভাইসে H.264 YUV encoder পাওয়া যায়নি")
    }

    private fun drain(codec: MediaCodec, muxer: MediaMuxer, info: MediaCodec.BufferInfo, onFormat: (Int, Boolean) -> Unit) {
        while (true) {
            val index = codec.dequeueOutputBuffer(info, 0)
            when {
                index == MediaCodec.INFO_TRY_AGAIN_LATER -> return
                index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> onFormat(muxer.addTrack(codec.outputFormat), false)
                index >= 0 -> {
                    val buffer = codec.getOutputBuffer(index)
                    if (buffer != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                        buffer.position(info.offset); buffer.limit(info.offset + info.size)
                        try { muxer.writeSampleData(0, buffer, info) } catch (_: Exception) { }
                    }
                    codec.releaseOutputBuffer(index, false)
                }
            }
        }
    }

    private fun drawFrame(w: Int, h: Int, clip: JSONObject, localSec: Double, duration: Double,
                          cache: MutableMap<Int, Bitmap?>, retrievers: MutableMap<Int, MediaMetadataRetriever>, index: Int): Bitmap {
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val start = parseColor(clip.optString("bgStartHex", clip.optString("bg", "#10131a")), Color.rgb(15, 18, 28))
        val end = parseColor(clip.optString("bgEndHex", "#29243c"), Color.rgb(42, 36, 60))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        paint.shader = LinearGradient(0f, 0f, w.toFloat(), h.toFloat(), start, end, Shader.TileMode.CLAMP)
        canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), paint)
        paint.shader = null
        val media = clip.optString("imageDataUrlOrPath", clip.optString("mediaUrl", ""))
        if (media.isNotBlank()) {
            val img = cache.getOrPut(index) {
                try {
                    when {
                        media.startsWith("data:image/") -> {
                            val raw = media.substringAfter("base64,", "")
                            BitmapFactory.decodeByteArray(Base64.getDecoder().decode(raw), 0, Base64.getDecoder().decode(raw).size)
                        }
                        media.startsWith("content://") -> context.contentResolver.openInputStream(Uri.parse(media))?.use { BitmapFactory.decodeStream(it) }
                        media.startsWith("file://") -> BitmapFactory.decodeFile(Uri.parse(media).path)
                        media.startsWith("/") -> BitmapFactory.decodeFile(media)
                        media.startsWith("http") -> null
                        else -> null
                    }
                } catch (_: Exception) { null }
            }
            var frame = img
            if (clip.optString("mediaKind") == "video" && (media.startsWith("content://") || media.startsWith("http"))) {
                val retriever = retrievers.getOrPut(index) {
                    MediaMetadataRetriever().apply {
                        if (media.startsWith("content://")) setDataSource(context, Uri.parse(media))
                        else {
                            val host = Uri.parse(media).host.orEmpty().lowercase()
                            require(listOf("pixabay.com", "pexels.com", "unsplash.com").any { host == it || host.endsWith("." + it) }) { "Unsupported video host" }
                            val cached = File(context.cacheDir, "motion-video-$index.mp4")
                            URL(media).openConnection().apply { connectTimeout = 20000; readTimeout = 60000 }.getInputStream().use { input ->
                                FileOutputStream(cached).use { output ->
                                    val buffer = ByteArray(64 * 1024); var total = 0L
                                    while (true) { val n = input.read(buffer); if (n <= 0) break; total += n; require(total <= 180L * 1024L * 1024L) { "Video file too large" }; output.write(buffer, 0, n) }
                                }
                            }
                            setDataSource(cached.absolutePath)
                        }
                    }
                }
                frame = try { retriever.getFrameAtTime((localSec * 1_000_000).toLong(), MediaMetadataRetriever.OPTION_CLOSEST) } catch (_: Exception) { img }
            }
            if (frame != null) {
                val zoom = clip.optDouble("zoom", 100.0).coerceIn(100.0, 200.0).toFloat() / 100f
                val pan = clip.optDouble("panX", 0.0).toFloat() / 100f
                val kenBurns = 1f + (zoom - 1f) * (localSec / max(0.1, duration)).toFloat()
                val scale = max(w.toFloat() / frame.width, h.toFloat() / frame.height) * kenBurns
                val dw = frame.width * scale; val dh = frame.height * scale
                val left = (w - dw) / 2f + pan * w * 0.5f
                val top = (h - dh) / 2f
                canvas.drawBitmap(frame, null, RectF(left, top, left + dw, top + dh), paint)
                if (frame !== img) frame.recycle()
            }
        }
        val headline = clip.optString("headline", clip.optString("headlineBn", ""))
        val subtitle = clip.optString("subtitle", clip.optString("sub", ""))
        val headlineColor = parseColor(clip.optString("headlineColor", "#FFFFFF"), Color.WHITE)
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = headlineColor; textSize = w * 0.055f; typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.BOLD)
            textAlign = Paint.Align.CENTER; setShadowLayer(4f, 1f, 2f, Color.BLACK)
        }
        val maxTextWidth = w * 0.88f
        val lines = wrapText(headline, textPaint, maxTextWidth)
        val lineHeight = textPaint.textSize * 1.25f
        val blockHeight = lines.size * lineHeight + if (subtitle.isNotBlank()) textPaint.textSize * 1.8f else 0f
        var y = h * 0.72f - blockHeight / 2f + lineHeight
        val plate = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x99000000.toInt() }
        canvas.drawRoundRect(RectF(w * 0.045f, y - lineHeight, w * 0.955f, y + blockHeight), 22f, 22f, plate)
        for (line in lines) { canvas.drawText(line, w / 2f, y, textPaint); y += lineHeight }
        if (subtitle.isNotBlank()) {
            val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = w * 0.027f; textAlign = Paint.Align.CENTER; setShadowLayer(3f, 1f, 1f, Color.BLACK) }
            canvas.drawText(subtitle.take(160), w / 2f, y + subPaint.textSize * 1.2f, subPaint)
        }
        return bitmap
    }

    private fun wrapText(text: String, paint: Paint, maxWidth: Float): List<String> {
        if (text.isBlank()) return emptyList()
        val words = text.trim().split(Regex("\\s+")); val lines = mutableListOf<String>(); var line = ""
        for (word in words) {
            val candidate = if (line.isEmpty()) word else "$line $word"
            if (paint.measureText(candidate) <= maxWidth || line.isEmpty()) line = candidate
            else { lines.add(line); line = word }
        }
        if (line.isNotEmpty()) lines.add(line)
        return lines.take(4)
    }

    private fun parseColor(value: String, fallback: Int): Int = try { Color.parseColor(value) } catch (_: Exception) { fallback }

    private fun bitmapToYuv420(bitmap: Bitmap, semiPlanar: Boolean): ByteArray {
        val w = bitmap.width; val h = bitmap.height; val pixels = IntArray(w * h); bitmap.getPixels(pixels, 0, w, 0, 0, w, h)
        val ySize = w * h; val uvSize = ySize / 4; val out = ByteArray(ySize + uvSize * 2)
        var yIndex = 0; var uIndex = ySize; var vIndex = ySize + uvSize
        for (row in 0 until h) for (col in 0 until w) {
            val c = pixels[row * w + col]; val r = Color.red(c); val g = Color.green(c); val b = Color.blue(c)
            val y = ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
            val u = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
            val v = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
            out[yIndex++] = y.coerceIn(0, 255).toByte()
            if (row % 2 == 0 && col % 2 == 0) {
                if (semiPlanar) {
                    out[uIndex++] = u.coerceIn(0, 255).toByte()
                    out[uIndex++] = v.coerceIn(0, 255).toByte()
                } else {
                    out[uIndex++] = u.coerceIn(0, 255).toByte()
                    out[vIndex++] = v.coerceIn(0, 255).toByte()
                }
            }
        }
        return out
    }

    private object MediaFormatKeys {
        const val COLOR_FORMAT = "color-format"; const val BIT_RATE = "bitrate"; const val FRAME_RATE = "frame-rate"; const val I_FRAME_INTERVAL = "i-frame-interval"
    }
}

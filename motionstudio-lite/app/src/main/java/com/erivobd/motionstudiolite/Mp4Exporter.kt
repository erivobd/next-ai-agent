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

    private data class Clip(val json: JSONObject, val start: Double, var end: Double, val transition: String, val transitionDuration: Double, val visualFilter: ColorFilter?, var textBlock: TextBlock? = null)
    private val framePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val previousPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val burnPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val frameMatrix = Matrix()
    private val backgroundPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val backgroundRect = RectF()
    private val animInValues = FloatArray(5)
    private val animOutValues = FloatArray(5)
    private var burnShader: Shader? = null
    private var scrimShader: Shader? = null
    private val effectPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stickerPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val overlayPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val overlayBitmaps = LinkedHashMap<String, Bitmap>()
    private var exportStickers = JSONArray()
    private var exportOverlays = JSONArray()
    private data class TextBlock(val headline: StaticLayout, val subline: StaticLayout?, val headlinePaint: TextPaint, val sublinePaint: TextPaint, val pillPaint: Paint, val accentPaint: Paint)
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
            Clip(j, start, max(start + 0.1, end), j.optString("transition", "fade"), j.optDouble("transitionDuration", 0.45).coerceIn(0.0, 2.0), createClipColorFilter(j))
        }
        val resolution = job.optString("resolution", "720P")
        val bgMode = job.optString("bgMode", "color")
        val bgColor = try { Color.parseColor(job.optString("bgColor", "#0E1015")) } catch (_: Exception) { Color.rgb(14,16,21) }
        val bgBlur = job.optDouble("bgBlur",18.0).toFloat().coerceIn(4f,40f)
        val bgImageUrl = job.optString("bgImageUrl","")
        exportStickers = job.optJSONArray("stickers") ?: JSONArray()
        exportOverlays = job.optJSONArray("overlays") ?: JSONArray()
        overlayBitmaps.clear()
        for (index in 0 until exportOverlays.length()) {
            val item = exportOverlays.optJSONObject(index) ?: continue
            val source = item.optString("mediaUrl", "")
            if (source.isNotBlank() && !overlayBitmaps.containsKey(source)) {
                try { overlayBitmaps[source] = loadOverlayBitmap(source) } catch (_: Exception) { }
            }
        }
        scrimShader = LinearGradient(0f, height * 0.74f, 0f, height.toFloat(), Color.TRANSPARENT, 0xB8000000.toInt(), Shader.TileMode.CLAMP)
        burnShader = LinearGradient(0f, 0f, width.toFloat(), height.toFloat(), intArrayOf(0x00F59E0B, 0xCCFFF3C4.toInt(), 0x00F59E0B), null, Shader.TileMode.CLAMP)
        clips.forEach { it.textBlock = createTextBlock(it, width, height) }
        val temp = File(context.cacheDir, "mslite-" + System.currentTimeMillis() + ".mp4")
        val audioTemp = File(context.cacheDir, "mslite-audio-" + System.currentTimeMillis())
        val audioPath = resolveAudioPath(job, audioTemp)
        val manifestDurationSec = job.optDouble("durationSec", clips.maxOf { it.end })
        val realAudioDurationSec = audioDurationSeconds(audioPath)
        val finalDurationSec = maxOf(manifestDurationSec, realAudioDurationSec).coerceIn(0.1, 3600.0)
        if (clips.isNotEmpty()) clips.last().end = maxOf(clips.last().end, finalDurationSec)
        val frames = max(1, kotlin.math.ceil(finalDurationSec * fps).toInt())
        val cache = LinkedHashMap<String, Bitmap>()
        val videoFiles = LinkedHashMap<String, File>()
        val streamers = LinkedHashMap<String, ClipFrameStreamer>(4, 0.75f, true)
        val blurCache = LinkedHashMap<String, Bitmap>()
        var bgImage: Bitmap? = null
        val tempAudioAac = File(context.cacheDir, "mslite-audio-" + System.currentTimeMillis() + ".m4a")
        var codec: MediaCodec? = null
        var input: Surface? = null
        var muxer: MediaMuxer? = null
        var muxStarted = false
        var videoTrack = -1
        try {
            val sources = clips.map { it.json.optString("mediaUrl", it.json.optString("imageDataUrlOrPath", "")) }.filter { it.isNotBlank() }.distinct()
            sources.forEachIndexed { index, source ->
                checkCancel()
                val clip = clips.firstOrNull { it.json.optString("mediaUrl", it.json.optString("imageDataUrlOrPath", "")) == source }
                val isVideo = clip?.json?.optString("mediaType") == "video" || Regex("\\.(mp4|webm|mov)(?:[?#]|$)", RegexOption.IGNORE_CASE).containsMatchIn(source)
                if (isVideo) {
                    try { videoFiles[source] = downloadVideoFile(source, index) } catch (_: Exception) { }
                }
                val thumb = clip?.json?.optString("thumbUrl").orEmpty().ifBlank { source }
                cache[source] = try { loadBitmap(thumb, width, height) } catch (_: Exception) { fallback(width, height) }
                progress(5 + (index + 1) * 15 / max(1, sources.size), "মিডিয়া প্রস্তুত হচ্ছে")
            }
            if (bgMode == "image" && bgImageUrl.isNotBlank()) bgImage = try { loadBitmap(bgImageUrl,width,height) } catch (_:Exception) { null }
            if (bgMode == "blur") sources.forEach { src -> cache[src]?.let { blurCache[src]=createBlurBackdrop(it,width,height,bgBlur) } }
            if (sources.isEmpty()) progress(20, "দৃশ্য প্রস্তুত হচ্ছে")
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, if (job.optString("resolution", "720P") == "1080P") 8_000_000 else 4_500_000)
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
            val outputVideoFrameIndex = longArrayOf(0L)
            var eos = false
            for (i in 0 until frames) {
                checkCancel()
                val sec = i.toDouble() / fps
                val clipIndex = clips.indexOfLast { sec >= it.start && sec < it.end }.let { if (it < 0) clips.lastIndex else it }
                val clip = clips[clipIndex]
                val src = clip.json.optString("mediaUrl", clip.json.optString("imageDataUrlOrPath", ""))
                val currentStreamer = videoFiles[src]?.let { file ->
                    try { streamers[src] ?: ClipFrameStreamer(file, width, height).also { streamers[src] = it } }
                    catch (_: Exception) { videoFiles.remove(src)?.delete(); null }
                }
                val localSec = (sec - clip.start).coerceAtLeast(0.0)
                val currentMotion = currentStreamer?.frameAt(localSec)
                val bitmap = currentMotion ?: cache[src] ?: fallback(width, height).also { cache[src] = it }
                val needsPrevious = clipIndex > 0 && clip.transition != "none" && clip.transitionDuration > 0.0 && localSec < clip.transitionDuration
                val previousSrc = if (clipIndex > 0) clips[clipIndex - 1].json.optString("mediaUrl", clips[clipIndex - 1].json.optString("imageDataUrlOrPath", "")) else ""
                val previousBitmap = if (needsPrevious) {
                    val prev = clips[clipIndex - 1]
                    val previousStreamer = videoFiles[previousSrc]?.let { file ->
                        try { streamers[previousSrc] ?: ClipFrameStreamer(file, width, height).also { streamers[previousSrc] = it } }
                        catch (_: Exception) { videoFiles.remove(previousSrc)?.delete(); null }
                    }
                    previousStreamer?.frameAt((prev.end - prev.start).coerceAtLeast(0.0) - 1.0 / fps)
                        ?: cache[previousSrc] ?: fallback(width, height).also { cache[previousSrc] = it }
                } else null
                val keepStreamers = if (needsPrevious) setOf(src, previousSrc) else setOf(src)
                streamers.keys.filter { it !in keepStreamers }.toList().forEach { key -> streamers.remove(key)?.close() }
                val canvas = try { inputSurface.lockHardwareCanvas() } catch (_: Exception) { inputSurface.lockCanvas(null) }
                try { drawScene(canvas, bitmap, previousBitmap, width, height, clip, (sec - clip.start).coerceAtLeast(0.0), clip.end - clip.start, sec, bgMode, bgColor, bgBlur, bgImage, blurCache[src]) }
                finally { inputSurface.unlockCanvasAndPost(canvas) }
                drain(encoder, mediaMuxer, info, fps, outputVideoFrameIndex) { track ->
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
                            out.position(info.offset); out.limit(info.offset + info.size)
                            info.presentationTimeUs = (outputVideoFrameIndex[0] * 1_000_000L) / fps
                            outputVideoFrameIndex[0]++
                            mediaMuxer.writeSampleData(videoTrack, out, info)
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
            val finalVideo = if (audioPath.isNotBlank()) muxAacAudio(temp, audioPath, finalDurationSec, tempAudioAac) else temp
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
            streamers.values.toList().forEach { try { it.close() } catch (_: Exception) {} }
            videoFiles.values.distinct().forEach { it.delete() }
            cache.values.distinct().forEach { if (!it.isRecycled) it.recycle() }
            blurCache.values.distinct().forEach { if (!it.isRecycled) it.recycle() }
            bgImage?.let { if (!it.isRecycled) it.recycle() }
            overlayBitmaps.values.distinct().forEach { if (!it.isRecycled) it.recycle() }
            overlayBitmaps.clear(); exportStickers = JSONArray(); exportOverlays = JSONArray()
            temp.delete(); audioTemp.delete(); tempAudioAac.delete()
            listOf("mp3", "wav", "m4a", "aac", "ogg", "opus", "bin").forEach { File(context.cacheDir, "export_voiceover.$it").delete() }
        }
    }

    private fun drain(codec: MediaCodec, muxer: MediaMuxer, info: MediaCodec.BufferInfo, fps: Int, frameIndex: LongArray, onFormat: (Int) -> Unit) {
        while (true) {
            when (val index = codec.dequeueOutputBuffer(info, 0)) {
                MediaCodec.INFO_TRY_AGAIN_LATER -> return
                MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> onFormat(muxer.addTrack(codec.outputFormat))
                else -> if (index >= 0) {
                    val buffer = codec.getOutputBuffer(index)
                    if (buffer != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                        buffer.position(info.offset); buffer.limit(info.offset + info.size)
                        info.presentationTimeUs = (frameIndex[0] * 1_000_000L) / fps
                        frameIndex[0]++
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
                try { c.connectTimeout = 15000; c.readTimeout = 30000; c.instanceFollowRedirects = true; c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36"); c.inputStream.use { it.readBytes() } } finally { c.disconnect() }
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

    private fun downloadVideoFile(source: String, index: Int): File {
        val file = File(context.cacheDir, "export_clip_" + index + "-" + System.currentTimeMillis() + ".mp4")
        try {
            if (source.startsWith("http://") || source.startsWith("https://")) {
                val c = URL(source).openConnection() as HttpURLConnection
                try {
                    c.connectTimeout = 20000; c.readTimeout = 60000; c.instanceFollowRedirects = true
                    c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36")
                    c.inputStream.use { input -> file.outputStream().use { input.copyTo(it) } }
                } finally { c.disconnect() }
            } else if (source.startsWith("content://")) context.contentResolver.openInputStream(Uri.parse(source))!!.use { input -> file.outputStream().use { input.copyTo(it) } }
            else if (source.startsWith("file://")) File(Uri.parse(source).path!!).copyTo(file, true) else File(source).copyTo(file, true)
            return file
        } catch (e: Exception) { file.delete(); throw e }
    }

    private inner class ClipFrameStreamer(private val file: File, outputWidth: Int, outputHeight: Int) : AutoCloseable {
        private val retriever = MediaMetadataRetriever()
        private val frameScale = minOf(640f / max(outputWidth, outputHeight), 1f)
        private val frameWidth = (outputWidth * frameScale).toInt().coerceAtLeast(2)
        private val frameHeight = (outputHeight * frameScale).toInt().coerceAtLeast(2)
        private val totalDurationMs: Long
        private val totalSourceFrames: Long
        private val sourceFps: Double
        private var batchStart = -1L
        private var batch = emptyList<Bitmap>()
        private var fallbackBitmap: Bitmap? = null
        private var batchApiAvailable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P

        init {
            retriever.setDataSource(file.absolutePath)
            totalDurationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.coerceAtLeast(1L) ?: 1L
            val metadataFrames = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)?.toLongOrNull() ?: 0L
            totalSourceFrames = metadataFrames.takeIf { it > 0L } ?: (totalDurationMs * 24L / 1000L).coerceAtLeast(1L)
            sourceFps = if (metadataFrames > 0L && totalDurationMs > 0L) metadataFrames.toDouble() * 1000.0 / totalDurationMs.toDouble() else 24.0
        }

        fun frameAt(outputTimeInClip: Double): Bitmap? {
            val frameIndex = ((outputTimeInClip.coerceAtLeast(0.0) * sourceFps).toLong() % totalSourceFrames).coerceAtLeast(0L)
            if (batchApiAvailable) {
                val requestedBatchStart = (frameIndex / 15L) * 15L
                if (requestedBatchStart != batchStart) {
                    recycleBatch()
                    try {
                        val count = minOf(15L, totalSourceFrames - requestedBatchStart).toInt().coerceAtLeast(1)
                        val params = MediaMetadataRetriever.BitmapParams().apply { setPreferredConfig(Bitmap.Config.RGB_565) }
                        val decoded = retriever.getFramesAtIndex(requestedBatchStart.toInt(), count, params)
                        batch = decoded.map { raw -> scaleFrame(raw) }
                        batchStart = requestedBatchStart
                    } catch (_: Exception) {
                        batchApiAvailable = false
                        recycleBatch()
                    }
                }
                batch.getOrNull((frameIndex - batchStart).toInt())?.let { return it }
            }
            val timeUs = (frameIndex.toDouble() * 1_000_000.0 / sourceFps).toLong().coerceIn(0L, totalDurationMs * 1000L)
            val raw = try { retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST) } catch (_: Exception) { null }
            if (raw == null) return fallbackBitmap
            val scaled = scaleFrame(raw)
            fallbackBitmap?.let { if (!it.isRecycled) it.recycle() }
            fallbackBitmap = scaled
            return scaled
        }

        private fun scaleFrame(raw: Bitmap): Bitmap {
            val scaled = Bitmap.createBitmap(frameWidth, frameHeight, Bitmap.Config.RGB_565)
            val scale = max(frameWidth.toFloat() / raw.width, frameHeight.toFloat() / raw.height)
            val dw = raw.width * scale; val dh = raw.height * scale
            Canvas(scaled).drawBitmap(raw, null, RectF((frameWidth - dw) / 2f, (frameHeight - dh) / 2f, (frameWidth + dw) / 2f, (frameHeight + dh) / 2f), Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
            if (!raw.isRecycled) raw.recycle()
            return scaled
        }

        private fun recycleBatch() {
            batch.forEach { if (!it.isRecycled) it.recycle() }
            batch = emptyList(); batchStart = -1L
        }

        override fun close() {
            recycleBatch()
            fallbackBitmap?.let { if (!it.isRecycled) it.recycle() }
            fallbackBitmap = null
            retriever.release()
        }
    }

    private fun resolveAudioPath(job: JSONObject, audioTemp: File): String = when {
        job.optString("audioFilePath").isNotBlank() -> job.optString("audioFilePath")
        job.optString("audioUri").startsWith("content://") -> job.optString("audioUri")
        job.optString("audioBase64").isNotBlank() -> {
            val encoded = job.optString("audioBase64")
            audioTemp.writeBytes(Base64.getDecoder().decode(encoded.substringAfter("base64,", encoded)))
            audioTemp.absolutePath
        }
        else -> ""
    }

    private fun audioDurationSeconds(audioPath: String): Double {
        if (audioPath.isBlank()) return 0.0
        val retriever = MediaMetadataRetriever()
        return try {
            if (audioPath.startsWith("content://")) retriever.setDataSource(context, Uri.parse(audioPath))
            else retriever.setDataSource(audioPath)
            (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L) / 1000.0
        } catch (_: Exception) { 0.0 } finally { try { retriever.release() } catch (_: Exception) {} }
    }

    private fun fallback(width: Int, height: Int): Bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { bitmap ->
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { shader = LinearGradient(0f, 0f, width.toFloat(), height.toFloat(), Color.rgb(12, 15, 29), Color.rgb(45, 37, 82), Shader.TileMode.CLAMP) }
        Canvas(bitmap).drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)
    }

    private fun animationTransform(name:String,progress:Float,entering:Boolean,out:FloatArray){
        val t=progress.coerceIn(0f,1f);val q=1f-(1f-t)*(1f-t)*(1f-t);val inv=1f-q
        var sc=1f;var dx=0f;var dy=0f;var rot=0f;var alpha=1f
        when(name){
            "fade_in"->alpha=t
            "zoom_in"->sc=if (entering) 0.72f+0.28f*q else 1f+0.22f*inv
            "zoom_out"->sc=if (entering) 1.22f-0.22f*q else 1f-0.22f*inv
            "slide_left"->dx=if (entering) -0.28f*inv else 0.28f*inv
            "slide_right"->dx=if (entering) 0.28f*inv else -0.28f*inv
            "slide_up"->dy=if (entering) -0.28f*inv else 0.28f*inv
            "slide_down"->dy=if (entering) 0.28f*inv else -0.28f*inv
            "pop"->sc=if (entering) 0.62f+0.38f*q else 1f+0.12f*inv
            "rise"->dy=if (entering) 0.12f*inv else -0.12f*inv
            "spin_in"->rot=if (entering) -180f*inv else 180f*inv
            "bounce_in"->sc=if (entering) 0.65f+0.35f*(1f-(1f-t)*(1f-t)*Math.cos((t*9f).toDouble()).toFloat()) else 1f
            "shake_in"->dx=if (entering) Math.sin((t*32f).toDouble()).toFloat()*0.025f*inv else 0f
            "rock_in"->rot=if (entering) Math.sin((t*10f).toDouble()).toFloat()*8f*inv else 0f
            "elastic"->sc=if (entering) 0.6f+0.4f*(1f-Math.pow(2.0,(-8f*t).toDouble()).toFloat()*Math.cos((t*14f).toDouble()).toFloat()) else 1f
            "float_in"->dy=if (entering) 0.06f*inv else -0.04f*inv
        }
        if(!entering){sc=1f+(sc-1f)*inv;dx*=inv;dy*=inv;rot*=inv;alpha=1f-(1f-alpha)*inv}
        out[0]=sc;out[1]=dx;out[2]=dy;out[3]=rot;out[4]=alpha
    }
    private fun createClipColorFilter(j:JSONObject):ColorFilter?{
        val p=j.optString("filterPreset","None");val i=(j.optDouble("filterIntensity",100.0)/100.0).toFloat().coerceIn(0f,1f)
        val b=j.optDouble("brightness",0.0).toFloat()/100f;val c=j.optDouble("contrast",0.0).toFloat()/100f;val s=j.optDouble("saturation",0.0).toFloat()/100f;val w=j.optDouble("warmth",0.0).toFloat()/100f
        var ps=1f;var pc=1f;var pb=0f;var pw=0f;var mono=false
        when(p){"Fresh"->{ps=1.12f;pb=0.035f};"Vivid"->{ps=1.55f;pc=1.12f};"Golden Hour"->{ps=1.22f;pw=0.18f};"Teal & Orange","teal_orange"->{ps=1.28f;pc=1.16f;pw=0.08f};"Warm"->pw=0.2f;"Cool"->pw=-0.18f;"Midnight"->{pb=-0.2f;pc=1.2f;ps=0.88f};"Vintage"->{pw=0.22f;ps=0.78f;pc=0.92f};"Polaroid"->{pw=0.12f;pb=0.08f;ps=1.08f};"Mono"->mono=true;"Clean"->{pc=1.04f;ps=1.04f}}
        val sat=(1f+s)*(1f+(ps-1f)*i);val con=(1f+c)*(1f+(pc-1f)*i);val bright=b+pb*i;val warm=w+pw*i
        if(p=="None"&&b==0f&&c==0f&&s==0f&&w==0f)return null
        val m=ColorMatrix();m.setSaturation(if(mono)0f else sat.coerceIn(0f,3f));val off=(0.5f*(1f-con)+bright)*255f
        m.postConcat(ColorMatrix(floatArrayOf(con,0f,0f,0f,off,0f,con,0f,0f,off,0f,0f,con,0f,off,0f,0f,0f,1f,0f)))
        m.postConcat(ColorMatrix(floatArrayOf(1f+warm*0.45f,0f,0f,0f,0f,0f,1f+warm*0.05f,0f,0f,0f,0f,0f,1f-warm*0.45f,0f,0f,0f,0f,0f,1f,0f)))
        return ColorMatrixColorFilter(m)
    }
    private fun createBlurBackdrop(src:Bitmap,w:Int,h:Int,strength:Float):Bitmap{
        val divisor=(8f+strength).toInt().coerceAtLeast(12);val sw=max(1,w/divisor);val sh=max(1,h/divisor)
        val small=Bitmap.createBitmap(sw,sh,Bitmap.Config.ARGB_8888);val p=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        Canvas(small).drawBitmap(src,null,RectF(0f,0f,sw.toFloat(),sh.toFloat()),p)
        val result=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);Canvas(result).drawBitmap(small,null,RectF(0f,0f,w.toFloat(),h.toFloat()),p);small.recycle();return result
    }

    private fun easeInOutCubic(value: Float): Float {
        val x = value.coerceIn(0f, 1f)
        return if (x < 0.5f) 4f * x * x * x else 1f - Math.pow((-2f * x + 2f).toDouble(), 3.0).toFloat() / 2f
    }

    private fun drawBitmap(canvas: Canvas, bitmap: Bitmap, w: Int, h: Int, scale: Float, dx: Float = 0f, alpha: Int = 255, paint: Paint = framePaint, dy: Float = 0f, rotation: Float = 0f) {
        if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return
        paint.alpha = alpha.coerceIn(0,255)
        paint.isFilterBitmap = true
        val baseScale = max(w.toFloat() / bitmap.width, h.toFloat() / bitmap.height)
        val fullBleedScale = baseScale * scale.coerceAtLeast(0.01f)
        frameMatrix.setScale(fullBleedScale, fullBleedScale)
        val left = (w - bitmap.width * fullBleedScale) / 2f + dx
        val top = (h - bitmap.height * fullBleedScale) / 2f + dy
        frameMatrix.postTranslate(left, top)
        if (rotation != 0f) frameMatrix.postRotate(rotation, w / 2f, h / 2f)
        canvas.drawBitmap(bitmap, frameMatrix, paint)
    }

    private fun drawScene(canvas: Canvas, bitmap: Bitmap, previous: Bitmap?, w: Int, h: Int, clip: Clip, local: Double, duration: Double, projectSec: Double, bgMode:String,bgColor:Int,bgBlur:Float,bgImage:Bitmap?,blurred:Bitmap?) {
        canvas.drawColor(bgColor)
        when(bgMode) {
            "image" -> if(bgImage!=null) { backgroundPaint.colorFilter=null; drawBitmap(canvas,bgImage,w,h,1f,paint=backgroundPaint) }
            "blur" -> if(blurred!=null) { backgroundPaint.colorFilter=null; backgroundRect.set(0f,0f,w.toFloat(),h.toFloat()); canvas.drawBitmap(blurred,null,backgroundRect,backgroundPaint) }
        }
        framePaint.colorFilter=clip.visualFilter
        val contentScale = 1f
        val transDuration = clip.transitionDuration
        val transitioning = previous != null && clip.transition != "none" && transDuration > 0.0 && local < transDuration
        val p = if (transitioning) easeInOutCubic((local / transDuration).toFloat()) else 1f
        val zoom = 1f + 0.07f * (local / duration.coerceAtLeast(0.1)).toFloat().coerceIn(0f, 1f)
        val animDur=clip.json.optDouble("animDur",0.6).coerceIn(0.2,1.5).toFloat()
        val inName=clip.json.optString("animIn","none").ifBlank{"none"}
        val outName=clip.json.optString("animOut","none").ifBlank{"none"}
        val combo=clip.json.optString("animCombo","none").ifBlank{"none"}
        animationTransform(if(combo!="none")combo else inName,(local/animDur).toFloat().coerceIn(0f,1f),true,animInValues)
        animationTransform(if(combo!="none")combo else outName,((duration-local)/animDur).toFloat().coerceIn(0f,1f),false,animOutValues)
        val ascale=animInValues[0]*animOutValues[0]
        val effectType = clip.json.optString("effectType", "none")
        val effectIntensity = (clip.json.optDouble("effectIntensity", 65.0) / 100.0).toFloat().coerceIn(0f, 1f)
        val shakeDx = if (effectType == "shake") kotlin.math.sin(local * 15.0).toFloat() * w * 0.012f * effectIntensity else 0f
        val shakeDy = if (effectType == "shake") kotlin.math.cos(local * 11.0).toFloat() * h * 0.009f * effectIntensity else 0f
        val adx=animInValues[1]+animOutValues[1]+shakeDx; val ady=animInValues[2]+animOutValues[2]+shakeDy
        val arot=animInValues[3]+animOutValues[3]; val aalpha=(animInValues[4]*animOutValues[4]).coerceIn(0f,1f)
        if (transitioning) {
            when (clip.transition) {
                "fade" -> {
                    drawBitmap(canvas, previous!!, w, h, 1f, alpha = 255, paint = previousPaint)
                    drawBitmap(canvas,bitmap,w,h,contentScale*ascale,dx=adx,alpha=(p*aalpha*255).toInt(),dy=ady,rotation=arot)
                }
                "zoom_in" -> {
                    drawBitmap(canvas, previous!!, w, h, 1.07f + 0.11f * p, alpha = ((1f - p) * 255).toInt(), paint = previousPaint)
                    drawBitmap(canvas,bitmap,w,h,contentScale*(1.12f-0.12f*p)*ascale,dx=adx,alpha=(p*aalpha*255).toInt(),dy=ady,rotation=arot)
                }
                "slide_left" -> {
                    drawBitmap(canvas, previous!!, w, h, 1f, dx = -w * 0.35f * p, alpha = (255 - p * 35).toInt(), paint = previousPaint)
                    drawBitmap(canvas,bitmap,w,h,contentScale*ascale,dx=w*(1f-p)+adx,alpha=(aalpha*255).toInt(),dy=ady,rotation=arot)
                }
                "dip_black" -> {
                    if (p < 0.5f) drawBitmap(canvas, previous!!, w, h, 1f, alpha = ((1f - 2f * p) * 255).toInt(), paint = previousPaint)
                    else drawBitmap(canvas,bitmap,w,h,contentScale*ascale,dx=adx,alpha=((2f*p-1f)*aalpha*255).toInt(),dy=ady,rotation=arot)
                }
                "flash_burn" -> {
                    drawBitmap(canvas, previous!!, w, h, 1f, alpha = ((1f - p) * 255).toInt(), paint = previousPaint)
                    drawBitmap(canvas,bitmap,w,h,ascale,dx=adx,alpha=(p*aalpha*255).toInt(),dy=ady,rotation=arot)
                    burnPaint.alpha = (kotlin.math.sin(p * Math.PI).toFloat() * 170f).toInt()
                    burnPaint.shader = burnShader
                    canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), burnPaint)
                }
                else -> drawBitmap(canvas,bitmap,w,h,contentScale*zoom*ascale,dx=adx,alpha=(aalpha*255).toInt(),dy=ady,rotation=arot)
            }
        } else drawBitmap(canvas,bitmap,w,h,zoom*ascale,dx=adx,alpha=(aalpha*255).toInt(),dy=ady,rotation=arot)
        framePaint.colorFilter=null

        if (transitioning && clip.transition == "dip_black") {
            scrimPaint.shader = null
            scrimPaint.color = Color.BLACK
            scrimPaint.alpha = ((1f - kotlin.math.abs(2f * p - 1f)) * 255f).toInt().coerceIn(0, 255)
            canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), scrimPaint)
        }
        drawEffectOverlay(canvas, effectType, effectIntensity, local, w, h)
        drawStickerOverlays(canvas, projectSec, w, h)
        scrimPaint.shader = scrimShader
        scrimPaint.alpha = 255
        canvas.drawRect(0f, h * 0.74f, w.toFloat(), h.toFloat(), scrimPaint)
        val block = clip.textBlock ?: return
        val fadeIn = (local / 0.25).toFloat().coerceIn(0f, 1f)
        val textAlpha = (fadeIn * (if (transitioning) p else 1f) * 255f).toInt().coerceIn(0, 255)
        block.headlinePaint.color = Color.WHITE
        block.headlinePaint.colorFilter = null
        block.headlinePaint.alpha = textAlpha
        block.sublinePaint.color = Color.WHITE
        block.sublinePaint.colorFilter = null
        block.sublinePaint.alpha = textAlpha
        val gap = (h * 0.012f)
        val totalTextHeight = block.headline.height + (block.subline?.let { gap.toInt() + it.height } ?: 0)
        val padX = (w * 0.022f).coerceAtLeast(12f)
        val padY = (h * 0.018f).coerceAtLeast(9f)
        val pillWidth = minOf(w * 0.78f, maxOf(block.headline.width.toFloat(), block.subline?.width?.toFloat() ?: 0f) + padX * 2f + 12f)
        val pillHeight = totalTextHeight + padY * 2f
        val left = (w - pillWidth) / 2f
        val bottom = h * 0.93f
        val top = bottom - pillHeight
        block.pillPaint.alpha = textAlpha
        block.accentPaint.alpha = textAlpha
        canvas.drawRoundRect(left, top, left + pillWidth, bottom, 10f, 10f, block.pillPaint)
        val accent = when (clip.json.optString("subtitleAccent", "")) {
            "gold" -> Color.rgb(245, 158, 11)
            "crimson" -> Color.rgb(225, 29, 72)
            else -> if (clip.json.optString("headlineColor") == "#FFD166") Color.rgb(245, 158, 11) else Color.rgb(225, 29, 72)
        }
        block.accentPaint.color = accent
        canvas.drawRoundRect(left + 1f, top + 7f, left + 5f, bottom - 7f, 2f, 2f, block.accentPaint)
        val textLeft = left + padX + 9f
        val textTop = top + padY
        canvas.save()
        canvas.translate(textLeft, textTop)
        block.headline.draw(canvas)
        if (block.subline != null) { canvas.translate(0f, block.headline.height + gap); block.subline.draw(canvas) }
        canvas.restore()
    }


    private fun drawEffectOverlay(canvas: Canvas, type: String, intensity: Float, local: Double, w: Int, h: Int) {
        if (type == "none" || intensity <= 0f) return
        val t = local.toFloat()
        effectPaint.shader = null
        effectPaint.style = Paint.Style.FILL
        when (type) {
            "flash" -> {
                val pulse = kotlin.math.max(0f, kotlin.math.sin(t * 7f)).let { it * it }
                effectPaint.color = Color.argb((pulse * 72f * intensity).toInt().coerceIn(0, 90), 255, 235, 190)
                canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), effectPaint)
            }
            "glitch" -> for (i in 0 until 3) {
                if (kotlin.math.sin(t * 11f + i * 7f) > 0.82f) {
                    effectPaint.color = if (i % 2 == 0) Color.argb((52f * intensity).toInt(), 0, 220, 255) else Color.argb((58f * intensity).toInt(), 255, 35, 65)
                    val top = (i * 137f + ((t * 90f).toInt() % h).toFloat()).coerceIn(0f, h - 2f)
                    canvas.drawRect(0f, top, w * (if (i == 1) 0.72f else 1f), top + h * 0.012f, effectPaint)
                }
            }
            "vhs" -> {
                effectPaint.color = Color.argb((34f * intensity).toInt(), 0, 0, 0)
                var y = 0
                val step = (h / 42).coerceAtLeast(5)
                while (y < h) { canvas.drawRect(0f, y.toFloat(), w.toFloat(), y + 1f, effectPaint); y += step }
                effectPaint.color = Color.argb((22f * intensity).toInt(), 220, 95, 50)
                canvas.drawRect(0f, 0f, w * 0.025f, h.toFloat(), effectPaint)
                canvas.drawRect(w * 0.975f, 0f, w.toFloat(), h.toFloat(), effectPaint)
            }
            "old_film", "vignette" -> {
                val strength = if (type == "old_film") 0.38f else 0.75f
                effectPaint.shader = RadialGradient(w / 2f, h / 2f, max(w, h) * 0.72f, intArrayOf(Color.TRANSPARENT, Color.argb((255f * strength * intensity).toInt(), 0, 0, 0)), null, Shader.TileMode.CLAMP)
                canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), effectPaint)
                effectPaint.shader = null
                if (type == "old_film") {
                    effectPaint.color = Color.argb(((18f + kotlin.math.sin(t * 13f) * 8f) * intensity).toInt(), 255, 194, 112)
                    canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), effectPaint)
                    for (i in 0 until 2) {
                        val x = (kotlin.math.sin(t * 1.3f + i * 17f) * 0.5f + 0.5f) * w
                        effectPaint.color = Color.argb((70f * intensity).toInt(), 255, 235, 190)
                        canvas.drawRect(x, 0f, x + 1.5f, h.toFloat(), effectPaint)
                    }
                }
            }
            "film_grain" -> for (i in 0 until 120) {
                val seed = (i * 7919L + (t * 24f).toLong() * 104729L) % 100003L
                val x = (seed % 997L).toFloat() / 997f * w
                val y = ((seed * 13L) % 991L).toFloat() / 991f * h
                effectPaint.color = Color.argb((17f * intensity).toInt(), 255, 255, 255)
                canvas.drawCircle(x, y, 1.2f, effectPaint)
            }
            "light_leak" -> {
                val phase = 0.5f + kotlin.math.sin(t * 0.65f) * 0.25f
                effectPaint.shader = LinearGradient(w * phase, 0f, w * (1f - phase), h.toFloat(), intArrayOf(Color.argb((76f * intensity).toInt(), 245, 158, 11), Color.TRANSPARENT, Color.argb((58f * intensity).toInt(), 225, 29, 72)), floatArrayOf(0f, 0.48f, 1f), Shader.TileMode.CLAMP)
                canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), effectPaint)
                effectPaint.shader = null
            }
            "letterbox" -> {
                effectPaint.color = Color.BLACK
                canvas.drawRect(0f, 0f, w.toFloat(), h * 0.11f, effectPaint)
                canvas.drawRect(0f, h * 0.89f, w.toFloat(), h.toFloat(), effectPaint)
            }
            "rain" -> {
                effectPaint.color = Color.argb((95f * intensity).toInt(), 190, 220, 255)
                effectPaint.strokeWidth = (w * 0.0014f).coerceAtLeast(1f)
                effectPaint.style = Paint.Style.STROKE
                for (i in 0 until 55) {
                    val x = ((i * 97L + (t * 130f).toLong()) % w).toFloat()
                    val y = ((i * 173L + (t * 420f).toLong()) % h).toFloat()
                    canvas.drawLine(x, y, x - w * 0.008f, y + h * 0.035f, effectPaint)
                }
                effectPaint.style = Paint.Style.FILL
            }
            "snow" -> {
                effectPaint.color = Color.argb((140f * intensity).toInt(), 255, 255, 255)
                for (i in 0 until 35) {
                    val x = ((i * 137f + kotlin.math.sin(t + i) * 20f) % w.toFloat() + w) % w
                    val y = ((i * 211f + t * 38f * (1 + i % 3)) % h.toFloat() + h) % h
                    canvas.drawCircle(x, y, (w * 0.003f * (1 + i % 3)).coerceAtLeast(1.5f), effectPaint)
                }
            }
        }
        effectPaint.shader = null
        effectPaint.style = Paint.Style.FILL
    }

    private fun drawStickerOverlays(canvas: Canvas, projectSec: Double, w: Int, h: Int) {
        for (i in 0 until exportStickers.length()) {
            val item = exportStickers.optJSONObject(i) ?: continue
            if (projectSec >= item.optDouble("startSec", 0.0) && projectSec <= item.optDouble("endSec", Double.MAX_VALUE)) drawSticker(canvas, item, w, h)
        }
        for (i in 0 until exportOverlays.length()) {
            val item = exportOverlays.optJSONObject(i) ?: continue
            if (projectSec < item.optDouble("startSec", 0.0) || projectSec > item.optDouble("endSec", Double.MAX_VALUE)) continue
            val bitmap = overlayBitmaps[item.optString("mediaUrl")] ?: continue
            val cx = item.optDouble("x", 0.78).toFloat() * w
            val cy = item.optDouble("y", 0.24).toFloat() * h
            val tw = item.optDouble("scale", 0.32).toFloat().coerceIn(0.05f, 0.9f) * w
            val th = tw * bitmap.height / bitmap.width.toFloat()
            val rect = RectF(cx - tw / 2f, cy - th / 2f, cx + tw / 2f, cy + th / 2f)
            val radius = item.optDouble("cornerRadius", 12.0).toFloat().coerceIn(0f, 60f) * h / 720f
            overlayPaint.alpha = (item.optDouble("opacity", 1.0).toFloat().coerceIn(0f, 1f) * 255f).toInt()
            val path = Path().apply { addRoundRect(rect, radius, radius, Path.Direction.CW) }
            val save = canvas.save()
            canvas.clipPath(path)
            canvas.drawBitmap(bitmap, null, rect, overlayPaint)
            canvas.restoreToCount(save)
        }
    }

    private fun drawSticker(canvas: Canvas, item: JSONObject, w: Int, h: Int) {
        val category = item.optString("category", "")
        val type = item.optString("type", "")
        val text = item.optString("text", type)
        val cx = item.optDouble("x", 0.5).toFloat() * w
        val cy = item.optDouble("y", 0.35).toFloat() * h
        val size = (minOf(w, h) * 0.18f * item.optDouble("scale", 1.0).toFloat()).coerceIn(24f, minOf(w, h) * 0.8f)
        val alpha = (item.optDouble("opacity", 1.0).toFloat().coerceIn(0f, 1f) * 255f).toInt()
        val save = canvas.save()
        canvas.translate(cx, cy)
        canvas.rotate(item.optDouble("rotation", 0.0).toFloat())
        stickerPaint.alpha = alpha
        if (category == "badges") {
            val badgeWidth = max(size * 1.5f, size * text.length * 0.12f)
            val rect = RectF(-badgeWidth / 2f, -size * 0.28f, badgeWidth / 2f, size * 0.28f)
            stickerPaint.color = when (type) { "YES!" -> Color.rgb(21, 128, 61); "NO!" -> Color.rgb(185, 28, 28); else -> Color.rgb(91, 92, 230) }
            stickerPaint.style = Paint.Style.FILL
            canvas.drawRoundRect(rect, size * 0.16f, size * 0.16f, stickerPaint)
            val tp = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { color = Color.WHITE; this.alpha = alpha; textSize = size * 0.25f; typeface = Typeface.create("sans-serif-black", Typeface.BOLD); textAlign = Paint.Align.CENTER }
            canvas.drawText(text, 0f, tp.textSize * 0.34f, tp)
        } else if (category == "emojis") {
            val tp = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { color = Color.WHITE; this.alpha = alpha; textSize = size * 0.95f; textAlign = Paint.Align.CENTER }
            canvas.drawText(text, 0f, tp.textSize * 0.34f, tp)
        } else {
            val p = Path()
            stickerPaint.style = Paint.Style.STROKE
            stickerPaint.strokeWidth = size * 0.085f
            stickerPaint.strokeCap = Paint.Cap.ROUND
            stickerPaint.strokeJoin = Paint.Join.ROUND
            when (type) {
                "arrow_right" -> { stickerPaint.color = Color.rgb(225,29,72); p.moveTo(-size*.45f,0f); p.lineTo(size*.45f,0f); p.moveTo(size*.15f,-size*.27f); p.lineTo(size*.45f,0f); p.lineTo(size*.15f,size*.27f) }
                "arrow_up" -> { stickerPaint.color = Color.rgb(225,29,72); p.moveTo(0f,size*.45f); p.lineTo(0f,-size*.45f); p.moveTo(-size*.27f,-size*.15f); p.lineTo(0f,-size*.45f); p.lineTo(size*.27f,-size*.15f) }
                "circle_red" -> { stickerPaint.color = Color.rgb(225,29,72); p.addCircle(0f,0f,size*.37f,Path.Direction.CW) }
                "red_x" -> { stickerPaint.color = Color.rgb(225,29,72); p.moveTo(-size*.32f,-size*.32f); p.lineTo(size*.32f,size*.32f); p.moveTo(size*.32f,-size*.32f); p.lineTo(-size*.32f,size*.32f) }
                "green_check" -> { stickerPaint.color = Color.rgb(34,197,94); p.moveTo(-size*.38f,0f); p.lineTo(-size*.08f,size*.28f); p.lineTo(size*.42f,-size*.35f) }
                "highlight_box" -> { stickerPaint.color = Color.rgb(250,204,21); p.addRect(-size*.42f,-size*.35f,size*.42f,size*.35f,Path.Direction.CW) }
                "star" -> { stickerPaint.style = Paint.Style.FILL; stickerPaint.color = Color.rgb(250,204,21); for (i in 0 until 10) { val a = -Math.PI/2 + i*Math.PI/5; val r = if (i%2==0) size*.42f else size*.19f; val px = kotlin.math.cos(a).toFloat()*r; val py = kotlin.math.sin(a).toFloat()*r; if(i==0)p.moveTo(px,py) else p.lineTo(px,py) }; p.close() }
                "bubble" -> { stickerPaint.color = Color.WHITE; p.addRoundRect(RectF(-size*.42f,-size*.32f,size*.42f,size*.28f),size*.1f,size*.1f,Path.Direction.CW); p.moveTo(-size*.18f,size*.28f); p.lineTo(-size*.32f,size*.43f); p.lineTo(-size*.30f,size*.25f) }
                else -> { canvas.restoreToCount(save); return }
            }
            canvas.drawPath(p, stickerPaint)
        }
        canvas.restoreToCount(save)
    }

    private fun loadOverlayBitmap(source: String): Bitmap {
        val bytes = when {
            source.startsWith("data:image/") -> Base64.getDecoder().decode(source.substringAfter("base64,"))
            source.startsWith("content://") -> context.contentResolver.openInputStream(Uri.parse(source))!!.use { it.readBytes() }
            source.startsWith("file://") -> File(Uri.parse(source).path!!).readBytes()
            source.startsWith("/") -> File(source).readBytes()
            else -> error("Overlay image URI invalid")
        }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        while (max(bounds.outWidth, bounds.outHeight) / sample > 720) sample *= 2
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }) ?: error("Overlay image decode failed")
    }

    private fun createTextBlock(clip: Clip, width: Int, height: Int): TextBlock? {
        val headline = clip.json.optString("headline", clip.json.optString("headlineBn", ""))
        if (headline.isBlank()) return null
        val subline = clip.json.optString("subline", clip.json.optString("subtitle", clip.json.optString("sub", "")))
        val maxWidth = (width * 0.70f).toInt().coerceAtLeast(80)
        val fontSize = height * 0.038f
        val headlinePaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            color = Color.WHITE
            colorFilter = null
            textSize = fontSize
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            setShadowLayer(2f, 0f, 1f, Color.BLACK)
        }
        val headlineLayout = StaticLayout.Builder.obtain(headline, 0, headline.length, headlinePaint, maxWidth)
            .setAlignment(Layout.Alignment.ALIGN_CENTER).setIncludePad(false).setMaxLines(2).build()
        val subPaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            color = Color.WHITE
            colorFilter = null
            textSize = fontSize * 0.68f
            typeface = Typeface.create("sans-serif", Typeface.NORMAL)
            setShadowLayer(1.5f, 0f, 1f, Color.BLACK)
        }
        val subLayout = if (subline.isNotBlank() && headlineLayout.lineCount < 2) StaticLayout.Builder.obtain(subline, 0, subline.length, subPaint, maxWidth)
            .setAlignment(Layout.Alignment.ALIGN_CENTER).setIncludePad(false).setMaxLines(1).build() else null
        val pillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(184, 10, 12, 18); style = Paint.Style.FILL }
        val accentPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(225, 29, 72); style = Paint.Style.FILL }
        return TextBlock(headlineLayout, subLayout, headlinePaint, subPaint, pillPaint, accentPaint)
    }

    private fun muxAacAudio(video: File, audioPath: String, durationSec: Double, aacTemp: File): File {
        val source = MediaExtractor(); val finalFile = File(context.cacheDir, "mslite-final-" + System.currentTimeMillis() + ".mp4")
        try {
            if (audioPath.startsWith("content://")) source.setDataSource(context, Uri.parse(audioPath), null) else source.setDataSource(audioPath)
            val st = (0 until source.trackCount).firstOrNull { source.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true } ?: error("অডিও ট্র্যাক নেই")
            val mime = source.getTrackFormat(st).getString(MediaFormat.KEY_MIME) ?: error("অডিও MIME নেই"); source.release()
            if (mime == MediaFormat.MIMETYPE_AUDIO_AAC) {
                if (audioPath.startsWith("content://")) context.contentResolver.openInputStream(Uri.parse(audioPath))!!.use { input -> aacTemp.outputStream().use { input.copyTo(it) } }
                else File(audioPath).copyTo(aacTemp, overwrite = true)
            } else transcodeAudioToAac(audioPath, aacTemp, durationSec)
            val ve = MediaExtractor(); val ae = MediaExtractor(); val mux = MediaMuxer(finalFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            try {
                ve.setDataSource(video.absolutePath); ae.setDataSource(aacTemp.absolutePath)
                val vt = (0 until ve.trackCount).first { ve.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true }
                val at = (0 until ae.trackCount).first { ae.getTrackFormat(it).getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_AUDIO_AAC }
                val ov = mux.addTrack(ve.getTrackFormat(vt)); val oa = mux.addTrack(ae.getTrackFormat(at))
                mux.start(); copySamples(ve, vt, mux, ov, durationSec); copySamples(ae, at, mux, oa, durationSec); mux.stop()
            } finally { try { mux.release() } catch (_: Exception) {}; ve.release(); ae.release() }
            return finalFile
        } catch (e: Exception) { finalFile.delete(); throw IllegalStateException("ভয়েসওভার AAC মাক্স ব্যর্থ: " + (e.message ?: "অজানা সমস্যা"), e) }
    }

    private fun transcodeAudioToAac(inputPath: String, output: File, durationSec: Double) {
        val extractor = MediaExtractor(); val pcm = File(context.cacheDir, "mslite-pcm-" + System.currentTimeMillis() + ".raw")
        var decoder: MediaCodec? = null; var encoder: MediaCodec? = null; var muxer: MediaMuxer? = null
        try {
            if (inputPath.startsWith("content://")) extractor.setDataSource(context, Uri.parse(inputPath), null) else extractor.setDataSource(inputPath)
            val track = (0 until extractor.trackCount).firstOrNull { extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true } ?: error("অডিও ট্র্যাক নেই")
            val inf = extractor.getTrackFormat(track); val mime = inf.getString(MediaFormat.KEY_MIME) ?: error("MIME নেই")
            val rate = inf.getInteger(MediaFormat.KEY_SAMPLE_RATE); val channels = inf.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            extractor.selectTrack(track)
            pcm.outputStream().buffered().use { stream ->
                if (mime == MediaFormat.MIMETYPE_AUDIO_RAW) {
                    val buffer = java.nio.ByteBuffer.allocate(256 * 1024)
                    while (extractor.sampleTime >= 0 && extractor.sampleTime < (durationSec * 1000000.0).toLong()) {
                        checkCancel(); buffer.clear(); val count = extractor.readSampleData(buffer, 0); if (count <= 0) break
                        val bytes = ByteArray(count); buffer.position(0); buffer.get(bytes); stream.write(bytes); extractor.advance()
                    }
                } else {
                    val dec = MediaCodec.createDecoderByType(mime); decoder = dec; dec.configure(inf, null, null, 0); dec.start()
                    val di = MediaCodec.BufferInfo(); var inEos = false; var outEos = false
                    while (!outEos) {
                        checkCancel()
                        if (!inEos) { val ix = dec.dequeueInputBuffer(10000); if (ix >= 0) {
                            val input = dec.getInputBuffer(ix)!!; input.clear(); val n = extractor.readSampleData(input, 0)
                            if (n < 0 || extractor.sampleTime >= (durationSec * 1000000.0).toLong()) { dec.queueInputBuffer(ix, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inEos = true }
                            else { dec.queueInputBuffer(ix, 0, n, extractor.sampleTime, extractor.sampleFlags); extractor.advance() }
                        } }
                        val ix = dec.dequeueOutputBuffer(di, 10000)
                        if (ix >= 0) { val data = dec.getOutputBuffer(ix); if (data != null && di.size > 0) { data.position(di.offset); data.limit(di.offset + di.size); val bytes = ByteArray(di.size); data.get(bytes); stream.write(bytes) }; outEos = di.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0; dec.releaseOutputBuffer(ix, false) }
                    }
                    dec.stop(); dec.release(); decoder = null
                }
            }
            extractor.release(); require(pcm.length() > 0) { "PCM খালি" }
            val outf = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, rate, channels).apply { setInteger(MediaFormat.KEY_BIT_RATE, 128000); setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC) }
            val enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC); encoder = enc; enc.configure(outf, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE); enc.start()
            val outMux = MediaMuxer(output.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4); muxer = outMux
            val info = MediaCodec.BufferInfo(); val bps = rate.toLong() * channels * 2L
            var consumed = 0L; var feedEos = false; var done = false; var trackOut = -1; var started = false
            pcm.inputStream().buffered().use { stream ->
                val chunk = ByteArray(16384)
                while (!done) {
                    checkCancel()
                    if (!feedEos) { val ix = enc.dequeueInputBuffer(10000); if (ix >= 0) {
                        val input = enc.getInputBuffer(ix)!!; input.clear(); val n = stream.read(chunk, 0, minOf(chunk.size, input.remaining()))
                        if (n <= 0) { enc.queueInputBuffer(ix, 0, 0, consumed * 1000000L / bps, MediaCodec.BUFFER_FLAG_END_OF_STREAM); feedEos = true }
                        else { input.put(chunk, 0, n); enc.queueInputBuffer(ix, 0, n, consumed * 1000000L / bps, 0); consumed += n }
                    } }
                    val ix = enc.dequeueOutputBuffer(info, 10000)
                    when {
                        ix == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> { trackOut = outMux.addTrack(enc.outputFormat); outMux.start(); started = true }
                        ix >= 0 -> { val data = enc.getOutputBuffer(ix); if (data != null && info.size > 0 && started && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) { data.position(info.offset); data.limit(info.offset + info.size); outMux.writeSampleData(trackOut, data, info) }; done = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0; enc.releaseOutputBuffer(ix, false) }
                    }
                }
            }
            require(started) { "AAC encoder track তৈরি করেনি" }; outMux.stop()
        } finally {
            try { decoder?.stop() } catch (_: Exception) {}; try { decoder?.release() } catch (_: Exception) {}
            try { encoder?.stop() } catch (_: Exception) {}; try { encoder?.release() } catch (_: Exception) {}
            try { muxer?.release() } catch (_: Exception) {}; extractor.release(); pcm.delete()
        }
    }

    private fun copySamples(extractor: MediaExtractor, track: Int, muxer: MediaMuxer, outTrack: Int, durationSec: Double) {
        extractor.selectTrack(track)
        val buffer = java.nio.ByteBuffer.allocate(2 * 1024 * 1024)
        val info = MediaCodec.BufferInfo()
        while (true) {
            buffer.clear()
            if (extractor.sampleTime < 0 || extractor.sampleTime >= (durationSec * 1000000.0).toLong()) break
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

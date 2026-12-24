package com.erivobd.motionstudio.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.media.MediaPlayer
import android.graphics.BitmapFactory
import android.net.Uri
import android.widget.Toast
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.erivobd.motionstudio.data.*
import com.erivobd.motionstudio.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.Locale
import java.io.File

data class AiTargetOption(val id: String, val name: String, val sub: String, val url: String)
private val AI_OPTIONS = listOf(
    AiTargetOption("aistudio", "AI Studio", "নির্ভুল, লিমিট বেশি", "https://aistudio.google.com/"),
    AiTargetOption("gemini", "Gemini", "দ্রুত আর সহজ", "https://gemini.google.com/"),
    AiTargetOption("claude", "Claude", "স্ক্রিপ্টে দারুণ", "https://claude.ai/"),
    AiTargetOption("chatgpt", "ChatGPT", "স্ক্রিপ্ট থাকলে চলে", "https://chatgpt.com/")
)

@Composable
fun HomeScreen(audioName: String, audioDuration: Double, aspectRatio: String, selectedStyle: EditingStyle, scriptHint: String, onScriptChange: (String) -> Unit, onPickAudio: () -> Unit, onPickZip: () -> Unit, onToggleAspect: () -> Unit, onGoStyles: () -> Unit, onGoCreate: () -> Unit, onGoEditor: () -> Unit, onSelectStyle: (String) -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Card(shape = RoundedCornerShape(24.dp), border = BorderStroke(1.dp, ForestBorder), colors = CardDefaults.cardColors(containerColor = ForestCard)) {
            Column(Modifier.fillMaxWidth().background(Brush.linearGradient(listOf(Color(0xFF10382B), ForestSurface))).padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("স্বাগতম স্টুডিওতে", color = NeonLime, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Text("নতুন ভিডিও বানাও", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Black)
                Text("ভয়েস-ওভার দাও, স্টাইল বাছো, আর AI দিয়ে অ্যানিমেটেড ভিডিও তৈরি করো।", color = MutedMint, fontSize = 13.sp)
                Button(onClick = onPickZip, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)) {
                    Icon(Icons.Rounded.FolderZip, null)
                    Spacer(Modifier.width(8.dp))
                    Text("প্রজেক্ট ZIP ইমপোর্ট করো (.zip)", fontWeight = FontWeight.Black)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(onClick = onGoCreate, colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)) { Text("শুরু করো", fontWeight = FontWeight.Black); Icon(Icons.Rounded.ArrowForward, null) }
                    OutlinedButton(onClick = onGoEditor, border = BorderStroke(1.dp, ForestBorder)) { Icon(Icons.Rounded.VideoLibrary, null, tint = NeonLime); Text("MP4 গ্যালারি") }
                }
            }
        }
        Card(shape = RoundedCornerShape(20.dp), border = BorderStroke(1.dp, ForestBorder), colors = CardDefaults.cardColors(containerColor = ForestSurface)) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { Text("ভয়েস-ওভার অডিও", fontWeight = FontWeight.Bold); Text(String.format(Locale.US, "%.1fs", audioDuration), color = NeonLime) }
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(ForestBg).clickable { onPickAudio() }.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.AudioFile, null, tint = NeonLime, modifier = Modifier.size(32.dp))
                    Column(Modifier.weight(1f).padding(start = 12.dp)) { Text(audioName.ifBlank { "অডিও ফাইল সিলেক্ট করো" }, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis); Text("MP3, WAV, M4A", color = MutedMint, fontSize = 11.sp) }
                    Icon(Icons.Rounded.Upload, null, tint = NeonLime)
                }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            QuickCard(Modifier.weight(1f), if (aspectRatio == "9:16") "Reels / Shorts" else "YouTube", aspectRatio, Icons.Rounded.Smartphone, onToggleAspect)
            QuickCard(Modifier.weight(1f), selectedStyle.bnName, "৬টি স্টাইল", Icons.Rounded.Palette, onGoStyles)
        }
        Text("ডকুমেন্টারি এডিটিং স্টাইল", color = NeonLime, fontWeight = FontWeight.Bold, fontSize = 14.sp)
        LazyRow(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
            items(StudioCatalog.styles) { style ->
                StylePreviewCard(style, style.id == selectedStyle.id, { onSelectStyle(style.id) }, Modifier.width(142.dp), true)
            }
        }
        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder)) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("রেন্ডার করা ভিডিও (MP4)", color = NeonLime, fontWeight = FontWeight.Bold)
                Text("তোমার ক্লাউডে তৈরি ভিডিওগুলো এখানে দেখা ও ডাউনলোড করা যাবে।", color = MutedMint, fontSize = 12.sp)
                OutlinedButton(onClick = onGoEditor, modifier = Modifier.fillMaxWidth(), border = BorderStroke(1.dp, NeonLime)) {
                    Icon(Icons.Rounded.VideoLibrary, null, tint = NeonLime)
                    Spacer(Modifier.width(8.dp))
                    Text("MP4 গ্যালারি খুলুন", color = NeonLime)
                }
            }
        }
        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder)) {
            Column(Modifier.padding(16.dp)) { Text("স্ক্রিপ্ট (ঐচ্ছিক)", fontWeight = FontWeight.Bold); Spacer(Modifier.height(8.dp)); OutlinedTextField(scriptHint, onScriptChange, modifier = Modifier.fillMaxWidth(), minLines = 3, maxLines = 5, placeholder = { Text("স্ক্রিপ্ট এখানে পেস্ট করো...", color = MutedMint) }) }
        }
    }
}

@Composable
private fun QuickCard(modifier: Modifier, title: String, sub: String, icon: androidx.compose.ui.graphics.vector.ImageVector, click: () -> Unit) {
    Card(modifier.clickable { click() }, colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder), shape = RoundedCornerShape(16.dp)) {
        Column(Modifier.padding(14.dp)) { Icon(icon, null, tint = NeonLime); Text(title, fontWeight = FontWeight.Bold, maxLines = 1); Text(sub, color = MutedMint, fontSize = 11.sp) }
    }
}

@Composable
fun StylesScreen(selectedStyleId: String, onSelectStyle: (String) -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("এডিটিং স্টাইল বাছো", fontSize = 21.sp, fontWeight = FontWeight.Black)
        Text("১০টি ভিজ্যুয়াল লুক থেকে পছন্দ করো", color = MutedMint, fontSize = 12.sp)
        StudioCatalog.styles.chunked(2).forEach { pair ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                pair.forEach { style -> StylePreviewCard(style, style.id == selectedStyleId, { onSelectStyle(style.id) }, Modifier.weight(1f)) }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
fun StylePreviewCard(style: EditingStyle, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, compact: Boolean = false) {
    Card(modifier.clickable { onClick() }, colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(if (selected) 2.dp else 1.dp, if (selected) NeonLime else ForestBorder), shape = RoundedCornerShape(16.dp)) {
        Column {
            Box(Modifier.fillMaxWidth().height(if (compact) 70.dp else 110.dp).background(Brush.linearGradient(listOf(style.bgStart, style.bgEnd))).padding(9.dp), contentAlignment = Alignment.Center) {
                Text(style.sampleText, Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(style.cardBg).border(1.dp, style.accent, RoundedCornerShape(8.dp)).padding(9.dp), color = style.cardText, fontSize = 11.sp, fontWeight = FontWeight.Black, textAlign = TextAlign.Center)
                if (selected) Icon(Icons.Rounded.CheckCircle, null, tint = NeonLime, modifier = Modifier.align(Alignment.TopEnd).size(20.dp))
            }
            Column(Modifier.padding(9.dp)) { Text(style.bnName, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1); if (!compact) Text(style.badge, color = MutedMint, fontSize = 10.sp) }
        }
    }
}

@Composable
fun CreateScreen(audioDuration: Double, selectedStyle: EditingStyle, aspectRatio: String, scriptHint: String, loomText: String, parsed: ParsedLoomProject, onLoomChange: (String) -> Unit, onGoEditor: () -> Unit) {
    val context = LocalContext.current
    var subTab by remember { mutableIntStateOf(0) }
    var aiId by remember { mutableStateOf("aistudio") }
    fun copyPrompt(open: Boolean) {
        val prompt = LoomParser.buildDirectorPrompt(audioDuration, selectedStyle.name, parsed.projectId, scriptHint)
        (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("MotionStudioPrompt", prompt))
        Toast.makeText(context, "AI ডিরেক্টর প্রম্পট কপি হয়েছে!", Toast.LENGTH_SHORT).show()
        if (open) context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(AI_OPTIONS.first { it.id == aiId }.url)))
    }
    fun pasteClipboard() {
        val clip = (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip
        val value = clip?.getItemAt(0)?.coerceToText(context)?.toString()
        if (!value.isNullOrBlank()) { onLoomChange(value); Toast.makeText(context, "কোড পেস্ট হয়েছে!", Toast.LENGTH_SHORT).show() }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth().background(ForestSurface, RoundedCornerShape(14.dp)).padding(4.dp)) {
            listOf("AI প্রম্পট কপি", "AI উত্তর পেস্ট").forEachIndexed { i, label ->
                Text(label, Modifier.weight(1f).clip(RoundedCornerShape(10.dp)).background(if (subTab == i) NeonLime else Color.Transparent).clickable { subTab = i }.padding(12.dp), color = if (subTab == i) ForestBg else Color.White, textAlign = TextAlign.Center, fontWeight = FontWeight.Bold, fontSize = 12.sp)
            }
        }
        if (subTab == 0) {
            AI_OPTIONS.chunked(2).forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { ai ->
                        Card(Modifier.weight(1f).clickable { aiId = ai.id }, colors = CardDefaults.cardColors(containerColor = if (aiId == ai.id) ForestCard else ForestSurface), border = BorderStroke(1.dp, if (aiId == ai.id) NeonLime else ForestBorder)) {
                            Column(Modifier.padding(14.dp)) { Text(ai.name, fontWeight = FontWeight.Bold); Text(ai.sub, color = MutedMint, fontSize = 11.sp) }
                        }
                    }
                }
            }
            Button(onClick = {
                val prompt = LoomParser.buildDocumentaryZipPrompt(selectedStyle.id, aspectRatio, scriptHint, context.getSharedPreferences("motionstudio_settings", Context.MODE_PRIVATE).getBoolean("show_captions", true))
                (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("MotionStudioDocumentaryZipPrompt", prompt))
                Toast.makeText(context, "Documentary ZIP প্রম্পট কপি হয়েছে!", Toast.LENGTH_SHORT).show()
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://gemini.google.com/")))
            }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)) {
                Icon(Icons.Rounded.FolderZip, null)
                Text("Documentary ZIP প্রম্পট কপি ও Gemini খোলো")
            }
            Button(onClick = { copyPrompt(true) }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = ForestSurface, contentColor = NeonLime)) { Icon(Icons.Rounded.ContentCopy, null); Text("সাধারণ প্রম্পট কপি করে AI খোলো") }
            TextButton(onClick = { copyPrompt(false) }) { Text("শুধু প্রম্পট কপি করো", color = MutedMint) }
        } else {
            if (parsed.errors.isEmpty()) Text("✓ " + parsed.scenes.size + " সিন • " + parsed.words.size + " শব্দ প্রস্তুত", color = NeonLime, fontWeight = FontWeight.Bold)
            else Text("সঠিক @LOOM কোড পাওয়া যায়নি। সম্পূর্ণ কোড পেস্ট করো।", color = Color(0xFFF87171))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                Text("ক্লিপবোর্ড থেকে পেস্ট", color = NeonLime, modifier = Modifier.clickable { pasteClipboard() }.padding(8.dp))
                Text("মুছো", color = MutedMint, modifier = Modifier.clickable { onLoomChange("") }.padding(8.dp))
            }
            OutlinedTextField(loomText, onLoomChange, modifier = Modifier.fillMaxWidth(), minLines = 12, maxLines = 18, textStyle = LocalTextStyle.current.copy(fontFamily = FontFamily.Monospace, fontSize = 11.sp))
            Button(onClick = onGoEditor, enabled = parsed.errors.isEmpty(), modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)) { Text("এডিটরে প্রিভিউ দেখো") }
        }
    }
}

@Composable
fun EditorScreen(project: ParsedLoomProject, selectedStyle: EditingStyle, aspectRatio: String, loomText: String, audioUri: Uri?, mediaFiles: Map<String, File>, sourceZipFile: File?, bgmFile: File?, galleryRefreshKey: Int, onSelectStyle: (String) -> Unit, onToggleAlt: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var playing by remember { mutableStateOf(false) }
    var time by remember { mutableFloatStateOf(0f) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var actionsUrl by remember { mutableStateOf("") }
    var renderedVideos by remember { mutableStateOf<List<RenderedVideo>>(emptyList()) }
    var refreshingVideos by remember { mutableStateOf(false) }
    LaunchedEffect(galleryRefreshKey) {
        refreshingVideos = true
        renderedVideos = runCatching { CloudRenderer.fetchRenderedVideos() }.getOrDefault(emptyList())
        refreshingVideos = false
    }
    val player = remember(audioUri) { if (audioUri != null) runCatching { MediaPlayer.create(context, audioUri) }.getOrNull() else null }
    DisposableEffect(player) { onDispose { runCatching { player?.release() } } }
    LaunchedEffect(playing, player, project.durationSec) {
        if (playing) {
            runCatching { player?.seekTo((time * 1000).toInt()); player?.start() }
            while (playing) {
                delay(50)
                time += 0.05f
                if (time >= project.durationSec.toFloat()) { time = 0f; playing = false }
            }
        } else runCatching { if (player?.isPlaying == true) player.pause() }
    }
    val scene = project.scenes.firstOrNull { time >= it.startSec && time <= it.endSec } ?: project.scenes.firstOrNull()
    val wordIndex = project.words.indexOfFirst { time >= it.start && time <= it.end + 0.12 }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Card(colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder), shape = RoundedCornerShape(22.dp)) {
            Column(Modifier.padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.fillMaxWidth(if (aspectRatio == "9:16") 0.7f else 1f).aspectRatio(if (aspectRatio == "9:16") 9f / 16f else 16f / 9f).clip(RoundedCornerShape(14.dp)).background(Brush.linearGradient(listOf(selectedStyle.bgStart, selectedStyle.bgEnd))).padding(14.dp), contentAlignment = Alignment.Center) {
                    val localMedia = scene?.let { current ->
                        mediaFiles.entries.firstOrNull { (key, file) ->
                            key.equals(current.id, ignoreCase = true) ||
                                key.substringAfterLast('/').substringBeforeLast('.').equals(current.id, ignoreCase = true) ||
                                file.nameWithoutExtension.equals(current.id, ignoreCase = true) ||
                                file.path.endsWith("/media/${current.id}.jpg", ignoreCase = true) ||
                                file.path.substringAfterLast('/').substringBeforeLast('.').equals(current.id, ignoreCase = true)
                        }?.value
                    }
                    val localBitmap = remember(localMedia?.path) {
                        localMedia?.takeIf { it.extension.lowercase() in setOf("jpg", "jpeg", "png", "webp") }
                            ?.let { runCatching { BitmapFactory.decodeFile(it.absolutePath)?.asImageBitmap() }.getOrNull() }
                    }
                    if (localBitmap != null) {
                        Image(bitmap = localBitmap, contentDescription = "Scene ${scene?.id} media", modifier = Modifier.fillMaxSize(), contentScale = androidx.compose.ui.layout.ContentScale.Crop)
                        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .78f)))))
                    }
                    AnimatedContent(scene?.id + (scene?.activeTemplateId ?: ""), label = "scene-preview") {
                        val params = scene?.activeParams.orEmpty()
                        val title = params["title"] ?: params["headline"] ?: params["label"] ?: params["value"]
                            ?: scene?.let { "দৃশ্য ${it.id}" } ?: "সিন প্রিভিউ"
                        val kicker = params["kicker"] ?: selectedStyle.bnName
                        val subtext = params["subtext"] ?: params["subtitle"] ?: params["description"] ?: params["sub"]
                            ?: scene?.let { "এই দৃশ্যের মূল বিষয়" }.orEmpty()
                        Column(Modifier.fillMaxWidth().background(if (localBitmap != null) Color.Black.copy(alpha = .25f) else selectedStyle.cardBg, RoundedCornerShape(12.dp)).border(2.dp, selectedStyle.accent, RoundedCornerShape(12.dp)).padding(14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(kicker, color = if (localBitmap != null) Color.White else selectedStyle.accent, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            params["value"]?.let { Text(it, color = selectedStyle.accent, fontSize = 32.sp, fontWeight = FontWeight.Black) }
                            Text(highlight(title, selectedStyle.accent), color = if (localBitmap != null) Color.White else selectedStyle.cardText, textAlign = TextAlign.Center, fontWeight = FontWeight.Black, fontSize = 16.sp)
                            if (subtext.isNotBlank()) {
                                Spacer(Modifier.height(5.dp))
                                Text(subtext, color = if (localBitmap != null) Color.White.copy(alpha = .9f) else selectedStyle.cardText.copy(alpha = .8f), textAlign = TextAlign.Center, fontSize = 12.sp)
                            }
                        }
                    }
                    if (wordIndex >= 0) {
                        val words = project.words.drop((wordIndex / 4) * 4).take(4)
                        Row(Modifier.align(Alignment.BottomCenter).background(Color.Black.copy(alpha = .85f), RoundedCornerShape(8.dp)).padding(7.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                            words.forEach { Text(it.text, color = if (it.index == wordIndex) NeonLime else Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold) }
                        }
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { playing = !playing }) { Icon(if (playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, null, tint = NeonLime) }
                    Slider(time, { time = it }, valueRange = 0f..project.durationSec.toFloat().coerceAtLeast(1f), modifier = Modifier.weight(1f))
                    Text(String.format(Locale.US, "%.1fs", time), color = MutedMint, fontSize = 11.sp)
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(StudioCatalog.styles) { style -> StylePreviewCard(style, style.id == selectedStyle.id, { onSelectStyle(style.id) }, Modifier.width(124.dp), true) }
                }
            }
        }
        Card(colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder)) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("সিন ও ALT ভ্যারিয়েশন", color = NeonLime, fontWeight = FontWeight.Bold)
                project.scenes.forEach { item ->
                    Row(Modifier.fillMaxWidth().background(ForestBg, RoundedCornerShape(12.dp)).clickable { time = item.startSec.toFloat() }.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) { Text(item.id + " • " + item.activeTemplateId, fontWeight = FontWeight.Bold); Text(String.format(Locale.US, "%.1f–%.1fs", item.startSec, item.endSec), color = MutedMint, fontSize = 11.sp) }
                        if (item.alt != null) TextButton(onClick = { onToggleAlt(item.id) }) { Text(if (item.useAlt) "ALT চালু" else "ALT " + item.alt.templateId, color = NeonLime) }
                    }
                }
            }
        }
        Card(colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder), shape = RoundedCornerShape(20.dp)) {
            Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("রেন্ডার করা ভিডিও (MP4)", color = NeonLime, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    IconButton(
                        onClick = {
                            scope.launch {
                                refreshingVideos = true
                                renderedVideos = runCatching { CloudRenderer.fetchRenderedVideos() }.getOrDefault(emptyList())
                                refreshingVideos = false
                            }
                        },
                        enabled = !refreshingVideos
                    ) {
                        if (refreshingVideos) CircularProgressIndicator(Modifier.size(18.dp), color = NeonLime, strokeWidth = 2.dp)
                        else Icon(Icons.Rounded.Refresh, contentDescription = "রিফ্রেশ", tint = NeonLime)
                    }
                }
                Text("এক ট্যাপে ফোনের প্রজেক্ট ZIP GitHub-এ পাঠিয়ে MP4 রেন্ডার করো।", color = MutedMint, fontSize = 11.sp)
                if (message.isNotBlank()) {
                    Column(Modifier.fillMaxWidth().background(ForestBg, RoundedCornerShape(12.dp)).padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(message, color = NeonLime, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth(), color = NeonLime)
                    }
                }
                Button(
                    onClick = {
                        scope.launch {
                            busy = true
                            message = "প্রজেক্ট ZIP প্রস্তুত হচ্ছে..."
                            try {
                                val job = CloudRenderer.uploadAndTriggerRender(
                                    context, loomText, selectedStyle.id, aspectRatio, context.getSharedPreferences("motionstudio_settings", Context.MODE_PRIVATE).getBoolean("show_captions", true), audioUri, sourceZipFile, bgmFile, mediaFiles
                                ) { status -> scope.launch { message = status } }
                                message = "কিউতে আছে..."
                                val rendered = CloudRenderer.pollRenderJob(context, job.jobId) { status -> scope.launch { message = status } }
                                renderedVideos = CloudRenderer.fetchRenderedVideos()
                                message = if (rendered != null) "সম্পন্ন! MP4 গ্যালারিতে যোগ হয়েছে।" else "রেন্ডার এখনো শেষ হয়নি। পরে রিফ্রেশ করো।"
                            } catch (error: Exception) {
                                message = error.message ?: "ক্লাউড রেন্ডার ব্যর্থ হয়েছে"
                            } finally { busy = false }
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)
                ) {
                    Icon(Icons.Rounded.CloudUpload, null)
                    Spacer(Modifier.width(8.dp))
                    Text(if (busy) "ক্লাউডে কাজ চলছে..." else "☁️ ক্লাউড MP4 বানাও", fontWeight = FontWeight.Bold)
                }
                if (renderedVideos.isEmpty()) {
                    Text(
                        if (refreshingVideos) "GitHub Release থেকে MP4 খোঁজা হচ্ছে..." else "এখনো কোনো MP4 রেন্ডার হয়নি—উপরের বাটন থেকে প্রথম রেন্ডার চালাও।",
                        color = MutedMint,
                        fontSize = 12.sp
                    )
                } else {
                    renderedVideos.forEach { video ->
                        Row(
                            Modifier.fillMaxWidth().background(ForestBg, RoundedCornerShape(12.dp)).padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(video.name, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Text(String.format(Locale.US, "%.2f MB", video.sizeMb), color = MutedMint, fontSize = 11.sp)
                            }
                            Button(
                                onClick = {
                                    val started = CloudRenderer.downloadMp4ToDevice(context, video.downloadUrl, video.name)
                                    Toast.makeText(
                                        context,
                                        if (started) "ডাউনলোড শুরু হয়েছে (Downloads ফোল্ডারে সেভ হবে)" else "ডাউনলোড শুরু করা যায়নি",
                                        Toast.LENGTH_LONG
                                    ).show()
                                },
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)
                            ) {
                                Icon(Icons.Rounded.Download, null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("ডাউনলোড", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun highlight(raw: String, accent: Color) = buildAnnotatedString {
    val regex = Regex("""\*([^*]+)\*""")
    var cursor = 0
    regex.findAll(raw).forEach { match ->
        append(raw.substring(cursor, match.range.first))
        withStyle(SpanStyle(color = accent, fontWeight = FontWeight.Black)) { append(match.groupValues[1]) }
        cursor = match.range.last + 1
    }
    append(raw.substring(cursor))
}

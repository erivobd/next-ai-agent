package com.erivobd.motionstudio

import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.erivobd.motionstudio.data.*
import java.io.File
import com.erivobd.motionstudio.ui.*
import com.erivobd.motionstudio.ui.theme.*
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MotionStudioTheme { MotionStudioApp() } }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MotionStudioApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var tab by remember { mutableIntStateOf(0) }
    var galleryRefreshKey by remember { mutableIntStateOf(0) }
    var styleId by remember { mutableStateOf(StudioCatalog.styles.first().id) }
    var ratio by remember { mutableStateOf("9:16") }
    var loom by remember { mutableStateOf(StudioCatalog.demoLoom) }
    var script by remember { mutableStateOf("") }
    var altMap by remember { mutableStateOf(emptyMap<String, Boolean>()) }
    var audioUri by remember { mutableStateOf<Uri?>(null) }
    var audioName by remember { mutableStateOf("") }
    var duration by remember { mutableDoubleStateOf(15.0) }
    var mediaFiles by remember { mutableStateOf<Map<String, File>>(emptyMap()) }
    var sourceZipFile by remember { mutableStateOf<File?>(null) }
    var bgmFile by remember { mutableStateOf<File?>(null) }
    var update by remember { mutableStateOf<ReleaseUpdate?>(null) }
    var downloadProgress by remember { mutableStateOf<Float?>(null) }

    LaunchedEffect(Unit) {
        update = AppUpdater.checkForUpdate()
        runCatching { CloudRenderer.resumeActiveRender(context) }.onSuccess { video ->
            if (video != null) {
                galleryRefreshKey++
                Toast.makeText(context, "ক্লাউড রেন্ডার সম্পন্ন! MP4 গ্যালারিতে পাওয়া যাবে।", Toast.LENGTH_LONG).show()
            }
        }
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            audioUri = uri
            sourceZipFile = null
            context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val column = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (column >= 0 && cursor.moveToFirst()) audioName = cursor.getString(column) ?: "audio.mp3"
            }
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(context, uri)
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.let { if (it > 0) duration = it / 1000.0 }
            } catch (_: Exception) {
                Toast.makeText(context, "অডিওর দৈর্ঘ্য পড়া যায়নি", Toast.LENGTH_SHORT).show()
            } finally { runCatching { retriever.release() } }
        }
    }
    val zipPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            ZipProjectImporter.importZip(context, uri).onSuccess { imported ->
                loom = imported.loomText
                imported.styleId?.let { styleId = it }
                imported.aspectRatio?.let { ratio = it }
                imported.audioFile?.let { file -> audioUri = Uri.fromFile(file); audioName = file.name }
                imported.audioDurationSec?.let { duration = it }
                mediaFiles = imported.mediaFiles
                sourceZipFile = imported.sourceZipFile
                bgmFile = imported.bgmFile
                altMap = emptyMap()
                tab = 3
                Toast.makeText(context, "ZIP লোড হয়েছে! (${imported.mediaFiles.size}টি মিডিয়া ফাইল)", Toast.LENGTH_LONG).show()
            }.onFailure { error ->
                Toast.makeText(context, "ZIP ইমপোর্ট ব্যর্থ: ${error.message ?: "অজানা সমস্যা"}", Toast.LENGTH_LONG).show()
            }
        }
    }
    val selectedStyle = remember(styleId) { StudioCatalog.styleById(styleId) }
    val parsed = remember(loom) { LoomParser.parse(loom) }
    val project = remember(parsed, altMap) { parsed.copy(scenes = parsed.scenes.map { it.copy(useAlt = altMap[it.id] == true) }) }

    Scaffold(
        containerColor = ForestBg,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(NeonLime), contentAlignment = Alignment.Center) { Icon(Icons.Rounded.Movie, null, tint = ForestBg) }
                            Column(Modifier.padding(start = 9.dp)) {
                                Text("MotionStudio", fontWeight = FontWeight.Black, fontSize = 17.sp)
                                Text("v" + BuildConfig.VERSION_NAME + " • " + selectedStyle.bnName, color = MutedMint, fontSize = 10.sp)
                            }
                        }
                    },
                    actions = {
                        Row(Modifier.padding(end = 10.dp).background(ForestSurface, CircleShape).padding(3.dp)) {
                            listOf("9:16", "16:9").forEach { value ->
                                Text(value, Modifier.clip(CircleShape).background(if (ratio == value) NeonLime else Color.Transparent).clickable { ratio = value; sourceZipFile = null }.padding(horizontal = 9.dp, vertical = 5.dp), color = if (ratio == value) ForestBg else MutedMint, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = ForestBg, titleContentColor = Color.White)
                )
                update?.let { release ->
                    Column(Modifier.fillMaxWidth().background(Color(0xFF113429)).padding(horizontal = 14.dp, vertical = 8.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("নতুন আপডেট v" + release.version, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            Button(onClick = {
                                scope.launch {
                                    downloadProgress = 0f
                                    val result = AppUpdater.downloadAndInstall(context, release.apkUrl) { downloadProgress = it }
                                    downloadProgress = null
                                    if (result.isFailure) Toast.makeText(context, "আপডেট ডাউনলোড ব্যর্থ হয়েছে", Toast.LENGTH_SHORT).show()
                                }
                            }, enabled = downloadProgress == null, contentPadding = PaddingValues(horizontal = 12.dp, vertical = 3.dp), colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)) {
                                Text(if (downloadProgress == null) "আপডেট করো" else "ডাউনলোড হচ্ছে", fontSize = 11.sp)
                            }
                        }
                        downloadProgress?.let { LinearProgressIndicator(progress = { it }, modifier = Modifier.fillMaxWidth(), color = NeonLime) }
                    }
                }
            }
        },
        bottomBar = {
            NavigationBar(containerColor = ForestSurface, tonalElevation = 0.dp) {
                val tabs = listOf(Triple("হোম", Icons.Rounded.Home, 0), Triple("স্টাইল", Icons.Rounded.Palette, 1), Triple("ক্রিয়েট", Icons.Rounded.AutoAwesome, 2), Triple("এডিটর", Icons.Rounded.PlayCircle, 3))
                tabs.forEach { (label, icon, index) ->
                    NavigationBarItem(selected = tab == index, onClick = { tab = index }, icon = { Icon(icon, label) }, label = { Text(label, fontSize = 11.sp) },
                        colors = NavigationBarItemDefaults.colors(selectedIconColor = NeonLime, selectedTextColor = NeonLime, indicatorColor = NeonLime.copy(alpha = .15f), unselectedIconColor = MutedMint, unselectedTextColor = MutedMint))
                }
            }
        }
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            AnimatedContent(tab, label = "tab-transition") { selected ->
                when (selected) {
                    0 -> HomeScreen(audioName, duration, ratio, selectedStyle, script, { script = it }, { picker.launch("audio/*") }, { zipPicker.launch(arrayOf("application/zip", "application/octet-stream", "*/*")) }, { ratio = if (ratio == "9:16") "16:9" else "9:16"; sourceZipFile = null }, { tab = 1 }, { tab = 2 }, { tab = 3 })
                    1 -> StylesScreen(styleId) { styleId = it; sourceZipFile = null }
                    2 -> CreateScreen(duration, selectedStyle, ratio, script, loom, parsed, { loom = it; sourceZipFile = null }) { tab = 3 }
                    else -> EditorScreen(project, selectedStyle, ratio, loom, audioUri, mediaFiles, sourceZipFile, bgmFile, galleryRefreshKey, { styleId = it }) { id -> altMap = altMap.toMutableMap().apply { put(id, !(this[id] ?: false)) } }
                }
            }
        }
    }
}

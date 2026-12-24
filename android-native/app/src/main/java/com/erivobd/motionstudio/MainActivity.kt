package com.erivobd.motionstudio

import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.content.ActivityNotFoundException
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.ui.text.style.TextAlign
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
    var settingsOpen by remember { mutableStateOf(false) }
    var settingsOpen by remember { mutableStateOf(false) }
    var galleryRefreshKey by remember { mutableIntStateOf(0) }
    var styleId by remember { mutableStateOf(StudioCatalog.styles.first().id) }
    val settingsPrefs = remember { context.getSharedPreferences("motionstudio_settings", android.content.Context.MODE_PRIVATE) }
    var showCaptions by remember { mutableStateOf(settingsPrefs.getBoolean("show_captions", true)) }
    var ratio by remember { mutableStateOf(settingsPrefs.getString("aspect_ratio", "16:9") ?: "16:9") }
    LaunchedEffect(ratio, showCaptions) { settingsPrefs.edit().putString("aspect_ratio", ratio).putBoolean("show_captions", showCaptions).apply() }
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
    var dismissedUpdateVersion by remember { mutableStateOf<String?>(null) }
    var pendingInstallUpdate by remember { mutableStateOf<ReleaseUpdate?>(null) }
    var isCheckingUpdates by remember { mutableStateOf(false) }
    var lastUpdateCheckAt by remember { mutableLongStateOf(0L) }

    fun downloadRelease(release: ReleaseUpdate) {
        scope.launch {
            downloadProgress = 0f
            val result = AppUpdater.downloadAndInstall(context, release.apkUrl) { downloadProgress = it }
            downloadProgress = null
            if (result.isFailure) {
                Toast.makeText(context, "আপডেট ডাউনলোড ব্যর্থ: ${result.exceptionOrNull()?.message ?: "অজানা সমস্যা"}", Toast.LENGTH_LONG).show()
            }
        }
    }

    val installPermissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        val release = pendingInstallUpdate
        pendingInstallUpdate = null
        if (release != null) {
            if (AppUpdater.canInstallPackages(context)) downloadRelease(release)
            else Toast.makeText(context, "APK ইনস্টল করার অনুমতি দেওয়া হয়নি", Toast.LENGTH_LONG).show()
        }
    }

    fun requestUpdateInstall(release: ReleaseUpdate) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !AppUpdater.canInstallPackages(context)) {
            pendingInstallUpdate = release
            installPermissionLauncher.launch(AppUpdater.installPermissionIntent(context))
        } else {
            downloadRelease(release)
        }
    }

    fun checkForUpdates(force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (isCheckingUpdates || (!force && now - lastUpdateCheckAt < 60_000L)) return
        lastUpdateCheckAt = now
        isCheckingUpdates = true
        scope.launch {
            val found = AppUpdater.checkForUpdate()
            update = found
            isCheckingUpdates = false
        }
    }

    LaunchedEffect(Unit) {
        checkForUpdates(force = true)
        runCatching { CloudRenderer.resumeActiveRender(context) }.onSuccess { video ->
            if (video != null) {
                galleryRefreshKey++
                Toast.makeText(context, "ক্লাউড রেন্ডার সম্পন্ন! MP4 গ্যালারিতে পাওয়া যাবে।", Toast.LENGTH_LONG).show()
            }
        }
    }

    DisposableEffect(context) {
        val activity = context as? ComponentActivity
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) checkForUpdates(force = false)
        }
        activity?.lifecycle?.addObserver(observer)
        onDispose { activity?.lifecycle?.removeObserver(observer) }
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
                tab = 0
                Toast.makeText(context, "ZIP লোড হয়েছে! (${imported.mediaFiles.size}টি মিডিয়া ফাইল)", Toast.LENGTH_LONG).show()
            }.onFailure { error ->
                Toast.makeText(context, "ZIP ইমপোর্ট ব্যর্থ: ${error.message ?: "অজানা সমস্যা"}", Toast.LENGTH_LONG).show()
            }
        }
    }
    val selectedStyle = remember(styleId) { StudioCatalog.styleById(styleId) }
    val parsed = remember(loom) { LoomParser.parse(loom) }
    val project = remember(parsed, altMap) { parsed.copy(scenes = parsed.scenes.map { it.copy(useAlt = altMap[it.id] == true) }) }

    if (update != null && dismissedUpdateVersion != update?.version) {
        val release = update!!
        val updateNeonLime = Color(0xFFD9F91A)
        AlertDialog(
            onDismissRequest = { if (downloadProgress == null) dismissedUpdateVersion = release.version },
            containerColor = Color(0xFF0A241C),
            titleContentColor = Color.White,
            textContentColor = Color(0xFFD5E7DE),
            title = {
                Text("নতুন আপডেট পাওয়া গেছে!", color = updateNeonLime, fontWeight = FontWeight.Black, fontSize = 21.sp)
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("বর্তমান: v${BuildConfig.VERSION_NAME} → নতুন: v${release.version}", color = Color.White, fontWeight = FontWeight.Bold)
                    Text(release.notes.take(420), color = Color(0xFFD5E7DE), fontSize = 13.sp, maxLines = 7)
                    downloadProgress?.let { progress ->
                        LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth(), color = updateNeonLime, trackColor = Color(0xFF315348))
                        Text("${(progress * 100).toInt()}% ডাউনলোড হয়েছে", color = NeonLime, fontWeight = FontWeight.Bold, textAlign = TextAlign.End, modifier = Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = { requestUpdateInstall(release) },
                    enabled = downloadProgress == null,
                    colors = ButtonDefaults.buttonColors(containerColor = updateNeonLime, contentColor = Color(0xFF0A241C))
                ) { Text(if (downloadProgress == null) "এখনই আপডেট করো" else "ডাউনলোড হচ্ছে...", fontWeight = FontWeight.Black) }
            },
            dismissButton = {
                TextButton(
                    onClick = { dismissedUpdateVersion = release.version },
                    enabled = downloadProgress == null
                ) { Text("পরে করব", color = Color(0xFFD5E7DE)) }
            }
        )
    }

    if (settingsOpen) {
        ModalBottomSheet(onDismissRequest = { settingsOpen = false }, containerColor = ForestSurface) {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("সেটিংস", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Black)
                Text("অ্যাপ ভার্সন: v2.0.0", color = MutedMint)
                Text("ডিফল্ট ভিডিও অনুপাত", color = MutedMint)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("16:9", "9:16").forEach { value -> FilterChip(selected = ratio == value, onClick = { ratio = value }, label = { Text(value) }) }
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("ক্যাপশন দেখাও", color = Color.White, modifier = Modifier.weight(1f))
                    Switch(checked = showCaptions, onCheckedChange = { showCaptions = it })
                }
                OutlinedButton(onClick = { checkForUpdates(force = true); Toast.makeText(context, "আপডেট চেক করা হচ্ছে", Toast.LENGTH_SHORT).show() }, modifier = Modifier.fillMaxWidth()) { Text("আপডেট চেক করো") }
                OutlinedButton(onClick = {
                    val before = context.cacheDir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                    context.cacheDir.listFiles()?.filter { it.name.startsWith("motionstudio-project-") }?.forEach { it.deleteRecursively() }
                    val after = context.cacheDir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                    Toast.makeText(context, "ক্যাশ পরিষ্কার: " + ((before-after).coerceAtLeast(0L) / 1048576L) + " MB", Toast.LENGTH_LONG).show()
                }, modifier = Modifier.fillMaxWidth()) { Text("ক্যাশ ক্লিয়ার করো") }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

    if (settingsOpen) {
        ModalBottomSheet(onDismissRequest = { settingsOpen = false }, containerColor = ForestSurface) {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("সেটিংস", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Black)
                Text("অ্যাপ ভার্সন: v2.0.0", color = MutedMint)
                Text("ডিফল্ট ভিডিও অনুপাত", color = MutedMint)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("16:9", "9:16").forEach { value -> FilterChip(selected = ratio == value, onClick = { ratio = value }, label = { Text(value) }) }
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("ক্যাপশন দেখাও", color = Color.White, modifier = Modifier.weight(1f))
                    Switch(checked = showCaptions, onCheckedChange = { showCaptions = it })
                }
                OutlinedButton(onClick = { checkForUpdates(force = true); Toast.makeText(context, "আপডেট চেক করা হচ্ছে", Toast.LENGTH_SHORT).show() }, modifier = Modifier.fillMaxWidth()) { Text("আপডেট চেক করো") }
                OutlinedButton(onClick = {
                    val before = context.cacheDir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                    context.cacheDir.listFiles()?.filter { it.name.startsWith("motionstudio-project-") }?.forEach { it.deleteRecursively() }
                    val after = context.cacheDir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                    Toast.makeText(context, "ক্যাশ পরিষ্কার: " + ((before-after).coerceAtLeast(0L) / 1048576L) + " MB", Toast.LENGTH_LONG).show()
                }, modifier = Modifier.fillMaxWidth()) { Text("ক্যাশ ক্লিয়ার করো") }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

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
                        IconButton(onClick = { settingsOpen = true }) {
                            Icon(Icons.Rounded.Settings, contentDescription = "সেটিংস", tint = NeonLime)
                        }
                        Row(Modifier.padding(end = 10.dp).background(ForestSurface, CircleShape).padding(3.dp)) {
                            listOf("9:16", "16:9").forEach { value ->
                                Text(value, Modifier.clip(CircleShape).background(if (ratio == value) NeonLime else Color.Transparent).clickable { ratio = value; sourceZipFile = null }.padding(horizontal = 9.dp, vertical = 5.dp), color = if (ratio == value) ForestBg else MutedMint, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = ForestBg, titleContentColor = Color.White)
                )

            }
        },
        bottomBar = {
            NavigationBar(containerColor = ForestSurface, tonalElevation = 0.dp) {
                val tabs = listOf(Triple("হোম", Icons.Rounded.Home, 0), Triple("প্রম্পট", Icons.Rounded.AutoAwesome, 1), Triple("লাইব্রেরি", Icons.Rounded.VideoLibrary, 2))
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
                    0 -> HomeScreen(audioName, duration, ratio, selectedStyle, script, { script = it }, { picker.launch("audio/*") }, { zipPicker.launch(arrayOf("application/zip", "application/octet-stream", "*/*")) }, { ratio = if (ratio == "9:16") "16:9" else "9:16"; sourceZipFile = null }, { tab = 0 }, { tab = 1 }, { tab = 2 }, { styleId = it; sourceZipFile = null })
                    1 -> CreateScreen(duration, selectedStyle, ratio, script, loom, parsed, { loom = it; sourceZipFile = null }) { tab = 2 }
                    else -> EditorScreen(project, selectedStyle, ratio, loom, audioUri, mediaFiles, sourceZipFile, bgmFile, galleryRefreshKey, { styleId = it }) { id -> altMap = altMap.toMutableMap().apply { put(id, !(this[id] ?: false)) } }
                }
            }
        }
    }
}

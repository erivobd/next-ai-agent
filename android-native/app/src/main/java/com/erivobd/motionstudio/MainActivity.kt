package com.erivobd.motionstudio

import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.content.ActivityNotFoundException
import android.content.Intent
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.Image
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import kotlinx.coroutines.CoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.erivobd.motionstudio.data.*
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import com.erivobd.motionstudio.ui.*
import com.erivobd.motionstudio.ui.theme.*
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    var darkTheme by mutableStateOf(false)
    var useSystemTheme by mutableStateOf(true)
    var englishUi by mutableStateOf(false)
    override fun onCreate(savedInstanceState: Bundle?) {
        installCrashScreenHandler()
        try {
            super.onCreate(savedInstanceState)
            val prefs = getSharedPreferences("motionstudio_settings", MODE_PRIVATE)
            useSystemTheme = !prefs.contains("dark_theme")
            darkTheme = runCatching { prefs.getBoolean("dark_theme", false) }.getOrDefault(false)
            englishUi = runCatching { prefs.getBoolean("english_ui", false) }.getOrDefault(false)
            setContent { MotionStudioTheme(darkTheme = if (useSystemTheme) androidx.compose.foundation.isSystemInDarkTheme() else darkTheme) { MotionStudioApp(this@MainActivity) } }
        } catch (throwable: Throwable) {
            openCrashScreen(throwable)
            android.os.Process.killProcess(android.os.Process.myPid())
            kotlin.system.exitProcess(10)
        }
    }

    private fun openCrashScreen(throwable: Throwable): Boolean = runCatching {
        val intent = Intent(applicationContext, CrashActivity::class.java).apply {
            putExtra(CrashActivity.EXTRA_STACK_TRACE, throwable.stackTraceToString())
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
        }
        applicationContext.startActivity(intent)
    }.isSuccess

    private fun installCrashScreenHandler() {
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            val shown = openCrashScreen(throwable)
            if (!shown) previous?.uncaughtException(thread, throwable)
            android.os.Process.killProcess(android.os.Process.myPid())
            kotlin.system.exitProcess(10)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MotionStudioApp(activity: MainActivity) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val renderScope = scope
    val tabStateHolder = rememberSaveableStateHolder()
    var tab by remember { mutableIntStateOf(0) }
    var showWorkspaceMenu by remember { mutableStateOf(false) }
    var studioStep by rememberSaveable { mutableIntStateOf(1) }
    var galleryRefreshKey by remember { mutableIntStateOf(0) }
    var libraryVideoCount by remember { mutableIntStateOf(0) }
    var workerProgress by remember { mutableStateOf<List<WorkerRenderProgress>>(emptyList()) }
    var autoStartRequested by remember { mutableStateOf(false) }
    var theaterPreview by remember { mutableStateOf<RenderedVideo?>(null) }
    val settingsPrefs = remember { runCatching { context.getSharedPreferences("motionstudio_settings", android.content.Context.MODE_PRIVATE) }.getOrNull() }
    var styleId by remember(settingsPrefs) { mutableStateOf(runCatching { settingsPrefs?.getString("selected_style_id", "bizgist-editorial") ?: "bizgist-editorial" }.getOrDefault("bizgist-editorial")) }
    var showCaptions by remember(settingsPrefs) {
        mutableStateOf(runCatching { settingsPrefs?.getBoolean("show_captions", true) ?: true }.getOrDefault(true))
    }
    var ratio by remember(settingsPrefs) {
        mutableStateOf(runCatching { settingsPrefs?.getString("aspect_ratio", "16:9") ?: "16:9" }
            .getOrDefault("16:9").let { if (it == "9:16") "9:16" else "16:9" })
    }
    LaunchedEffect(styleId, settingsPrefs) { runCatching { settingsPrefs?.edit()?.putString("selected_style_id", styleId)?.apply() } }
    LaunchedEffect(ratio, showCaptions, settingsPrefs) {
        runCatching { settingsPrefs?.edit()?.putString("aspect_ratio", ratio)?.putBoolean("show_captions", showCaptions)?.apply() }
    }
    var loom by remember { mutableStateOf(StudioCatalog.demoLoom) }
    var script by remember { mutableStateOf("") }
    var altMap by remember { mutableStateOf(emptyMap<String, Boolean>()) }
    var audioUri by remember { mutableStateOf<Uri?>(null) }
    var audioName by remember { mutableStateOf("") }
    var selectedAudioUri by remember { mutableStateOf<Uri?>(null) }
    var selectedSrtUri by remember { mutableStateOf<Uri?>(null) }
    var selectedSrtName by remember { mutableStateOf("") }
    var subtitleDraft by rememberSaveable { mutableStateOf("") }
    var selectedImageUris by remember { mutableStateOf<List<Uri>>(emptyList()) }
    var duration by remember { mutableDoubleStateOf(15.0) }
    var mediaFiles by remember { mutableStateOf<Map<String, File>>(emptyMap()) }
    var sourceZipFile by remember { mutableStateOf<File?>(null) }
    var originalZipName by remember { mutableStateOf("MotionStudio.zip") }
    var projectBaseName by rememberSaveable { mutableStateOf("MotionStudio") }
    var selectedZipUri by rememberSaveable { mutableStateOf<String?>(null) }
    var isRendering by rememberSaveable { mutableStateOf(false) }
    var renderProgress by rememberSaveable { mutableIntStateOf(0) }
    var uploadPercent by rememberSaveable { mutableIntStateOf(0) }
    var renderStageLabel by rememberSaveable { mutableStateOf("প্রজেক্ট প্রস্তুত") }
    var activeJobId by rememberSaveable { mutableStateOf<String?>(null) }
    var completedVideo by remember { mutableStateOf<RenderedVideo?>(null) }
    var renderError by rememberSaveable { mutableStateOf<String?>(null) }
    var bgmFile by remember { mutableStateOf<File?>(null) }
    var update by remember { mutableStateOf<ReleaseUpdate?>(null) }
    var downloadProgress by remember { mutableStateOf<Float?>(null) }
    var dismissedUpdateVersion by remember { mutableStateOf<String?>(null) }
    var pendingInstallUpdate by remember { mutableStateOf<ReleaseUpdate?>(null) }
    var isCheckingUpdates by remember { mutableStateOf(false) }
    var updateStatus by remember { mutableStateOf("আপডেটের অবস্থা এখনো চেক করা হয়নি") }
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

    fun checkForUpdates(force: Boolean = false, showToast: Boolean = false) {
        val now = System.currentTimeMillis()
        if (isCheckingUpdates) {
            if (showToast) Toast.makeText(context, "আপডেট চেক চলছে...", Toast.LENGTH_SHORT).show()
            return
        }
        if (!force && now - lastUpdateCheckAt < 60_000L) return
        lastUpdateCheckAt = now
        isCheckingUpdates = true
        scope.launch {
            val result = runCatching { AppUpdater.checkForUpdate() }.getOrElse {
                UpdateCheckResult(null, "আপডেট চেক করা যায়নি: ${it.localizedMessage ?: "নেটওয়ার্ক সমস্যা"}")
            }
            update = result.update
            updateStatus = result.message
            isCheckingUpdates = false
            if (showToast) Toast.makeText(context, result.message, Toast.LENGTH_LONG).show()
        }
    }

    LaunchedEffect(Unit) {
        checkForUpdates(force = true)
        galleryRefreshKey++
        runCatching { CloudRenderer.resumeActiveRender(context) }.onSuccess { video ->
            if (video != null) {
                galleryRefreshKey++
                Toast.makeText(context, "ক্লাউড রেন্ডার সম্পন্ন! MP4 গ্যালারিতে পাওয়া যাবে।", Toast.LENGTH_LONG).show()
            }
        }
    }

    LaunchedEffect(tab) {
        if (tab == 2) galleryRefreshKey++
    }

    DisposableEffect(activity) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) checkForUpdates(force = false)
        }
        activity.lifecycle.addObserver(observer)
        onDispose { activity.lifecycle.removeObserver(observer) }
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            audioUri = uri
            selectedAudioUri = uri
            sourceZipFile = null
            originalZipName = "MotionStudio.zip"
            runCatching {
                context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                    val column = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (column >= 0 && cursor.moveToFirst()) audioName = cursor.getString(column) ?: "audio.mp3"
                }
            }
            runCatching {
                val retriever = MediaMetadataRetriever()
                try {
                    retriever.setDataSource(context, uri)
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
                        ?.let { if (it > 0) duration = it / 1000.0 }
                } finally {
                    retriever.release()
                }
            }.onFailure {
                Toast.makeText(context, "অডিওর দৈর্ঘ্য পড়া যায়নি", Toast.LENGTH_SHORT).show()
            }
        }
    }
    val zipPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            ZipProjectImporter.importZip(context, uri).onSuccess { imported ->
                selectedZipUri = uri.toString()
                autoStartRequested = true
                completedVideo = null
                renderError = null
                loom = imported.loomText.ifBlank { StudioCatalog.demoLoom }
                imported.styleId?.let { styleId = it }
                imported.aspectRatio?.let { ratio = it }
                imported.audioFile?.let { file -> audioUri = Uri.fromFile(file); audioName = file.name }
                imported.audioDurationSec?.let { duration = it }
                mediaFiles = imported.mediaFiles
                sourceZipFile = imported.sourceZipFile
                originalZipName = imported.originalZipName
                projectBaseName = imported.originalZipName.substringAfterLast("/").substringBeforeLast(".", imported.originalZipName)
                bgmFile = imported.bgmFile
                altMap = emptyMap()
                tab = 0
                Toast.makeText(context, "ZIP লোড হয়েছে! (${imported.mediaFiles.size}টি মিডিয়া ফাইল)", Toast.LENGTH_LONG).show()
            }.onFailure { error ->
                Toast.makeText(context, "ZIP ইমপোর্ট ব্যর্থ: ${error.message ?: "অজানা সমস্যা"}", Toast.LENGTH_LONG).show()
            }
        }
    }
    val autoDirectorSrtPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            val displayName = runCatching {
                context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                    val column = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (column >= 0 && cursor.moveToFirst()) cursor.getString(column) else null
                }
            }.getOrNull().orEmpty()
            if (displayName.endsWith(".srt", ignoreCase = true)) {
                selectedSrtUri = uri
                selectedSrtName = displayName
            } else Toast.makeText(context, "শুধু .srt সাবটাইটেল ফাইল সিলেক্ট করো", Toast.LENGTH_LONG).show()
        }
    }
    val autoDirectorImagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { imageUris ->
        selectedImageUris = imageUris
    }

    fun startAutoDirectorRender(renderMode: String) {
        val selectedAudio = selectedAudioUri
        if (selectedAudio == null) {
            Toast.makeText(context, "প্রথমে অডিও সিলেক্ট করো", Toast.LENGTH_LONG).show()
            return
        }
        if (isRendering) return
        val subtitlesForRender = selectedSrtUri
        val subtitleTextForRender = subtitleDraft.trim()
        val imagesForRender = selectedImageUris.toList()
        val selectedAudioFilename = audioName.ifBlank { "audio.mp3" }
        val selectedDuration = duration
        val selectedAspectRatio = ratio
        val safeRenderMode = when (renderMode) { "crimson_investigative" -> "crimson_investigative"; "motion-explainer", "motion_explainer" -> "motion_explainer"; else -> "documentary" }
        isRendering = true
        renderProgress = 0
        uploadPercent = 0
        renderError = null
        completedVideo = null
        activeJobId = null
        originalZipName = selectedAudioFilename
        projectBaseName = selectedAudioFilename.substringBeforeLast('.', selectedAudioFilename)
        runCatching {
            val libraryVideoName = projectBaseName.replace(Regex("[^\\p{L}\\p{N}._-]+"), "-").trim('-', '.', '_').take(72).ifBlank { "MotionStudio" } + ".mp4"
            activity.getSharedPreferences("motionstudio_library_meta", android.content.Context.MODE_PRIVATE).edit()
                .putString("mode:" + libraryVideoName, safeRenderMode)
                .putString("ratio:" + libraryVideoName, ratio)
                .putLong("duration:" + libraryVideoName, duration.toLong())
                .apply()
        }
        renderStageLabel = "Auto-Director ZIP প্রস্তুত"
        tab = 1
        scope.launch {
            try {
                val zipFile = File(context.cacheDir, "motionstudio-auto-director-" + System.currentTimeMillis() + ".zip")
                ZipOutputStream(FileOutputStream(zipFile).buffered()).use { zip ->
                    fun addUri(uri: Uri, entryName: String) {
                        zip.putNextEntry(ZipEntry(entryName))
                        context.contentResolver.openInputStream(uri)?.use { input -> input.copyTo(zip, 64 * 1024) }
                            ?: throw IllegalStateException("নির্বাচিত মিডিয়া ফাইল পড়া যায়নি")
                        zip.closeEntry()
                    }
                    val audioExt = when (context.contentResolver.getType(selectedAudio)?.lowercase()) {
                        "audio/wav", "audio/x-wav" -> "wav"
                        "audio/mp4", "audio/x-m4a" -> "m4a"
                        "audio/ogg" -> "ogg"
                        else -> selectedAudioFilename.substringAfterLast('.', "mp3").lowercase()
                            .takeIf { it.matches(Regex("[a-z0-9]{2,5}")) } ?: "mp3"
                    }
                    addUri(selectedAudio, "audio." + audioExt)
                    zip.putNextEntry(ZipEntry("meta.json"))
                    val metaJson = """{"autoDirector":true,"renderMode":"$safeRenderMode","aspectRatio":"$selectedAspectRatio","showCaptions":false,"language":"bn"}"""
                    zip.write(metaJson.toByteArray(Charsets.UTF_8))
                    zip.closeEntry()
                    if (subtitleTextForRender.isNotBlank()) {
                        zip.putNextEntry(ZipEntry("script.txt"))
                        zip.write(subtitleTextForRender.toByteArray(Charsets.UTF_8))
                        zip.closeEntry()
                    } else {
                        subtitlesForRender?.let { addUri(it, "subtitles.srt") }
                    }
                    imagesForRender.forEachIndexed { index, uri ->
                        val ext = when (context.contentResolver.getType(uri)?.lowercase()) {
                            "image/png" -> "png"
                            "image/webp" -> "webp"
                            else -> "jpg"
                        }
                        addUri(uri, "image-" + (index + 1).toString().padStart(2, '0') + "." + ext)
                    }
                    bgmFile?.takeIf { it.exists() }?.let { bgm ->
                        zip.putNextEntry(ZipEntry("bgm." + bgm.extension.lowercase()))
                        bgm.inputStream().use { it.copyTo(zip, 64 * 1024) }
                        zip.closeEntry()
                    }
                }
                val queued = CloudRenderer.uploadAndTriggerRender(
                    context = context,
                    loomText = "",
                    styleId = "bizgist-editorial",
                    aspectRatio = selectedAspectRatio,
                    showCaptions = showCaptions,
                    audioUri = selectedAudio,
                    sourceZipFile = zipFile,
                    bgmFile = bgmFile,
                    mediaFiles = emptyMap(),
                    originalZipName = selectedAudioFilename,
                    onStatus = { value -> scope.launch { renderStageLabel = value } },
                    onUploadProgress = { sent, total ->
                        scope.launch { uploadPercent = ((sent * 100L) / total.coerceAtLeast(1L)).toInt().coerceIn(0, 100) }
                    },
                    autoDirect = true,
                    renderMode = safeRenderMode
                )
                activeJobId = queued.jobId
                renderStageLabel = "Auto-Director চলছে"
                selectedAudioUri = null
                selectedSrtUri = null
                selectedSrtName = ""
                subtitleDraft = ""
                selectedImageUris = emptyList()
                audioUri = null
                audioName = ""
                val video = CloudRenderer.pollRenderJob(
                    context = context,
                    jobId = queued.jobId,
                    startedAt = queued.dispatchStartedMs,
                    onStatus = { value -> scope.launch { renderStageLabel = value } },
                    onProgress = { percent, label -> scope.launch { renderProgress = percent; renderStageLabel = label } },
                    expectedOutputName = queued.outputName,
                    audioDurationSec = selectedDuration,
                    onWorkers = { workers -> scope.launch { workerProgress = workers } }
                )
                if (video == null) throw IllegalStateException("Auto-Director render শেষ হয়নি")
                completedVideo = video
                renderProgress = 100
                renderStageLabel = "রেন্ডার সম্পন্ন"
                activeJobId = null
                galleryRefreshKey++
            } catch (error: Exception) {
                renderError = error.localizedMessage ?: "Auto-Director ব্যর্থ হয়েছে"
                renderStageLabel = "রেন্ডার ব্যর্থ"
                activeJobId = null
            } finally {
                isRendering = false
                uploadPercent = 0
            }
        }
    }

    val selectedStyle = remember(styleId) { StudioCatalog.styleById(styleId) }
    val parsed = remember(loom) { LoomParser.parse(loom) }
    val project = remember(parsed, altMap) { parsed.copy(scenes = parsed.scenes.map { it.copy(useAlt = altMap[it.id] == true) }) }

    if (update != null && dismissedUpdateVersion != update?.version) {
        val release = update!!
        val updateNeonLime = NeonLime
        AlertDialog(
            onDismissRequest = { if (downloadProgress == null) dismissedUpdateVersion = release.version },
            containerColor = ForestBg,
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
                        LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth(), color = updateNeonLime, trackColor = ForestBorder)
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


    Box(Modifier.fillMaxSize()) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.surface,
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(Color(0xFF0E0F0E)), contentAlignment = Alignment.Center) {
                            Image(
                                painter = painterResource(id = R.drawable.ic_launcher_foreground),
                                contentDescription = "MotionStudio mS logo",
                                modifier = Modifier.fillMaxSize().padding(2.dp)
                            )
                        }
                        Column(Modifier.padding(start = 10.dp)) {
                            Text("MotionStudio", fontWeight = FontWeight.Bold, fontSize = 19.sp)
                            Text("v${BuildConfig.VERSION_NAME}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    }
                },
                actions = {
                    if (tab == 0) {
                        Surface(color = MaterialTheme.colorScheme.secondaryContainer, shape = CircleShape) {
                            Text("ধাপ " + studioStep + "/২", Modifier.padding(horizontal = 10.dp, vertical = 6.dp), style = MaterialTheme.typography.labelSmall)
                        }
                        IconButton(onClick = { selectedAudioUri = null; audioUri = null; audioName = ""; duration = 15.0; selectedSrtUri = null; selectedSrtName = ""; subtitleDraft = ""; selectedImageUris = emptyList(); studioStep = 1 }) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Reset")
                        }
                    }
                    IconButton(onClick = { showWorkspaceMenu = true }) {
                        Icon(Icons.Rounded.MoreVert, contentDescription = "More")
                    }
                    DropdownMenu(expanded = showWorkspaceMenu, onDismissRequest = { showWorkspaceMenu = false }) {
                        DropdownMenuItem(
                            text = { Text("নির্দেশিকা") },
                            leadingIcon = { Icon(Icons.Rounded.MenuBook, contentDescription = null) },
                            onClick = { showWorkspaceMenu = false; tab = 3 }
                        )
                        DropdownMenuItem(
                            text = { Text("সেটিংস") },
                            leadingIcon = { Icon(Icons.Rounded.Settings, contentDescription = null) },
                            onClick = { showWorkspaceMenu = false; tab = 4 }
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface, titleContentColor = MaterialTheme.colorScheme.onSurface)
            )
        },
        bottomBar = {
            NavigationBar(containerColor = MaterialTheme.colorScheme.surfaceContainer) {
                val navItems = listOf(Triple("স্টুডিও", Icons.Rounded.AutoAwesome, 0), Triple("চলমান", Icons.Rounded.GraphicEq, 1), Triple("লাইব্রেরি", Icons.Rounded.VideoLibrary, 2))
                navItems.forEach { (label, icon, index) ->
                    NavigationBarItem(selected = tab == index, onClick = { tab = index; if (index == 2) galleryRefreshKey++ },
                        icon = { BadgedBox(badge = { if (index == 1 && isRendering) Badge { Text("●") }; if (index == 2 && libraryVideoCount > 0) Badge { Text(libraryVideoCount.coerceAtMost(99).toString()) } }) { Icon(icon, contentDescription = label) } },
                        label = { Text(label) }, alwaysShowLabel = true)
                }
            }
        }
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            AnimatedContent(tab, label = "tab-transition") { selected ->
                tabStateHolder.SaveableStateProvider(selected.toString()) {
                when (selected) {
                    0 -> HomeScreen(
                        renderScope = renderScope,
                        audioDurationSec = duration,
                        isRendering = isRendering, onIsRenderingChange = { isRendering = it },
                        renderProgress = renderProgress, onRenderProgressChange = { renderProgress = it },
                        uploadPercent = uploadPercent, onUploadPercentChange = { uploadPercent = it },
                        renderStageLabel = renderStageLabel, onRenderStageChange = { renderStageLabel = it },
                        activeJobId = activeJobId, onActiveJobIdChange = { activeJobId = it },
                        completedVideo = completedVideo, onCompletedVideoChange = { completedVideo = it },
                        renderError = renderError, onRenderErrorChange = { renderError = it },
                        selectedZipUri = selectedZipUri,
                        originalZipName = originalZipName,
                        hasProject = sourceZipFile?.exists() == true,
                        loomText = loom,
                        styleId = selectedStyle.id,
                        onStyleChange = { styleId = it },
                        aspectRatio = ratio,
                        onAspectRatioChange = { ratio = it },
                        audioUri = audioUri,
                        sourceZipFile = sourceZipFile,
                        bgmFile = bgmFile,
                        mediaFiles = mediaFiles,
                        onPickZip = { zipPicker.launch(arrayOf("application/zip", "application/octet-stream", "*/*")) },
                        selectedAudioName = if (selectedAudioUri != null) audioName else "",
                        selectedSrtName = if (selectedSrtUri != null) selectedSrtName else "",
                        subtitleDraft = subtitleDraft,
                        onSubtitleDraftChange = { subtitleDraft = it },
                        selectedImageCount = selectedImageUris.size,
                        onPickAudio = { if (!isRendering) picker.launch("audio/*") },
                        onClearAudio = { selectedAudioUri = null; audioUri = null; audioName = ""; duration = 15.0 },
                        onPickSrt = { if (!isRendering) autoDirectorSrtPicker.launch(arrayOf("text/*", "application/octet-stream", "application/x-subrip", "application/srt")) },
                        onClearSrt = { selectedSrtUri = null; selectedSrtName = "" },
                        onPickImages = { if (!isRendering) autoDirectorImagePicker.launch("image/*") },
                        onClearImages = { selectedImageUris = emptyList() },
                        onStartAutoDirector = { mode -> startAutoDirectorRender(mode) },
                        onGoPrompt = { tab = 3 },
                        onRenderStarted = { tab = 1 },
                        onGoLibrary = { tab = 2; galleryRefreshKey++ },
                        onRenderFinished = { galleryRefreshKey++ },
                        onPreview = { video -> theaterPreview = video },
                        recentRefreshKey = galleryRefreshKey,
                        autoStartRequested = autoStartRequested,
                        onAutoStartConsumed = { autoStartRequested = false },
                        onWorkers = { workerProgress = it },
                        studioStep = studioStep,
                        onStudioStepChange = { studioStep = it }
                    )
                    1 -> LiveRenderScreen(
                        isRendering, renderProgress, renderStageLabel,
                        completedVideo?.name ?: originalZipName.substringBeforeLast(".") + ".mp4",
                        renderError, completedVideo, workerProgress,
                        { tab = 0 }, { tab = 0; zipPicker.launch(arrayOf("application/zip", "application/octet-stream", "*/*")) },
                        { completedVideo = null; renderError = null; selectedZipUri = null; sourceZipFile = null; originalZipName = "MotionStudio.zip"; selectedAudioUri = null; selectedSrtUri = null; selectedSrtName = ""; subtitleDraft = ""; selectedImageUris = emptyList(); audioUri = null; audioName = ""; duration = 15.0; tab = 0 },
                        { video -> theaterPreview = video },
                        { video -> CloudRenderer.downloadMp4ToDevice(context, video.downloadUrl, video.name) },
                        {
                            selectedAudioUri = null
                            selectedSrtUri = null
                            selectedSrtName = ""
                            subtitleDraft = ""
                            selectedImageUris = emptyList()
                            audioUri = null
                            audioName = ""
                            duration = 15.0
                            scope.launch {
                                runCatching { CloudRenderer.cancelActiveRender(context) }.onSuccess { cancelled ->
                                    isRendering = false
                                    activeJobId = null
                                    renderError = if (cancelled) "Render job cancelled" else "সক্রিয় GitHub render run পাওয়া যায়নি"
                                    renderStageLabel = "রেন্ডার বাতিল হয়েছে"
                                }.onFailure { error -> Toast.makeText(context, error.message ?: "Cancel failed", Toast.LENGTH_LONG).show() }
                            }
                        }
                    )
                    2 -> LibraryScreen(galleryRefreshKey, onVideoCountChange = { libraryVideoCount = it }, isRendering = isRendering, activeName = originalZipName.substringBeforeLast(".") + ".mp4", onPreviewVideo = { theaterPreview = it })
                    3 -> GuideScreen(
                        selectedStyleId = selectedStyle.id,
                        onSelectStyle = { styleId = it },
                        onCopyFormat = {
                            val format = """
                            MOTIONSTUDIO PRO CINEMA + BIZGIST • v2.6 PROJECT FORMAT
                            
                            ZIP STRUCTURE
                            project.zip
                            ├── meta.json
                            ├── loom.txt
                            ├── audio.mp3
                            ├── bgm.mp3              (optional)
                            └── media/
                                ├── scene-001.jpg
                                ├── scene-002.jpg
                                └── ...              (unique HD images)
                            
                            meta.json
                            {
                              "styleId": "bizgist-editorial",
                              "fps": 24,
                              "aspectRatio": "16:9",
                              "enableSfx": true,
                              "language": "bn"
                            }
                            
                            Use fps 24 for cinematic documentary or 30 for standard motion.
                            Use aspectRatio "16:9" for YouTube landscape or "9:16" for Shorts.
                            Keep styleId exactly "bizgist-editorial". enableSfx may be false to disable generated SFX.
                            audio.mp3 must contain clear Bengali narration. Optional bgm.mp3 is automatically looped if needed,
                            sidechain-ducked under narration, and included in final -14 LUFS broadcast mastering.
                            
                            media/
                            Put unique, relevant, high-quality 16:9 HD images in media/.
                            Use clean documentary photographs or artwork only: absolutely no watermarks, logos, captions,
                            embedded text, channel badges, debug labels, or repeated images.
                            Reference each image by its media/ filename in the matching scene data.
                            
                            loom.txt
                            Write timed scenes in chronological order with ZERO GAPS: each scene's end must equal
                            the next scene's start. Keep narration timing aligned to the supplied audio.
                            Begin with @SRT followed by valid subtitle timing/content, then @LOOM and the scene list.
                            Use the scene syntax supported by MotionStudio Loom; add the directives below to each scene.
                            
                            PER-SCENE DIRECTIVES
                            @TEMPLATE editorial
                            @TONE white
                            @KICKER সংক্ষিপ্ত বিভাগ পরিচিতি
                            @ARCHIVE_LABEL নথি / সাল / স্থান (যেখানে প্রযোজ্য)
                            @CREDIT সূত্র বা ছবির কৃতিত্ব (যেখানে প্রযোজ্য)
                            @DATA {"headline":"৩–৬ শব্দের বাংলা শিরোনাম","excerpt":"সংক্ষিপ্ত তথ্য","image":"media/scene-001.jpg"}
                            
                            AVAILABLE @TEMPLATE VALUES
                            editorial
                            parallax-depth
                            globe-map
                            newspaper-highlight
                            detective-board
                            timeline-counter
                            before-after
                            dot-matrix
                            comparison-bars
                            route-map
                            stamp-debunk
                            
                            AVAILABLE @TONE VALUES
                            white
                            gold
                            crimson
                            
                            @DATA JSON EXAMPLES (choose fields matching the selected template)
                            editorial:
                            {"headline":"হারিয়ে যাওয়া ইতিহাস","excerpt":"সংক্ষিপ্ত ব্যাখ্যা","image":"media/scene-001.jpg"}
                            parallax-depth:
                            {"background":"media/scene-001.jpg","foreground":"media/scene-002.png"}
                            globe-map:
                            {"from":"ঢাকা","to":"লন্ডন","label":"ঐতিহাসিক যাত্রাপথ"}
                            newspaper-highlight:
                            {"headline":"নথিতে উঠে এলো সত্য","excerpt":"মূল তথ্যের বিবরণ","highlightText":"গুরুত্বপূর্ণ তথ্য","image":"media/scene-001.jpg"}
                            detective-board:
                            {"nodes":[{"label":"প্রথম সূত্র","image":"media/scene-001.jpg"},{"label":"দ্বিতীয় সূত্র","image":"media/scene-002.jpg"}]}
                            timeline-counter:
                            {"events":[{"year":"১৯৭১","label":"ঘটনার শুরু"},{"year":"১৯৭২","label":"পরবর্তী অধ্যায়"}],"value":1971,"suffix":"","label":"ঐতিহাসিক সাল"}
                            before-after:
                            {"beforeImage":"media/scene-001.jpg","afterImage":"media/scene-002.jpg","beforeLabel":"আগে","afterLabel":"পরে"}
                            dot-matrix:
                            {"headline":"পরিসংখ্যানের চিত্র","value":"৭৫%"}
                            comparison-bars:
                            {"headline":"দুই দিকের তুলনা","items":[{"label":"প্রথম","value":65},{"label":"দ্বিতীয়","value":35}]}
                            route-map:
                            {"from":"ঢাকা","to":"চট্টগ্রাম","label":"যাত্রাপথ"}
                            stamp-debunk:
                            {"headline":"দাবিটির সত্যতা","label":"যাচাই করা তথ্য","excerpt":"প্রমাণভিত্তিক ব্যাখ্যা"}
                            
                            EDITORIAL RULES
                            • Rotate templates across scenes. Never use the same template in two consecutive scenes.
                            • Keep every headline punchy and natural: 3–6 Bengali words.
                            • Match @DATA keys to the chosen template; every JSON payload must be valid JSON.
                            • Use @TONE white, gold, or crimson to suit the scene.
                            • Keep @KICKER, @ARCHIVE_LABEL and @CREDIT short; omit when not needed.
                            • Preserve all scene timestamps with zero gaps and no unintended overlaps.
                            • NEVER render D01, debug overlays, channel-name badges, watermarks, logos, or decorative channel labels.
                            • Keep visuals cinematic, factual, legible, and documentary-first.
                            """.trimIndent()
                            val clipboard = context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("MotionStudio project.zip format", format))
                            Toast.makeText(context, "ZIP ফরম্যাট গাইড কপি হয়েছে", Toast.LENGTH_SHORT).show()
                        },
                        onPickZip = { autoStartRequested = true; zipPicker.launch(arrayOf("application/zip", "application/octet-stream", "*/*")) }
                    )
                    4 -> SettingsScreen(
                        version = BuildConfig.VERSION_NAME,
                        aspectRatio = ratio,
                        showCaptions = showCaptions,
                        onAspectRatioChange = { ratio = it },
                        onCaptionsChange = { showCaptions = it },
                        darkTheme = activity.darkTheme, englishUi = activity.englishUi,
                        onDarkThemeChange = { activity.darkTheme = it; activity.useSystemTheme = false; runCatching { settingsPrefs?.edit()?.putBoolean("dark_theme", it)?.apply() } },
                        onEnglishUiChange = { activity.englishUi = it; runCatching { settingsPrefs?.edit()?.putBoolean("english_ui", it)?.apply() } },
                        onCheckUpdates = { checkForUpdates(force = true, showToast = true) },
                        updateStatus = updateStatus,
                        isCheckingUpdates = isCheckingUpdates,
                        onClearCache = {
                            val clearedMb = runCatching {
                                val before = context.cacheDir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                                context.cacheDir.listFiles()?.filter { it.name.startsWith("motionstudio-project-") || it.name.startsWith("motionstudio-imported") }?.forEach { it.deleteRecursively() }
                                val after = context.cacheDir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                                (before - after).coerceAtLeast(0L) / 1048576L
                            }.getOrDefault(0L)
                            Toast.makeText(context, "ক্যাশ পরিষ্কার: " + clearedMb + " MB", Toast.LENGTH_LONG).show()
                        }
                    )
                }
                }
            }
        }
    }
    if (theaterPreview != null) {
        OnlineVideoPreviewOverlay(video = theaterPreview!!, onDismiss = { theaterPreview = null })
    }
    }
}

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
import androidx.compose.foundation.Canvas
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
import androidx.compose.runtime.saveable.rememberSaveable
import kotlinx.coroutines.CoroutineScope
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    renderScope: CoroutineScope,
    audioDurationSec: Double,
    isRendering: Boolean,
    onIsRenderingChange: (Boolean) -> Unit,
    renderProgress: Int,
    onRenderProgressChange: (Int) -> Unit,
    uploadPercent: Int,
    onUploadPercentChange: (Int) -> Unit,
    renderStageLabel: String,
    onRenderStageChange: (String) -> Unit,
    activeJobId: String?,
    onActiveJobIdChange: (String?) -> Unit,
    completedVideo: RenderedVideo?,
    onCompletedVideoChange: (RenderedVideo?) -> Unit,
    renderError: String?,
    onRenderErrorChange: (String?) -> Unit,
    selectedZipUri: String?,
    originalZipName: String,
    hasProject: Boolean,
    loomText: String,
    styleId: String,
    onStyleChange: (String) -> Unit,
    aspectRatio: String,
    onAspectRatioChange: (String) -> Unit,
    audioUri: Uri?,
    sourceZipFile: File?,
    bgmFile: File?,
    mediaFiles: Map<String, File>,
    onPickZip: () -> Unit,
    selectedAudioName: String,
    selectedSrtName: String,
    subtitleDraft: String,
    onSubtitleDraftChange: (String) -> Unit,
    selectedImageCount: Int,
    onPickAudio: () -> Unit,
    onClearAudio: () -> Unit,
    onPickSrt: () -> Unit,
    onClearSrt: () -> Unit,
    onPickImages: () -> Unit,
    onClearImages: () -> Unit,
    onStartAutoDirector: (String) -> Unit,
    onGoPrompt: () -> Unit,
    onRenderStarted: () -> Unit,
    onGoLibrary: () -> Unit,
    onRenderFinished: () -> Unit,
    onPreview: (RenderedVideo) -> Unit,
    recentRefreshKey: Int,
    autoStartRequested: Boolean,
    onAutoStartConsumed: () -> Unit,
    onWorkers: (List<WorkerRenderProgress>) -> Unit,
    studioStep: Int,
    onStudioStepChange: (Int) -> Unit
) {
 val context=LocalContext.current
 var inputMode by rememberSaveable { mutableStateOf(if(selectedSrtName.isNotBlank()) "srt" else "text") }
 var mode by rememberSaveable { mutableStateOf("crimson_investigative") }
 var stepNow by rememberSaveable { mutableIntStateOf(studioStep) }
 LaunchedEffect(studioStep){stepNow=studioStep}
 fun setStep(v:Int){stepNow=v;onStudioStepChange(v)}
 val modes=listOf(Triple("documentary","ডকুমেন্টারি","স্টক ফুটেজ + Cloudflare AI ছবি ও হেডলাইন"),Triple("crimson_investigative","ক্রিমসন ডার্ক","ফুটেজ + ডার্ক গ্লাস UI কার্ড, গ্লিচ ও SFX"),Triple("motion_explainer","মোশন এক্সপ্লেইনার","পিওর ২ডি ভেক্টর গ্রাফিক্স ও চার্ট অ্যানিমেশন"))
 Column(Modifier.fillMaxSize().padding(horizontal=14.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
  if(stepNow==1){
   Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Text("ফাইল ও স্ক্রিপ্ট যুক্ত করুন",Modifier.weight(1f),style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold);Surface(color=MaterialTheme.colorScheme.secondaryContainer,shape=CircleShape){Text("ধাপ ১/২",Modifier.padding(horizontal=12.dp,vertical=6.dp),style=MaterialTheme.typography.labelMedium)}}
   Card(Modifier.fillMaxWidth(),shape=RoundedCornerShape(28.dp),colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surfaceContainer)){
    Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(7.dp)){
     Row(verticalAlignment=Alignment.CenterVertically){Text("স্ক্রিপ্ট বা সাবটাইটেল",Modifier.weight(1f),fontWeight=FontWeight.SemiBold);SingleChoiceSegmentedButtonRow{
      SegmentedButton(selected=inputMode=="srt",onClick={inputMode="srt";onSubtitleDraftChange("")},shape=SegmentedButtonDefaults.itemShape(0,2)){Text(".SRT ফাইল",fontSize=11.sp)}
      SegmentedButton(selected=inputMode=="text",onClick={inputMode="text";onClearSrt()},shape=SegmentedButtonDefaults.itemShape(1,2)){Text("টেক্সট",fontSize=11.sp)}
     }}
     if(inputMode=="srt") Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh).clickable(enabled=!isRendering){onPickSrt()}.padding(10.dp),verticalAlignment=Alignment.CenterVertically){
      Icon(Icons.Rounded.Subtitles,null,tint=MaterialTheme.colorScheme.primary);Spacer(Modifier.width(8.dp));Text(selectedSrtName.ifBlank{"SRT ফাইল নির্বাচন করো"},Modifier.weight(1f),maxLines=1,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.bodySmall);AssistChip(onClick={if(selectedSrtName.isBlank())onPickSrt() else onClearSrt()},label={Text(if(selectedSrtName.isBlank())"ঐচ্ছিক" else "যুক্ত")})
     } else OutlinedTextField(value=subtitleDraft,onValueChange=onSubtitleDraftChange,modifier=Modifier.fillMaxWidth(),enabled=!isRendering,minLines=3,maxLines=4,placeholder={Text("বাংলা স্ক্রিপ্ট পেস্ট বা লিখো…",fontSize=12.sp)},textStyle=MaterialTheme.typography.bodySmall,shape=RoundedCornerShape(16.dp))
    }
   }
   Card(Modifier.fillMaxWidth(),shape=RoundedCornerShape(26.dp),colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surfaceContainer)){
    Row(Modifier.fillMaxWidth().clickable(enabled=!isRendering){onPickAudio()}.padding(13.dp),verticalAlignment=Alignment.CenterVertically){
     Icon(Icons.Rounded.AudioFile,null,tint=MaterialTheme.colorScheme.primary,modifier=Modifier.size(25.dp));Spacer(Modifier.width(10.dp));Column(Modifier.weight(1f)){Text("ভয়েসওভার অডিও",fontWeight=FontWeight.SemiBold);Text(selectedAudioName.ifBlank{"MP3 / WAV / M4A নির্বাচন করো"},style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant,maxLines=1,overflow=TextOverflow.Ellipsis);if(selectedAudioName.isNotBlank())Text(String.format(Locale.US,"%.1f সেকেন্ড",audioDurationSec),style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.primary)}
     AssistChip(onClick={if(selectedAudioName.isBlank())onPickAudio() else onClearAudio()},label={Text(if(selectedAudioName.isBlank())"আবশ্যিক" else "যুক্ত")})
    }
   }
   Card(Modifier.fillMaxWidth(),shape=RoundedCornerShape(26.dp),colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surfaceContainer)){
    Row(Modifier.fillMaxWidth().clickable(enabled=!isRendering){onPickImages()}.padding(13.dp),verticalAlignment=Alignment.CenterVertically){
     Icon(Icons.Rounded.AddPhotoAlternate,null,tint=MaterialTheme.colorScheme.primary,modifier=Modifier.size(24.dp));Spacer(Modifier.width(10.dp));Column(Modifier.weight(1f)){Text("নিজস্ব ছবি (ঐচ্ছিক)",fontWeight=FontWeight.SemiBold);Text("খালি রাখলে স্টক + Cloudflare AI নেবে",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)}
     AssistChip(onClick={if(selectedImageCount==0)onPickImages() else onClearImages()},label={Text("\${selectedImageCount}টি")})
    }
   }
   Spacer(Modifier.weight(1f))
   Button(onClick={setStep(2)},enabled=selectedAudioName.isNotBlank()&&!isRendering,modifier=Modifier.fillMaxWidth().height(52.dp),shape=CircleShape){Text("পরবর্তী →",fontWeight=FontWeight.Bold)}
  }else{
   Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){FilledTonalButton(onClick={setStep(1)},contentPadding=PaddingValues(horizontal=12.dp,vertical=7.dp)){Icon(Icons.Rounded.ArrowBack,null,modifier=Modifier.size(16.dp));Spacer(Modifier.width(4.dp));Text("ফাইল পরিবর্তন")};Spacer(Modifier.weight(1f));Surface(color=MaterialTheme.colorScheme.surfaceContainerHigh,shape=CircleShape){Text(if(inputMode=="srt"&&selectedSrtName.isNotBlank())"অডিও • SRT" else "অডিও • টেক্সট",Modifier.padding(horizontal=12.dp,vertical=8.dp),style=MaterialTheme.typography.labelSmall)}}
   Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){listOf("16:9" to "১৬:৯ ইউটিউব","9:16" to "৯:১৬ শর্টস").forEach{(v,l)->FilterChip(selected=aspectRatio==v,onClick={onAspectRatioChange(v)},label={Text(l)},modifier=Modifier.weight(1f))}}
   Text("সাইজ ও ভিডিওর ধরন বেছে নিন",style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold)
   modes.forEach{(id,label,desc)->val chosen=mode==id;Card(Modifier.fillMaxWidth().height(82.dp).clickable(enabled=!isRendering){mode=id},shape=RoundedCornerShape(22.dp),colors=CardDefaults.cardColors(containerColor=if(chosen)MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer)){Row(Modifier.fillMaxSize().padding(horizontal=13.dp),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(3.dp)){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(7.dp)){Text(label,fontWeight=FontWeight.Bold,color=if(chosen)MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface);if(id=="crimson_investigative")AssistChip(onClick={},label={Text("নতুন")},enabled=false)};Text(desc,style=MaterialTheme.typography.bodySmall,color=if(chosen)MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha=.82f) else MaterialTheme.colorScheme.onSurfaceVariant,maxLines=2)};RadioButton(selected=chosen,onClick={mode=id},enabled=!isRendering)}}}
   Spacer(Modifier.weight(1f))
   Button(onClick={if(!isRendering){onStartAutoDirector(mode);setStep(1)}},enabled=selectedAudioName.isNotBlank()&&!isRendering,modifier=Modifier.fillMaxWidth().height(52.dp),shape=CircleShape){if(isRendering)CircularProgressIndicator(Modifier.size(18.dp),strokeWidth=2.dp) else Text("\${modes.first{it.first==mode}.second} ভিডিও তৈরি করুন",fontWeight=FontWeight.Bold)}
  }
 }
}

@Composable
fun LiveRenderScreen(isRendering:Boolean,progress:Int,stage:String,filename:String,error:String?,video:RenderedVideo?,workers:List<WorkerRenderProgress>,onRetry:()->Unit,onPickAnother:()->Unit,onNewProject:()->Unit,onPreview:(RenderedVideo)->Unit,onDownload:(RenderedVideo)->Unit,onCancel:()->Unit){
 val p=progress.coerceIn(0,100)
 val steps=listOf("১. কিউ ও ফাইল ভেরিফিকেশন","২. Gemini স্ক্রিপ্ট + Cloudflare AI মিডিয়া","৩. ১০ ওয়ার্কার প্যারালাল Remotion রেন্ডার","৪. SFX ও অডিও মাস্টারিং")
 val active=when{p<15->0;p<25->1;p<86->2;else->3}
 val failedStep=if(error==null)-1 else when {
  error.contains("merge-and-publish",true) || error.contains("Publish MP4",true) || error.contains("release upload",true) || p>=86 -> 3
  error.contains("render-chunk",true) -> 2
  error.contains("(prepare)",true) || error.contains("prepare",true) || p in 15..24 -> 1
  p<15 -> 0
  else -> 1
 }
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(18.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
  Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(4.dp)){Text("LIVE RENDER",color=NeonLime,fontSize=11.sp,fontWeight=FontWeight.Black,letterSpacing=1.4.sp);Text(filename,color=Color(0xFFF5F7F4),fontSize=16.sp,fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis);Text(if(workers.isEmpty()) "10x Cloud Node Cluster" else "${workers.size}x Cloud Node Cluster",color=MutedMint,fontSize=11.sp)}
  Card(colors=CardDefaults.cardColors(containerColor=ForestSurface),border=BorderStroke(1.dp,ForestBorder),shape=RoundedCornerShape(28.dp)){
   Column(Modifier.fillMaxWidth().padding(20.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(14.dp)){
    Box(Modifier.size(240.dp),contentAlignment=Alignment.Center){
     Canvas(Modifier.fillMaxSize()){
      val stroke=androidx.compose.ui.graphics.drawscope.Stroke(12.dp.toPx(),cap=androidx.compose.ui.graphics.StrokeCap.Round);val inset=14.dp.toPx();val arcSize=androidx.compose.ui.geometry.Size(size.width-inset*2,size.height-inset*2);val top=androidx.compose.ui.geometry.Offset(inset,inset)
      drawArc(ForestBorder,-90f,360f,false,topLeft=top,size=arcSize,style=stroke);drawArc(if(error!=null)Color(0xFFEF4444) else NeonLime,-90f,360f*p/100f,false,topLeft=top,size=arcSize,style=stroke)
      for(i in 0 until 60){val a=Math.toRadians(-90.0+i*6.0);val r1=size.width*.43f;val r2=size.width*.47f;drawLine(if(i<=p*.6f)NeonLime else ForestBorder,androidx.compose.ui.geometry.Offset(size.width/2+kotlin.math.cos(a).toFloat()*r1,size.height/2+kotlin.math.sin(a).toFloat()*r1),androidx.compose.ui.geometry.Offset(size.width/2+kotlin.math.cos(a).toFloat()*r2,size.height/2+kotlin.math.sin(a).toFloat()*r2),2.dp.toPx())}
     }
     Column(horizontalAlignment=Alignment.CenterHorizontally){Text("$p%",color=if(error!=null)Color(0xFFFF4D4D) else Color.White,fontSize=50.sp,fontWeight=FontWeight.Black);Text(if(error!=null)"FAILED" else if(video!=null)"COMPLETE" else if(isRendering)"RENDERING" else "READY",color=if(error!=null)Color(0xFFFF4D4D) else NeonLime,fontWeight=FontWeight.Black)}
    }
    
    Text(if(error!=null)"রেন্ডার সম্পন্ন হয়নি। আবার চেষ্টা করো।" else stage,color=if(error!=null)Color(0xFFFF4D4D) else Color.White,fontWeight=FontWeight.Bold,textAlign=TextAlign.Center)
    if(error!=null) Text(error,color=MutedMint,fontSize=10.sp,textAlign=TextAlign.Center,lineHeight=14.sp)
    if(workers.isNotEmpty()) {
     Text("10x CLOUD NODE CLUSTER",color=MutedMint,fontSize=10.sp,fontWeight=FontWeight.Black,letterSpacing=1.sp,modifier=Modifier.align(Alignment.Start))
     workers.chunked(2).forEach { pair ->
      Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
       pair.forEach { worker ->
        Column(Modifier.weight(1f).background(Color(0xFF263029),RoundedCornerShape(11.dp)).padding(9.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
         Row(verticalAlignment=Alignment.CenterVertically) {
          Text(worker.name.replace("render-chunk","Worker"),Modifier.weight(1f),color=Color(0xFFF5F7F4),fontSize=10.sp,fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis)
          Text(worker.status,color=if(worker.status=="Fail")CrimsonAccent else NeonLime,fontSize=9.sp,fontWeight=FontWeight.Black)
         }
         LinearProgressIndicator(progress={worker.percent/100f},modifier=Modifier.fillMaxWidth().height(4.dp),color=if(worker.status=="Fail")CrimsonAccent else NeonLime,trackColor=ForestBorder)
         worker.failedAt?.let { Text("Failed at: $it",color=CrimsonAccent,fontSize=9.sp,lineHeight=12.sp) }
        }
       }
       if(pair.size==1) Spacer(Modifier.weight(1f))
      }
     }
    }
    LinearProgressIndicator(progress={p/100f},modifier=Modifier.fillMaxWidth(),color=if(error!=null)Color(0xFFFF4D4D) else NeonLime,trackColor=ForestBorder)
    steps.forEachIndexed{index,label->
     val completed=video!=null || (error!=null && index<failedStep) || (error==null && index<active)
     val failed=error!=null && index==failedStep
     val running=error==null && video==null && index==active && isRendering
     Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
      Icon(if(completed)Icons.Rounded.CheckCircle else if(failed)Icons.Rounded.Cancel else if(running)Icons.Rounded.Sync else Icons.Rounded.RadioButtonUnchecked,null,tint=if(failed)Color(0xFFFF4D4D) else if(completed||running)NeonLime else MutedMint)
      Column(Modifier.weight(1f).padding(start=9.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
      Text(label,color=if(failed)Color(0xFFFF4D4D) else if(completed||running)Color.White else MutedMint,fontSize=12.sp,maxLines=2)
      LinearProgressIndicator(progress={when{completed->1f;running->p/100f;else->0f}},modifier=Modifier.fillMaxWidth().height(3.dp),color=if(failed)CrimsonAccent else MaterialTheme.colorScheme.primary,trackColor=MaterialTheme.colorScheme.surfaceContainerHigh)
     }
     }
    }
    if(isRendering){OutlinedButton(onClick=onCancel,modifier=Modifier.fillMaxWidth(),border=BorderStroke(1.dp,CrimsonAccent),colors=ButtonDefaults.outlinedButtonColors(contentColor=CrimsonAccent)){Text("× Cancel Render Job",fontWeight=FontWeight.Bold)}}
    if(video!=null&&p==100){Button(onClick={onPreview(video)},modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=NeonLime,contentColor=ForestBg)){Text("▶️ থিয়েটার প্রিভিউ")};OutlinedButton(onClick={onDownload(video)},modifier=Modifier.fillMaxWidth()){Text("⬇️ ডাউনলোড করো")};TextButton(onClick=onNewProject){Text("নতুন প্রজেক্ট",color=NeonLime)}}
    if(error!=null){Button(onClick=onRetry,modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=Color(0xFFFF4D4D),contentColor=Color.White)){Text("আবার চেষ্টা করো")};OutlinedButton(onClick=onPickAnother,modifier=Modifier.fillMaxWidth()){Text("অন্য ZIP বেছে নাও")}}
   }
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
fun LibraryScreen(refreshKey: Int, onVideoCountChange: (Int) -> Unit = {}, isRendering: Boolean = false, activeName: String = "", onPreviewVideo: (RenderedVideo) -> Unit = {}) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var videos by remember { mutableStateOf<List<RenderedVideo>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var pendingDelete by remember { mutableStateOf<RenderedVideo?>(null) }
    var confirmDeleteAll by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var searchQuery by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable { mutableStateOf("ALL") }
    fun localFile(video: RenderedVideo) = File(android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS), "MotionStudio/${video.name}")
    suspend fun refresh() { loading = true; videos = CloudRenderer.fetchRenderedVideos(); loadError = CloudRenderer.lastGalleryError; loading = false }
    LaunchedEffect(refreshKey) { refresh() }
    LaunchedEffect(videos.size) { onVideoCountChange(videos.size) }

    if (pendingDelete != null) AlertDialog(
        onDismissRequest = { if (!deleting) pendingDelete = null }, containerColor = ForestSurface,
        title = { Text("ভিডিও মুছে ফেলবে?", color = Color.White) },
        text = { Text("এই ভিডিওটি রিলিজ থেকে মুছবে?", color = MutedMint) },
        confirmButton = { TextButton(enabled = !deleting, onClick = {
            val item = pendingDelete ?: return@TextButton
            scope.launch {
                deleting = true
                runCatching { if (item.assetId > 0L) CloudRenderer.deleteRenderedVideo(item.assetId) else localFile(item).delete() }.onSuccess {
                    runCatching { localFile(item).delete() }; videos = videos.filterNot { it.assetId == item.assetId }
                    Toast.makeText(context, "ভিডিও মুছে ফেলা হয়েছে", Toast.LENGTH_SHORT).show()
                }.onFailure { Toast.makeText(context, it.message ?: "মুছতে ব্যর্থ", Toast.LENGTH_LONG).show() }
                deleting = false; pendingDelete = null
            }
        }) { Text(if (deleting) "মুছছে..." else "মুছে ফেলো", color = Color(0xFFFF7777)) } },
        dismissButton = { TextButton(enabled = !deleting, onClick = { pendingDelete = null }) { Text("বাতিল", color = MutedMint) } }
    )
    if (confirmDeleteAll) AlertDialog(
        onDismissRequest = { if (!deleting) confirmDeleteAll = false }, containerColor = ForestSurface,
        title = { Text("সব ভিডিও মুছে ফেলবে?", color = Color.White) },
        text = { Text("রিলিজ থেকে সব ভিডিও মুছে ফেলতে চাও?", color = MutedMint) },
        confirmButton = { TextButton(enabled = !deleting, onClick = {
            scope.launch {
                deleting = true
                val snapshot = videos
                runCatching { CloudRenderer.deleteAllRenderedVideos(snapshot.map { it.assetId }) }.onSuccess { count ->
                    snapshot.forEach { video -> runCatching { localFile(video).delete() } }; videos = emptyList()
                    Toast.makeText(context, "${count}টি ভিডিও মুছে ফেলা হয়েছে", Toast.LENGTH_LONG).show()
                }.onFailure { Toast.makeText(context, it.message ?: "সব ভিডিও মুছতে ব্যর্থ", Toast.LENGTH_LONG).show() }
                deleting = false; confirmDeleteAll = false; refresh()
            }
        }) { Text(if (deleting) "মুছছে..." else "সব মুছে ফেলো", color = Color(0xFFFF7777)) } },
        dismissButton = { TextButton(enabled = !deleting, onClick = { confirmDeleteAll = false }) { Text("বাতিল", color = MutedMint) } }
    )

    val visibleVideos = videos.filter { it.name.contains(searchQuery, true) && filter != "RENDERING" }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("লাইব্রেরি", Modifier.weight(1f), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Black)
            IconButton(onClick = { scope.launch { refresh() } }, enabled = !loading) {
                if (loading) CircularProgressIndicator(Modifier.size(18.dp), color = NeonLime, strokeWidth = 2.dp)
                else Icon(Icons.Rounded.Refresh, "রিফ্রেশ", tint = NeonLime)
            }
            OutlinedButton(onClick = { confirmDeleteAll = true }, enabled = videos.isNotEmpty() && !deleting,
                border = BorderStroke(1.dp, Color(0xFFFF7777)), contentPadding = PaddingValues(horizontal = 9.dp, vertical = 5.dp),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = Color(0xFFFF7777))) { Text("সব মুছুন", fontSize = 11.sp) }
        }
        OutlinedTextField(value=searchQuery,onValueChange={searchQuery=it},modifier=Modifier.fillMaxWidth().height(54.dp),singleLine=true,shape=CircleShape,placeholder={Text("Search projects, renders...",fontSize=12.sp)},leadingIcon={Icon(Icons.Rounded.Search,null,tint=MutedMint)},colors=OutlinedTextFieldDefaults.colors(focusedBorderColor=NeonLime,unfocusedBorderColor=Color(0xFF333934),focusedContainerColor=ForestSurface,unfocusedContainerColor=ForestSurface))
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(18.dp)) {
            listOf("ALL" to "ALL","COMPLETED" to "COMPLETED","RENDERING" to "RENDERING").forEach { (key,label) ->
                Column(Modifier.clickable { filter=key }.padding(vertical=7.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                    Text(label,color=if(filter==key)Color(0xFFF5F7F4) else MutedMint,fontSize=10.sp,fontWeight=FontWeight.Black)
                    Spacer(Modifier.height(7.dp))
                    Box(Modifier.width(54.dp).height(2.dp).clip(CircleShape).background(if(filter==key)NeonLime else Color.Transparent))
                }
            }
        }
        if (loadError != null) {
            Text("GitHub Library লোড করা যায়নি: $loadError", color = Color(0xFFFF7777), fontSize = 12.sp)
            OutlinedButton(onClick = { scope.launch { refresh() } }, enabled = !loading, modifier = Modifier.fillMaxWidth()) {
                Text("আবার চেষ্টা করো", color = Color(0xFFFF7777))
            }
        }
        if ((filter == "ALL" || filter == "RENDERING") && isRendering && activeName.contains(searchQuery, true)) Card(colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, NeonLime), shape = RoundedCornerShape(18.dp)) { Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) { CircularProgressIndicator(Modifier.size(22.dp), color = NeonLime, strokeWidth = 2.dp); Column(Modifier.weight(1f).padding(start = 12.dp)) { Text(activeName, color = Color.White, fontWeight = FontWeight.Bold); Text("চলমান রেন্ডার", color = NeonLime, fontSize = 11.sp) } } }
        if (filter == "RENDERING" && !isRendering) Text("এখন কোনো রেন্ডার চলছে না।", color = MutedMint)
        if (videos.isEmpty() && filter != "RENDERING") Text(if (loading) "GitHub Release থেকে ভিডিও আনা হচ্ছে..." else "এখনো কোনো MP4 নেই। Home থেকে ক্লাউড রেন্ডার শুরু করো।", color = MutedMint)
        visibleVideos.forEach { video ->
            val file = runCatching { localFile(video) }.getOrElse { File(context.cacheDir, "unavailable-${video.assetId}") }
            val localFileExists = runCatching { file.isFile }.getOrDefault(false)
            Card(colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder), shape = RoundedCornerShape(18.dp)) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("COMPLETED", color = NeonLime, fontWeight = FontWeight.Black, fontSize = 9.sp)
                            Text(video.name, color = Color.White, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis, fontSize = 13.sp)
                            Text(String.format(Locale.US, "%.2f MB • %s", video.sizeMb, video.updatedAt.replace("T", " ").substringBefore(".")), color = MutedMint, fontSize = 11.sp)
                            val libraryMeta = context.getSharedPreferences("motionstudio_library_meta", android.content.Context.MODE_PRIVATE)
                            val savedMode = libraryMeta.getString("mode:" + video.name, null)
                            val savedRatio = libraryMeta.getString("ratio:" + video.name, null)
                            val savedDuration = libraryMeta.getLong("duration:" + video.name, 0L)
                            val durationBadge = if (savedDuration > 0L) String.format(Locale.US, "%02d:%02d", savedDuration / 60, savedDuration % 60) else "MP4"
                            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                AssistChip(onClick = {}, enabled = false, label = { Text(durationBadge, fontSize = 10.sp) })
                                AssistChip(onClick = {}, enabled = false, label = { Text(when (savedMode) { "crimson_investigative" -> "ক্রিমসন ডার্ক"; "motion_explainer" -> "মোশন এক্সপ্লেইনার"; "documentary" -> "ডকুমেন্টারি"; else -> "ভিডিও" }, fontSize = 10.sp) })
                                savedRatio?.let { AssistChip(onClick = {}, enabled = false, label = { Text(it, fontSize = 10.sp) }) }
                            }
                        }
                        IconButton(onClick = { pendingDelete = video }, enabled = !deleting) { Icon(Icons.Rounded.Delete, "মুছুন", tint = Color(0xFFFF7777)) }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(7.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedButton(onClick={onPreviewVideo(video)},modifier=Modifier.weight(1f),contentPadding=PaddingValues(horizontal=8.dp,vertical=8.dp)){Icon(Icons.Rounded.PlayCircle,null,tint=NeonLime,modifier=Modifier.size(16.dp));Spacer(Modifier.width(4.dp));Text("প্লে",fontSize=11.sp)}
                        Button(onClick = {
                            val ok = CloudRenderer.downloadMp4ToDevice(context, video.downloadUrl, video.name)
                            Toast.makeText(context, if (ok) "ডাউনলোড শুরু হয়েছে" else "ডাউনলোড শুরু করা যায়নি", Toast.LENGTH_LONG).show()
                        }, modifier = Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)) {
                            Icon(Icons.Rounded.Download, null, modifier = Modifier.size(16.dp)); Spacer(Modifier.width(4.dp)); Text("গ্যালারিতে সেভ", fontSize = 10.sp)
                        }
                        if (localFileExists) {
                            OutlinedButton(onClick = {
                                runCatching {
                                    val uri = androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
                                    context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "video/mp4").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                                }.onFailure { Toast.makeText(context, "প্লেয়ার খোলা যায়নি", Toast.LENGTH_SHORT).show() }
                            }, contentPadding = PaddingValues(horizontal = 9.dp, vertical = 8.dp)) { Text("প্লে", fontSize = 11.sp) }
                            OutlinedButton(onClick = {
                                runCatching {
                                    val uri = androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
                                    val send = Intent(Intent.ACTION_SEND).setType("video/mp4").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                    context.startActivity(Intent.createChooser(send, "ভিডিও শেয়ার"))
                                }.onFailure { Toast.makeText(context, "শেয়ার করা যায়নি", Toast.LENGTH_SHORT).show() }
                            }, contentPadding = PaddingValues(horizontal = 9.dp, vertical = 8.dp)) { Text("শেয়ার", fontSize = 11.sp) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun OnlineVideoPreviewOverlay(video:RenderedVideo,onDismiss:()->Unit){
 val context=LocalContext.current
 var streamUrl by remember(video.downloadUrl){mutableStateOf(video.downloadUrl)}
 var loading by remember(video.downloadUrl){mutableStateOf(true)}
 var player by remember { mutableStateOf<android.widget.VideoView?>(null) }
 LaunchedEffect(video.downloadUrl){streamUrl=runCatching{CloudRenderer.resolveDirectStreamUrl(video)}.getOrDefault(video.downloadUrl);loading=false}
 DisposableEffect(video.downloadUrl){onDispose{runCatching{player?.stopPlayback()};player=null}}
 androidx.activity.compose.BackHandler(enabled=true){runCatching{player?.stopPlayback()};onDismiss()}
 Box(Modifier.fillMaxSize().background(Color.Black)){
  Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(bottom = 24.dp).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
   Row(verticalAlignment=Alignment.CenterVertically){Text(video.name,Modifier.weight(1f),color=Color.White,fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis);IconButton(onClick={runCatching{player?.stopPlayback()};onDismiss()}){Icon(Icons.Rounded.Close,null,tint=Color.White)}}
   Box(Modifier.weight(1f).fillMaxWidth(),contentAlignment=Alignment.Center){
    if(!loading) androidx.compose.ui.viewinterop.AndroidView(modifier=Modifier.fillMaxWidth().aspectRatio(16f/9f).clip(RoundedCornerShape(14.dp)),factory={ctx->android.widget.VideoView(ctx).also{view->player=view;val controller=android.widget.MediaController(ctx);controller.setAnchorView(view);view.setMediaController(controller);view.setVideoURI(Uri.parse(streamUrl));view.setOnPreparedListener{mp->mp.isLooping=false;view.start();loading=false};view.setOnErrorListener{_,_,_->loading=false;true}}},update={view->if(view.tag!=streamUrl){view.tag=streamUrl;view.setVideoURI(Uri.parse(streamUrl));view.start()}})
    if(loading)CircularProgressIndicator(color=NeonLime)
   }
   Text(String.format(Locale.US,"%.2f MB • online stream",video.sizeMb),color=MutedMint,fontSize=11.sp)
   Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
    Button(onClick={runCatching{CloudRenderer.downloadMp4ToDevice(context,video.downloadUrl,video.name)}.onSuccess{Toast.makeText(context,if(it)"ডাউনলোড শুরু হয়েছে" else "ডাউনলোড ব্যর্থ",Toast.LENGTH_SHORT).show()}},modifier=Modifier.weight(1f),colors=ButtonDefaults.buttonColors(containerColor=NeonLime,contentColor=ForestBg)){Icon(Icons.Rounded.Download,null);Text("Download")}
    OutlinedButton(onClick={runCatching{(context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("MotionStudio video",streamUrl));Toast.makeText(context,"লিংক কপি হয়েছে",Toast.LENGTH_SHORT).show()}},modifier=Modifier.weight(1f)){Icon(Icons.Rounded.ContentCopy,null);Text("Copy Link")}
   }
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
        if (open) {
            val targetUrl = AI_OPTIONS.firstOrNull { it.id == aiId }?.url ?: "https://gemini.google.com/"
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl))) }
        }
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
                val prompt = LoomParser.buildDocumentaryZipPrompt(selectedStyle.id, aspectRatio, scriptHint, runCatching { context.getSharedPreferences("motionstudio_settings", Context.MODE_PRIVATE).getBoolean("show_captions", true) }.getOrDefault(true))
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
fun EditorScreen(project: ParsedLoomProject, selectedStyle: EditingStyle, aspectRatio: String, loomText: String, audioUri: Uri?, mediaFiles: Map<String, File>, sourceZipFile: File?, bgmFile: File?, galleryRefreshKey: Int, onSelectStyle: (String) -> Unit, onToggleAlt: (String) -> Unit, embedded: Boolean = false) {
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
    val editorModifier = if (embedded) Modifier.fillMaxWidth().padding(16.dp) else Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)
    Column(editorModifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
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
                                    context, loomText, selectedStyle.id, aspectRatio,
                                    runCatching { context.getSharedPreferences("motionstudio_settings", Context.MODE_PRIVATE).getBoolean("show_captions", true) }.getOrDefault(true),
                                    audioUri, sourceZipFile, bgmFile, mediaFiles,
                                    originalZipName = sourceZipFile?.name ?: "MotionStudio.zip",
                                    onStatus = { status -> scope.launch { message = status } }
                                )
                                message = "কিউতে আছে..."
                                val rendered = CloudRenderer.pollRenderJob(
                                    context, job.jobId,
                                    onStatus = { status -> scope.launch { message = status } },
                                    expectedOutputName = job.outputName
                                )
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


@Composable
fun GuideScreen(selectedStyleId: String, onSelectStyle: (String) -> Unit, onCopyFormat: () -> Unit, onPickZip: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text("৩ ধাপে ভিডিও", color = Color(0xFFF5F7F4), fontSize = 25.sp, fontWeight = FontWeight.Black)
        Text("GUIDE & STYLE STUDIO", color = MutedMint, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
        Card(colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder), shape = RoundedCornerShape(16.dp)) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("STEP 01  •  টেমপ্লেট বেছে নাও", color = NeonLime, fontSize = 12.sp, fontWeight = FontWeight.Black)
                Text("তোমার ভিডিওর ভিজ্যুয়াল স্টাইল নির্বাচন করো। নির্বাচনটি সংরক্ষিত থাকবে।", color = MutedMint, fontSize = 12.sp)
                StudioCatalog.styles.chunked(2).forEach { pair ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        pair.forEach { style -> StylePreviewCard(style, style.id == selectedStyleId, { onSelectStyle(style.id) }, Modifier.weight(1f)) }
                        if (pair.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
        Card(colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder), shape = RoundedCornerShape(16.dp)) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("STEP 02  •  প্রজেক্ট তৈরি করো", color = NeonLime, fontSize = 12.sp, fontWeight = FontWeight.Black)
                Text("ZIP ফাইলে loom.txt, meta.json, audio.mp3 এবং media/ ফোল্ডার রাখো।", color = Color(0xFFF5F7F4), fontSize = 13.sp, lineHeight = 20.sp)
                Text("project.zip", color = MutedMint, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                Button(onClick = onCopyFormat, modifier = Modifier.fillMaxWidth(), shape = CircleShape, colors = ButtonDefaults.buttonColors(containerColor = SecondaryPill, contentColor = Color(0xFFF5F7F4))) {
                    Icon(Icons.Rounded.ContentCopy, null); Spacer(Modifier.width(8.dp)); Text("ফরম্যাট গাইড কপি করো", fontWeight = FontWeight.Bold)
                }
            }
        }
        Card(colors = CardDefaults.cardColors(containerColor = ForestSurface), border = BorderStroke(1.dp, ForestBorder), shape = RoundedCornerShape(16.dp)) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("STEP 03  •  ZIP আপলোড করো", color = NeonLime, fontSize = 12.sp, fontWeight = FontWeight.Black)
                Text("প্রজেক্ট ZIP বেছে নাও। MotionStudio ক্লাউড রেন্ডার শুরু করবে।", color = MutedMint, fontSize = 12.sp)
                Button(onClick = onPickZip, modifier = Modifier.fillMaxWidth().height(50.dp), shape = CircleShape, colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = Color(0xFF10150A))) {
                    Icon(Icons.Rounded.FolderZip, null); Spacer(Modifier.width(8.dp)); Text("ZIP বেছে রেন্ডার শুরু করো", fontWeight = FontWeight.Black)
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(version:String,aspectRatio:String,showCaptions:Boolean,onAspectRatioChange:(String)->Unit,onCaptionsChange:(Boolean)->Unit,onCheckUpdates:()->Unit,updateStatus:String,isCheckingUpdates:Boolean,onClearCache:()->Unit,darkTheme:Boolean,englishUi:Boolean,onDarkThemeChange:(Boolean)->Unit,onEnglishUiChange:(Boolean)->Unit){
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(14.dp)){
        Text(if(englishUi) "Settings" else "সেটিংস", color=Color(0xFFF5F7F4), fontSize=24.sp, fontWeight=FontWeight.Black)
        Card(colors=CardDefaults.cardColors(containerColor=ForestSurface),border=BorderStroke(1.dp,ForestBorder),shape=RoundedCornerShape(16.dp)){
            Column(Modifier.fillMaxWidth().padding(18.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text("MOTIONSTUDIO",color=Color(0xFFF5F7F4),fontSize=20.sp,fontWeight=FontWeight.Black)
                Row(verticalAlignment=Alignment.CenterVertically){Box(Modifier.size(7.dp).clip(CircleShape).background(NeonLime));Text("  GitHub Cloud Engine • ONLINE",color=NeonLime,fontSize=11.sp,fontWeight=FontWeight.Bold)}
            }
        }
        Card(colors=CardDefaults.cardColors(containerColor=ForestSurface),border=BorderStroke(1.dp,ForestBorder),shape=RoundedCornerShape(16.dp)){
            Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(14.dp)){
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("থিম (Theme)",color=Color(0xFFF5F7F4),fontWeight=FontWeight.Bold);Text(if(darkTheme)"Dark Obsidian" else "Light",color=MutedMint,fontSize=11.sp)};Switch(checked=darkTheme,onCheckedChange=onDarkThemeChange)}
                Divider(color=Color(0xFF272C28))
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("ভাষা (Language)",color=Color(0xFFF5F7F4),fontWeight=FontWeight.Bold);Text(if(englishUi)"English" else "বাংলা",color=MutedMint,fontSize=11.sp)};Switch(checked=englishUi,onCheckedChange=onEnglishUiChange)}
                Divider(color=Color(0xFF272C28))
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("অ্যাপ ভার্সন (App Version)",color=Color(0xFFF5F7F4),fontWeight=FontWeight.Bold);Text("v$version",color=MutedMint,fontSize=11.sp)};Button(onClick=onCheckUpdates,enabled=!isCheckingUpdates,shape=CircleShape,colors=ButtonDefaults.buttonColors(containerColor=NeonLime,contentColor=Color(0xFF10150A))){if(isCheckingUpdates) CircularProgressIndicator(Modifier.size(16.dp),strokeWidth=2.dp,color=Color(0xFF10150A)) else Text("চেক করো",fontWeight=FontWeight.Black)}}
                Text(updateStatus,color=if(updateStatus.contains("পাওয়া গেছে")) NeonLime else MutedMint,fontSize=11.sp,lineHeight=17.sp)
            }
        }
    }
}

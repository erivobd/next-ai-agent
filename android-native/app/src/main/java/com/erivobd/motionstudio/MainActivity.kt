package com.erivobd.motionstudio

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.erivobd.motionstudio.ui.theme.ForestBg
import com.erivobd.motionstudio.ui.theme.ForestBorder
import com.erivobd.motionstudio.ui.theme.ForestCard
import com.erivobd.motionstudio.ui.theme.ForestSurface
import com.erivobd.motionstudio.ui.theme.MotionStudioTheme
import com.erivobd.motionstudio.ui.theme.MutedMint
import com.erivobd.motionstudio.ui.theme.NeonLime

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        window.statusBarColor = android.graphics.Color.rgb(6, 26, 20)
        window.navigationBarColor = android.graphics.Color.rgb(6, 26, 20)
        setContent {
            MotionStudioTheme {
                MotionStudioApp()
            }
        }
    }
}

private data class StudioTab(val label: String, val icon: ImageVector)

private val studioTabs = listOf(
    StudioTab("হোম", Icons.Filled.Home),
    StudioTab("স্টাইল", Icons.Filled.Palette),
    StudioTab("ক্রিয়েট", Icons.Filled.AutoAwesome),
    StudioTab("এডিটর", Icons.Filled.PlayCircle)
)

private val styleNames = listOf(
    "Poster Collage", "Second Look Editorial", "Dark Tech", "Minimal Swiss",
    "Neon Cyber", "Newspaper Archive", "Kinetic Gold", "Chalkboard Explainer",
    "Whiteboard Studio", "Creator Kinetic Pop"
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MotionStudioApp() {
    var selectedTab by remember { mutableIntStateOf(0) }
    var selectedStyle by remember { mutableStateOf(styleNames.first()) }

    Scaffold(
        modifier = Modifier.fillMaxSize(),
        containerColor = ForestBg,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = {
            CenterAlignedTopAppBar(
                title = {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("MotionStudio", fontWeight = FontWeight.Black, fontSize = 18.sp)
                        Text("NATIVE ANDROID  •  v1.2.0", color = MutedMint, fontSize = 10.sp, letterSpacing = 1.sp)
                    }
                },
                navigationIcon = {
                    Surface(
                        modifier = Modifier.padding(start = 16.dp).size(34.dp),
                        shape = RoundedCornerShape(11.dp),
                        color = NeonLime
                    ) {
                        Icon(Icons.Filled.Movie, contentDescription = null, tint = ForestBg, modifier = Modifier.padding(8.dp))
                    }
                },
                colors = TopAppBarDefaults.centerAlignedTopAppBarColors(
                    containerColor = ForestBg,
                    titleContentColor = Color.White
                )
            )
        },
        bottomBar = {
            NavigationBar(
                containerColor = ForestSurface,
                contentColor = Color.White,
                windowInsets = WindowInsets(0, 0, 0, 0)
            ) {
                studioTabs.forEachIndexed { index, tab ->
                    val active = selectedTab == index
                    NavigationBarItem(
                        selected = active,
                        onClick = { selectedTab = index },
                        icon = {
                            Surface(
                                shape = CircleShape,
                                color = if (active) NeonLime.copy(alpha = 0.16f) else Color.Transparent
                            ) {
                                Icon(
                                    tab.icon,
                                    contentDescription = tab.label,
                                    tint = if (active) NeonLime else MutedMint,
                                    modifier = Modifier.padding(horizontal = 17.dp, vertical = 4.dp).size(21.dp)
                                )
                            }
                        },
                        label = {
                            Text(tab.label, fontSize = 11.sp, fontWeight = if (active) FontWeight.Bold else FontWeight.Medium)
                        },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = NeonLime,
                            selectedTextColor = NeonLime,
                            unselectedIconColor = MutedMint,
                            unselectedTextColor = MutedMint,
                            indicatorColor = Color.Transparent
                        )
                    )
                }
            }
        }
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding).background(ForestBg),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            when (selectedTab) {
                0 -> {
                    item {
                        HeroCard(
                            title = "নতুন ভিডিও বানাও",
                            description = "ভয়েস-ওভার, ভিজ্যুয়াল স্টাইল এবং AI scene plan দিয়ে Motion Studio-তে কাজ শুরু করো।",
                            primaryLabel = "ক্রিয়েট শুরু করো",
                            onPrimary = { selectedTab = 2 }
                        )
                    }
                    item { InfoCard("ক্লাউড রেন্ডারার", "Remotion MP4 renderer সংযুক্ত করার জন্য প্রস্তুত।", "Cloud render bridge: " + if (BuildConfig.RENDER_BRIDGE_URL.isBlank()) "কনফিগার করা হয়নি" else "কনফিগার করা আছে") }
                    item { InfoCard("নির্বাচিত স্টাইল", selectedStyle, "স্টাইল পরিবর্তন করতে Style ট্যাবে যাও।") }
                }
                1 -> {
                    item { SectionHeading("এডিটিং স্টাইল বাছো", "ভিজ্যুয়াল লুক নির্বাচন করো") }
                    items(styleNames) { style ->
                        Card(
                            modifier = Modifier.fillMaxWidth().clickable { selectedStyle = style },
                            colors = CardDefaults.cardColors(containerColor = if (selectedStyle == style) ForestCard else ForestSurface),
                            border = androidx.compose.foundation.BorderStroke(1.dp, if (selectedStyle == style) NeonLime else ForestBorder)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Surface(color = NeonLime.copy(alpha = 0.14f), shape = RoundedCornerShape(12.dp)) {
                                    Icon(Icons.Filled.Palette, null, tint = NeonLime, modifier = Modifier.padding(11.dp))
                                }
                                Spacer(Modifier.width(12.dp))
                                Text(style, color = Color.White, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                if (selectedStyle == style) Text("✓", color = NeonLime, fontWeight = FontWeight.Black)
                            }
                        }
                    }
                }
                2 -> {
                    item { SectionHeading("AI দিয়ে সিন তৈরি করো", "তোমার স্ক্রিপ্ট ও ভয়েস-ওভার প্রস্তুত করো") }
                    item { InfoCard("১. অডিও প্রস্তুত করো", "MP3 / WAV voice-over যোগ করার workflow এখানে যুক্ত হবে।", "Native file picker integration pending") }
                    item { InfoCard("২. AI Director Prompt", "নির্বাচিত স্টাইল: $selectedStyle", "Prompt builder integration pending") }
                    item {
                        Button(onClick = { selectedTab = 3 }, colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)) {
                            Icon(Icons.Filled.AutoAwesome, null)
                            Spacer(Modifier.width(8.dp))
                            Text("এডিটরে যাও", fontWeight = FontWeight.Bold)
                        }
                    }
                }
                else -> {
                    item { SectionHeading("ভিডিও এডিটর", "প্রিভিউ, সিন এবং ক্লাউড MP4 রেন্ডার") }
                    item { InfoCard("Remotion Preview", "Native Compose shell প্রস্তুত। বিদ্যমান Remotion renderer GitHub Actions-এ অক্ষত রাখা হয়েছে।", "MP4 cloud render bridge integration next step") }
                    item {
                        OutlinedButton(onClick = { selectedTab = 2 }) {
                            Icon(Icons.Filled.Movie, null)
                            Spacer(Modifier.width(8.dp))
                            Text("নতুন ভিডিও তৈরি")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HeroCard(title: String, description: String, primaryLabel: String, onPrimary: () -> Unit) {
    Card(
        colors = CardDefaults.cardColors(containerColor = ForestCard),
        shape = RoundedCornerShape(26.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, ForestBorder)
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("WELCOME TO MOTION STUDIO", color = NeonLime, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            Text(title, color = Color.White, fontSize = 25.sp, fontWeight = FontWeight.Black)
            Text(description, color = MutedMint, fontSize = 13.sp, lineHeight = 20.sp)
            Button(onClick = onPrimary, colors = ButtonDefaults.buttonColors(containerColor = NeonLime, contentColor = ForestBg)) {
                Text(primaryLabel, fontWeight = FontWeight.Black)
            }
        }
    }
}

@Composable
private fun SectionHeading(title: String, subtitle: String) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(title, color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Black)
        Text(subtitle, color = MutedMint, fontSize = 12.sp)
    }
}

@Composable
private fun InfoCard(title: String, description: String, footnote: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = ForestSurface),
        shape = RoundedCornerShape(20.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, ForestBorder)
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            Text(description, color = MutedMint, fontSize = 12.sp, lineHeight = 18.sp)
            Text(footnote, color = NeonLime, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

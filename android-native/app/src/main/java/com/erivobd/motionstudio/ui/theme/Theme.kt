package com.erivobd.motionstudio.ui.theme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
val ForestBg=Color(0xFF0D0E0D)
val ForestSurface=Color(0xFF151715)
val ForestCard=Color(0xFF1C201B)
val ForestBorder=Color(0xFF30372A)
val NeonLime=Color(0xFFC8FF00)
val MutedMint=Color(0xFF9AA391)
val CrimsonAccent=Color(0xFFFF5A5F)
val ObsidianBg=ForestBg
val ElectricAcidLime=NeonLime
private val MotionDarkScheme=darkColorScheme(primary=NeonLime,onPrimary=ForestBg,secondary=Color(0xFFB8E900),onSecondary=ForestBg,background=ForestBg,onBackground=Color.White,surface=ForestSurface,onSurface=Color.White,surfaceVariant=ForestCard,onSurfaceVariant=MutedMint,outline=ForestBorder,error=CrimsonAccent)
@Composable fun MotionStudioTheme(content:@Composable ()->Unit){MaterialTheme(colorScheme=MotionDarkScheme,content=content)}

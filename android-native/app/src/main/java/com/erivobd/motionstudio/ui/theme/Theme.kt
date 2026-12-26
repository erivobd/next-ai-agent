package com.erivobd.motionstudio.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val ForestBg = Color(0xFF0C0F0D)
val ForestSurface = Color(0xFF171A18)
val ForestCard = Color(0xFF171A18)
val ForestBorder = Color(0xFF2E332F)
val NeonLime = Color(0xFFCCFF00)
val MutedMint = Color(0xFF9A9F9A)
val CrimsonAccent = Color(0xFFEF4444)
val ObsidianBg = ForestBg
val ElectricAcidLime = NeonLime
val DividerColor = Color(0xFF272C28)
val SecondaryPill = Color(0xFF263029)

private val MotionDarkScheme = darkColorScheme(
    primary = NeonLime, onPrimary = Color(0xFF10150A),
    secondary = Color(0xFFB7E600), onSecondary = Color(0xFF10150A),
    background = ForestBg, onBackground = Color(0xFFF5F7F4),
    surface = ForestSurface, onSurface = Color(0xFFF5F7F4),
    surfaceVariant = ForestCard, onSurfaceVariant = MutedMint,
    outline = ForestBorder, error = CrimsonAccent
)
private val MotionLightScheme = lightColorScheme(
    primary = Color(0xFF547000), onPrimary = Color.White,
    secondary = Color(0xFF647900), background = Color(0xFFF5F7F2),
    onBackground = Color(0xFF171A14), surface = Color.White,
    onSurface = Color(0xFF171A14), surfaceVariant = Color(0xFFE8ECE3),
    onSurfaceVariant = Color(0xFF596052), outline = Color(0xFFD2D9CB),
    error = CrimsonAccent
)

@Composable
fun MotionStudioTheme(darkTheme: Boolean = true, content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (darkTheme) MotionDarkScheme else MotionLightScheme, content = content)
}

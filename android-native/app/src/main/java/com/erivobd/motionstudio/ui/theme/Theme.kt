package com.erivobd.motionstudio.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val ForestBg = Color(0xFF061A14)
val ForestSurface = Color(0xFF0A241C)
val ForestCard = Color(0xFF0E2E24)
val ForestBorder = Color(0xFF194638)
val NeonLime = Color(0xFFD9F91A)
val MutedMint = Color(0xFF8BA89E)
val CrimsonAccent = Color(0xFFDC2626)

private val MotionDarkScheme = darkColorScheme(
    primary = NeonLime,
    onPrimary = ForestBg,
    secondary = Color(0xFF22C55E),
    onSecondary = ForestBg,
    background = ForestBg,
    onBackground = Color.White,
    surface = ForestSurface,
    onSurface = Color.White,
    surfaceVariant = ForestCard,
    onSurfaceVariant = MutedMint,
    outline = ForestBorder,
    error = Color(0xFFEF4444),
)

@Composable
fun MotionStudioTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MotionDarkScheme,
        content = content
    )
}

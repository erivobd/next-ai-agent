package com.erivobd.motionstudio.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

val ForestBg = Color(0xFF10090B)
val ForestSurface = Color(0xFF1B1114)
val ForestCard = Color(0xFF24171A)
val ForestBorder = Color(0xFF4A3037)
val NeonLime = Color(0xFFDC2626)
val MutedMint = Color(0xFFBBA5A9)
val CrimsonAccent = Color(0xFFEF4444)
val ObsidianBg = ForestBg
val ElectricAcidLime = NeonLime
val DividerColor = Color(0xFF382329)
val SecondaryPill = Color(0xFF382329)

private val CrimsonDark = darkColorScheme(primary=Color(0xFFFFB4AB),onPrimary=Color(0xFF690005),primaryContainer=Color(0xFF93000A),onPrimaryContainer=Color(0xFFFFDAD6),secondary=Color(0xFFE7BDB8),onSecondary=Color(0xFF442927),secondaryContainer=Color(0xFF5D3F3C),onSecondaryContainer=Color(0xFFFFDAD6),background=Color(0xFF10090B),onBackground=Color(0xFFF3DEE0),surface=Color(0xFF10090B),onSurface=Color(0xFFF3DEE0),surfaceVariant=Color(0xFF4A3037),onSurfaceVariant=Color(0xFFD8C1C4),surfaceContainer=Color(0xFF1B1114),surfaceContainerHigh=Color(0xFF291B1F),outline=Color(0xFF8B6F73),error=Color(0xFFFFB4AB))
private val CrimsonLight = lightColorScheme(primary=Color(0xFFBA1A1A),onPrimary=Color.White,primaryContainer=Color(0xFFFFDAD6),onPrimaryContainer=Color(0xFF410002),secondary=Color(0xFF775653),onSecondary=Color.White,secondaryContainer=Color(0xFFFFDAD6),onSecondaryContainer=Color(0xFF2C1514),background=Color(0xFFFFF8F7),onBackground=Color(0xFF22191A),surface=Color(0xFFFFF8F7),onSurface=Color(0xFF22191A),surfaceVariant=Color(0xFFF3DDDF),onSurfaceVariant=Color(0xFF514345),surfaceContainer=Color(0xFFF7EDEE),surfaceContainerHigh=Color(0xFFF1E5E6),outline=Color(0xFF847477),error=Color(0xFFBA1A1A))

@Composable
fun MotionStudioTheme(darkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
 val context=LocalContext.current
 val scheme=if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.S){if(darkTheme)dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)}else if(darkTheme)CrimsonDark else CrimsonLight
 MaterialTheme(colorScheme=scheme,content=content)
}

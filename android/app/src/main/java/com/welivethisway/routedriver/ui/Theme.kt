package com.welivethisway.routedriver.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Teal = Color(0xFF1F7A6B)
private val TealDark = Color(0xFF0F3D3E)
private val Cream = Color(0xFFF4F1EA)
private val Ink = Color(0xFF1A1F24)
private val Gold = Color(0xFFC9842A)

private val colors = lightColorScheme(
    primary = Teal,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD5EDE8),
    onPrimaryContainer = TealDark,
    secondary = Gold,
    onSecondary = Color.White,
    background = Cream,
    onBackground = Ink,
    surface = Color.White,
    onSurface = Ink,
    surfaceVariant = Color(0xFFE8E3D8),
    onSurfaceVariant = Color(0xFF3E4750),
    error = Color(0xFFB3261E),
)

@Composable
fun RouteDriverTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = colors, content = content)
}

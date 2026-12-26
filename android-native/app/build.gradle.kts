import java.util.Base64

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

val appVersionName = project.findProperty("versionName")?.toString()
    ?: project.findProperty("APP_VERSION_NAME")?.toString()
    ?: "2.4.0"
val appVersionCode = (project.findProperty("versionCode")?.toString()
    ?: project.findProperty("APP_VERSION_CODE")?.toString())?.toIntOrNull() ?: 240
val renderToken = System.getenv("MOTIONSTUDIO_RENDER_TOKEN") ?: ""
val encodedRenderToken = Base64.getEncoder().encodeToString(renderToken.toByteArray(Charsets.UTF_8))

android {
    namespace = "com.erivobd.motionstudio"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.erivobd.motionstudio"
        minSdk = 24
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName
        buildConfigField("String", "GITHUB_OWNER", "\"erivobd\"")
        buildConfigField("String", "GITHUB_REPO", "\"next-ai-agent\"")
        buildConfigField("String", "RENDER_TOKEN_B64", "\"$encodedRenderToken\"")
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.10.01")
    implementation(composeBom)
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}

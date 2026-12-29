import java.util.Base64
import java.io.File

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "com.erivobd.motionstudiolite"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.erivobd.motionstudiolite"
        minSdk = 29
        targetSdk = 34
        versionCode = 10
        versionName = "2.3.1"
    }
    signingConfigs {
        create("release") {
            val configuredPath = System.getenv("KEYSTORE_PATH")
            val encodedStore = System.getenv("ANDROID_KEYSTORE_BASE64")
            val storeFilePath = when {
                !configuredPath.isNullOrBlank() -> configuredPath
                !encodedStore.isNullOrBlank() -> {
                    val decoded = File(System.getProperty("java.io.tmpdir"), "motionstudio-lite-release.keystore")
                    decoded.writeBytes(Base64.getDecoder().decode(encodedStore.filterNot { it.isWhitespace() }))
                    decoded.absolutePath
                }
                else -> null
            }
            if (storeFilePath != null) {
                storeFile = file(storeFilePath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            val hasSigning = !System.getenv("KEYSTORE_PATH").isNullOrBlank() ||
                !System.getenv("ANDROID_KEYSTORE_BASE64").isNullOrBlank()
            if (hasSigning) signingConfig = signingConfigs.getByName("release")
        }
        debug { isMinifyEnabled = false }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
}

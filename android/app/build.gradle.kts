import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

/**
 * Веб-часть лежит в корне репозитория и копируется в assets при каждой сборке.
 * Так веб-версия на GitHub Pages и Android-приложение собираются из одного источника.
 */
val repoRoot = rootProject.projectDir.parentFile
val syncWebAssets = tasks.register<Sync>("syncWebAssets") {
    from(repoRoot) {
        include("index.html", "privacy.html")
        include("css/**", "js/**", "data/**", "assets/**")
    }
    into(layout.projectDirectory.dir("src/main/assets/www"))
}

android {
    namespace = "ru.dimaa.runicnavigator"
    compileSdk = 35

    defaultConfig {
        applicationId = "ru.dimaa.runicnavigator"
        minSdk = 26
        targetSdk = 35
        versionCode = System.getenv("VERSION_CODE")?.takeIf { it.isNotBlank() }?.toInt() ?: 1
        versionName = System.getenv("VERSION_NAME")?.takeIf { it.isNotBlank() } ?: "1.0.0"
        resourceConfigurations += listOf("ru")
    }

    signingConfigs {
        create("release") {
            val storePath = System.getenv("RUSTORE_KEYSTORE_PATH")
            if (!storePath.isNullOrBlank()) {
                storeFile = file(storePath)
                storePassword = System.getenv("RUSTORE_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("RUSTORE_KEY_ALIAS") ?: "runicnavigator"
                keyPassword = System.getenv("RUSTORE_KEY_PASSWORD")
                storeType = "PKCS12"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            // Подпись включается только при наличии keystore в окружении.
            // Без секретов собирается unsigned-AAB для локальной подписи.
            if (!System.getenv("RUSTORE_KEYSTORE_PATH").isNullOrBlank()) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

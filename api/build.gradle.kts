import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.tasks.KotlinCompile

plugins {
    id("java")
    id("org.springframework.boot") version "${Versions.springBoot}"
    id("io.spring.dependency-management") version "${PluginVersions.springDependencyMgmt}"
    kotlin("jvm") version "${PluginVersions.kotlinJvm}"
    kotlin("plugin.spring") version "${PluginVersions.kotlinSpring}"
}

tasks.getByName<org.springframework.boot.gradle.tasks.bundling.BootJar>("bootJar") {
    enabled = false
}

tasks.getByName<Jar>("jar") {
    enabled = false
}

allprojects {
    group = "li.lika"
    version = "0.20.0-SNAPSHOT"
    apply(plugin = "java")
    apply(plugin = "kotlin")
    apply(plugin = "io.spring.dependency-management")

    repositories {
        mavenCentral()
        mavenLocal()

    }

    dependencyManagement {
        imports {
            mavenBom(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES)
        }
    }

    dependencies {
        implementation("org.jetbrains.kotlin:kotlin-reflect:${Versions.kotlinReflect}")
        implementation("org.jetbrains.kotlin:kotlin-stdlib:${Versions.kotlinStdLib}")
    }

    tasks.withType<KotlinCompile> {
        compilerOptions {
            freeCompilerArgs.addAll("-Xjsr305=strict", "-Xannotation-default-target=param-property")
            jvmTarget.set(JvmTarget.fromTarget(Versions.java.toString()))
        }
    }

    java {
        toolchain {
            languageVersion = JavaLanguageVersion.of(Versions.java)
        }
    }
}




subprojects {

    sourceSets {
        main {
            java.srcDir("src/main/kotlin")
            resources.srcDir("src/main/resources")
        }

        test {
            java.srcDir("src/test/kotlin")
            resources.srcDir("src/test/resources")
        }
    }

    dependencies {
        // Gradle 9 no longer provides it
        testRuntimeOnly("org.junit.platform:junit-platform-launcher")
    }

    tasks.withType<Test> {
        useJUnitPlatform()
    }
}

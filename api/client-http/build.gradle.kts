apply(plugin = "org.jetbrains.kotlin.plugin.spring")
apply(plugin = "io.spring.dependency-management")
apply(plugin = "org.springframework.boot")

java {
    withJavadocJar()
    withSourcesJar()
}

plugins {
    `java-library`
    `maven-publish`
}

tasks.named<Copy>("processResources") {
    duplicatesStrategy = DuplicatesStrategy.WARN
}

tasks.named<Copy>("processTestResources") {
    duplicatesStrategy = DuplicatesStrategy.WARN
}

tasks.getByName<org.springframework.boot.gradle.tasks.bundling.BootJar>("bootJar") {
    enabled = false
}

tasks.getByName<Jar>("jar") {
    archiveBaseName.set("lika-client-http")
    duplicatesStrategy = DuplicatesStrategy.WARN
}

publishing {
    publications {
        create<MavenPublication>("library") {
            from(components["java"])
        }
    }
    repositories {
        mavenLocal()
        mavenCentral()
    }
}

dependencies {

    implementation(project(":common"))
    implementation("io.reactivex.rxjava3:rxjava:${Versions.rxJava}")
    implementation("com.fasterxml.jackson.core:jackson-annotations")
    implementation("tools.jackson.module:jackson-module-kotlin")
    implementation("io.projectreactor:reactor-core")
    implementation("org.springframework:spring-webflux")
    implementation("org.springframework.boot:spring-boot")
    implementation("io.netty:netty-all")
    implementation("io.projectreactor.netty:reactor-netty")
    implementation("org.slf4j:slf4j-api")
    testImplementation("io.resourcepool:little-bob:${Versions.littleBob}")
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.security:spring-security-test")
    testImplementation("at.favre.lib:bcrypt:${Versions.bcrypt}")

}

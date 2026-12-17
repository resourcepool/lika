apply(plugin = "org.jetbrains.kotlin.plugin.spring")
apply(plugin = "io.spring.dependency-management")
apply(plugin = "org.springframework.boot")

tasks.named<Copy>("processResources") {
    duplicatesStrategy = DuplicatesStrategy.WARN
}

tasks.getByName<org.springframework.boot.gradle.tasks.bundling.BootJar>("bootJar") {
    enabled = false
}

dependencies {
    implementation(project(":common"))
    implementation("tools.jackson.core:jackson-databind")
    implementation("com.fasterxml.jackson.core:jackson-annotations")
    implementation("org.slf4j:slf4j-api")
    implementation("com.auth0:java-jwt:${Versions.javaJwt}")
    implementation("com.github.ben-manes.caffeine:caffeine:${Versions.caffeine}")
    implementation("org.springframework.boot:spring-boot-starter-security")
    api("jakarta.servlet:jakarta.servlet-api")
    implementation("io.projectreactor:reactor-core")
    implementation("io.projectreactor.addons:reactor-adapter:${Versions.reactorAddons}")
    implementation("io.projectreactor.kotlin:reactor-kotlin-extensions:${Versions.reactorKotlinExt}")

}

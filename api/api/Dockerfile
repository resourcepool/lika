FROM eclipse-temurin:25.0.5.1_2-jre-alpine-3.24
COPY build/libs/*.jar app.jar
ENTRYPOINT exec java $JAVA_OPTS -jar /app.jar

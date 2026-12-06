FROM maven:3.9.9-eclipse-temurin-21 AS builder

WORKDIR /app
COPY backend/pom.xml ./pom.xml
RUN mvn -B dependency:go-offline
COPY backend/src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-alpine

WORKDIR /app
COPY --from=builder /app/target/*.jar /app/app.jar
COPY data/ /data/

EXPOSE 8000

ENTRYPOINT ["java", "-jar", "/app/app.jar"]

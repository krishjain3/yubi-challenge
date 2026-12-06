FROM node:22-alpine AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM maven:3.9.9-eclipse-temurin-21 AS backend-builder

WORKDIR /backend
COPY backend/pom.xml ./pom.xml
RUN mvn -B dependency:go-offline
COPY backend/src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-alpine

WORKDIR /app
COPY --from=backend-builder /backend/target/*.jar /app/app.jar
COPY --from=frontend-builder /frontend/dist /app/static
COPY data/ /data/

ENV VOICEGUARD_SAMPLE_DATA_PATH=/data/sample_conversations/synthetic_conversations.json

EXPOSE 8000

ENTRYPOINT ["sh", "-c", "exec java -jar /app/app.jar --server.port=${PORT:-8000} --spring.web.resources.static-locations=file:/app/static/,classpath:/static/"]

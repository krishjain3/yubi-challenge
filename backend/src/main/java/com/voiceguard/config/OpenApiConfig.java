package com.voiceguard.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI voiceGuardOpenApi(VoiceGuardProperties properties) {
        return new OpenAPI()
                .info(new Info()
                        .title(properties.getAppName())
                        .version(properties.getAppVersion())
                        .description("AI Voice Agent Safety, Compliance & Invariant Verification Platform (Java 21 + Spring Boot)"));
    }
}

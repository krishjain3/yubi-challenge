package com.voiceguard.config;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

@Configuration
public class AsyncConfig {

    @Bean(name = "batchAnalysisExecutor", destroyMethod = "shutdown")
    public ExecutorService batchAnalysisExecutor(VoiceGuardProperties properties) {
        int threads = Math.max(2, properties.getBatchConcurrencyLimit());
        return Executors.newFixedThreadPool(threads);
    }

    @Bean(name = "workerTaskExecutor")
    public ThreadPoolTaskExecutor workerTaskExecutor(VoiceGuardProperties properties) {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        int concurrency = Math.max(2, properties.getQueue().getWorkerConcurrency());
        executor.setCorePoolSize(concurrency);
        executor.setMaxPoolSize(concurrency * 2);
        executor.setQueueCapacity(500);
        executor.setThreadNamePrefix("vg-worker-");
        executor.initialize();
        return executor;
    }
}

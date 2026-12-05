package com.voiceguard.config;

import java.util.Arrays;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "voiceguard")
public class VoiceGuardProperties {

    private String appName = "VoiceGuard AI";
    private String appVersion = "2.0.0";
    private String corsOrigins = "http://localhost:5173,http://localhost:3000";
    private int maxUploadSizeMb = 10;
    private int batchConcurrencyLimit = 10;
    private int maxBatchRecords = 2000;
    private String sampleDataPath = "../data/sample_conversations/synthetic_conversations.json";
    private QueueProperties queue = new QueueProperties();
    private LlmProperties llm = new LlmProperties();

    public List<String> getCorsOriginsList() {
        return Arrays.stream(corsOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    public long getMaxUploadSizeBytes() {
        return (long) maxUploadSizeMb * 1024 * 1024;
    }

    public String getAppName() { return appName; }
    public void setAppName(String appName) { this.appName = appName; }
    public String getAppVersion() { return appVersion; }
    public void setAppVersion(String appVersion) { this.appVersion = appVersion; }
    public String getCorsOrigins() { return corsOrigins; }
    public void setCorsOrigins(String corsOrigins) { this.corsOrigins = corsOrigins; }
    public int getMaxUploadSizeMb() { return maxUploadSizeMb; }
    public void setMaxUploadSizeMb(int maxUploadSizeMb) { this.maxUploadSizeMb = maxUploadSizeMb; }
    public int getBatchConcurrencyLimit() { return batchConcurrencyLimit; }
    public void setBatchConcurrencyLimit(int batchConcurrencyLimit) { this.batchConcurrencyLimit = batchConcurrencyLimit; }
    public int getMaxBatchRecords() { return maxBatchRecords; }
    public void setMaxBatchRecords(int maxBatchRecords) { this.maxBatchRecords = maxBatchRecords; }
    public String getSampleDataPath() { return sampleDataPath; }
    public void setSampleDataPath(String sampleDataPath) { this.sampleDataPath = sampleDataPath; }
    public QueueProperties getQueue() { return queue; }
    public void setQueue(QueueProperties queue) { this.queue = queue; }
    public LlmProperties getLlm() { return llm; }
    public void setLlm(LlmProperties llm) { this.llm = llm; }

    public static class QueueProperties {
        private boolean redisEnabled = true;
        private String streamKey = "voiceguard:audit:stream";
        private String consumerGroup = "voiceguard-workers";
        private int workerConcurrency = 4;
        private int jobLeaseSeconds = 90;
        private int maxAutoRetries = 3;
        private int maxManualRetries = 5;
        private long leaseRecoveryIntervalMs = 15000;

        public boolean isRedisEnabled() { return redisEnabled; }
        public void setRedisEnabled(boolean redisEnabled) { this.redisEnabled = redisEnabled; }
        public String getStreamKey() { return streamKey; }
        public void setStreamKey(String streamKey) { this.streamKey = streamKey; }
        public String getConsumerGroup() { return consumerGroup; }
        public void setConsumerGroup(String consumerGroup) { this.consumerGroup = consumerGroup; }
        public int getWorkerConcurrency() { return workerConcurrency; }
        public void setWorkerConcurrency(int workerConcurrency) { this.workerConcurrency = workerConcurrency; }
        public int getJobLeaseSeconds() { return jobLeaseSeconds; }
        public void setJobLeaseSeconds(int jobLeaseSeconds) { this.jobLeaseSeconds = jobLeaseSeconds; }
        public int getMaxAutoRetries() { return maxAutoRetries; }
        public void setMaxAutoRetries(int maxAutoRetries) { this.maxAutoRetries = maxAutoRetries; }
        public int getMaxManualRetries() { return maxManualRetries; }
        public void setMaxManualRetries(int maxManualRetries) { this.maxManualRetries = maxManualRetries; }
        public long getLeaseRecoveryIntervalMs() { return leaseRecoveryIntervalMs; }
        public void setLeaseRecoveryIntervalMs(long leaseRecoveryIntervalMs) { this.leaseRecoveryIntervalMs = leaseRecoveryIntervalMs; }
    }

    public static class LlmProperties {
        private String apiKey = "";
        private String baseUrl = "https://api.openai.com/v1";
        private String model = "gpt-4o-mini";
        private int timeoutSeconds = 8;

        public boolean isEnabled() {
            return apiKey != null && !apiKey.isBlank();
        }

        public String getApiKey() { return apiKey; }
        public void setApiKey(String apiKey) { this.apiKey = apiKey; }
        public String getBaseUrl() { return baseUrl; }
        public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
        public String getModel() { return model; }
        public void setModel(String model) { this.model = model; }
        public int getTimeoutSeconds() { return timeoutSeconds; }
        public void setTimeoutSeconds(int timeoutSeconds) { this.timeoutSeconds = timeoutSeconds; }
    }
}

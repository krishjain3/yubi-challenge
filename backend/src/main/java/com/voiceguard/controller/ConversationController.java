package com.voiceguard.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.audit.AuditService;
import com.voiceguard.config.VoiceGuardProperties;
import com.voiceguard.dto.AuditDtos.*;
import com.voiceguard.dto.ConversationDtos.BatchConversationRequest;
import com.voiceguard.exception.FileIngestionException;
import com.voiceguard.exception.ResourceNotFoundException;
import com.voiceguard.ingestion.IngestionService;
import com.voiceguard.ingestion.TranscriptFileParser;
import com.voiceguard.queue.QueueService;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/conversations")
public class ConversationController {

    private final AuditService auditService;
    private final IngestionService ingestionService;
    private final QueueService queueService;
    private final TranscriptFileParser fileParser;
    private final VoiceGuardProperties properties;
    private final ObjectMapper objectMapper;

    public ConversationController(
            AuditService auditService,
            IngestionService ingestionService,
            QueueService queueService,
            TranscriptFileParser fileParser,
            VoiceGuardProperties properties,
            ObjectMapper objectMapper
    ) {
        this.auditService = auditService;
        this.ingestionService = ingestionService;
        this.queueService = queueService;
        this.fileParser = fileParser;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @PostMapping("/analyze")
    public AuditReportResponse analyzeSingle(@RequestBody Map<String, Object> payload) {
        return auditService.processConversation(payload);
    }

    @PostMapping("/batch")
    public BatchProcessResponse analyzeBatch(@RequestBody BatchConversationRequest request) {
        if (request == null || request.conversations() == null || request.conversations().isEmpty()) {
            throw new FileIngestionException("conversations array must be non-empty");
        }
        return ingestionService.processBatch(request.conversations());
    }

    @PostMapping("/upload")
    public BatchProcessResponse uploadFile(@RequestParam("file") MultipartFile file) {
        List<Map<String, Object>> records = parseUploadedFile(file);
        return ingestionService.processBatch(records);
    }

    @PostMapping("/submit")
    public ResponseEntity<JobSubmitResponse> submitAsync(@RequestBody Map<String, Object> payload) {
        JobSubmitResponse res = queueService.submitSingle(payload);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(res);
    }

    @PostMapping("/upload-async")
    public ResponseEntity<AsyncBatchResponse> uploadFileAsync(@RequestParam("file") MultipartFile file) {
        List<Map<String, Object>> records = parseUploadedFile(file);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(queueService.submitBatch(records));
    }

    @PostMapping("/load-sample")
    public BatchProcessResponse loadSampleDataset() {
        Path path = resolveSamplePath();
        if (path == null || !Files.exists(path)) {
            throw new ResourceNotFoundException("Synthetic sample dataset file not found.");
        }
        try {
            byte[] bytes = Files.readAllBytes(path);
            List<Map<String, Object>> records = fileParser.parseJsonBytes(bytes);
            return ingestionService.processBatch(records);
        } catch (ResourceNotFoundException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new FileIngestionException("Failed to read sample dataset: " + ex.getMessage());
        }
    }

    private List<Map<String, Object>> parseUploadedFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new FileIngestionException("Uploaded file is empty.");
        }
        String filename = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase(Locale.ROOT);
        if (!filename.endsWith(".csv") && !filename.endsWith(".json")) {
            throw new FileIngestionException("Unsupported file type. Please upload a .csv or .json file.");
        }
        if (file.getSize() > properties.getMaxUploadSizeBytes()) {
            throw new FileIngestionException("File exceeds maximum size of " + properties.getMaxUploadSizeMb() + " MB.");
        }
        try {
            byte[] raw = file.getBytes();
            return filename.endsWith(".csv")
                    ? fileParser.parseCsvBytes(raw)
                    : fileParser.parseJsonBytes(raw);
        } catch (FileIngestionException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new FileIngestionException("Could not read uploaded file: " + ex.getMessage());
        }
    }

    private Path resolveSamplePath() {
        List<Path> candidates = List.of(
                Path.of(properties.getSampleDataPath()),
                Path.of("data/sample_conversations/synthetic_conversations.json"),
                Path.of("../data/sample_conversations/synthetic_conversations.json"),
                Path.of("/data/sample_conversations/synthetic_conversations.json")
        );
        return candidates.stream().filter(Files::exists).findFirst().orElse(null);
    }
}

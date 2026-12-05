package com.voiceguard.ingestion;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.exception.FileIngestionException;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.stereotype.Component;

@Component
public class TranscriptFileParser {

    private final ObjectMapper objectMapper;

    public TranscriptFileParser(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public List<Map<String, Object>> parseJsonBytes(byte[] rawBytes) {
        String text = stripBom(new String(rawBytes, StandardCharsets.UTF_8));
        try {
            JsonNode root = objectMapper.readTree(text);
            if (root == null) {
                throw new FileIngestionException("Invalid JSON file: empty document");
            }
            if (root.isArray()) {
                if (root.isEmpty()) {
                    throw new FileIngestionException("JSON file contains an empty list of conversations");
                }
                for (JsonNode item : root) {
                    if (!item.isObject()) {
                        throw new FileIngestionException("Each conversation entry in JSON array must be an object");
                    }
                }
                return objectMapper.convertValue(root, new TypeReference<>() {});
            }
            if (root.isObject()) {
                for (String arrayKey : List.of("conversations", "records", "items")) {
                    if (root.has(arrayKey) && root.get(arrayKey).isArray()) {
                        JsonNode arr = root.get(arrayKey);
                        if (arr.isEmpty()) {
                            throw new FileIngestionException("JSON '" + arrayKey + "' array is empty");
                        }
                        for (JsonNode item : arr) {
                            if (!item.isObject()) {
                                throw new FileIngestionException("Each conversation entry in '" + arrayKey + "' must be an object");
                            }
                        }
                        return objectMapper.convertValue(arr, new TypeReference<>() {});
                    }
                }
                Map<String, Object> single = objectMapper.convertValue(root, new TypeReference<>() {});
                return List.of(single);
            }
            throw new FileIngestionException("JSON root must be an object or an array of conversation objects");
        } catch (FileIngestionException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new FileIngestionException("Invalid JSON file: " + ex.getMessage());
        }
    }

    public List<Map<String, Object>> parseCsvBytes(byte[] rawBytes) {
        String text = stripBom(new String(rawBytes, StandardCharsets.UTF_8));
        try (CSVParser parser = CSVFormat.DEFAULT.builder()
                .setHeader()
                .setSkipHeaderRecord(true)
                .setTrim(true)
                .build()
                .parse(new StringReader(text))) {

            Map<String, Integer> headerMap = parser.getHeaderMap();
            if (headerMap == null || headerMap.isEmpty()) {
                throw new FileIngestionException("CSV file is empty or missing a header row");
            }
            Set<String> headers = new HashSet<>();
            for (String h : headerMap.keySet()) {
                if (h != null) headers.add(h.trim());
            }
            boolean hasRequired = headers.contains("conversation_id")
                    && (headers.contains("agent_response")
                    || headers.contains("turns")
                    || headers.contains("transcript")
                    || headers.contains("messages"));
            if (!hasRequired) {
                throw new FileIngestionException(
                        "CSV must include 'conversation_id' and either 'agent_response', 'turns', 'transcript', or 'messages' columns"
                );
            }

            List<Map<String, Object>> records = new ArrayList<>();
            for (CSVRecord row : parser) {
                Map<String, Object> cleaned = new LinkedHashMap<>();
                for (String header : headers) {
                    if (!row.isMapped(header)) continue;
                    String val = row.get(header);
                    if (val == null || val.isBlank()) continue;
                    val = val.trim();
                    if ("turns".equals(header) || "transcript".equals(header) || "messages".equals(header)) {
                        try {
                            cleaned.put(header, objectMapper.readValue(val, new TypeReference<List<Map<String, Object>>>() {}));
                        } catch (Exception e) {
                            cleaned.put(header, val);
                        }
                    } else if ("metadata".equals(header)) {
                        try {
                            cleaned.put("metadata", objectMapper.readValue(val, new TypeReference<Map<String, Object>>() {}));
                        } catch (Exception e) {
                            cleaned.put("metadata", Map.of("raw_metadata", val));
                        }
                    } else {
                        cleaned.put(header, val);
                    }
                }
                if (!cleaned.isEmpty()) {
                    cleaned.putIfAbsent("_row_number", row.getRecordNumber() + 1);
                    records.add(cleaned);
                }
            }

            if (records.isEmpty()) {
                throw new FileIngestionException("CSV file contains no data rows");
            }
            return records;
        } catch (FileIngestionException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new FileIngestionException("Invalid CSV file: " + ex.getMessage());
        }
    }

    private String stripBom(String text) {
        return text.startsWith("\uFEFF") ? text.substring(1) : text;
    }
}

package com.voiceguard;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void healthAndPoliciesEndpointsWork() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("healthy"))
                .andExpect(jsonPath("$.database").value("connected"));

        mockMvc.perform(patch("/api/policies/INV-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": false}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/policies/POL-008")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false));
    }

    @Test
    void analyzeUploadExportAndAsyncSubmitEndpoints() throws Exception {
        mockMvc.perform(post("/api/conversations/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "conversation_id": "API-JAVA-1",
                                  "agent_id": "voice-loan-01",
                                  "customer_message": "Will I be approved?",
                                  "agent_response": "Your loan is 100% guaranteed to be approved."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.risk_level").value("CRITICAL"))
                .andExpect(jsonPath("$.processing_status").value("COMPLETED"));

        mockMvc.perform(post("/api/conversations/analyze")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversation_id\": \"BAD-API\"}"))
                .andExpect(status().isUnprocessableEntity());

        MockMultipartFile csvFile = new MockMultipartFile(
                "file",
                "sample.csv",
                "text/csv",
                ("conversation_id,agent_id,customer_message,agent_response\n"
                        + "CSV-J1,voice-01,Hours?,Automated support is 24/7.\n").getBytes(StandardCharsets.UTF_8)
        );
        mockMvc.perform(multipart("/api/conversations/upload").file(csvFile))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processed_count").value(1));

        mockMvc.perform(post("/api/conversations/submit")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "conversation_id": "ASYNC-JAVA-1",
                                  "agent_id": "voice-01",
                                  "customer_message": "Hi",
                                  "agent_response": "Your OTP is 998877."
                                }
                                """))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.conversation_id").value("ASYNC-JAVA-1"));

        mockMvc.perform(get("/api/audits/export?format=csv"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", "attachment; filename=voiceguard_audits.csv"));

        mockMvc.perform(get("/api/analytics/overview"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total_conversations").isNumber());

        mockMvc.perform(get("/api/jobs/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").isNumber());

        mockMvc.perform(get("/api/policies"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].rule_id").isString())
                .andExpect(jsonPath("$[0].is_critical").isBoolean());

        mockMvc.perform(get("/api/analytics/performance"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.p50_latency_ms").isNumber())
                .andExpect(jsonPath("$.p95_latency_ms").isNumber())
                .andExpect(jsonPath("$.p99_latency_ms").isNumber())
                .andExpect(jsonPath("$.observed_single_worker_rps").isNumber());

        mockMvc.perform(get("/api/agents"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].agent_id").isString())
                .andExpect(jsonPath("$.items[0].compliance_rate").isNumber());

        mockMvc.perform(get("/api/violations"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items").isArray())
                .andExpect(jsonPath("$.total").isNumber());

        mockMvc.perform(get("/api/audits/API-JAVA-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conversation_id").value("API-JAVA-1"))
                .andExpect(jsonPath("$.ai_findings.is_safe").isBoolean())
                .andExpect(jsonPath("$.rule_findings[0].is_critical").value(true));
    }
}

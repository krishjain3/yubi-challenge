package com.voiceguard.config;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class SpaForwardController {

    @GetMapping({
            "/",
            "/dashboard",
            "/audits",
            "/audits/{conversationId:[^.]+}",
            "/upload",
            "/violations",
            "/agents",
            "/policies",
            "/performance",
            "/settings"
    })
    public String forwardToSpa() {
        return "forward:/index.html";
    }
}

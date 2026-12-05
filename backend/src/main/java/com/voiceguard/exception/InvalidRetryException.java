package com.voiceguard.exception;

import org.springframework.http.HttpStatus;

public class InvalidRetryException extends RuntimeException {
    private final HttpStatus status;

    public InvalidRetryException(String message, HttpStatus status) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}

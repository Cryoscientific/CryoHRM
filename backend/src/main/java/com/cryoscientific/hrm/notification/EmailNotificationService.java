package com.cryoscientific.hrm.notification;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Async email notification sender supporting:
 * 1) Microsoft Graph API (recommended for Microsoft 365 — sends directly from both
 *    software@cryoscientific.com and accounts@cryoscientific.com with zero passwords/MFA changes).
 * 2) SMTP fallback (when MS_GRAPH_* env vars are unset and MAIL_PASSWORD is set).
 * Safely acts as a no-op until configured in Render Environment.
 */
@Slf4j
@Service
public class EmailNotificationService {

    private final JavaMailSender mailSender;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    @Value("${app.mail.from:software@cryoscientific.com}")
    private String fromAddress;

    @Value("${app.mail.accounts-from:accounts@cryoscientific.com}")
    private String accountsFromAddress;

    @Value("${app.mail.graph.tenant-id:}")
    private String graphTenantId;

    @Value("${app.mail.graph.client-id:}")
    private String graphClientId;

    @Value("${app.mail.graph.client-secret:}")
    private String graphClientSecret;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    private volatile String cachedToken = null;
    private volatile Instant tokenExpiresAt = Instant.EPOCH;
    private volatile String lastError = null;

    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "cryohrm-mail");
        t.setDaemon(true);
        return t;
    });

    public EmailNotificationService(@Autowired(required = false) JavaMailSender mailSender) {
        this.mailSender = mailSender;
    }

    public boolean isGraphEnabled() {
        return graphTenantId != null && !graphTenantId.isBlank()
                && graphClientId != null && !graphClientId.isBlank()
                && graphClientSecret != null && !graphClientSecret.isBlank();
    }

    public boolean isSmtpEnabled() {
        return mailSender != null && mailPassword != null && !mailPassword.isBlank();
    }

    public boolean isEnabled() {
        return isGraphEnabled() || isSmtpEnabled();
    }

    public String getFromAddress() {
        return fromAddress;
    }

    public String getAccountsFromAddress() {
        return accountsFromAddress;
    }

    public String getLastError() {
        return lastError;
    }

    public void sendAsync(Collection<String> recipients, String subject, String body) {
        sendAsyncFrom(fromAddress, recipients, subject, body);
    }

    public void sendAsyncFrom(String senderOverride, Collection<String> recipients, String subject, String body) {
        if (!isEnabled()) {
            return;
        }
        Set<String> clean = cleanRecipients(recipients);
        if (clean.isEmpty()) {
            return;
        }
        String effectiveFrom = effectiveSender(senderOverride);
        String fullSubject = "CryoHRM — " + subject;
        String fullBody = body + "\n\n—\nCryoHRM · CryoScientific Systems Pvt. Ltd.\nhttps://cryohr.com";

        executor.submit(() -> {
            for (String to : clean) {
                if (isGraphEnabled()) {
                    sendViaGraph(effectiveFrom, to, fullSubject, fullBody, false);
                } else {
                    sendPlainViaSmtp(effectiveFrom, to, fullSubject, fullBody);
                }
            }
        });
    }

    public void sendHtmlAsyncFrom(String senderOverride, Collection<String> recipients, String subject, String htmlBody, String textFallback) {
        if (!isEnabled()) {
            return;
        }
        Set<String> clean = cleanRecipients(recipients);
        if (clean.isEmpty()) {
            return;
        }
        String effectiveFrom = effectiveSender(senderOverride);
        String fullSubject = "CryoHRM — " + subject;

        executor.submit(() -> {
            for (String to : clean) {
                if (isGraphEnabled()) {
                    sendViaGraph(effectiveFrom, to, fullSubject, htmlBody, true);
                } else {
                    sendHtmlViaSmtp(effectiveFrom, to, fullSubject, htmlBody, textFallback);
                }
            }
        });
    }

    private synchronized String getGraphAccessToken() throws Exception {
        if (cachedToken != null && Instant.now().isBefore(tokenExpiresAt)) {
            return cachedToken;
        }
        String tokenUrl = "https://login.microsoftonline.com/"
                + URLEncoder.encode(graphTenantId.trim(), StandardCharsets.UTF_8)
                + "/oauth2/v2.0/token";
        String form = "client_id=" + URLEncoder.encode(graphClientId.trim(), StandardCharsets.UTF_8)
                + "&client_secret=" + URLEncoder.encode(graphClientSecret.trim(), StandardCharsets.UTF_8)
                + "&scope=" + URLEncoder.encode("https://graph.microsoft.com/.default", StandardCharsets.UTF_8)
                + "&grant_type=client_credentials";

        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(tokenUrl))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .timeout(Duration.ofSeconds(20))
                .POST(HttpRequest.BodyPublishers.ofString(form))
                .build();

        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalStateException("Graph token HTTP " + resp.statusCode() + ": " + resp.body());
        }
        JsonNode json = objectMapper.readTree(resp.body());
        String token = json.path("access_token").asText("");
        long expiresIn = json.path("expires_in").asLong(3599);
        if (token.isBlank()) {
            throw new IllegalStateException("Graph token response missing access_token");
        }
        cachedToken = token;
        tokenExpiresAt = Instant.now().plusSeconds(Math.max(60, expiresIn - 60));
        return cachedToken;
    }

    private void sendViaGraph(String effectiveFrom, String to, String subject, String content, boolean isHtml) {
        try {
            String token = getGraphAccessToken();
            Map<String, Object> message = new LinkedHashMap<>();
            message.put("subject", subject);
            message.put("body", Map.of("contentType", isHtml ? "HTML" : "Text", "content", content));
            message.put("toRecipients", List.of(Map.of("emailAddress", Map.of("address", to))));
            message.put("replyTo", List.of(Map.of("emailAddress", Map.of("address", effectiveFrom))));

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("message", message);
            payload.put("saveToSentItems", true);

            String sendUrl = "https://graph.microsoft.com/v1.0/users/"
                    + URLEncoder.encode(effectiveFrom, StandardCharsets.UTF_8)
                    + "/sendMail";

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(sendUrl))
                    .header("Authorization", "Bearer " + token)
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(20))
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                lastError = null;
                log.info("[GRAPH-MAIL] Sent '{}' from {} to {}", subject, effectiveFrom, to);
            } else {
                lastError = "Graph sendMail HTTP " + resp.statusCode() + ": " + resp.body();
                log.warn("[GRAPH-MAIL] Failed sending '{}' from {} to {}: {}", subject, effectiveFrom, to, lastError);
            }
        } catch (Exception ex) {
            lastError = ex.getClass().getSimpleName() + ": " + ex.getMessage();
            log.warn("[GRAPH-MAIL] Failed sending '{}' from {} to {}: {}", subject, effectiveFrom, to, lastError);
        }
    }

    private void sendPlainViaSmtp(String effectiveFrom, String to, String subject, String body) {
        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(effectiveFrom);
            msg.setReplyTo(effectiveFrom);
            msg.setTo(to);
            msg.setSubject(subject);
            msg.setText(body);
            mailSender.send(msg);
            lastError = null;
            log.info("[SMTP-MAIL] Sent '{}' from {} to {}", subject, effectiveFrom, to);
        } catch (Exception ex) {
            lastError = ex.getClass().getSimpleName() + ": " + ex.getMessage();
            log.warn("[SMTP-MAIL] Failed sending '{}' to {}: {}", subject, to, lastError);
        }
    }

    private void sendHtmlViaSmtp(String effectiveFrom, String to, String subject, String htmlBody, String textFallback) {
        try {
            MimeMessage mime = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mime, true, "UTF-8");
            helper.setFrom(effectiveFrom);
            helper.setReplyTo(effectiveFrom);
            helper.setTo(to);
            helper.setSubject(subject);
            helper.setText(textFallback, htmlBody);
            mailSender.send(mime);
            lastError = null;
            log.info("[SMTP-MAIL] Sent HTML '{}' from {} to {}", subject, effectiveFrom, to);
        } catch (Exception ex) {
            lastError = ex.getClass().getSimpleName() + ": " + ex.getMessage();
            log.warn("[SMTP-MAIL] Failed sending HTML '{}' to {}: {}", subject, to, lastError);
        }
    }

    private String effectiveSender(String senderOverride) {
        return (senderOverride != null && !senderOverride.isBlank() && senderOverride.contains("@"))
                ? senderOverride.trim()
                : fromAddress;
    }

    private Set<String> cleanRecipients(Collection<String> recipients) {
        if (recipients == null || recipients.isEmpty()) {
            return Set.of();
        }
        Set<String> clean = new LinkedHashSet<>();
        for (String r : recipients) {
            if (r != null && !r.isBlank() && r.contains("@")) {
                clean.add(r.trim());
            }
        }
        return clean;
    }
}

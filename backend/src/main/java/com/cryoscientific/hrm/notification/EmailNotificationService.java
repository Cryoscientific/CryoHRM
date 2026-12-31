package com.cryoscientific.hrm.notification;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Async email notification sender.
 * - General HRM notifications default sender: software@cryoscientific.com
 * - Payslip notifications sender / reply-to: accounts@cryoscientific.com
 * Safely acts as a no-op until MAIL_PASSWORD is set in Render Environment.
 */
@Slf4j
@Service
public class EmailNotificationService {

    private final JavaMailSender mailSender;

    @Value("${app.mail.from:software@cryoscientific.com}")
    private String fromAddress;

    @Value("${app.mail.accounts-from:accounts@cryoscientific.com}")
    private String accountsFromAddress;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    private volatile String lastError = null;

    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "cryohrm-mail");
        t.setDaemon(true);
        return t;
    });

    public EmailNotificationService(@Autowired(required = false) JavaMailSender mailSender) {
        this.mailSender = mailSender;
    }

    public boolean isEnabled() {
        return mailSender != null && mailPassword != null && !mailPassword.isBlank();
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
        if (recipients == null || recipients.isEmpty()) {
            return;
        }
        Set<String> clean = new LinkedHashSet<>();
        for (String r : recipients) {
            if (r != null && !r.isBlank() && r.contains("@")) {
                clean.add(r.trim());
            }
        }
        if (clean.isEmpty()) {
            return;
        }
        String effectiveFrom = (senderOverride != null && !senderOverride.isBlank() && senderOverride.contains("@"))
                ? senderOverride.trim()
                : fromAddress;
        executor.submit(() -> {
            for (String to : clean) {
                try {
                    SimpleMailMessage msg = new SimpleMailMessage();
                    msg.setFrom(effectiveFrom);
                    msg.setReplyTo(effectiveFrom);
                    msg.setTo(to);
                    msg.setSubject("CryoHRM — " + subject);
                    msg.setText(body + "\n\n—\nCryoHRM · CryoScientific Systems Pvt. Ltd.\nhttps://cryohr.com");
                    mailSender.send(msg);
                    lastError = null;
                    log.info("[MAIL] Sent '{}' from {} to {}", subject, effectiveFrom, to);
                } catch (Exception ex) {
                    lastError = ex.getClass().getSimpleName() + ": " + ex.getMessage();
                    log.warn("[MAIL] Failed sending '{}' to {}: {}", subject, to, lastError);
                }
            }
        });
    }
}

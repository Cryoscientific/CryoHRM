package com.cryoscientific.hrm.attendance;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.time.LocalDate;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "attendance_raise_requests")
public class AttendanceRaiseRequest {

    public enum Status {
        PENDING, APPROVED, REJECTED
    }

    @Id
    private String id;

    @Indexed
    private String internalEmployeeId;
    private String employeeName;
    private LocalDate date;
    private String requestedLoginTime; // e.g., "09:15"
    private String reason;
    private Instant raisedAt;

    @Builder.Default
    private Status status = Status.PENDING;

    private String reviewedByEmail;
    private Instant reviewedAt;
    private String reviewNote;
}

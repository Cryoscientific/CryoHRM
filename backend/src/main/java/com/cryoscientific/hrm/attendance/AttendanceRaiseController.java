package com.cryoscientific.hrm.attendance;

import com.cryoscientific.hrm.audit.AuditService;
import com.cryoscientific.hrm.auth.Role;
import com.cryoscientific.hrm.auth.UserPrincipal;
import com.cryoscientific.hrm.common.ApiException;
import com.cryoscientific.hrm.department.DepartmentService;
import com.cryoscientific.hrm.employee.Employee;
import com.cryoscientific.hrm.employee.EmployeeRepository;
import com.cryoscientific.hrm.notification.PushNotificationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequiredArgsConstructor
public class AttendanceRaiseController {

    private final AttendanceRaiseRequestRepository repository;
    private final AttendanceDailyRepository attendanceDailyRepository;
    private final AttendanceService attendanceService;
    private final EmployeeRepository employeeRepository;
    private final DepartmentService departmentService;
    private final AuditService auditService;
    private final PushNotificationService pushNotificationService;

    public record RaiseRequestBody(
            @NotNull LocalDate date,
            @NotBlank String requestedLoginTime,
            @NotBlank String reason
    ) {}

    public record ReviewBody(String reviewNote) {}

    @PostMapping("/api/me/attendance-requests")
    public ResponseEntity<AttendanceRaiseRequest> raise(@AuthenticationPrincipal UserPrincipal principal,
                                                        @Valid @RequestBody RaiseRequestBody req) {
        if (principal.employeeId() == null || principal.employeeId().isBlank()) {
            throw ApiException.badRequest("No employee profile is linked to this account.");
        }
        String empId = principal.employeeId().trim().toUpperCase(Locale.ROOT);
        Employee emp = employeeRepository.findByEmployeeId(empId)
                .orElseThrow(() -> ApiException.notFound("Employee profile not found: " + empId));

        ZoneId zone = attendanceService.getOrgZone();
        LocalDate today = LocalDate.now(zone);
        LocalDate earliestAllowed = today.minusMonths(1).withDayOfMonth(1);
        if (req.date().isBefore(earliestAllowed) || req.date().isAfter(today)) {
            throw ApiException.badRequest(
                    "You can only raise attendance for dates in the current or previous month ("
                            + earliestAllowed + " to " + today + ").");
        }

        try {
            LocalTime.parse(req.requestedLoginTime().trim());
        } catch (Exception ex) {
            throw ApiException.badRequest("Invalid login time format. Use HH:mm (e.g. 09:15).");
        }

        Instant now = Instant.now();
        AttendanceRaiseRequest saved = repository.save(AttendanceRaiseRequest.builder()
                .internalEmployeeId(empId)
                .employeeName(emp.getFullName())
                .date(req.date())
                .requestedLoginTime(req.requestedLoginTime().trim())
                .reason(req.reason().trim())
                .raisedAt(now)
                .status(AttendanceRaiseRequest.Status.PENDING)
                .build());

        auditService.record(principal, "ATTENDANCE_RAISED", "attendance_raise_requests", saved.getId(),
                Map.of("employeeId", empId, "date", req.date().toString(), "requestedLoginTime", req.requestedLoginTime().trim()));
        pushNotificationService.notifyAttendanceRaiseRequest(emp, saved);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @GetMapping("/api/me/attendance-requests")
    public List<AttendanceRaiseRequest> myRequests(@AuthenticationPrincipal UserPrincipal principal) {
        if (principal.employeeId() == null || principal.employeeId().isBlank()) {
            return List.of();
        }
        return repository.findByInternalEmployeeIdOrderByRaisedAtDesc(principal.employeeId().trim().toUpperCase(Locale.ROOT));
    }

    @GetMapping("/api/attendance-requests")
    public List<AttendanceRaiseRequest> listAll(@RequestParam(required = false) AttendanceRaiseRequest.Status status,
                                                @AuthenticationPrincipal UserPrincipal actor) {
        List<AttendanceRaiseRequest> all = status != null
                ? repository.findByStatusOrderByRaisedAtDesc(status)
                : repository.findAllByOrderByRaisedAtDesc();
        Optional<Set<String>> scoped = departmentService.resolveScopedDepartmentIds(actor);
        if (scoped.isEmpty()) {
            return all;
        }
        Set<String> allowedDepts = scoped.get();
        Set<String> allowedEmpIds = employeeRepository.findAll().stream()
                .filter(e -> e.getDepartmentId() != null && allowedDepts.contains(e.getDepartmentId()))
                .map(Employee::getEmployeeId)
                .collect(Collectors.toSet());
        return all.stream()
                .filter(r -> allowedEmpIds.contains(r.getInternalEmployeeId()))
                .toList();
    }

    @PostMapping("/api/attendance-requests/{id}/approve")
    public AttendanceRaiseRequest approve(@PathVariable String id,
                                          @RequestBody(required = false) ReviewBody body,
                                          @AuthenticationPrincipal UserPrincipal actor) {
        return review(id, AttendanceRaiseRequest.Status.APPROVED, body, actor);
    }

    @PostMapping("/api/attendance-requests/{id}/reject")
    public AttendanceRaiseRequest reject(@PathVariable String id,
                                         @RequestBody(required = false) ReviewBody body,
                                         @AuthenticationPrincipal UserPrincipal actor) {
        return review(id, AttendanceRaiseRequest.Status.REJECTED, body, actor);
    }

    private AttendanceRaiseRequest review(String id, AttendanceRaiseRequest.Status decision,
                                          ReviewBody body, UserPrincipal actor) {
        AttendanceRaiseRequest req = repository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Attendance request not found: " + id));
        if (req.getStatus() != AttendanceRaiseRequest.Status.PENDING) {
            throw ApiException.badRequest("Only PENDING attendance requests can be reviewed.");
        }
        if (actor != null && actor.role() != Role.HR_ADMIN) {
            boolean isSelf = actor.employeeId() != null && actor.employeeId().equalsIgnoreCase(req.getInternalEmployeeId());
            if (isSelf) {
                throw ApiException.forbidden("You cannot approve or reject your own attendance request.");
            }
            Optional<Set<String>> scoped = departmentService.resolveScopedDepartmentIds(actor);
            if (scoped.isPresent()) {
                String empDept = employeeRepository.findByEmployeeId(req.getInternalEmployeeId())
                        .map(Employee::getDepartmentId).orElse(null);
                if (empDept == null || !scoped.get().contains(empDept)) {
                    throw ApiException.forbidden("You can only review attendance requests for your assigned department(s).");
                }
            }
        }

        String note = (body != null && body.reviewNote() != null && !body.reviewNote().isBlank())
                ? body.reviewNote().trim() : null;
        Instant now = Instant.now();
        req.setStatus(decision);
        req.setReviewedByEmail(actor != null ? actor.email() : null);
        req.setReviewedAt(now);
        req.setReviewNote(note);
        AttendanceRaiseRequest saved = repository.save(req);

        if (decision == AttendanceRaiseRequest.Status.APPROVED) {
            ZoneId zone = attendanceService.getOrgZone();
            LocalTime loginTime = LocalTime.parse(saved.getRequestedLoginTime().trim());
            Instant checkIn = ZonedDateTime.of(saved.getDate(), loginTime, zone).toInstant();
            AttendanceDaily.Status status = loginTime.isAfter(AttendanceCalculator.HALF_DAY_LATE_CUTOFF)
                    ? AttendanceDaily.Status.HALF_DAY
                    : AttendanceDaily.Status.PRESENT;
            long lateMins = loginTime.isAfter(AttendanceCalculator.DEFAULT_SHIFT_START)
                    ? java.time.Duration.between(AttendanceCalculator.DEFAULT_SHIFT_START, loginTime).toMinutes()
                    : 0;

            AttendanceDaily daily = attendanceDailyRepository
                    .findByInternalEmployeeIdAndDate(saved.getInternalEmployeeId(), saved.getDate())
                    .orElseGet(() -> AttendanceDaily.builder()
                            .internalEmployeeId(saved.getInternalEmployeeId())
                            .date(saved.getDate())
                            .build());
            daily.setFirstCheckIn(checkIn);
            daily.setStatus(status);
            daily.setLateMinutes(lateMins);
            daily.setPunchCount(Math.max(1, daily.getPunchCount()));
            daily.setManualOverride(true);
            daily.setOverrideNote("Approved attendance request: " + saved.getReason());
            daily.setOverrideByEmail(actor != null ? actor.email() : null);
            daily.setUpdatedAt(now);
            attendanceDailyRepository.save(daily);
        }

        auditService.record(actor, "ATTENDANCE_REQUEST_" + decision.name(), "attendance_raise_requests", saved.getId(),
                Map.of("employeeId", saved.getInternalEmployeeId(), "date", saved.getDate().toString()));
        pushNotificationService.notifyAttendanceRaiseDecision(saved);
        return saved;
    }
}

package com.cryoscientific.hrm.payslip;

import com.cryoscientific.hrm.attendance.AttendanceDaily;
import com.cryoscientific.hrm.attendance.AttendanceDailyRepository;
import com.cryoscientific.hrm.attendance.CompanyHolidays;
import com.cryoscientific.hrm.audit.AuditService;
import com.cryoscientific.hrm.auth.UserPrincipal;
import com.cryoscientific.hrm.common.ApiException;
import com.cryoscientific.hrm.department.Department;
import com.cryoscientific.hrm.department.DepartmentRepository;
import com.cryoscientific.hrm.employee.Employee;
import com.cryoscientific.hrm.employee.EmployeeRepository;
import com.cryoscientific.hrm.employee.EmploymentType;
import com.cryoscientific.hrm.leave.CompOffService;
import com.cryoscientific.hrm.leave.LeavePolicy;
import com.cryoscientific.hrm.leave.LeaveRequest;
import com.cryoscientific.hrm.leave.LeaveRequestRepository;
import com.cryoscientific.hrm.notification.EmailNotificationService;
import com.cryoscientific.hrm.notification.PushNotificationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Month;
import java.time.YearMonth;
import java.util.*;

@RestController
@RequiredArgsConstructor
public class PayslipController {

    private final PayslipRepository payslipRepository;
    private final EmployeeRepository employeeRepository;
    private final DepartmentRepository departmentRepository;
    private final AttendanceDailyRepository attendanceDailyRepository;
    private final LeaveRequestRepository leaveRequestRepository;
    private final CompOffService compOffService;
    private final EmailNotificationService emailNotificationService;
    private final PushNotificationService pushNotificationService;
    private final AuditService auditService;

    public record GeneratePayslipRequest(
            @NotBlank String employeeId,
            @Min(2020) @Max(2100) int year,
            @Min(1) @Max(12) int month,
            @NotNull @DecimalMin("0.01") Double grossAmount,
            LocalDate dateOfBirth,
            String panNumber,
            String uanNumber,
            String pfNumber,
            String workLocation,
            Double payDays,
            Integer workingDays,
            Double lopDays,
            Boolean computerGenerated
    ) {}

    public static int computeWorkingDays(int year, int month) {
        YearMonth ym = YearMonth.of(year, month);
        int count = 0;
        for (int day = 1; day <= ym.lengthOfMonth(); day++) {
            LocalDate d = ym.atDay(day);
            if (d.getDayOfWeek() != DayOfWeek.SUNDAY && !CompanyHolidays.isHoliday(d)) {
                count++;
            }
        }
        return count;
    }

    @GetMapping("/api/payslips/preview-attendance")
    public Map<String, Object> previewAttendance(@RequestParam String employeeId,
                                                 @RequestParam @Min(2020) @Max(2100) int year,
                                                 @RequestParam @Min(1) @Max(12) int month) {
        String empId = employeeId.trim().toUpperCase(Locale.ROOT);
        Employee emp = employeeRepository.findByEmployeeId(empId)
                .orElseThrow(() -> ApiException.notFound("Employee not found: " + empId));

        YearMonth ym = YearMonth.of(year, month);
        LocalDate start = ym.atDay(1);
        LocalDate end = ym.atEndOfMonth();
        int workingDays = computeWorkingDays(year, month);

        List<AttendanceDaily> dailyList = attendanceDailyRepository
                .findByInternalEmployeeIdAndDateBetweenOrderByDateDesc(empId, start, end);
        Map<LocalDate, AttendanceDaily> byDate = new HashMap<>();
        for (AttendanceDaily r : dailyList) {
            if (r.getDate() == null) continue;
            AttendanceDaily prev = byDate.get(r.getDate());
            if (prev == null || (prev.getFirstCheckIn() == null && r.getFirstCheckIn() != null)) {
                byDate.put(r.getDate(), r);
            }
        }

        List<LeaveRequest> empLeaves = leaveRequestRepository.findByInternalEmployeeIdOrderByCreatedAtDesc(empId);
        Set<LocalDate> sickLeaveDates = new HashSet<>();
        Set<LocalDate> wfhLeaveDates = new HashSet<>();
        Set<LocalDate> odLeaveDates = new HashSet<>();
        for (LeaveRequest lr : empLeaves) {
            if (lr.getStatus() == LeaveRequest.Status.APPROVED
                    && lr.getStartDate() != null && lr.getEndDate() != null) {
                LocalDate cur = lr.getStartDate().isBefore(start) ? start : lr.getStartDate();
                LocalDate last = lr.getEndDate().isAfter(end) ? end : lr.getEndDate();
                while (!cur.isAfter(last)) {
                    if (cur.getDayOfWeek() != DayOfWeek.SUNDAY && !CompanyHolidays.isHoliday(cur)) {
                        if (lr.getLeaveType() == LeaveRequest.LeaveType.SICK) {
                            sickLeaveDates.add(cur);
                        } else if (lr.getLeaveType() == LeaveRequest.LeaveType.WFH) {
                            wfhLeaveDates.add(cur);
                        } else if (lr.getLeaveType() == LeaveRequest.LeaveType.OD) {
                            odLeaveDates.add(cur);
                        }
                    }
                    cur = cur.plusDays(1);
                }
            }
        }

        int presentDays = 0;
        int wfhDays = 0;
        int halfDays = 0;
        int absentDays = 0;
        List<Map<String, Object>> days = new ArrayList<>();
        LocalDate today = LocalDate.now();
        for (int dayNum = 1; dayNum <= ym.lengthOfMonth(); dayNum++) {
            LocalDate d = ym.atDay(dayNum);
            AttendanceDaily r = byDate.get(d);
            CompanyHolidays.Holiday holiday = CompanyHolidays.find(d);
            boolean isSunday = d.getDayOfWeek() == DayOfWeek.SUNDAY;
            boolean hasPunch = r != null && r.getFirstCheckIn() != null;

            // Hide unpunched Sundays/holidays from the monthly view & calculations
            if ((isSunday || holiday != null) && !hasPunch) {
                continue;
            }

            String displayStatus;
            String note = "";
            if (sickLeaveDates.contains(d) && !hasPunch) {
                displayStatus = "SICK_LEAVE";
                note = "Approved Sick Leave (No Deduction)";
            } else if (wfhLeaveDates.contains(d) && (r == null || r.getStatus() != AttendanceDaily.Status.PRESENT)) {
                displayStatus = "WFH";
                note = "Work From Home (Counted as Present)";
                wfhDays++;
                presentDays++;
            } else if (odLeaveDates.contains(d) && (r == null || r.getStatus() != AttendanceDaily.Status.PRESENT)) {
                displayStatus = "OD";
                note = "On Duty (Counted as Present)";
                presentDays++;
            } else if (r != null) {
                if (r.getStatus() == AttendanceDaily.Status.PRESENT) {
                    displayStatus = "PRESENT";
                    presentDays++;
                    if (isSunday || holiday != null) {
                        note = (holiday != null ? holiday.label() : "Sunday") + " (Comp-Off Earned)";
                    }
                } else if (r.getStatus() == AttendanceDaily.Status.HALF_DAY) {
                    displayStatus = "HALF_DAY";
                    halfDays++;
                    note = "0.5 LOP equivalent";
                } else if (r.getStatus() == AttendanceDaily.Status.ABSENT) {
                    displayStatus = "ABSENT";
                    absentDays++;
                } else if (r.getStatus() == AttendanceDaily.Status.ON_LEAVE) {
                    displayStatus = "ON_LEAVE";
                } else {
                    displayStatus = r.getStatus() != null ? r.getStatus().name() : "—";
                }
            } else if (!d.isAfter(today)) {
                displayStatus = "—";
            } else {
                continue;
            }

            Map<String, Object> row = new LinkedHashMap<>();
            row.put("date", d.toString());
            row.put("status", displayStatus);
            row.put("firstCheckIn", r != null ? r.getFirstCheckIn() : null);
            row.put("lastCheckOut", r != null ? r.getLastCheckOut() : null);
            row.put("totalWorkMinutes", r != null ? r.getTotalWorkMinutes() : 0L);
            row.put("lateMinutes", r != null ? r.getLateMinutes() : 0L);
            row.put("note", note);
            days.add(row);
        }

        Map<String, Object> summary = LeavePolicy.computeSummary(emp, empLeaves, start);
        double casualAvailable = 0.0;
        Object balancesObj = summary.get("balances");
        if (balancesObj instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> m && "CASUAL".equals(String.valueOf(m.get("leaveType")))) {
                    Object avail = m.get("available");
                    if (avail instanceof Number num) {
                        casualAvailable = num.doubleValue();
                    }
                }
            }
        }

        Map<String, Object> compOff = compOffService.computeForEmployee(empId);
        double compOffAvailable = 0.0;
        Object coAvail = compOff.get("available");
        if (coAvail instanceof Number num) {
            compOffAvailable = num.doubleValue();
        }

        double totalAbsentEquivalent = absentDays + (halfDays * 0.5);
        double paidLeaveAllowance = casualAvailable + compOffAvailable;
        double suggestedLopDays = Math.max(0.0, totalAbsentEquivalent - paidLeaveAllowance);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("employeeId", empId);
        res.put("employeeName", emp.getFullName());
        res.put("year", year);
        res.put("month", month);
        res.put("calendarDays", ym.lengthOfMonth());
        res.put("workingDays", workingDays);
        res.put("presentDays", presentDays);
        res.put("wfhDays", wfhDays);
        res.put("halfDays", halfDays);
        res.put("absentDays", absentDays);
        res.put("sickLeaveDays", sickLeaveDates.size());
        res.put("casualAvailable", casualAvailable);
        res.put("compOffAvailable", compOffAvailable);
        res.put("totalAbsentEquivalent", totalAbsentEquivalent);
        res.put("suggestedLopDays", suggestedLopDays);
        res.put("days", days);
        return res;
    }

    @PostMapping("/api/payslips")
    public ResponseEntity<Payslip> generate(@Valid @RequestBody GeneratePayslipRequest req,
                                            @AuthenticationPrincipal UserPrincipal actor) {
        String empId = req.employeeId().trim().toUpperCase(Locale.ROOT);
        Employee emp = employeeRepository.findByEmployeeId(empId)
                .orElseThrow(() -> ApiException.notFound("Employee not found: " + empId));

        // Save optional statutory details (PAN, UAN, PF, Location, DOB) back onto employee record.
        // Blank strings intentionally clear the field so deleted entries stay blank in future payslips.
        boolean empChanged = false;
        if (req.dateOfBirth() != null) {
            emp.setDateOfBirth(req.dateOfBirth());
            empChanged = true;
        }
        if (req.panNumber() != null) {
            String cleaned = req.panNumber().trim().toUpperCase(Locale.ROOT);
            emp.setPanNumber(cleaned.isEmpty() ? null : cleaned);
            empChanged = true;
        }
        if (req.uanNumber() != null) {
            String cleaned = req.uanNumber().trim();
            emp.setUanNumber(cleaned.isEmpty() ? null : cleaned);
            empChanged = true;
        }
        if (req.pfNumber() != null) {
            String cleaned = req.pfNumber().trim().toUpperCase(Locale.ROOT);
            emp.setPfNumber(cleaned.isEmpty() ? null : cleaned);
            empChanged = true;
        }
        if (req.workLocation() != null) {
            String cleaned = req.workLocation().trim();
            emp.setWorkLocation(cleaned.isEmpty() ? null : cleaned);
            empChanged = true;
        }
        if (empChanged) {
            emp.setUpdatedAt(Instant.now());
            employeeRepository.save(emp);
        }

        boolean isIntern = LeavePolicy.isTraineeOrIntern(emp);
        int workingDays = (req.workingDays() != null && req.workingDays() > 0)
                ? req.workingDays()
                : computeWorkingDays(req.year(), req.month());
        double lopDays = req.lopDays() != null ? Math.max(0.0, req.lopDays()) : 0.0;
        PayslipCalculator.Breakdown b = PayslipCalculator.calculate(req.grossAmount(), isIntern, workingDays, lopDays);

        String deptName = "Unassigned";
        if (emp.getDepartmentId() != null && !emp.getDepartmentId().isBlank()) {
            deptName = departmentRepository.findById(emp.getDepartmentId())
                    .map(Department::getName)
                    .orElse("Unassigned");
        }

        String monthName = Month.of(req.month()).name();
        String payPeriodLabel = monthName.charAt(0) + monthName.substring(1).toLowerCase(Locale.ROOT) + " " + req.year();
        Instant now = Instant.now();

        Payslip slip = payslipRepository.findByEmployeeIdAndYearAndMonth(empId, req.year(), req.month())
                .orElseGet(() -> Payslip.builder()
                        .employeeId(empId)
                        .year(req.year())
                        .month(req.month())
                        .generatedAt(now)
                        .build());

        slip.setPayPeriodLabel(payPeriodLabel);
        slip.setEmployeeName(emp.getFullName());
        slip.setDesignation(emp.getDesignation() == null ? "Staff" : emp.getDesignation());
        slip.setDepartmentName(deptName);
        slip.setEmploymentType(isIntern ? EmploymentType.INTERN.name() : EmploymentType.FULL_TIME.name());
        slip.setJoiningDate(emp.getJoiningDate());
        slip.setDateOfBirth(emp.getDateOfBirth());
        slip.setPanNumber(emp.getPanNumber());
        slip.setUanNumber(emp.getUanNumber());
        slip.setPfNumber(emp.getPfNumber());
        slip.setWorkLocation(emp.getWorkLocation());
        double defaultDays = java.time.YearMonth.of(req.year(), req.month()).lengthOfMonth();
        slip.setPayDays(req.payDays() != null ? req.payDays() : defaultDays);
        slip.setComputerGenerated(req.computerGenerated() == null || req.computerGenerated());
        if (emp.getBankDetails() != null) {
            slip.setBankName(emp.getBankDetails().getBankName());
            slip.setBankAccountNumber(emp.getBankDetails().getAccountNumber());
            slip.setBankIfscCode(emp.getBankDetails().getIfscCode());
        }

        slip.setWorkingDays(b.workingDays());
        slip.setLopDays(b.lopDays());
        slip.setLopDeduction(b.lopDeduction());
        slip.setGrossAmount(b.grossAmount());
        slip.setBasicSalary(b.basicSalary());
        slip.setDaAmount(b.daAmount());
        slip.setHraAmount(b.hraAmount());
        slip.setTotalEarnings(b.totalEarnings());
        slip.setPfDeduction(b.pfDeduction());
        slip.setTaxDeduction(b.taxDeduction());
        slip.setTdsDeduction(b.tdsDeduction());
        slip.setTotalDeductions(b.totalDeductions());
        slip.setNetPay(b.netPay());
        slip.setGeneratedByEmail(actor != null ? actor.email() : null);
        slip.setUpdatedAt(now);

        Payslip saved = payslipRepository.save(slip);
        auditService.record(actor, "PAYSLIP_GENERATED", "payslips", saved.getId(),
                Map.of("employeeId", empId, "period", payPeriodLabel, "netPay", saved.getNetPay()));

        pushNotificationService.notifyPayslipGenerated(emp, payPeriodLabel, saved.getNetPay(), "/employee/payslips");

        if (emp.getEmail() != null && !emp.getEmail().isBlank()) {
            String replyTo = emailNotificationService.getAccountsFromAddress();
            String lopRowText = saved.getLopDays() > 0
                    ? String.format(Locale.ROOT, "\nLoss of Pay (%s day(s)): - Rs. %.2f", saved.getLopDays(), saved.getLopDeduction())
                    : "";
            String textFallback = String.format(Locale.ROOT,
                    "Dear %s,\n\nYour payslip for %s has been generated by the Accounts team.\n\n" +
                    "Employee ID: %s | Pay Period: %s | Working Days: %d\n\n" +
                    "Content | Amount\n" +
                    "Full Salary: Rs. %.2f%s\n" +
                    "Deductions: - Rs. %.2f\n" +
                    "Net Payable Amount: Rs. %.2f\n\n" +
                    "Download PDF: https://cryohr.com/employee/payslips\n\n" +
                    "For payroll queries, reply to %s.\n\n—\nCryoHRM · CryoScientific Systems Pvt. Ltd.",
                    emp.getFullName(), payPeriodLabel, empId, payPeriodLabel, saved.getWorkingDays(),
                    saved.getGrossAmount(), lopRowText, saved.getTotalDeductions(), saved.getNetPay(), replyTo);

            String lopRowHtml = saved.getLopDays() > 0
                    ? String.format(Locale.ROOT,
                        "<tr>" +
                          "<td style=\"padding:11px 16px;border-bottom:1px solid #e0f2fe;font-family:Segoe UI,Arial,sans-serif;font-size:13px;color:#334155;\">Loss of Pay (%s day%s)</td>" +
                          "<td align=\"right\" style=\"padding:11px 16px;border-bottom:1px solid #e0f2fe;font-family:Segoe UI,Arial,sans-serif;font-size:13px;color:#be123c;font-weight:600;\">- &#8377;%,.2f</td>" +
                        "</tr>",
                        saved.getLopDays(), saved.getLopDays() == 1.0 ? "" : "s", saved.getLopDeduction())
                    : "";

            String htmlBody = String.format(Locale.ROOT,
                    "<!DOCTYPE html><html><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"></head>" +
                    "<body style=\"margin:0;padding:0;background-color:#f0f9ff;font-family:Segoe UI,Arial,sans-serif;\">" +
                      "<table role=\"presentation\" width=\"100%%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"background-color:#f0f9ff;\">" +
                        "<tr><td align=\"center\" style=\"padding:28px 16px;\">" +
                          "<table role=\"presentation\" width=\"580\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:580px;max-width:100%%;background-color:#ffffff;border:1px solid #bae6fd;border-radius:12px;border-collapse:separate;overflow:hidden;\">" +
                            "<tr><td bgcolor=\"#0369a1\" style=\"background-color:#0369a1;padding:20px 26px;border-radius:12px 12px 0 0;\">" +
                              "<div style=\"font-family:Segoe UI,Arial,sans-serif;font-size:18px;font-weight:700;color:#ffffff;margin:0;\">CryoScientific Systems Pvt. Ltd.</div>" +
                              "<div style=\"font-family:Segoe UI,Arial,sans-serif;font-size:13px;color:#e0f2fe;margin-top:4px;\">Payslip Generated &mdash; %s</div>" +
                            "</td></tr>" +
                            "<tr><td style=\"padding:24px 26px 8px 26px;font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#0f172a;line-height:1.5;\">" +
                              "<p style=\"margin:0 0 10px 0;\">Dear <strong>%s</strong>,</p>" +
                              "<p style=\"margin:0 0 18px 0;font-size:13px;color:#334155;\">Your payslip for <strong>%s</strong> (Employee ID: <strong>%s</strong> &middot; Working Days: <strong>%d</strong>) is now ready.</p>" +
                            "</td></tr>" +
                            "<tr><td style=\"padding:0 26px 20px 26px;\">" +
                              "<table role=\"presentation\" width=\"100%%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:100%%;border:1px solid #bae6fd;border-radius:8px;border-collapse:separate;overflow:hidden;\">" +
                                "<tr>" +
                                  "<th align=\"left\" bgcolor=\"#0284c7\" style=\"background-color:#0284c7;padding:11px 16px;font-family:Segoe UI,Arial,sans-serif;font-size:13px;font-weight:600;color:#ffffff;border-radius:8px 0 0 0;\">Content</th>" +
                                  "<th align=\"right\" bgcolor=\"#0284c7\" style=\"background-color:#0284c7;padding:11px 16px;font-family:Segoe UI,Arial,sans-serif;font-size:13px;font-weight:600;color:#ffffff;border-radius:0 8px 0 0;\">Amount</th>" +
                                "</tr>" +
                                "<tr>" +
                                  "<td style=\"padding:11px 16px;border-bottom:1px solid #e0f2fe;font-family:Segoe UI,Arial,sans-serif;font-size:13px;color:#334155;\">Full Salary</td>" +
                                  "<td align=\"right\" style=\"padding:11px 16px;border-bottom:1px solid #e0f2fe;font-family:Segoe UI,Arial,sans-serif;font-size:13px;font-weight:600;color:#0f172a;\">&#8377;%,.2f</td>" +
                                "</tr>" +
                                "%s" +
                                "<tr>" +
                                  "<td style=\"padding:11px 16px;border-bottom:1px solid #e0f2fe;font-family:Segoe UI,Arial,sans-serif;font-size:13px;color:#334155;\">Deductions</td>" +
                                  "<td align=\"right\" style=\"padding:11px 16px;border-bottom:1px solid #e0f2fe;font-family:Segoe UI,Arial,sans-serif;font-size:13px;font-weight:600;color:#be123c;\">- &#8377;%,.2f</td>" +
                                "</tr>" +
                                "<tr>" +
                                  "<td bgcolor=\"#f0f9ff\" style=\"background-color:#f0f9ff;padding:13px 16px;font-family:Segoe UI,Arial,sans-serif;font-size:14px;font-weight:700;color:#0c4a6e;border-radius:0 0 0 8px;\">Net Payable Amount</td>" +
                                  "<td align=\"right\" bgcolor=\"#f0f9ff\" style=\"background-color:#f0f9ff;padding:13px 16px;font-family:Segoe UI,Arial,sans-serif;font-size:16px;font-weight:700;color:#0c4a6e;border-radius:0 0 8px 0;\">&#8377;%,.2f</td>" +
                                "</tr>" +
                              "</table>" +
                            "</td></tr>" +
                            "<tr><td style=\"padding:4px 26px 24px 26px;\">" +
                              "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr>" +
                                "<td bgcolor=\"#0369a1\" style=\"background-color:#0369a1;border-radius:8px;padding:11px 20px;\">" +
                                  "<a href=\"https://cryohr.com/employee/payslips\" style=\"font-family:Segoe UI,Arial,sans-serif;font-size:13px;font-weight:600;color:#ffffff;text-decoration:none;display:inline-block;\">View &amp; Download Payslip PDF</a>" +
                                "</td>" +
                              "</tr></table>" +
                              "<p style=\"margin:16px 0 0 0;font-family:Segoe UI,Arial,sans-serif;font-size:12px;color:#64748b;\">For any payroll queries, please reply to <a href=\"mailto:%s\" style=\"color:#0284c7;text-decoration:none;\">%s</a>.</p>" +
                            "</td></tr>" +
                            "<tr><td bgcolor=\"#f8fafc\" style=\"background-color:#f8fafc;border-top:1px solid #e0f2fe;padding:12px 26px;font-family:Segoe UI,Arial,sans-serif;font-size:11px;color:#64748b;border-radius:0 0 12px 12px;\">" +
                              "CryoHRM &middot; CryoScientific Systems Pvt. Ltd. &middot; <a href=\"https://cryohr.com\" style=\"color:#0284c7;text-decoration:none;\">https://cryohr.com</a>" +
                            "</td></tr>" +
                          "</table>" +
                        "</td></tr>" +
                      "</table>" +
                    "</body></html>",
                    payPeriodLabel, emp.getFullName(), payPeriodLabel, empId, saved.getWorkingDays(),
                    saved.getGrossAmount(), lopRowHtml, saved.getTotalDeductions(), saved.getNetPay(), replyTo, replyTo);

            emailNotificationService.sendHtmlAsyncFrom(
                    replyTo,
                    List.of(emp.getEmail()),
                    "Payslip Generated — " + payPeriodLabel,
                    htmlBody,
                    textFallback
            );
        }

        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @GetMapping("/api/payslips")
    public List<Payslip> listAll(@RequestParam(required = false) Integer year,
                                 @RequestParam(required = false) Integer month) {
        if (year != null && month != null) {
            return payslipRepository.findByYearAndMonthOrderByEmployeeNameAsc(year, month);
        }
        return payslipRepository.findAllByOrderByYearDescMonthDescUpdatedAtDesc();
    }

    @GetMapping("/api/payslips/{id}")
    public Payslip getById(@PathVariable String id) {
        return payslipRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Payslip not found: " + id));
    }

    @DeleteMapping("/api/payslips/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        if (!payslipRepository.existsById(id)) {
            throw ApiException.notFound("Payslip not found: " + id);
        }
        payslipRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/me/payslips")
    public List<Payslip> myPayslips(@AuthenticationPrincipal UserPrincipal principal) {
        if (principal == null || principal.employeeId() == null || principal.employeeId().isBlank()) {
            return List.of();
        }
        return payslipRepository.findByEmployeeIdOrderByYearDescMonthDesc(
                principal.employeeId().trim().toUpperCase(Locale.ROOT));
    }
}

package com.cryoscientific.hrm.payslip;

import com.cryoscientific.hrm.audit.AuditService;
import com.cryoscientific.hrm.auth.UserPrincipal;
import com.cryoscientific.hrm.common.ApiException;
import com.cryoscientific.hrm.department.Department;
import com.cryoscientific.hrm.department.DepartmentRepository;
import com.cryoscientific.hrm.employee.Employee;
import com.cryoscientific.hrm.employee.EmployeeRepository;
import com.cryoscientific.hrm.employee.EmploymentType;
import com.cryoscientific.hrm.leave.LeavePolicy;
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

import java.time.Instant;
import java.time.LocalDate;
import java.time.Month;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequiredArgsConstructor
public class PayslipController {

    private final PayslipRepository payslipRepository;
    private final EmployeeRepository employeeRepository;
    private final DepartmentRepository departmentRepository;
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
            Boolean computerGenerated
    ) {}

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
        PayslipCalculator.Breakdown b = PayslipCalculator.calculate(req.grossAmount(), isIntern);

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

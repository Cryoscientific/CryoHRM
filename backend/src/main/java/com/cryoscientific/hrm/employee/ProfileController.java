package com.cryoscientific.hrm.employee;

import com.cryoscientific.hrm.auth.Role;
import com.cryoscientific.hrm.auth.UserPrincipal;
import com.cryoscientific.hrm.common.ApiException;
import com.cryoscientific.hrm.department.Department;
import com.cryoscientific.hrm.department.DepartmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Employee Self-Service endpoint:
 * Always reads employeeId from the verified JWT — NEVER from a URL or query parameter!
 */
@RestController
@RequestMapping("/api/me")
@RequiredArgsConstructor
public class ProfileController {

    private final EmployeeRepository employeeRepository;
    private final DepartmentRepository departmentRepository;
    private final com.cryoscientific.hrm.leave.CompOffService compOffService;

    @GetMapping("/profile")
    public Map<String, Object> myProfile(@AuthenticationPrincipal UserPrincipal principal) {
        if (principal.employeeId() == null || principal.employeeId().isBlank()) {
            throw ApiException.notFound("No employee profile is linked to this account.");
        }
        Employee employee = employeeRepository.findByEmployeeId(principal.employeeId())
                .orElseThrow(() -> ApiException.notFound("Employee profile not found."));
        EmployeeResponse base = EmployeeResponse.from(employee);

        String teamLeaderName = null;
        String managerName = null;
        String departmentName = null;
        if (employee.getDepartmentId() != null && !employee.getDepartmentId().isBlank()) {
            Department dept = departmentRepository.findById(employee.getDepartmentId()).orElse(null);
            if (dept != null) {
                departmentName = dept.getName();
                if (dept.getHeadEmployeeId() != null && !dept.getHeadEmployeeId().isBlank()) {
                    teamLeaderName = employeeRepository.findByEmployeeId(dept.getHeadEmployeeId())
                            .map(Employee::getFullName)
                            .orElse(dept.getHeadEmployeeId());
                }
                if (dept.getManagerEmployeeId() != null && !dept.getManagerEmployeeId().isBlank()) {
                    managerName = employeeRepository.findByEmployeeId(dept.getManagerEmployeeId())
                            .map(Employee::getFullName)
                            .orElse(dept.getManagerEmployeeId());
                }
            }
        }

        // Visibility rules:
        // - EMPLOYEE: shows Team Leader + Manager
        // - DEPARTMENT_HEAD (Team Leader): shows Manager only
        // - MANAGER / HR_ADMIN: hides both
        boolean showTeamLeader = principal.role() == Role.EMPLOYEE;
        boolean showManager = principal.role() == Role.EMPLOYEE || principal.role() == Role.DEPARTMENT_HEAD;

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("id", base.id());
        res.put("employeeId", base.employeeId());
        res.put("fullName", base.fullName());
        res.put("email", base.email());
        res.put("phone", base.phone());
        res.put("profilePhotoUrl", base.profilePhotoUrl());
        res.put("departmentId", base.departmentId());
        res.put("departmentName", departmentName);
        res.put("designation", base.designation());
        res.put("joiningDate", base.joiningDate());
        res.put("employmentType", base.employmentType());
        res.put("employmentStatus", base.employmentStatus());
        res.put("emergencyContact", base.emergencyContact());
        res.put("address", base.address());
        res.put("bankDetails", base.bankDetails());
        res.put("shiftId", base.shiftId());
        res.put("teamLeaderName", showTeamLeader ? teamLeaderName : null);
        res.put("managerName", showManager ? managerName : null);
        res.put("showTeamLeader", showTeamLeader);
        res.put("showManager", showManager);
        res.put("compOff", compOffService.computeForEmployee(base.employeeId()));
        res.put("createdAt", base.createdAt());
        res.put("updatedAt", base.updatedAt());
        return res;
    }
}

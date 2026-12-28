package com.cryoscientific.hrm.department;

import java.time.Instant;

/**
 * DTO returned to clients.
 */
public record DepartmentResponse(
        String id,
        String code,
        String name,
        String description,
        String headEmployeeId,
        String headName,
        String managerEmployeeId,
        String managerName,
        long employeeCount,
        boolean active,
        Instant createdAt,
        Instant updatedAt
) {
    public static DepartmentResponse from(Department dept) {
        return from(dept, null, null, 0);
    }

    public static DepartmentResponse from(Department dept, String headName, long employeeCount) {
        return from(dept, headName, null, employeeCount);
    }

    public static DepartmentResponse from(Department dept, String headName, String managerName, long employeeCount) {
        return new DepartmentResponse(
                dept.getId(),
                dept.getCode(),
                dept.getName(),
                dept.getDescription(),
                dept.getHeadEmployeeId(),
                headName,
                dept.getManagerEmployeeId(),
                managerName,
                employeeCount,
                dept.isActive(),
                dept.getCreatedAt(),
                dept.getUpdatedAt()
        );
    }
}

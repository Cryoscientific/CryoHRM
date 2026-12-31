package com.cryoscientific.hrm.payslip;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.time.LocalDate;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "payslips")
@CompoundIndex(name = "uq_emp_year_month", def = "{'employeeId': 1, 'year': 1, 'month': 1}", unique = true)
public class Payslip {

    @Id
    private String id;

    private String employeeId;
    private int year;
    private int month; // 1..12
    private String payPeriodLabel; // e.g. "December 2026"

    // Employee snapshot at time of payslip generation
    private String employeeName;
    private String designation;
    private String departmentName;
    private String employmentType; // FULL_TIME or INTERN
    private LocalDate joiningDate;
    private LocalDate dateOfBirth;
    private String panNumber;
    private String uanNumber;
    private String pfNumber;
    private String workLocation;
    private Double payDays;
    @Builder.Default
    private boolean computerGenerated = true;
    private String bankName;
    private String bankAccountNumber;
    private String bankIfscCode;

    // Input & calculated salary components (INR)
    private int workingDays;
    private double lopDays;
    private double lopDeduction;
    private double grossAmount;
    private double basicSalary;
    private double daAmount;
    private double hraAmount;
    private double totalEarnings;

    private double pfDeduction;
    private double taxDeduction; // ₹208 for full-time, ₹0 for interns
    private double tdsDeduction; // 1% for interns, ₹0 for full-time
    private double totalDeductions;

    private double netPay;

    private String generatedByEmail;
    private Instant generatedAt;
    private Instant updatedAt;
}

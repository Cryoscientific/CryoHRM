package com.cryoscientific.hrm.payslip;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PayslipCalculatorTest {

    @Test
    void calculatesFullTimeEmployeePayslipCorrectly() {
        PayslipCalculator.Breakdown b = PayslipCalculator.calculate(30000.0, false);

        assertEquals(30000.0, b.grossAmount());
        assertEquals(18000.0, b.basicSalary()); // 60%
        assertEquals(3000.0, b.daAmount());     // 10%
        assertEquals(9000.0, b.hraAmount());    // 30%
        assertEquals(30000.0, b.totalEarnings());
        assertEquals(2520.0, b.pfDeduction());  // 12% of (18000 + 3000)
        assertEquals(208.0, b.taxDeduction());
        assertEquals(0.0, b.tdsDeduction());
        assertEquals(2728.0, b.totalDeductions());
        assertEquals(27272.0, b.netPay());
    }

    @Test
    void calculatesInternPayslipWithOnlyOnePercentDeduction() {
        PayslipCalculator.Breakdown b = PayslipCalculator.calculate(10000.0, true);

        assertEquals(10000.0, b.grossAmount());
        assertEquals(10000.0, b.basicSalary());
        assertEquals(0.0, b.daAmount());
        assertEquals(0.0, b.hraAmount());
        assertEquals(0.0, b.pfDeduction());
        assertEquals(0.0, b.taxDeduction());    // NO 208 deduction for interns
        assertEquals(100.0, b.tdsDeduction());  // 1% of 10000
        assertEquals(100.0, b.totalDeductions());
        assertEquals(9900.0, b.netPay());
    }
}

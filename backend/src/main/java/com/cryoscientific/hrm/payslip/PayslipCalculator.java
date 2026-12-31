package com.cryoscientific.hrm.payslip;

/**
 * Pure, unit-testable CryoScientific Systems payslip calculator (INR).
 *
 * Full-Time Employee:
 *  - Basic = 60% of gross
 *  - DA    = 10% of gross
 *  - HRA   = 30% of gross
 *  - PF    = 12% of (Basic + DA)
 *  - Tax   = Rs. 208
 *  - Net   = Total Earnings - (PF + 208)
 *
 * Intern / Trainee:
 *  - Basic = 100% of gross
 *  - TDS   = 1% of gross (NO Rs. 208 tax deduction for interns)
 *  - Net   = Gross - TDS
 */
public final class PayslipCalculator {

    public static final double TAX_DEDUCTION_FULL_TIME = 208.0;

    public record Breakdown(
            double grossAmount,
            int workingDays,
            double lopDays,
            double lopDeduction,
            double earnedGross,
            double basicSalary,
            double daAmount,
            double hraAmount,
            double totalEarnings,
            double pfDeduction,
            double taxDeduction,
            double tdsDeduction,
            double totalDeductions,
            double netPay
    ) {}

    private PayslipCalculator() {}

    public static Breakdown calculate(double grossAmount, boolean isIntern) {
        return calculate(grossAmount, isIntern, 0, 0.0);
    }

    public static Breakdown calculate(double grossAmount, boolean isIntern, int workingDays, double lopDays) {
        double enteredGross = round2(Math.max(0.0, grossAmount));
        double safeLopDays = Math.max(0.0, lopDays);
        double lopDeduction = 0.0;
        if (workingDays > 0 && safeLopDays > 0.0) {
            double cappedLop = Math.min(safeLopDays, workingDays);
            lopDeduction = round2((enteredGross / workingDays) * cappedLop);
        }
        double gross = round2(Math.max(0.0, enteredGross - lopDeduction));

        if (isIntern) {
            double basic = gross;
            double tds = round2(gross * 0.01);
            double totalDeductions = tds;
            double netPay = round2(Math.max(0.0, gross - totalDeductions));
            return new Breakdown(enteredGross, workingDays, safeLopDays, lopDeduction, gross,
                    basic, 0.0, 0.0, gross, 0.0, 0.0, tds, totalDeductions, netPay);
        }

        double basic = round2(gross * 0.60);
        double da = round2(gross * 0.10);
        double hra = round2(gross - basic - da); // exact 30% without rounding drift
        double totalEarnings = round2(basic + da + hra);
        double pf = round2((basic + da) * 0.12);
        double tax = gross > 0.0 ? TAX_DEDUCTION_FULL_TIME : 0.0;
        double totalDeductions = round2(pf + tax);
        double netPay = round2(Math.max(0.0, totalEarnings - totalDeductions));
        return new Breakdown(enteredGross, workingDays, safeLopDays, lopDeduction, gross,
                basic, da, hra, totalEarnings, pf, tax, 0.0, totalDeductions, netPay);
    }

    private static double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }
}

import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatDate } from './Ui';
import { COMPANY_NAME, COMPANY_ADDRESS } from './ReportHeader';
import { printReportPage } from '../native/fileActions';

function formatInr(amount) {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function numberToIndianWords(num) {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertLessThanThousand(n) {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    if (n < 100) return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
    return `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${convertLessThanThousand(n % 100)}` : ''}`;
  }

  const rounded = Math.round(Math.max(0, Number(num || 0)));
  if (rounded === 0) return 'Zero Rupees Only';

  let n = rounded;
  const parts = [];
  const crore = Math.floor(n / 10000000);
  if (crore > 0) { parts.push(`${convertLessThanThousand(crore)} Crore`); n %= 10000000; }
  const lakh = Math.floor(n / 100000);
  if (lakh > 0) { parts.push(`${convertLessThanThousand(lakh)} Lakh`); n %= 100000; }
  const thousand = Math.floor(n / 1000);
  if (thousand > 0) { parts.push(`${convertLessThanThousand(thousand)} Thousand`); n %= 1000; }
  if (n > 0) parts.push(convertLessThanThousand(n));
  return `${parts.join(' ')} Rupees Only`;
}

export function PayslipViewModal({ payslip, onClose }) {
  if (!payslip) return null;
  const isIntern = payslip.employmentType === 'INTERN';

  const earningsRows = isIntern
    ? [{ label: 'Basic Pay (Stipend)', amount: payslip.basicSalary }]
    : [
        { label: 'Basic Salary (60%)', amount: payslip.basicSalary },
        { label: 'Dearness Allowance (DA - 10%)', amount: payslip.daAmount },
        { label: 'House Rent Allowance (HRA - 30%)', amount: payslip.hraAmount },
      ];

  const deductionRows = isIntern
    ? [{ label: 'Deduction (1%)', amount: payslip.tdsDeduction }]
    : [
        { label: 'Provident Fund (PF - 12% of Basic + DA)', amount: payslip.pfDeduction },
        { label: 'Tax Deduction', amount: payslip.taxDeduction },
      ];

  return (
    <div className="print-modal-root fixed inset-0 z-50 flex items-start justify-center bg-cryo-950/50 p-4 backdrop-blur-sm overflow-y-auto">
      <div className="print-modal-card w-full max-w-3xl rounded-2xl bg-white border border-sky-200 shadow-2xl p-4 sm:p-8">
        <div className="no-print flex items-center justify-between gap-3 mb-4 pb-3 border-b border-sky-100">
          <h2 className="text-base font-bold text-cryo-950">Payslip — {payslip.payPeriodLabel}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => printReportPage(`Payslip_${payslip.employeeId}_${payslip.year}_${payslip.month}`, 'portrait')}
              className="btn-primary text-xs"
            >
              <Printer className="h-3.5 w-3.5" /> Download PDF
            </button>
            <button type="button" onClick={onClose} className="rounded-xl p-1.5 text-slate-500 hover:bg-sky-100">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="print-area payslip-print-area bg-white text-slate-900">
          <div>
            {/* Header */}
            <div className="flex flex-col sm:flex-row print:flex-row items-start justify-between gap-3 sm:gap-4 border-b-2 border-sky-700 pb-4 sm:pb-5">
              <div className="flex items-start gap-3">
                <img src="/cryo-logo.png" alt="CryoScientific Systems" className="h-12 sm:h-16 print:h-16 w-auto object-contain shrink-0" />
                <div className="min-w-0">
                  <h1 className="text-base sm:text-xl print:text-xl font-extrabold text-slate-950 leading-tight">{COMPANY_NAME}</h1>
                  <p className="text-[11px] sm:text-xs text-slate-600 max-w-sm mt-1 leading-relaxed">{COMPANY_ADDRESS}</p>
                </div>
              </div>
              <div className="text-left sm:text-right print:text-right shrink-0">
                <p className="text-lg sm:text-2xl print:text-2xl font-extrabold tracking-widest text-sky-800">PAYSLIP</p>
                <p className="text-xs sm:text-sm print:text-sm font-semibold text-slate-700 mt-0.5 sm:mt-1">{payslip.payPeriodLabel}</p>
              </div>
            </div>

            {/* Employee Information Grid (NO ESI — only PF) */}
            <div className="mt-6 sm:mt-8 print:mt-10 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-8 gap-y-1 text-xs">
              <InfoRow label="Emp ID" value={payslip.employeeId} />
              <InfoRow label="PAN" value={payslip.panNumber || '—'} />
              <InfoRow label="Employee Name" value={payslip.employeeName} />
              <InfoRow label="UAN No." value={payslip.uanNumber || '—'} />
              <InfoRow label="Designation" value={payslip.designation} />
              <InfoRow label="PF Number" value={payslip.pfNumber || '—'} />
              <InfoRow label="Department" value={payslip.departmentName} />
              <InfoRow label="Bank Name" value={payslip.bankName || '—'} />
              <InfoRow label="Date of Joining" value={formatDate(payslip.joiningDate)} />
              <InfoRow label="Bank A/c No." value={payslip.bankAccountNumber || '—'} />
              <InfoRow label="Location" value={payslip.workLocation || '—'} />
              <InfoRow label="Pay Days" value={payslip.payDays != null ? Number(payslip.payDays).toFixed(1) : '—'} />
            </div>

            {/* Earnings (Left) & Deductions (Right) Side-by-Side Table */}
            <div className="mt-9 print:mt-12 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-5">
              <div className="overflow-hidden rounded-lg border border-sky-200">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-sky-700 text-white" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                      <th className="px-3.5 py-2.5 text-left font-semibold tracking-wide">EARNINGS</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold tracking-wide">AMOUNT (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-100">
                    {earningsRows.map((row) => (
                      <tr key={row.label} className="bg-white">
                        <td className="px-3.5 py-2.5 text-slate-800">{row.label}</td>
                        <td className="px-3.5 py-2.5 text-right font-semibold text-slate-950 tabular-nums">{formatInr(row.amount)}</td>
                      </tr>
                    ))}
                    <tr className="bg-sky-50 font-bold text-slate-950 border-t border-sky-200" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                      <td className="px-3.5 py-2.5">TOTAL EARNINGS</td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums">{formatInr(payslip.totalEarnings)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="overflow-hidden rounded-lg border border-sky-200">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-sky-700 text-white" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                      <th className="px-3.5 py-2.5 text-left font-semibold tracking-wide">DEDUCTIONS</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold tracking-wide">AMOUNT (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-100">
                    {deductionRows.map((row) => (
                      <tr key={row.label} className="bg-white">
                        <td className="px-3.5 py-2.5 text-slate-800">{row.label}</td>
                        <td className="px-3.5 py-2.5 text-right font-semibold text-slate-950 tabular-nums">{formatInr(row.amount)}</td>
                      </tr>
                    ))}
                    <tr className="bg-sky-50 font-bold text-slate-950 border-t border-sky-200" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                      <td className="px-3.5 py-2.5">TOTAL DEDUCTIONS</td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums">{formatInr(payslip.totalDeductions)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* LOP Adjustment Summary (if applicable) */}
            {Number(payslip.lopDays || 0) > 0 && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/50 px-4 py-2.5 text-[11px] text-slate-700" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                <span>
                  Base Salary: <strong className="text-slate-950">{formatInr(payslip.grossAmount)}</strong>
                  {' '}− Loss of Pay ({payslip.lopDays} day{Number(payslip.lopDays) === 1 ? '' : 's'} / {payslip.workingDays} working days):{' '}
                  <strong className="text-slate-950">{formatInr(payslip.lopDeduction)}</strong>
                </span>
                <span>
                  Adjusted Gross: <strong className="text-slate-950">{formatInr(payslip.totalEarnings)}</strong>
                </span>
              </div>
            )}

            {/* Net Payable Amount (clean sky-blue accent + crisp black text) */}
            <div className={`${Number(payslip.lopDays || 0) > 0 ? 'mt-5 print:mt-6' : 'mt-8 print:mt-12'} flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-3 rounded-lg border border-sky-300 bg-sky-50/70 px-5 py-4`} style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-900">Net Payable Amount</p>
                <p className="text-xs italic text-slate-700 mt-1">{numberToIndianWords(payslip.netPay)}</p>
              </div>
              <div className="rounded-md bg-sky-800 px-5 py-2 text-white text-xl sm:text-2xl print:text-2xl font-bold tracking-tight shrink-0 tabular-nums" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                {formatInr(payslip.netPay)}
              </div>
            </div>
          </div>

          {/* Computer-Generated Note OR Authorized Signatory */}
          <div className="mt-12 print:mt-0 border-t border-sky-200 pt-5">
            {payslip.computerGenerated ? (
              <p className="text-center text-[11px] italic text-slate-500">
                This is a computer-generated payslip and does not require a physical signature.
              </p>
            ) : (
              <div className="flex justify-end pt-10">
                <div className="w-56 border-t border-slate-500 pt-2 text-center">
                  <p className="text-xs font-bold text-slate-800">Authorized Signatory</p>
                  <p className="text-[11px] text-slate-500">{COMPANY_NAME}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="payslip-info-row flex items-start gap-2 border-b border-slate-200 py-2 px-1">
      <div className="w-28 sm:w-32 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="flex-1 text-xs print:text-[13px] font-semibold text-slate-900 break-words">{value || '—'}</div>
    </div>
  );
}

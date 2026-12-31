import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Receipt, Eye, Trash2, CalendarClock } from 'lucide-react';
import { employeeApi, payslipApi } from '../../api/services';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import { PageLoader, EmptyState, Badge } from '../../components/Ui';
import { PayslipViewModal } from '../../components/PayslipViewModal';

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function isInternEmployee(emp) {
  if (!emp) return false;
  if (emp.employmentType === 'INTERN') return true;
  const d = (emp.designation || '').toLowerCase();
  return d.includes('trainee') || d.includes('intern');
}

function computePreview(grossRaw, isIntern) {
  const gross = Math.max(0, Number(grossRaw || 0));
  if (isIntern) {
    const tds = Math.round(gross * 0.01 * 100) / 100;
    return {
      isIntern: true,
      basic: gross,
      da: 0,
      hra: 0,
      pf: 0,
      tax: 0,
      tds,
      totalEarnings: gross,
      totalDeductions: tds,
      netPay: Math.max(0, Math.round((gross - tds) * 100) / 100),
    };
  }
  const basic = Math.round(gross * 0.60 * 100) / 100;
  const da = Math.round(gross * 0.10 * 100) / 100;
  const hra = Math.round((gross - basic - da) * 100) / 100;
  const pf = Math.round((basic + da) * 0.12 * 100) / 100;
  const tax = gross > 0 ? 208 : 0;
  const totalDeductions = Math.round((pf + tax) * 100) / 100;
  return {
    isIntern: false,
    basic,
    da,
    hra,
    pf,
    tax,
    tds: 0,
    totalEarnings: gross,
    totalDeductions,
    netPay: Math.max(0, Math.round((gross - totalDeductions) * 100) / 100),
  };
}

export function PayslipsPage() {
  const now = new Date();
  const [employees, setEmployees] = useState([]);
  const [payslips, setPayslips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [viewSlip, setViewSlip] = useState(null);
  const [form, setForm] = useState({
    employeeId: '',
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
    grossAmount: '',
    dateOfBirth: '',
    panNumber: '',
    uanNumber: '',
    pfNumber: '',
    workLocation: 'Chennai',
    payDays: String(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()),
    computerGenerated: true,
  });
  const { showToast } = useToast();

  async function load() {
    setLoading(true);
    try {
      const [emps, slips] = await Promise.all([employeeApi.list(), payslipApi.list()]);
      setEmployees(emps);
      setPayslips(slips);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not load payslips.'), 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const selectedEmp = employees.find((e) => e.employeeId === form.employeeId);
  const preview = computePreview(form.grossAmount, isInternEmployee(selectedEmp));

  function handleSelectEmployee(empId) {
    const emp = employees.find((e) => e.employeeId === empId);
    setForm((prev) => ({
      ...prev,
      employeeId: empId,
      dateOfBirth: emp?.dateOfBirth || '',
      panNumber: emp?.panNumber || '',
      uanNumber: emp?.uanNumber || '',
      pfNumber: emp?.pfNumber || '',
      workLocation: emp?.workLocation || 'Chennai',
    }));
  }

  async function handleGenerate(e) {
    e.preventDefault();
    if (!form.employeeId) {
      showToast('Please select an employee.', 'error');
      return;
    }
    const [y, m] = form.month.split('-').map(Number);
    setSaving(true);
    try {
      const created = await payslipApi.generate({
        employeeId: form.employeeId,
        year: y,
        month: m,
        grossAmount: Number(form.grossAmount),
        dateOfBirth: form.dateOfBirth || null,
        panNumber: form.panNumber.trim() || null,
        uanNumber: form.uanNumber.trim() || null,
        pfNumber: form.pfNumber.trim() || null,
        workLocation: form.workLocation.trim() || 'Chennai',
        payDays: form.payDays ? Number(form.payDays) : null,
        computerGenerated: Boolean(form.computerGenerated),
      });
      showToast('Payslip generated.', 'success');
      setViewSlip(created);
      load();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not generate payslip.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(slip) {
    if (!window.confirm(`Delete payslip for ${slip.employeeName} (${slip.payPeriodLabel})?`)) return;
    try {
      await payslipApi.remove(slip.id);
      showToast('Payslip deleted.', 'success');
      load();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not delete payslip.'), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className={`space-y-6 ${viewSlip ? 'no-print' : ''}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-cryo-950">Payslips</h1>
        {selectedEmp && (
          <Link to={`/admin/employees/${encodeURIComponent(selectedEmp.employeeId)}`} className="btn-secondary">
            <CalendarClock className="h-4 w-4" /> View {selectedEmp.fullName}'s Attendance
          </Link>
        )}
      </div>

      {/* Generate Payslip Card */}
      <form onSubmit={handleGenerate} className="card p-6 space-y-5 border-t-4 border-t-sky-500">
        <h2 className="text-sm font-bold text-cryo-950">Generate Payslip</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Employee</label>
            <select
              required
              className="input"
              value={form.employeeId}
              onChange={(e) => handleSelectEmployee(e.target.value)}
            >
              <option value="">Select Employee</option>
              {employees.map((e) => (
                <option key={e.id} value={e.employeeId}>
                  {e.employeeId} — {e.fullName} {isInternEmployee(e) ? '(Intern)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Pay Month</label>
            <input
              type="month"
              required
              className="input"
              value={form.month}
              onChange={(e) => {
                const nextMonth = e.target.value;
                let nextPayDays = form.payDays;
                if (nextMonth && nextMonth.includes('-')) {
                  const [yr, mo] = nextMonth.split('-').map(Number);
                  if (yr && mo) {
                    nextPayDays = String(new Date(yr, mo, 0).getDate());
                  }
                }
                setForm({ ...form, month: nextMonth, payDays: nextPayDays });
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
              Amount (₹)
            </label>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder={preview.isIntern ? 'e.g. 10000' : 'e.g. 30000'}
              className="input font-semibold"
              value={form.grossAmount}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                setForm({ ...form, grossAmount: cleaned });
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">PAN Number</label>
            <input
              type="text"
              className="input uppercase font-mono"
              placeholder="ABCDE1234F"
              value={form.panNumber}
              onChange={(e) => setForm({ ...form, panNumber: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">UAN Number</label>
            <input
              type="text"
              className="input font-mono"
              placeholder="100123456789"
              value={form.uanNumber}
              onChange={(e) => setForm({ ...form, uanNumber: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Date of Birth</label>
            <input
              type="date"
              className="date-picker-blue"
              value={form.dateOfBirth}
              onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">PF Number</label>
            <input
              type="text"
              className="input uppercase font-mono"
              placeholder="e.g. TN/MAS/49314/13318"
              value={form.pfNumber}
              onChange={(e) => setForm({ ...form, pfNumber: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Location</label>
            <input
              type="text"
              className="input"
              placeholder="Chennai"
              value={form.workLocation}
              onChange={(e) => setForm({ ...form, workLocation: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Pay Days</label>
            <input
              type="text"
              inputMode="decimal"
              className="input"
              placeholder="e.g. 30.0"
              value={form.payDays}
              onChange={(e) => setForm({ ...form, payDays: e.target.value.replace(/[^0-9.]/g, '') })}
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-sky-300 text-sky-700 focus:ring-sky-400"
            checked={form.computerGenerated}
            onChange={(e) => setForm({ ...form, computerGenerated: e.target.checked })}
          />
          Computer-generated payslip (no physical signature required)
        </label>

        {/* Live Salary Breakdown Preview */}
        {Number(form.grossAmount) > 0 && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 grid gap-4 sm:grid-cols-3 text-xs">
            <div className="space-y-1">
              <p className="font-bold text-cryo-900 uppercase tracking-wide">Earnings</p>
              {preview.isIntern ? (
                <p>Basic Pay: <strong>{formatInr(preview.basic)}</strong></p>
              ) : (
                <>
                  <p>Basic (60%): <strong>{formatInr(preview.basic)}</strong></p>
                  <p>DA (10%): <strong>{formatInr(preview.da)}</strong></p>
                  <p>HRA (30%): <strong>{formatInr(preview.hra)}</strong></p>
                </>
              )}
            </div>
            <div className="space-y-1">
              <p className="font-bold text-rose-800 uppercase tracking-wide">Deductions</p>
              {preview.isIntern ? (
                <p>Deduction (1%): <strong>{formatInr(preview.tds)}</strong></p>
              ) : (
                <>
                  <p>PF (12% of Basic+DA): <strong>{formatInr(preview.pf)}</strong></p>
                  <p>Tax Deduction: <strong>{formatInr(preview.tax)}</strong></p>
                </>
              )}
            </div>
            <div className="flex flex-col justify-center items-start sm:items-end">
              <p className="font-bold text-sky-900 uppercase tracking-wide">Net Pay</p>
              <p className="text-2xl font-extrabold text-cryo-950">{formatInr(preview.netPay)}</p>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            <Receipt className="h-4 w-4" /> {saving ? 'Generating...' : 'Generate Payslip'}
          </button>
        </div>
      </form>

      {/* Generated Payslips Table */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-sky-100">
          <h2 className="text-sm font-bold text-cryo-950">Generated Payslips</h2>
        </div>
        {loading ? <PageLoader /> : payslips.length === 0 ? (
          <EmptyState icon={Receipt} title="No payslips generated yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3">Employee ID</th>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Pay Period</th>
                  <th className="px-5 py-3 text-right">Earnings</th>
                  <th className="px-5 py-3 text-right">Deductions</th>
                  <th className="px-5 py-3 text-right">Net Pay</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/70">
                {payslips.map((slip) => (
                  <tr key={slip.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3 font-mono font-semibold text-cryo-700 whitespace-nowrap">{slip.employeeId}</td>
                    <td className="px-5 py-3 font-semibold text-cryo-950 whitespace-nowrap">{slip.employeeName}</td>
                    <td className="px-5 py-3"><Badge tone={slip.employmentType === 'INTERN' ? 'cyan' : 'blue'}>{slip.employmentType === 'INTERN' ? 'Intern' : 'Employee'}</Badge></td>
                    <td className="px-5 py-3 whitespace-nowrap">{slip.payPeriodLabel}</td>
                    <td className="px-5 py-3 text-right">{formatInr(slip.totalEarnings)}</td>
                    <td className="px-5 py-3 text-right text-rose-700">{formatInr(slip.totalDeductions)}</td>
                    <td className="px-5 py-3 text-right font-bold text-emerald-700">{formatInr(slip.netPay)}</td>
                    <td className="px-5 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button type="button" onClick={() => setViewSlip(slip)} className="btn-secondary text-xs px-2.5 py-1.5">
                        <Eye className="h-3.5 w-3.5" /> PDF
                      </button>
                      <Link to={`/admin/employees/${encodeURIComponent(slip.employeeId)}`} className="btn-secondary text-xs px-2.5 py-1.5">
                        <CalendarClock className="h-3.5 w-3.5" /> Attendance
                      </Link>
                      <button type="button" onClick={() => handleDelete(slip)} className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>

      <PayslipViewModal payslip={viewSlip} onClose={() => setViewSlip(null)} />
    </div>
  );
}

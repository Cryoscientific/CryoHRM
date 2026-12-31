import React, { useEffect, useState } from 'react';
import { Receipt, Eye, Trash2, CalendarClock } from 'lucide-react';
import { employeeApi, payslipApi } from '../../api/services';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import { Modal, PageLoader, EmptyState, Badge, formatDate, formatTime, formatMinutes } from '../../components/Ui';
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

function computePreview(grossRaw, isIntern, workingDaysRaw, lopDaysRaw) {
  const enteredGross = Math.max(0, Number(grossRaw || 0));
  const workingDays = Math.max(0, Math.floor(Number(workingDaysRaw || 0)));
  const lopDays = Math.max(0, Number(lopDaysRaw || 0));
  let lopDeduction = 0;
  if (workingDays > 0 && lopDays > 0) {
    const cappedLop = Math.min(lopDays, workingDays);
    lopDeduction = Math.round(((enteredGross / workingDays) * cappedLop) * 100) / 100;
  }
  const gross = Math.max(0, Math.round((enteredGross - lopDeduction) * 100) / 100);
  if (isIntern) {
    const tds = Math.round(gross * 0.01 * 100) / 100;
    return {
      isIntern: true,
      enteredGross,
      workingDays,
      lopDays,
      lopDeduction,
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
    enteredGross,
    workingDays,
    lopDays,
    lopDeduction,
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
  const [attSummary, setAttSummary] = useState(null);
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [attModalData, setAttModalData] = useState(null);
  const [loadingAttModal, setLoadingAttModal] = useState(false);
  const [tab, setTab] = useState('generate');
  const [viewEmpId, setViewEmpId] = useState('');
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
    workingDays: '',
    lopDays: '0',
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
  const preview = computePreview(form.grossAmount, isInternEmployee(selectedEmp), form.workingDays, form.lopDays);

  useEffect(() => {
    if (!form.employeeId || !form.month || !form.month.includes('-')) {
      setAttSummary(null);
      return;
    }
    const [yr, mo] = form.month.split('-').map(Number);
    if (!yr || !mo) return;
    let cancelled = false;
    setLoadingAtt(true);
    payslipApi.previewAttendance(form.employeeId, yr, mo)
      .then((data) => {
        if (cancelled) return;
        setAttSummary(data);
        setForm((prev) => ({
          ...prev,
          workingDays: String(data.workingDays ?? ''),
          lopDays: String(data.suggestedLopDays ?? 0),
          payDays: String(Math.max(0, (data.workingDays ?? 0) - (data.suggestedLopDays ?? 0))),
        }));
      })
      .catch(() => {
        if (!cancelled) setAttSummary(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingAtt(false);
      });
    return () => { cancelled = true; };
  }, [form.employeeId, form.month]);

  function handleSelectEmployee(empId) {
    const emp = employees.find((e) => e.employeeId === empId);
    setForm((prev) => ({
      ...prev,
      employeeId: empId,
      dateOfBirth: emp?.dateOfBirth || '',
      panNumber: emp?.panNumber || '',
      uanNumber: emp?.uanNumber || '',
      pfNumber: emp?.pfNumber || '',
      workLocation: emp?.workLocation || '',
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
        panNumber: form.panNumber.trim(),
        uanNumber: form.uanNumber.trim(),
        pfNumber: form.pfNumber.trim(),
        workLocation: form.workLocation.trim(),
        payDays: form.payDays ? Number(form.payDays) : null,
        workingDays: form.workingDays ? Number(form.workingDays) : null,
        lopDays: form.lopDays ? Number(form.lopDays) : 0,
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

  async function openEmployeeMonthlyAttendance(employeeId, year, month) {
    if (!employeeId || !year || !month) return;
    if (attSummary && attSummary.employeeId === employeeId && attSummary.year === year && attSummary.month === month) {
      setAttModalData(attSummary);
      return;
    }
    setLoadingAttModal(true);
    try {
      const data = await payslipApi.previewAttendance(employeeId, year, month);
      setAttModalData(data);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not load monthly attendance.'), 'error');
    } finally {
      setLoadingAttModal(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className={`space-y-6 ${viewSlip ? 'no-print' : ''}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-cryo-950">Payslips</h1>
        {tab === 'generate' && selectedEmp && form.month && (
          <button
            type="button"
            onClick={() => {
              const [yr, mo] = form.month.split('-').map(Number);
              openEmployeeMonthlyAttendance(selectedEmp.employeeId, yr, mo);
            }}
            className="btn-secondary"
          >
            <CalendarClock className="h-4 w-4" /> View Monthly Attendance
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-sky-200/80">
        <button
          type="button"
          onClick={() => setTab('generate')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === 'generate' ? 'border-sky-600 text-cryo-800' : 'border-transparent text-slate-500 hover:text-cryo-800'
          }`}
        >
          <Receipt className="h-4 w-4" />
          Generate Payslip
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('view');
            if (!viewEmpId && employees.length > 0) setViewEmpId(employees[0].employeeId);
          }}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === 'view' ? 'border-sky-600 text-cryo-800' : 'border-transparent text-slate-500 hover:text-cryo-800'
          }`}
        >
          <Eye className="h-4 w-4" />
          View Payslips
        </button>
      </div>

      {tab === 'view' ? (() => {
        const filteredSlips = viewEmpId
          ? payslips.filter((s) => s.employeeId === viewEmpId)
          : payslips;
        const totalNet = filteredSlips.reduce((sum, s) => sum + Number(s.netPay || 0), 0);
        const viewEmp = employees.find((e) => e.employeeId === viewEmpId);
        return (
          <div className="space-y-4">
            <div className="card p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-t-4 border-t-sky-500">
              <div className="w-full sm:max-w-sm">
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
                  Select Employee
                </label>
                <select
                  className="input"
                  value={viewEmpId}
                  onChange={(e) => setViewEmpId(e.target.value)}
                >
                  <option value="">All Employees</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.employeeId}>
                      {e.employeeId} — {e.fullName} {isInternEmployee(e) ? '(Intern)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-6 text-xs">
                <div>
                  <span className="text-slate-500 block uppercase tracking-wide">Total Payslips</span>
                  <strong className="text-lg text-cryo-950">{filteredSlips.length}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block uppercase tracking-wide">Total Net Paid</span>
                  <strong className="text-lg text-emerald-700">{formatInr(totalNet)}</strong>
                </div>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-sky-100">
                <h2 className="text-sm font-bold text-cryo-950">
                  {viewEmp ? `Payslips — ${viewEmp.fullName} (${viewEmp.employeeId})` : 'All Employee Payslips'}
                </h2>
              </div>
              {loading ? <PageLoader /> : filteredSlips.length === 0 ? (
                <EmptyState icon={Receipt} title="No payslips found for this employee" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="table-head">
                      <tr>
                        {!viewEmpId && <th className="px-5 py-3">Employee</th>}
                        <th className="px-5 py-3">Pay Period</th>
                        <th className="px-5 py-3">Type</th>
                        <th className="px-5 py-3 text-right">Working / LOP</th>
                        <th className="px-5 py-3 text-right">Earnings</th>
                        <th className="px-5 py-3 text-right">Deductions</th>
                        <th className="px-5 py-3 text-right">Net Pay</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sky-100/70">
                      {filteredSlips.map((slip) => (
                        <tr key={slip.id} className="hover:bg-sky-50/40">
                          {!viewEmpId && (
                            <td className="px-5 py-3 whitespace-nowrap">
                              <span className="font-semibold text-cryo-950 block">{slip.employeeName}</span>
                              <span className="font-mono text-xs text-slate-500">{slip.employeeId}</span>
                            </td>
                          )}
                          <td className="px-5 py-3 font-semibold text-cryo-950 whitespace-nowrap">{slip.payPeriodLabel}</td>
                          <td className="px-5 py-3">
                            <Badge tone={slip.employmentType === 'INTERN' ? 'cyan' : 'blue'}>
                              {slip.employmentType === 'INTERN' ? 'Intern' : 'Employee'}
                            </Badge>
                          </td>
                          <td className="px-5 py-3 text-right text-xs whitespace-nowrap">
                            {slip.workingDays || '—'} / <span className={Number(slip.lopDays || 0) > 0 ? 'font-bold text-rose-700' : 'text-slate-500'}>{slip.lopDays || 0}</span>
                          </td>
                          <td className="px-5 py-3 text-right">{formatInr(slip.totalEarnings)}</td>
                          <td className="px-5 py-3 text-right text-rose-700">{formatInr(slip.totalDeductions)}</td>
                          <td className="px-5 py-3 text-right font-bold text-emerald-700">{formatInr(slip.netPay)}</td>
                          <td className="px-5 py-3 text-right space-x-1.5 whitespace-nowrap">
                            <button type="button" onClick={() => setViewSlip(slip)} className="btn-secondary text-xs px-2.5 py-1.5">
                              <Eye className="h-3.5 w-3.5" /> PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => openEmployeeMonthlyAttendance(slip.employeeId, slip.year, slip.month)}
                              className="btn-secondary text-xs px-2.5 py-1.5"
                            >
                              <CalendarClock className="h-3.5 w-3.5" /> Attendance
                            </button>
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
        );
      })() : (
      <>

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
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Working Days</label>
            <input
              type="text"
              inputMode="numeric"
              className="input"
              placeholder="e.g. 26"
              value={form.workingDays}
              onChange={(e) => setForm({ ...form, workingDays: e.target.value.replace(/[^0-9]/g, '') })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">LOP Deduction Days</label>
            <input
              type="text"
              inputMode="decimal"
              className="input font-semibold"
              placeholder="0"
              value={form.lopDays}
              onChange={(e) => {
                const nextLop = e.target.value.replace(/[^0-9.]/g, '');
                const wd = Number(form.workingDays || 0);
                const lopNum = Number(nextLop || 0);
                setForm({
                  ...form,
                  lopDays: nextLop,
                  ...(wd > 0 ? { payDays: String(Math.max(0, wd - lopNum)) } : {}),
                });
              }}
            />
          </div>
        </div>

        {/* Attendance & Leave Deduction Summary (auto-loaded) */}
        {form.employeeId && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <p className="font-bold text-slate-800 uppercase tracking-wide">
                Attendance & Leave Summary ({form.month})
              </p>
              <button
                type="button"
                onClick={() => {
                  const [yr, mo] = form.month.split('-').map(Number);
                  openEmployeeMonthlyAttendance(form.employeeId, yr, mo);
                }}
                className="font-semibold text-sky-700 hover:underline"
              >
                Open Monthly Attendance →
              </button>
            </div>
            {loadingAtt ? (
              <p className="text-slate-500">Checking monthly attendance & leave balance...</p>
            ) : attSummary ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                <div><span className="text-slate-500 block">Working Days</span><strong className="text-slate-900">{attSummary.workingDays}</strong></div>
                <div><span className="text-slate-500 block">Present</span><strong className="text-emerald-700">{attSummary.presentDays}</strong></div>
                <div><span className="text-slate-500 block">WFH (Present)</span><strong className="text-cyan-700">{attSummary.wfhDays ?? 0}</strong></div>
                <div><span className="text-slate-500 block">Half-Day (0.5)</span><strong className="text-amber-700">{attSummary.halfDays}</strong></div>
                <div><span className="text-slate-500 block">Absent</span><strong className="text-rose-700">{attSummary.absentDays}</strong></div>
                <div><span className="text-slate-500 block">Sick Leave</span><strong className="text-sky-700">{attSummary.sickLeaveDays}</strong></div>
                <div><span className="text-slate-500 block">Casual + Comp-Off</span><strong className="text-slate-900">{attSummary.casualAvailable} + {attSummary.compOffAvailable}</strong></div>
                <div>
                  <span className="text-slate-500 block">Suggested LOP</span>
                  <strong className={attSummary.suggestedLopDays > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                    {attSummary.suggestedLopDays} day(s)
                  </strong>
                </div>
              </div>
            ) : (
              <p className="text-slate-500">Attendance summary unavailable for this month.</p>
            )}
          </div>
        )}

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
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-3 text-xs">
            {preview.lopDays > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-200/80 pb-2 text-slate-700">
                <span>
                  Entered Salary: <strong>{formatInr(preview.enteredGross)}</strong> − Loss of Pay ({preview.lopDays} day{preview.lopDays === 1 ? '' : 's'} / {preview.workingDays} working days): <strong className="text-rose-700">{formatInr(preview.lopDeduction)}</strong>
                </span>
                <span>
                  Adjusted Gross: <strong className="text-cryo-950">{formatInr(preview.totalEarnings)}</strong>
                </span>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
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
                      <button
                        type="button"
                        onClick={() => openEmployeeMonthlyAttendance(slip.employeeId, slip.year, slip.month)}
                        className="btn-secondary text-xs px-2.5 py-1.5"
                      >
                        <CalendarClock className="h-3.5 w-3.5" /> Attendance
                      </button>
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
      </>
      )}
      </div>

      <PayslipViewModal payslip={viewSlip} onClose={() => setViewSlip(null)} />

      <Modal
        open={Boolean(attModalData || loadingAttModal)}
        onClose={() => setAttModalData(null)}
        title={attModalData ? `Monthly Attendance — ${attModalData.employeeName || attModalData.employeeId} (${String(attModalData.month).padStart(2, '0')}/${attModalData.year})` : 'Monthly Attendance'}
        wide
      >
        {loadingAttModal ? (
          <PageLoader />
        ) : attModalData ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div><span className="text-slate-500 block">Working Days</span><strong className="text-slate-900">{attModalData.workingDays}</strong></div>
              <div><span className="text-slate-500 block">Present</span><strong className="text-emerald-700">{attModalData.presentDays}</strong></div>
              <div><span className="text-slate-500 block">WFH (Present)</span><strong className="text-cyan-700">{attModalData.wfhDays ?? 0}</strong></div>
              <div><span className="text-slate-500 block">Half-Day (0.5)</span><strong className="text-amber-700">{attModalData.halfDays}</strong></div>
              <div><span className="text-slate-500 block">Absent</span><strong className="text-rose-700">{attModalData.absentDays}</strong></div>
              <div><span className="text-slate-500 block">Sick Leave</span><strong className="text-sky-700">{attModalData.sickLeaveDays}</strong></div>
              <div><span className="text-slate-500 block">Suggested LOP</span><strong className={attModalData.suggestedLopDays > 0 ? 'text-rose-700' : 'text-emerald-700'}>{attModalData.suggestedLopDays} day(s)</strong></div>
            </div>
            {(attModalData.days || []).length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No attendance entries found for this month.</p>
            ) : (
              <div className="overflow-x-auto max-h-[60vh] rounded-xl border border-sky-100">
                <table className="min-w-full text-xs">
                  <thead className="table-head sticky top-0">
                    <tr>
                      <th className="px-3.5 py-2.5">Date</th>
                      <th className="px-3.5 py-2.5">Status</th>
                      <th className="px-3.5 py-2.5">Login</th>
                      <th className="px-3.5 py-2.5">Logout</th>
                      <th className="px-3.5 py-2.5">Net Hours</th>
                      <th className="px-3.5 py-2.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-100/70">
                    {attModalData.days.map((d) => {
                      const tone = d.status === 'PRESENT' ? 'green'
                        : d.status === 'WFH' ? 'cyan'
                        : d.status === 'OD' ? 'cyan'
                        : d.status === 'HALF_DAY' ? 'amber'
                        : d.status === 'SICK_LEAVE' ? 'blue'
                        : d.status === 'ABSENT' ? 'rose'
                        : 'slate';
                      const label = d.status === 'SICK_LEAVE' ? 'SICK LEAVE'
                        : d.status === 'HALF_DAY' ? 'HALF DAY'
                        : d.status === 'ON_LEAVE' ? 'LEAVE'
                        : d.status;
                      return (
                        <tr key={d.date} className="hover:bg-sky-50/40">
                          <td className="px-3.5 py-2 font-mono font-semibold text-slate-800 whitespace-nowrap">{formatDate(d.date)}</td>
                          <td className="px-3.5 py-2 whitespace-nowrap"><Badge tone={tone}>{label}</Badge></td>
                          <td className="px-3.5 py-2 whitespace-nowrap text-emerald-700 font-medium">{d.firstCheckIn ? formatTime(d.firstCheckIn) : '—'}</td>
                          <td className="px-3.5 py-2 whitespace-nowrap text-sky-700 font-medium">{d.lastCheckOut ? formatTime(d.lastCheckOut) : '—'}</td>
                          <td className="px-3.5 py-2 whitespace-nowrap font-semibold text-slate-800">{d.totalWorkMinutes ? formatMinutes(d.totalWorkMinutes) : '—'}</td>
                          <td className="px-3.5 py-2 text-slate-500">{d.note || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

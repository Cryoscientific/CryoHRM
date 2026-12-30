import React, { useEffect, useState } from 'react';
import { CalendarDays, Plus, Info, Clock } from 'lucide-react';
import { leaveApi } from '../../api/services';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../api/client';
import { Modal, PageLoader, EmptyState, StatusBadge, Badge, formatDate } from '../../components/Ui';

const EMPTY_FORM = {
  leaveType: 'CASUAL',
  durationType: 'FULL_DAY',
  startDate: '',
  endDate: '',
  halfDayStartTime: '09:30',
  halfDayEndTime: '13:30',
  compOffWorkedDate: '',
  reason: '',
};

export function EmployeeLeavesPage() {
  const [leaves, setLeaves] = useState([]);
  const [summary, setSummary] = useState(null);
  const [modalSummary, setModalSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const { showToast } = useToast();
  const { isDeptHead } = useAuth();

  async function load() {
    setLoading(true);
    try {
      const [l, s] = await Promise.all([leaveApi.myList(), leaveApi.mySummary()]);
      setLeaves(l);
      setSummary(s);
      setModalSummary(s);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  // Refresh available balance dynamically when user picks a start date (handles monthly/yearly/weekly cycles)
  useEffect(() => {
    if (!open || !form.startDate) return;
    leaveApi.mySummary(form.startDate).then(setModalSummary).catch(() => {});
  }, [open, form.startDate]);

  async function handleApply(e) {
    e.preventDefault();
    const isPerm = form.leaveType === 'PERMISSION';
    const isCompOff = form.leaveType === 'COMPOFF';
    const isFullDayOnly = form.leaveType === 'CASUAL' || form.leaveType === 'SICK' || form.leaveType === 'OD' || form.leaveType === 'OTHERS' || isCompOff;
    const effectiveDuration = (isPerm || isFullDayOnly) ? 'FULL_DAY' : form.durationType;
    const isHalf = !isPerm && effectiveDuration === 'HALF_DAY';
    const singleDay = isPerm || isHalf || isCompOff;
    const effectiveDate = isCompOff ? form.compOffWorkedDate : form.startDate;
    try {
      await leaveApi.apply({
        leaveType: form.leaveType,
        durationType: effectiveDuration,
        startDate: effectiveDate,
        endDate: singleDay ? effectiveDate : form.endDate,
        halfDayStartTime: (isPerm || isHalf) ? form.halfDayStartTime : null,
        halfDayEndTime: (isPerm || isHalf) ? form.halfDayEndTime : null,
        compOffWorkedDate: isCompOff ? (form.compOffWorkedDate || null) : null,
        reason: form.reason,
      });
      showToast(
        isDeptHead
          ? `${isPerm ? 'Permission' : 'Leave'} request submitted to Manager & Admin for approval.`
          : `${isPerm ? 'Permission' : 'Leave'} request submitted (Step 1: Team Leader → Step 2: Manager).`,
        'success',
      );
      setOpen(false);
      setForm(EMPTY_FORM);
      load();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleCancelLeave(l) {
    const isDirect = l.status === 'PENDING';
    const note = window.prompt(
      isDirect ? 'Optional reason for cancelling:' : 'Reason to request cancellation (sent to TL / Manager):',
    );
    if (note === null) return;
    try {
      await leaveApi.cancel(l.id, note);
      showToast(
        isDirect ? 'Leave request cancelled.' : 'Cancellation request sent for approval.',
        'success',
      );
      load();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not cancel leave request.'), 'error');
    }
  }

  const balances = summary?.balances || [];
  const isIntern = summary?.employeeCategory === 'TRAINEE_INTERN';
  const visibleBalances = balances.filter((b) =>
    isIntern
      ? (b.leaveType === 'CASUAL' || b.leaveType === 'SICK')
      : (b.leaveType === 'CASUAL' || b.leaveType === 'SICK' || (b.leaveType === 'WFH' && b.eligible)),
  );
  const activeBalances = modalSummary?.balances || balances;
  const selectedBal = activeBalances.find((b) => b.leaveType === form.leaveType);
  const isPermission = form.leaveType === 'PERMISSION';
  const isFullDayOnlyType = form.leaveType === 'CASUAL' || form.leaveType === 'SICK' || form.leaveType === 'OD' || form.leaveType === 'OTHERS' || form.leaveType === 'COMPOFF';
  const isHalfDay = !isPermission && !isFullDayOnlyType && form.durationType === 'HALF_DAY';
  const isSingleDay = isPermission || isHalfDay;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-cryo-950">My Leaves</h1>
        </div>
        <button type="button" onClick={() => { setModalSummary(summary); setOpen(true); }} className="btn-primary">
          <Plus className="h-4 w-4" /> Apply Leave
        </button>
      </div>

      {loading ? <PageLoader /> : (
        <>
          <div className={`grid gap-4 sm:grid-cols-2 ${visibleBalances.length >= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
            {visibleBalances.map((b) => (
              <div key={b.leaveType} className={`card-hover p-5 border-t-4 ${b.eligible ? 'border-t-sky-500' : 'border-t-slate-300'}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-cryo-900">{b.label}</p>
                  <div className="flex items-center gap-1.5">
                    {b.custom && <Badge tone="amber">Custom</Badge>}
                    <Badge tone={b.eligible ? 'blue' : 'slate'}>{b.leaveType}</Badge>
                  </div>
                </div>
                {b.leaveType === 'OD' ? (
                  <p className="mt-2 text-sm font-semibold text-cyan-800">Counted as Present</p>
                ) : b.leaveType === 'PERMISSION' ? (
                  <p className="mt-2 text-sm font-semibold text-sky-800">Time-Bound (No Quota)</p>
                ) : b.eligible ? (
                  <>
                    <p className="mt-2 text-2xl font-bold text-cryo-950">
                      {b.available} <span className="text-sm font-normal text-slate-500">/ {b.allocated} left</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {b.cycle} · Used: {b.used} · Pending: {b.pending}
                    </p>
                  </>
                ) : (
                  <p className="mt-3 text-sm font-semibold text-slate-500">{b.cycle}</p>
                )}
              </div>
            ))}
          </div>

          {summary?.compOff && (summary.compOff.earned > 0 || summary.compOff.dates?.length > 0) && (
            <div className="card p-4 border-t-4 border-t-cyan-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-cryo-900">Comp-Off Leave</p>
                <p className="text-sm font-bold text-cryo-950 mt-0.5">
                  {summary.compOff.available ?? 0} <span className="text-xs font-normal text-slate-500">/ {summary.compOff.earned ?? 0} earned</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(summary.compOff.dates || []).map((cd) => (
                  <span key={cd.date} className="inline-flex items-center gap-1 rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-medium text-cyan-900">
                    <strong>{cd.displayDate}</strong> · {cd.reason}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            {leaves.length === 0 ? <EmptyState icon={CalendarDays} title="No leave applications yet" /> : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="table-head">
                    <tr>
                      <th className="px-5 py-3">Type</th>
                      <th className="px-5 py-3">Duration</th>
                      <th className="px-5 py-3">Dates</th>
                      <th className="px-5 py-3">Days</th>
                      <th className="px-5 py-3">Reason</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Note</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-100/70">
                    {leaves.map((l) => (
                      <tr key={l.id} className="hover:bg-sky-50/40">
                        <td className="px-5 py-3"><Badge tone={l.leaveType === 'WFH' || l.leaveType === 'OD' || l.leaveType === 'PERMISSION' ? 'cyan' : 'blue'}>{l.leaveType}</Badge></td>
                        <td className="px-5 py-3 whitespace-nowrap text-xs font-medium text-cryo-900">
                          {l.leaveType === 'PERMISSION' ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 border border-cyan-200 px-2 py-0.5 text-cyan-900">
                              <Clock className="h-3 w-3" /> Permission ({l.halfDayStartTime || '—'}–{l.halfDayEndTime || '—'})
                            </span>
                          ) : l.leaveType === 'COMPOFF' && l.compOffWorkedDate ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 border border-cyan-200 px-2 py-0.5 text-cyan-900">
                              Worked: {formatDate(l.compOffWorkedDate)}
                            </span>
                          ) : l.durationType === 'HALF_DAY' ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-900">
                              <Clock className="h-3 w-3" /> Half Day ({l.halfDayStartTime || '—'}–{l.halfDayEndTime || '—'})
                            </span>
                          ) : (
                            'Full Day'
                          )}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          {l.leaveType === 'PERMISSION' || l.durationType === 'HALF_DAY' ? formatDate(l.startDate) : `${formatDate(l.startDate)} → ${formatDate(l.endDate)}`}
                        </td>
                        <td className="px-5 py-3">{l.leaveType === 'PERMISSION' ? '—' : l.totalDays}</td>
                        <td className="px-5 py-3 text-slate-600">{l.reason}</td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <StatusBadge value={l.status} />
                          {l.teamLeadApprovedByEmail && l.status === 'PENDING_MANAGER' && (
                            <span className="block text-[10px] text-emerald-700 font-medium mt-0.5">TL Approved ✓</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-500">{l.reviewNote || '—'}</td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {(l.status === 'PENDING' || l.status === 'PENDING_MANAGER' || l.status === 'APPROVED') && (
                            <button
                              type="button"
                              onClick={() => handleCancelLeave(l)}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                            >
                              Cancel
                            </button>
                          )}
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

      <Modal open={open} onClose={() => setOpen(false)} title="Apply Leave">
        <form onSubmit={handleApply} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-cryo-900 mb-1">Leave Type</label>
            <select className="input" value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })}>
              <option value="CASUAL">Casual Leave</option>
              <option value="SICK">Sick Leave</option>
              {!isIntern && summary?.wfhEligible !== false && (
                <option value="WFH">Work From Home</option>
              )}
              <option value="OD">On Duty</option>
              <option value="COMPOFF">Comp-Off</option>
              <option value="PERMISSION">Permission</option>
              <option value="OTHERS">Others</option>
            </select>
          </div>

          {form.leaveType === 'COMPOFF' && (
            <div className="rounded-xl border border-cyan-200 bg-cyan-50/60 p-3.5 space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-cyan-900">
                Select Worked Leave Day
              </label>
              <select
                required
                className="input"
                value={form.compOffWorkedDate}
                onChange={(e) => setForm({ ...form, compOffWorkedDate: e.target.value })}
              >
                <option value="">Select earned date</option>
                {(summary?.compOff?.dates || []).filter((cd) => !cd.claimed).map((cd) => (
                  <option key={cd.date} value={cd.date}>
                    {cd.displayDate} — {cd.reason}
                  </option>
                ))}
              </select>
              {(summary?.compOff?.dates || []).filter((cd) => !cd.claimed).length === 0 && (
                <p className="text-xs text-rose-700">No unclaimed Comp-Off dates available.</p>
              )}
            </div>
          )}

          {/* Full Day / Half Day Duration Selector (hidden for Permission, Casual, Sick, and OD) */}
          {!isPermission && !isFullDayOnlyType && (
            <div>
              <label className="block text-sm font-medium text-cryo-900 mb-1.5">Leave Duration</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, durationType: 'FULL_DAY' })}
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                    !isHalfDay
                      ? 'border-sky-500 bg-sky-50 text-cryo-900 ring-1 ring-sky-400'
                      : 'border-sky-200 bg-white text-slate-600 hover:bg-sky-50/50'
                  }`}
                >
                  Full Day
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, durationType: 'HALF_DAY', endDate: form.startDate })}
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                    isHalfDay
                      ? 'border-sky-500 bg-sky-50 text-cryo-900 ring-1 ring-sky-400'
                      : 'border-sky-200 bg-white text-slate-600 hover:bg-sky-50/50'
                  }`}
                >
                  Half Day (0.5 day)
                </button>
              </div>
            </div>
          )}

          {/* Time Limit Inputs + Quick Presets (for Permission or Half-Day) */}
          {isSingleDay && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-cryo-900">
                  {isPermission ? 'Permission time limit:' : 'Quick session:'}
                </span>
                {isPermission ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, halfDayStartTime: '09:30', halfDayEndTime: '10:30' })}
                      className="rounded-full border border-sky-200 bg-white px-2.5 py-1 text-xs font-medium text-cryo-800 hover:bg-sky-100"
                    >
                      1 hr (09:30 – 10:30)
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, halfDayStartTime: '16:00', halfDayEndTime: '18:00' })}
                      className="rounded-full border border-sky-200 bg-white px-2.5 py-1 text-xs font-medium text-cryo-800 hover:bg-sky-100"
                    >
                      2 hrs (16:00 – 18:00)
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, halfDayStartTime: '09:30', halfDayEndTime: '13:30' })}
                      className="rounded-full border border-sky-200 bg-white px-2.5 py-1 text-xs font-medium text-cryo-800 hover:bg-sky-100"
                    >
                      Morning (09:30 – 13:30)
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, halfDayStartTime: '14:00', halfDayEndTime: '18:00' })}
                      className="rounded-full border border-sky-200 bg-white px-2.5 py-1 text-xs font-medium text-cryo-800 hover:bg-sky-100"
                    >
                      Afternoon (14:00 – 18:00)
                    </button>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">From Time</label>
                  <input
                    type="time"
                    required
                    className="input"
                    value={form.halfDayStartTime}
                    onChange={(e) => setForm({ ...form, halfDayStartTime: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">To Time</label>
                  <input
                    type="time"
                    required
                    className="input"
                    value={form.halfDayEndTime}
                    onChange={(e) => setForm({ ...form, halfDayEndTime: e.target.value })}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Live Available Leave Banner for selected leave type */}
          {selectedBal && (selectedBal.leaveType === 'CASUAL' || selectedBal.leaveType === 'SICK' || selectedBal.leaveType === 'WFH') && (
            <div className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 ${
              selectedBal.eligible && selectedBal.available > 0
                ? 'border-sky-200 bg-sky-50 text-cryo-900'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}>
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {selectedBal.eligible
                    ? `Available ${selectedBal.label}: ${selectedBal.available} day(s) left out of ${selectedBal.allocated}`
                    : `${selectedBal.label} is not available`}
                </p>
                {selectedBal.eligible && (
                  <p className="mt-0.5 opacity-80">
                    Used: {selectedBal.used} · Pending: {selectedBal.pending}
                  </p>
                )}
              </div>
            </div>
          )}

          {form.leaveType !== 'COMPOFF' && (
          <div className={`rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50/90 to-white p-4 grid gap-3 ${isSingleDay ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-cryo-800 mb-1.5">{isSingleDay ? 'Date' : 'Start Date'}</label>
              <input
                type="date"
                required
                className="date-picker-blue"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: isSingleDay ? e.target.value : form.endDate })}
              />
            </div>
            {!isSingleDay && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-cryo-800 mb-1.5">End Date</label>
                <input
                  type="date"
                  required
                  className="date-picker-blue"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </div>
            )}
          </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Reason</label>
            <textarea required rows={3} className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={selectedBal && !selectedBal.eligible} className="btn-primary">Submit Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

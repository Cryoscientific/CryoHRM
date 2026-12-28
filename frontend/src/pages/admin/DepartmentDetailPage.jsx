import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer, Download, Crown, Users, Clock, Coffee, Pencil, ShieldCheck } from 'lucide-react';
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';
import { departmentApi, employeeApi, reportApi } from '../../api/services';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import { Modal, PageLoader, Badge, StatCard, EmptyState } from '../../components/Ui';
import { ReportHeader, COMPANY_NAME, COMPANY_ADDRESS } from '../../components/ReportHeader';
import { downloadCsvFile, printReportPage } from '../../native/fileActions';

function defaultRange() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return { from: `${y}-${m}-01`, to: `${y}-${m}-${d}` };
}

function downloadDeptCsv(report) {
  const lines = [
    [COMPANY_NAME],
    [COMPANY_ADDRESS],
    [`Attendance Sheet for Time Period ${report.periodLabel} - ${report.departmentName}`],
    [],
    ['S.No', 'Employee ID', 'Name', 'Total No. of Days', 'No. of Days Present', 'No. of Days Absent'],
    ...(report.employees || []).map((r) => [
      r.sNo,
      r.employeeId,
      r.isTeamLeader ? `${r.fullName} (Team Leader)` : r.fullName,
      r.totalDays,
      r.presentDays,
      r.absentDays,
    ]),
  ];
  downloadCsvFile(`${report.departmentName.replace(/\s+/g, '_')}_Report_${report.from}_to_${report.to}.csv`, lines);
}

function decimalHoursToHmm(decimal) {
  const totalMins = Math.max(0, Math.round(Number(decimal || 0) * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${h}.${String(m).padStart(2, '0')}`;
}

export function DepartmentDetailPage() {
  const { id } = useParams();
  const { isHrAdmin, isManager } = useAuth();
  const canEditLeadership = isHrAdmin || isManager;
  const initial = defaultRange();
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [allEmployees, setAllEmployees] = useState([]);
  const [leadForm, setLeadForm] = useState({ headEmployeeId: '', managerEmployeeId: '' });
  const [savingLead, setSavingLead] = useState(false);
  const { showToast } = useToast();

  async function openEditLeadership() {
    setLeadForm({
      headEmployeeId: report?.headEmployeeId || '',
      managerEmployeeId: report?.managerEmployeeId || '',
    });
    setEditOpen(true);
    try {
      setAllEmployees(await employeeApi.list());
    } catch {
      // Keep modal usable with manual Employee ID entry
    }
  }

  async function saveLeadership(e) {
    e.preventDefault();
    setSavingLead(true);
    try {
      await departmentApi.update(id, {
        name: report.departmentName,
        headEmployeeId: leadForm.headEmployeeId.trim(),
        managerEmployeeId: leadForm.managerEmployeeId.trim(),
      });
      showToast('Department leadership updated.', 'success');
      setEditOpen(false);
      await load();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update leadership.'), 'error');
    } finally {
      setSavingLead(false);
    }
  }

  async function load() {
    setLoading(true);
    try {
      setReport(await reportApi.department(id, { from, to }));
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load department report.'), 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [id, from, to]);

  if (loading && !report) return <PageLoader />;
  if (!report) return <EmptyState icon={Users} title="Department report unavailable" />;

  const summary = report.summary || {};
  const pieData = (report.attendancePie || []).filter((p) => p.value > 0);
  const chartData = report.memberChartData || [];

  return (
    <div className="space-y-6">
      {/* Top Toolbar (hidden in PDF print) */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/admin" className="btn-secondary px-3 py-2">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-cryo-950">{report.departmentName}</h1>
            <p className="text-xs text-slate-500">
              Team Leader: <strong>{report.headName}</strong> · Manager: <strong>{report.managerName || 'Unassigned'}</strong> · Click any employee row to view their full profile & attendance report.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditLeadership && (
            <button type="button" onClick={openEditLeadership} className="btn-secondary">
              <Pencil className="h-4 w-4" /> Edit Lead / Manager
            </button>
          )}
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="input w-auto" />
          <span className="text-xs text-slate-500 font-medium">to</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input w-auto" />
          <button type="button" onClick={() => downloadDeptCsv(report)} className="btn-secondary">
            <Download className="h-4 w-4" /> CSV
          </button>
          <button type="button" onClick={() => printReportPage(`${report.departmentName}_Attendance_${report.from}_to_${report.to}`)} className="btn-primary">
            <Printer className="h-4 w-4" /> Download PDF
          </button>
        </div>
      </div>

      {/* Department Leadership Display (hidden in PDF print) */}
      <div className="no-print grid gap-4 sm:grid-cols-2">
        <div className="card p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rounded-xl bg-cyan-50 border border-cyan-200 p-2.5 text-cyan-700 shrink-0">
              <Crown className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Team Leader (Step 1 Leave Approver)</p>
              <p className="text-sm font-bold text-cryo-950 truncate">
                {report.headEmployeeId ? `${report.headName} (${report.headEmployeeId})` : 'Unassigned'}
              </p>
            </div>
          </div>
          {canEditLeadership && (
            <button type="button" onClick={openEditLeadership} className="text-xs font-semibold text-sky-700 hover:underline shrink-0">
              Change
            </button>
          )}
        </div>
        <div className="card p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rounded-xl bg-sky-50 border border-sky-200 p-2.5 text-sky-700 shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Manager (Step 2 Final Approver)</p>
              <p className="text-sm font-bold text-cryo-950 truncate">
                {report.managerEmployeeId ? `${report.managerName} (${report.managerEmployeeId})` : 'Unassigned'}
              </p>
            </div>
          </div>
          {canEditLeadership && (
            <button type="button" onClick={openEditLeadership} className="text-xs font-semibold text-sky-700 hover:underline shrink-0">
              Change
            </button>
          )}
        </div>
      </div>

      {/* Printable Formal Report */}
      <div className="card print-area p-6">
        <ReportHeader
          periodLabel={report.periodLabel}
          subjectLabel="Department"
          subjectValue={report.departmentName}
          metaLine={`Team Leader: ${report.headName} · Total Days: ${report.totalWorkingDays}`}
        />

        {(!report.employees || report.employees.length === 0) ? (
          <EmptyState icon={Users} title="No employees assigned to this department" />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-sky-200/80">
            <table className="min-w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-3 text-center w-16">S.No</th>
                  <th className="px-4 py-3">Employee ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3 text-center">Total No. of Days</th>
                  <th className="px-4 py-3 text-center">No. of Days Present</th>
                  <th className="px-4 py-3 text-center">No. of Days Absent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/80">
                {report.employees.map((emp) => (
                  <tr
                    key={emp.employeeId}
                    className={`transition-colors ${
                      emp.isTeamLeader ? 'bg-cyan-50/60 hover:bg-cyan-50' : 'hover:bg-sky-50/50'
                    }`}
                  >
                    <td className="px-4 py-3 text-center font-medium text-slate-600">{emp.sNo}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-cryo-700">
                      <Link to={`/admin/employees/${encodeURIComponent(emp.employeeId)}`} className="hover:underline">
                        {emp.employeeId}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/admin/employees/${encodeURIComponent(emp.employeeId)}`}
                        className="inline-flex items-center gap-2 font-semibold text-cryo-950 hover:text-sky-700 hover:underline"
                      >
                        {emp.fullName}
                        {emp.isTeamLeader && (
                          <Badge tone="cyan"><Crown className="h-3 w-3" /> Team Leader</Badge>
                        )}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        {emp.designation}{emp.joiningDate ? ` · Joined ${emp.joiningDate}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-800">{emp.totalDays}</td>
                    <td className="px-4 py-3 text-center font-bold text-emerald-700">{emp.presentDays}</td>
                    <td className="px-4 py-3 text-center font-bold text-rose-700">{emp.absentDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Analytics KPIs (hidden when downloading/printing PDF report) */}
      <div className="no-print grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Users} label="Department Attendance %" value={`${summary.attendancePct ?? 0}%`} sub={`${summary.totalPresentDays ?? 0} present / ${summary.totalAbsentDays ?? 0} absent`} tone="blue" />
        <StatCard icon={Clock} label="Avg Working Hours" value={summary.avgWorkingHrsLabel || '0.00 hrs'} sub={`${report.totalWorkingDays} days in range`} tone="green" />
        <StatCard icon={Clock} label="Avg Logged-In Time" value={summary.avgLoginTime || '—'} tone="slate" />
        <StatCard icon={Coffee} label="Avg Break Duration" value={`${summary.avgBreakHrsLabel || '0.00'} hrs`} tone="amber" />
      </div>

      {/* Charts: Attendance % Pie + Avg Login Time & Break Duration (hidden when downloading PDF) */}
      <div className="no-print grid gap-6 lg:grid-cols-3">
        <div className="card-hover p-5 flex flex-col">
          <h2 className="text-sm font-bold text-cryo-950">Attendance Percentage</h2>
          <p className="text-xs text-slate-500 mb-3">Present vs Absent ({report.periodLabel})</p>
          {pieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center min-h-[220px] text-xs text-slate-400">No attendance data yet</div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={46} outerRadius={78} paddingAngle={3}>
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: '12px', borderColor: '#bae6fd', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card-hover p-5 lg:col-span-2">
          <h2 className="text-sm font-bold text-cryo-950">Average Logged-In Time & Break Duration</h2>
          <p className="text-xs text-slate-500 mb-4">Both shown in hours (H.MM format, e.g. 8.00 – 8.59 hrs)</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e0f2fe" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#0c4a6e' }} />
                <YAxis tick={{ fontSize: 11, fill: '#0c4a6e' }} tickFormatter={(v) => `${decimalHoursToHmm(v)}`} />
                <Tooltip
                  formatter={(value, name, props) => {
                    if (name === 'Avg Login Time (hrs)') {
                      return [`${props?.payload?.avgLoginLabel || decimalHoursToHmm(value)} hrs`, name];
                    }
                    return [`${props?.payload?.avgBreakLabel || decimalHoursToHmm(value)} hrs`, name];
                  }}
                  contentStyle={{ borderRadius: '12px', borderColor: '#bae6fd', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="avgLoginHour" name="Avg Login Time (hrs)" fill="#0284c7" radius={[6, 6, 0, 0]} />
                <Bar dataKey="avgBreakHour" name="Avg Break (hrs)" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      {/* Assign / Change Team Leader & Manager Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Team Leader & Manager — ${report.departmentName}`}
      >
        <form onSubmit={saveLeadership} className="space-y-4">
          <div>
            <label htmlFor="detailHeadId" className="block text-sm font-medium text-cryo-900 mb-1">
              Team Leader ID <span className="text-xs text-slate-500 font-normal">(auto-promotes to Department Head)</span>
            </label>
            <input
              id="detailHeadId"
              list="dept-detail-emp-options"
              className="input font-mono uppercase"
              placeholder="Leave blank to unassign (e.g., CSS-001)"
              value={leadForm.headEmployeeId}
              onChange={(e) => setLeadForm({ ...leadForm, headEmployeeId: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="detailManagerId" className="block text-sm font-medium text-cryo-900 mb-1">
              Manager ID <span className="text-xs text-slate-500 font-normal">(auto-promotes to Manager)</span>
            </label>
            <input
              id="detailManagerId"
              list="dept-detail-emp-options"
              className="input font-mono uppercase"
              placeholder="Leave blank to unassign (e.g., CSS-002)"
              value={leadForm.managerEmployeeId}
              onChange={(e) => setLeadForm({ ...leadForm, managerEmployeeId: e.target.value })}
            />
          </div>
          <datalist id="dept-detail-emp-options">
            {allEmployees.map((emp) => (
              <option key={emp.id} value={emp.employeeId}>
                {emp.fullName} ({emp.designation || 'Staff'})
              </option>
            ))}
          </datalist>
          <p className="text-xs text-slate-500">
            Leave approval order: <strong>Team Leader (Step 1)</strong> → <strong>Manager (Step 2)</strong>.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={savingLead} className="btn-primary">
              {savingLead ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, LogIn, LogOut, CalendarCheck, CalendarX, CalendarDays, KeyRound, AlertCircle, Coffee } from 'lucide-react';
import { dashboardApi } from '../../api/services';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import { StatCard, PageLoader, StatusBadge, EmptyState, formatMinutes, formatLate, formatTime, formatDate } from '../../components/Ui';

export function EmployeeDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    dashboardApi.me()
      .then(setData)
      .catch((err) => showToast(getErrorMessage(err), 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) return <PageLoader />;
  const today = data.todayAttendance;
  const ms = data.monthlySummary || {};
  const activeMins = data.activeDurationMinutes ?? today?.totalWorkMinutes ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-cryo-950">
            Welcome, {data.profile?.fullName || data.username}
          </h1>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
            <span><strong className="text-cryo-900">Employee ID:</strong> {data.employeeId || '—'}</span>
            <span><strong className="text-cryo-900">Designation:</strong> {data.profile?.designation || '—'}</span>
            <span><strong className="text-cryo-900">Date of Joining:</strong> {formatDate(data.profile?.joiningDate)}</span>
          </div>
        </div>

        <Link to="/employee/password" className="btn-secondary">
          <KeyRound className="h-4 w-4 text-cryo-700" />
          Change Password
        </Link>
      </div>

      {data.mustChangePassword && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <span>You are using the default password. Please change your password for account security.</span>
          </div>
          <Link to="/employee/password" className="text-xs font-semibold text-amber-900 underline shrink-0">
            Update now
          </Link>
        </div>
      )}

      {/* Today's Login Time, Logout Time & Duration Present */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={LogIn}
          label="Today's Login Time"
          value={formatTime(today?.firstCheckIn)}
          sub={today?.lateMinutes > 0 ? `Late by ${formatLate(today.lateMinutes)}` : undefined}
          tone="green"
        />
        <StatCard
          icon={Clock}
          label="Duration Present"
          value={formatMinutes(activeMins)}
          tone="blue"
        />
        <StatCard
          icon={LogOut}
          label="Last Logout Time"
          value={formatTime(today?.lastCheckOut)}
          tone="slate"
        />
        <StatCard
          icon={Coffee}
          label="Break Time Today"
          value={formatMinutes(today?.totalBreakMinutes || 0)}
          tone="amber"
        />
      </div>

      {/* Tomorrow Status & Upcoming Company Holidays */}
      {data.tomorrow && (
        <div className="card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border-l-4 border-l-sky-500">
          <div className="flex items-start gap-3">
            <div className={`rounded-xl p-2.5 shrink-0 ${data.tomorrow.isLeaveDay ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Tomorrow ({formatDate(data.tomorrow.date)})
              </p>
              <p className={`mt-0.5 text-base font-bold ${data.tomorrow.isLeaveDay ? 'text-indigo-800' : 'text-emerald-800'}`}>
                {data.tomorrow.label}
              </p>
            </div>
          </div>
          {data.upcomingHolidays?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {data.upcomingHolidays.map((h) => (
                <span key={h.date} className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-cryo-900">
                  <span className="font-semibold">{formatDate(h.date)}</span>
                  <span className="text-slate-500">·</span>
                  <span>{h.label}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Monthly Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={CalendarCheck} label="Present Days (Month)" value={ms.presentDays ?? 0} tone="green" />
        <StatCard icon={CalendarX} label="Absent Days (Month)" value={ms.absentDays ?? 0} tone="red" />
        <StatCard icon={CalendarDays} label="Approved Leave (Month)" value={ms.leaveDays ?? 0} tone="blue" />
      </div>

      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-sky-100">
          <h2 className="text-sm font-bold text-cryo-950">Recent Attendance History</h2>
        </div>
        {!data.recentHistory?.length ? (
          <EmptyState icon={Clock} title="No attendance records yet" subtitle="Your daily login, logout, and duration will appear here automatically." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Login Time</th>
                  <th className="px-5 py-3">Logout Time</th>
                  <th className="px-5 py-3">Duration Present</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/70">
                {data.recentHistory.map((r) => (
                  <tr key={r.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3 font-medium text-cryo-950">{formatDate(r.date)}</td>
                    <td className="px-5 py-3 text-emerald-700 font-medium">{formatTime(r.firstCheckIn)}</td>
                    <td className="px-5 py-3 text-cryo-700 font-medium">{formatTime(r.lastCheckOut)}</td>
                    <td className="px-5 py-3 font-semibold">{formatMinutes(r.totalWorkMinutes)}</td>
                    <td className="px-5 py-3"><StatusBadge value={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

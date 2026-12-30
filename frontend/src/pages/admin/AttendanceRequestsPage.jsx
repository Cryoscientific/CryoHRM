import React, { useEffect, useState } from 'react';
import { Check, X, Clock } from 'lucide-react';
import { attendanceApi } from '../../api/services';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import { PageLoader, EmptyState, StatusBadge, Badge, formatDate, formatDateTime } from '../../components/Ui';

export function AttendanceRequestsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  async function load() {
    setLoading(true);
    try {
      setItems(await attendanceApi.listRaiseRequests(statusFilter || undefined));
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not load attendance requests.'), 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter]);

  async function decide(rq, approve) {
    const summary = `Employee: ${rq.employeeName || rq.internalEmployeeId}\nDate: ${formatDate(rq.date)}\nGiven Login Time: ${rq.requestedLoginTime}\nRaised At: ${formatDateTime(rq.raisedAt)}`;
    const note = window.prompt(
      `${summary}\n\n${approve ? 'Optional approval note:' : 'Reason for rejection:'}`,
    );
    if (note === null) return;
    try {
      if (approve) await attendanceApi.approveRaiseRequest(rq.id, note);
      else await attendanceApi.rejectRaiseRequest(rq.id, note);
      showToast(approve ? 'Attendance request approved.' : 'Attendance request rejected.', 'success');
      load();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update request.'), 'error');
    }
  }

  const pendingCount = items.filter((r) => r.status === 'PENDING').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-cryo-950">Attendance Requests</h1>
          {pendingCount > 0 && <Badge tone="amber">{pendingCount} pending</Badge>}
        </div>
        <select
          className="input w-auto"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        {loading ? <PageLoader /> : items.length === 0 ? (
          <EmptyState icon={Clock} title="No attendance requests found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3">Employee ID</th>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Given Login Time</th>
                  <th className="px-5 py-3">Raised At</th>
                  <th className="px-5 py-3">Reason</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/70">
                {items.map((rq) => (
                  <tr key={rq.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3 font-mono font-semibold text-cryo-700 whitespace-nowrap">{rq.internalEmployeeId}</td>
                    <td className="px-5 py-3 font-semibold text-cryo-950 whitespace-nowrap">{rq.employeeName || rq.internalEmployeeId}</td>
                    <td className="px-5 py-3 whitespace-nowrap">{formatDate(rq.date)}</td>
                    <td className="px-5 py-3 font-semibold text-cryo-800 whitespace-nowrap">{rq.requestedLoginTime}</td>
                    <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDateTime(rq.raisedAt)}</td>
                    <td className="px-5 py-3 text-slate-600 max-w-xs truncate" title={rq.reason}>{rq.reason}</td>
                    <td className="px-5 py-3"><StatusBadge value={rq.status} /></td>
                    <td className="px-5 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {rq.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => decide(rq, true)}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                          >
                            <Check className="h-3.5 w-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => decide(rq, false)}
                            className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 transition"
                          >
                            <X className="h-3.5 w-3.5" /> Reject
                          </button>
                        </>
                      )}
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
}

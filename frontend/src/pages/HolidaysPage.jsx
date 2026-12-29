import React, { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { PageLoader, EmptyState, Badge, formatDate } from '../components/Ui';

export function HolidaysPage() {
  const [year, setYear] = useState(new Date().getFullYear() >= 2027 ? new Date().getFullYear() : 2027);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    setLoading(true);
    api.get('/holidays', { params: { year } })
      .then((res) => setItems(res.data || []))
      .catch((err) => showToast(getErrorMessage(err, 'Could not load holidays.'), 'error'))
      .finally(() => setLoading(false));
  }, [year]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-cryo-950">Holidays</h1>
        <select
          className="input w-auto"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
        >
          <option value={2026}>2026</option>
          <option value={2027}>2027</option>
          <option value={2028}>2028</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        {loading ? <PageLoader /> : items.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No holidays listed" />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3.5 text-center w-16">S.No</th>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-5 py-3.5">Day</th>
                  <th className="px-5 py-3.5">Holiday</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/80">
                {items.map((h, idx) => (
                  <tr key={h.date} className="hover:bg-sky-50/40 transition-colors">
                    <td className="px-5 py-3 text-center text-slate-500">{idx + 1}</td>
                    <td className="px-5 py-3 font-semibold text-cryo-950 whitespace-nowrap">{formatDate(h.date)}</td>
                    <td className="px-5 py-3 text-slate-600">{h.day}</td>
                    <td className="px-5 py-3">
                      <Badge tone="blue">{h.label}</Badge>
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

import React, { useEffect, useState } from 'react';
import { Receipt, Eye } from 'lucide-react';
import { payslipApi } from '../../api/services';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../api/client';
import { PageLoader, EmptyState } from '../../components/Ui';
import { PayslipViewModal } from '../../components/PayslipViewModal';

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function MyPayslipsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewSlip, setViewSlip] = useState(null);
  const { showToast } = useToast();

  useEffect(() => {
    payslipApi.myList()
      .then(setItems)
      .catch((err) => showToast(getErrorMessage(err, 'Could not load payslips.'), 'error'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className={`space-y-6 ${viewSlip ? 'no-print' : ''}`}>
      <h1 className="text-2xl font-bold text-cryo-950">My Payslips</h1>
      <div className="card overflow-hidden">
        {loading ? <PageLoader /> : items.length === 0 ? (
          <EmptyState icon={Receipt} title="No payslips available yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3">Pay Period</th>
                  <th className="px-5 py-3 text-right">Earnings</th>
                  <th className="px-5 py-3 text-right">Deductions</th>
                  <th className="px-5 py-3 text-right">Net Pay</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/70">
                {items.map((slip) => (
                  <tr key={slip.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3 font-semibold text-cryo-950">{slip.payPeriodLabel}</td>
                    <td className="px-5 py-3 text-right">{formatInr(slip.totalEarnings)}</td>
                    <td className="px-5 py-3 text-right text-rose-700">{formatInr(slip.totalDeductions)}</td>
                    <td className="px-5 py-3 text-right font-bold text-emerald-700">{formatInr(slip.netPay)}</td>
                    <td className="px-5 py-3 text-right">
                      <button type="button" onClick={() => setViewSlip(slip)} className="btn-secondary text-xs px-3 py-1.5">
                        <Eye className="h-3.5 w-3.5" /> View / PDF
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

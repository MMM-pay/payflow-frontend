"use client";

import { useMemo, useState } from 'react';


interface Transaction {
  id: string;
  date: string;
  type: 'deposit' | 'withdrawal' | 'charge';
  amount: number;
  token: string;
  status: 'completed' | 'pending' | 'failed';
  mandateOrPlan: string;
}

interface TransactionHistoryProps {
  transactions: Transaction[];
}

export const TransactionHistory = ({ transactions }: TransactionHistoryProps) => {
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [tokenFilter, setTokenFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const tokens = useMemo(() => {
    const set = new Set(transactions.map((t) => t.token));
    return Array.from(set);
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) {
        return false;
      }
      if (tokenFilter !== 'all' && t.token !== tokenFilter) {
        return false;
      }
      if (startDate && t.date < startDate) {
        return false;
      }
      if (endDate && t.date > endDate) {
        return false;
      }
      return true;
    });
  }, [transactions, typeFilter, tokenFilter, startDate, endDate]);

  const exportToCSV = () => {
    const headers = ['Date', 'Type', 'Amount', 'Token', 'Status', 'Mandate/Plan'];
    const rows = filteredTransactions.map((t) => [
      t.date,
      t.type,
      t.amount,
      t.token,
      t.status,
      `"${t.mandateOrPlan.replace(/"/g, '""')}"`,
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((r) => r.join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'transaction_history.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 items-center justify-between">
        <div className="flex flex-wrap gap-2 items-center">
          <div>
            <label htmlFor="transaction-type-filter" className="block text-xs font-medium text-muted mb-1">Type</label>
            <select
              id="transaction-type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="border border-edge rounded px-2 py-1 text-sm"
            >
              <option value="all">All Types</option>
              <option value="deposit">Deposit</option>
              <option value="withdrawal">Withdrawal</option>
              <option value="charge">Charge</option>
            </select>
          </div>

          <div>
            <label htmlFor="transaction-token-filter" className="block text-xs font-medium text-muted mb-1">Token</label>
            <select
              id="transaction-token-filter"
              value={tokenFilter}
              onChange={(e) => setTokenFilter(e.target.value)}
              className="border border-edge rounded px-2 py-1 text-sm"
            >
              <option value="all">All Tokens</option>
              {tokens.map((tok) => (
                <option key={tok} value={tok}>
                  {tok}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="transaction-start-date" className="block text-xs font-medium text-muted mb-1">Start Date</label>
            <input
              id="transaction-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="border border-edge rounded px-2 py-1 text-sm"
            />
          </div>

          <div>
            <label htmlFor="transaction-end-date" className="block text-xs font-medium text-muted mb-1">End Date</label>
            <input
              id="transaction-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="border border-edge rounded px-2 py-1 text-sm"
            />
          </div>
        </div>

        <button
          onClick={exportToCSV}
          className="btn-primary px-4 py-2 rounded text-sm font-medium "
        >
          Export to CSV
        </button>
      </div>

      <div className="overflow-x-auto border border-edge rounded-lg">
        <table className="min-w-full divide-y divide-edge text-sm">
          <thead className="bg-soft">
            <tr>
              <th className="px-6 py-3 text-left font-medium text-muted uppercase tracking-wider">Date</th>
              <th className="px-6 py-3 text-left font-medium text-muted uppercase tracking-wider">Type</th>
              <th className="px-6 py-3 text-left font-medium text-muted uppercase tracking-wider">Amount</th>
              <th className="px-6 py-3 text-left font-medium text-muted uppercase tracking-wider">Token</th>
              <th className="px-6 py-3 text-left font-medium text-muted uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-left font-medium text-muted uppercase tracking-wider">Mandate/Plan</th>
            </tr>
          </thead>
          <tbody className="bg-surface divide-y divide-edge">
            {filteredTransactions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-4 text-center text-muted">
                  No transactions found.
                </td>
              </tr>
            ) : (
              filteredTransactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="px-6 py-4 whitespace-nowrap text-fg">{tx.date}</td>
                  <td className="px-6 py-4 whitespace-nowrap capitalize text-fg">{tx.type}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-fg">{tx.amount}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-fg">{tx.token}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                        tx.status === 'completed'
                          ? 'bg-accent/10 text-accent'
                          : tx.status === 'pending'
                          ? 'bg-warn/10 text-warn'
                          : 'bg-danger/10 text-danger'
                      }`}
                    >
                      {tx.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-fg">{tx.mandateOrPlan}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

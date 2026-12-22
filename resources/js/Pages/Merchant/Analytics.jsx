import React from 'react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';

export default function Analytics({ auth, cohorts = {}, sizes = {} }) {
    const maxMonths = 12;
    const months = Array.from({ length: maxMonths }, (_, i) => i);

    const getRetentionColor = (percentage) => {
        if (percentage === null || percentage === undefined) return 'transparent';
        const hue = Math.max(0, Math.min(120, (percentage / 100) * 120));
        return `hsl(${hue}, 70%, 85%)`;
    };

    const cohortKeys = Object.keys(cohorts).sort().reverse();

    return (
        <AuthenticatedLayout
            user={auth.user}
            header={<h2 className="font-semibold text-xl text-gray-800 leading-tight">Analytics & Retention</h2>}
        >
            <div className="py-12">
                <div className="max-w-7xl mx-auto sm:px-6 lg:px-8">
                    <div className="bg-white overflow-hidden shadow-sm sm:rounded-lg p-6">
                        <h3 className="text-lg font-medium text-gray-900 mb-4">Subscriber Retention by Signup Cohort</h3>
                        
                        {cohortKeys.length === 0 ? (
                            <p className="text-gray-500">No retention data available yet.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="min-w-full divide-y divide-gray-200 text-sm">
                                    <thead>
                                        <tr>
                                            <th className="px-3 py-3 bg-gray-50 text-left font-medium text-gray-500 uppercase tracking-wider">Cohort</th>
                                            <th className="px-3 py-3 bg-gray-50 text-left font-medium text-gray-500 uppercase tracking-wider">Users</th>
                                            {months.map((m) => (
                                                <th key={m} className="px-3 py-3 bg-gray-50 text-center font-medium text-gray-500 uppercase tracking-wider">
                                                    M{m}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="bg-white divide-y divide-gray-200">
                                        {cohortKeys.map((cohort) => {
                                            const total = sizes[cohort] || 0;
                                            const monthData = cohorts[cohort] || {};

                                            return (
                                                <tr key={cohort}>
                                                    <td className="px-3 py-4 whitespace-nowrap font-medium text-gray-900">
                                                        {cohort}
                                                    </td>
                                                    <td className="px-3 py-4 whitespace-nowrap text-gray-500">
                                                        {total}
                                                    </td>
                                                    {months.map((m) => {
                                                        const active = monthData[m];
                                                        const percentage = total > 0 && active !== undefined ? Math.round((active / total) * 100) : null;

                                                        return (
                                                            <td
                                                                key={m}
                                                                className="px-3 py-4 whitespace-nowrap text-center text-xs font-semibold"
                                                                style={{ backgroundColor: getRetentionColor(percentage) }}
                                                            >
                                                                {percentage !== null ? `${percentage}%` : '-'}
                                                            </td>
                                                        );
                                                    })}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </AuthenticatedLayout>
    );
}

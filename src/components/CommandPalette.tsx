import React, { useEffect, useState } from 'react';


interface Plan {
  id: string;
  name: string;
}

interface Mandate {
  id: string;
  planName?: string;
  plan?: { name?: string };
  merchant?: string;
  merchantName?: string;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  plans?: Plan[];
  mandates?: Mandate[];
  onSelect?: (type: 'plan' | 'mandate', id: string) => void;
}
interface ResultItem {
  id: string;
  title: string;
  subtitle: string;
  type: 'plan' | 'mandate';
  action: () => void;
}

export function CommandPalette({ isOpen, onClose, plans = [], mandates = [], onNavigate }: {
  isOpen: boolean;
  onClose: () => void;
  plans?: any[];
  mandates?: any[];
  onNavigate?: (path: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) {
          onClose();
        } else {
          // open logic handled by parent or state
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const results: ResultItem[] = [
    ...plans.filter(p => (p.name || '').toLowerCase().includes(query.toLowerCase())).map(p => ({
      id: p.id || p.name,
      title: p.name || 'Unnamed Plan',
      subtitle: `Plan • ${p.amount || ''}`,
      type: 'plan' as const,
      action: () => onNavigate ? onNavigate(`/plans/${p.id || ''}`) : null
    })),
    ...mandates.filter(m => 
      (m.planName || '').toLowerCase().includes(query.toLowerCase()) ||
      (m.merchant || m.merchantName || '').toLowerCase().includes(query.toLowerCase())
    ).map(m => ({
      id: m.id || m.mandateId,
      title: m.planName || 'Mandate',
      subtitle: `Mandate • Merchant: ${m.merchant || m.merchantName || 'Unknown'}`,
      type: 'mandate' as const,
      action: () => onNavigate ? onNavigate(`/mandates/${m.id || ''}`) : null
    }))
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div 
        className="w-full max-w-lg bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-3 border-b border-gray-200 dark:border-gray-800">
          <input
            type="text"
            placeholder="Search plans and mandates (Cmd/Ctrl+K)..."
            value={query}
            onChange={e => { setQuery(e.target.value); setSelectedIndex(0); }}
            autoFocus
            className="w-full bg-transparent text-gray-900 dark:text-gray-100 placeholder-gray-400 outline-none px-2"
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">No results found.</div>
          ) : (
            results.map((item, idx) => (
              <div
                key={item.id + idx}
                onClick={item.action}
                className={`p-2 rounded-lg cursor-pointer flex flex-col ${idx === selectedIndex ? 'bg-primary/10 text-primary' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-200'}`}
              >
                <span className="font-medium text-sm">{item.title}</span>
                <span className="text-xs text-gray-500 dark:text-gray-400">{item.subtitle}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

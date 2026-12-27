import React, { useEffect, useState } from 'react';
import { Navbar } from './components/Navbar';

interface Plan {
  id: string;
  name: string;
}

interface Mandate {
  id: string;
  planName: string;
  merchant: string;
}

interface SearchResult {
  type: 'plan' | 'mandate';
  title: string;
  subtitle: string;
  id: string;
}

export function App() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Mock data for search
  const plans: Plan[] = [
    { id: '1', name: 'Standard Plan' },
    { id: '2', name: 'Premium Enterprise Plan' },
  ];

  const mandates: Mandate[] = [
    { id: 'm1', planName: 'Standard Plan', merchant: 'Acme Corp' },
    { id: 'm2', planName: 'Premium Enterprise Plan', merchant: 'Global Logistics' },
  ];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const results: SearchResult[] = [
    ...plans
      .filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
      .map((p) => ({ type: 'plan' as const, title: p.name, subtitle: 'Plan', id: p.id })),
    ...mandates
      .filter(
        (m) =>
          m.merchant.toLowerCase().includes(query.toLowerCase()) ||
          m.planName.toLowerCase().includes(query.toLowerCase())
      )
      .map((m) => ({
        type: 'mandate' as const,
        title: m.merchant,
        subtitle: `Mandate for ${m.planName}`,
        id: m.id,
      })),
  ];

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleModalKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(results.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + results.length) % Math.max(results.length, 1));
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      alert(`Navigating to ${results[selectedIndex].type}: ${results[selectedIndex].title}`);
      setSearchOpen(false);
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <Navbar onOpenSearch={() => setSearchOpen(true)} />
      <main className="max-w-7xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-semibold mb-4">Dashboard</h1>
        <p className="text-gray-600 dark:text-gray-400">
          Welcome back! Use the search bar above or press <kbd className="border px-1 py-0.5 rounded">Cmd+K</kbd> / <kbd className="border px-1 py-0.5 rounded">Ctrl+K</kbd> to find plans and mandates.
        </p>
      </main>

      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/50 backdrop-blur-sm">
          <div
            className="bg-white dark:bg-gray-900 rounded-lg shadow-2xl w-full max-w-lg border border-gray-200 dark:border-gray-800 overflow-hidden"
            onKeyDown={handleModalKeyDown}
          >
            <div className="p-3 border-b border-gray-200 dark:border-gray-800">
              <input
                autoFocus
                type="text"
                placeholder="Search plans and mandates..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-transparent outline-none text-gray-900 dark:text-gray-100 placeholder-gray-400"
              />
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {results.length === 0 ? (
                <div className="p-4 text-center text-sm text-gray-500">No results found.</div>
              ) : (
                results.map((res, idx) => (
                  <div
                    key={res.id + idx}
                    onClick={() => {
                      alert(`Navigating to ${res.type}: ${res.title}`);
                      setSearchOpen(false);
                    }}
                    className={`px-3 py-2 rounded-md cursor-pointer flex flex-col ${
                      selectedIndex === idx
                        ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-900 dark:text-blue-200'
                        : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-200'
                    }`}
                  >
                    <span className="font-medium text-sm">{res.title}</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">{res.subtitle}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

import React, { useEffect, useState } from 'react';

interface NavbarProps {
  onOpenSearch: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenSearch }) => {
  const [isDark, setIsDark] = useState<boolean>(false);

  useEffect(() => {
    const root = document.documentElement;
    setIsDark(root.classList.contains('dark'));
  }, []);

  const toggleTheme = () => {
    const root = document.documentElement;
    if (root.classList.contains('dark')) {
      root.classList.remove('dark');
      localStorage.setItem('theme', 'light');
      localStorage.setItem('payflow_theme', 'light');
      setIsDark(false);
    } else {
      root.classList.add('dark');
      localStorage.setItem('theme', 'dark');
      localStorage.setItem('payflow_theme', 'dark');
      setIsDark(true);
    }
  };

  return (
    <nav className="border-b border-gray-200 dark:border-gray-800 px-4 py-3 flex items-center justify-between bg-white dark:bg-gray-900 sticky top-0 z-30">
      <div className="flex items-center space-x-4">
        <span className="font-bold text-lg">App</span>
        <button
          onClick={onOpenSearch}
          className="flex items-center space-x-2 text-sm text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-md hover:bg-gray-200 dark:hover:bg-gray-700 transition"
        >
          <span>Search plans or mandates...</span>
          <kbd className="bg-white dark:bg-gray-900 px-1.5 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-700">
            ⌘K
          </kbd>
        </button>
      </div>
      <div className="flex items-center space-x-2">
        <button
          onClick={toggleTheme}
          className="p-2 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
          aria-label="Toggle dark mode"
        >
          {isDark ? '☀️' : '🌙'}
        </button>
      </div>
    </nav>
  );
};

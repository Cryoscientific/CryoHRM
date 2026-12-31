import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

function isInternEmp(emp) {
  if (!emp) return false;
  if (emp.employmentType === 'INTERN') return true;
  const d = (emp.designation || '').toLowerCase();
  return d.includes('trainee') || d.includes('intern');
}

function formatEmpLabel(emp, showInternTag = true) {
  if (!emp) return '';
  const tag = showInternTag && isInternEmp(emp) ? ' (Intern)' : '';
  return `${emp.employeeId} — ${emp.fullName}${tag}`;
}

/**
 * Reusable searchable employee selector dropdown.
 * Users can type an employee name, ID, email, or designation and pick from matching results.
 */
export function EmployeeSearchSelect({
  employees = [],
  value = '',
  onChange,
  placeholder = 'Type employee name or ID...',
  required = false,
  allowClear = true,
  allOptionLabel = '',
  showInternTag = true,
  className = '',
}) {
  const containerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedEmp = useMemo(
    () => employees.find((e) => e.employeeId === value) || null,
    [employees, value]
  );

  // Sync displayed text when value changes externally
  useEffect(() => {
    if (!open) {
      setQuery(selectedEmp ? formatEmpLabel(selectedEmp, showInternTag) : '');
    }
  }, [selectedEmp, open, showInternTag]);

  // Close on outside click
  useEffect(() => {
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setQuery(selectedEmp ? formatEmpLabel(selectedEmp, showInternTag) : '');
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [selectedEmp, showInternTag]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // If input currently matches the exact selected label, show full list so user can switch easily
    if (!q || (selectedEmp && query === formatEmpLabel(selectedEmp, showInternTag))) {
      return employees;
    }
    return employees.filter((e) =>
      (e.fullName || '').toLowerCase().includes(q)
      || (e.employeeId || '').toLowerCase().includes(q)
      || (e.email || '').toLowerCase().includes(q)
      || (e.designation || '').toLowerCase().includes(q)
    );
  }, [employees, query, selectedEmp, showInternTag]);

  function handleSelect(empId) {
    const emp = employees.find((e) => e.employeeId === empId) || null;
    onChange(empId);
    setQuery(emp ? formatEmpLabel(emp, showInternTag) : '');
    setOpen(false);
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative">
        <Search className="pointer-events-none h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          className="input pl-9 pr-8"
          placeholder={allOptionLabel && !value ? allOptionLabel : placeholder}
          value={query}
          required={required && !value}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              setQuery(selectedEmp ? formatEmpLabel(selectedEmp, showInternTag) : '');
            } else if (e.key === 'Enter' && open && filtered.length > 0) {
              e.preventDefault();
              handleSelect(filtered[0].employeeId);
            }
          }}
        />
        {allowClear && (value || query) && (
          <button
            type="button"
            aria-label="Clear selection"
            onClick={() => {
              onChange('');
              setQuery('');
              setOpen(false);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-sky-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <ul className="absolute z-40 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-sky-200 bg-white py-1 shadow-lg">
          {allOptionLabel && (
            <li>
              <button
                type="button"
                onClick={() => handleSelect('')}
                className={`w-full px-3.5 py-2 text-left text-xs font-semibold hover:bg-sky-50 ${
                  value === '' ? 'bg-sky-50 text-cryo-800' : 'text-slate-600'
                }`}
              >
                {allOptionLabel}
              </button>
            </li>
          )}
          {filtered.length === 0 ? (
            <li className="px-3.5 py-2.5 text-xs text-slate-500">No matching employees found.</li>
          ) : (
            filtered.map((emp) => {
              const active = emp.employeeId === value;
              return (
                <li key={emp.id || emp.employeeId}>
                  <button
                    type="button"
                    onClick={() => handleSelect(emp.employeeId)}
                    className={`w-full px-3.5 py-2 text-left text-xs hover:bg-sky-50 flex items-center justify-between gap-2 ${
                      active ? 'bg-sky-50 text-cryo-900 font-semibold' : 'text-slate-800'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-mono font-semibold text-cryo-700">{emp.employeeId}</span>
                      {' — '}
                      <span>{emp.fullName}</span>
                    </span>
                    {showInternTag && isInternEmp(emp) && (
                      <span className="shrink-0 rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        Intern
                      </span>
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

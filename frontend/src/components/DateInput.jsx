import React from 'react';
import { Calendar } from 'lucide-react';
import { formatDate } from '../services/api';

export default function DateInput({ value, onChange, className = '', showIcon = true, ...props }) {
  return (
    <div className="relative flex items-center">
      <input
        type="text"
        readOnly
        tabIndex={-1}
        value={value ? formatDate(value) : ''}
        placeholder="dd-mm-yyyy"
        className={`${className} ${showIcon ? 'pr-9' : ''}`}
      />
      {showIcon && (
        <Calendar className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
      )}
      <input
        type="date"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          try { e.currentTarget.showPicker?.(); } catch {}
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        {...props}
      />
    </div>
  );
}

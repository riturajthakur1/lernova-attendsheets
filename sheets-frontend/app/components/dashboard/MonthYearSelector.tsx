'use client';
import React, { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import ModalLayer from '../ModalLayer';
import './month-year-selector.css';

interface MonthRange { startMonth: number; startYear: number; endMonth: number; endYear: number }
interface MonthYearSelectorProps extends MonthRange {
  currentMonth: number; currentYear: number;
  onMonthChange: (month: number) => void;
  onYearChange: (year: number) => void;
  onRangeChange: (range: MonthRange) => void;
}
const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const monthValue = (month: number, year: number) => `${year}-${String(month + 1).padStart(2, '0')}`;
const parseMonth = (value: string) => {
  if (!/^\d{4}-\d{2}$/.test(value)) return null;
  const [year, month] = value.split('-').map(Number);
  return year >= 1900 && year <= 9999 && month >= 1 && month <= 12 ? { year, month: month - 1 } : null;
};

export function MonthYearSelector({ currentMonth, currentYear, startMonth, startYear, endMonth, endYear, onRangeChange }: MonthYearSelectorProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'single' | 'range'>('single');
  const [month, setMonth] = useState(currentMonth);
  const [year, setYear] = useState(String(currentYear));
  const [from, setFrom] = useState(monthValue(startMonth, startYear));
  const [to, setTo] = useState(monthValue(endMonth, endYear));
  const id = useId();
  const numericYear = /^\d{4}$/.test(year) ? Number(year) : NaN;
  const validYear = numericYear >= 1900 && numericYear <= 9999;
  const start = parseMonth(from), end = parseMonth(to);
  const validRange = !!start && !!end && from <= to;
  const valid = mode === 'single' ? validYear : validRange;
  const label = startMonth === endMonth && startYear === endYear ? `${months[startMonth]} ${startYear}` : `${months[startMonth].slice(0, 3)} ${startYear} – ${months[endMonth].slice(0, 3)} ${endYear}`;
  const count = start && end ? (end.year - start.year) * 12 + end.month - start.month + 1 : 0;
  function show() {
    setMode(startMonth === endMonth && startYear === endYear ? 'single' : 'range');
    setMonth(currentMonth); setYear(String(currentYear));
    setFrom(monthValue(startMonth, startYear)); setTo(monthValue(endMonth, endYear)); setOpen(true);
  }
  function apply() {
    if (!valid) return;
    onRangeChange(mode === 'single' ? { startMonth: month, startYear: numericYear, endMonth: month, endYear: numericYear } : { startMonth: start!.month, startYear: start!.year, endMonth: end!.month, endYear: end!.year });
    setOpen(false);
  }
  function quick(offset: number, wholeYear = false) {
    const today = new Date(); const now = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    if (wholeYear) { setMode('range'); setFrom(monthValue(0, now.getFullYear())); setTo(monthValue(11, now.getFullYear())); }
    else { setMode('single'); setMonth(now.getMonth()); setYear(String(now.getFullYear())); }
  }
  return <>
    <button type="button" className="class-period-trigger" onClick={show} aria-haspopup="dialog" aria-expanded={open} aria-label={`Choose attendance months: ${label}`}><CalendarDays size={17}/><span>{startMonth === endMonth && startYear === endYear ? `${months[startMonth].slice(0, 3)} ${startYear}` : label}</span><ChevronDown size={14}/></button>
    {/* Keep the dialog outside toolbar descendant rules; top-layer positioning alone
        does not isolate a native dialog from its ancestors' CSS. */}
    {open && createPortal(<ModalLayer onClose={() => setOpen(false)} labelledBy={`${id}-title`}>
      <div className="fixed inset-0 class-period-overlay" onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
        <form className="class-period-panel lernova-modal-surface" onSubmit={event => { event.preventDefault(); apply(); }}>
          <header><div><h2 id={`${id}-title`}>Attendance period</h2></div><button type="button" className="class-period-icon" aria-label="Close month picker" onClick={() => setOpen(false)}><X size={18}/></button></header>
          <div className="class-period-body">
            <div className="class-period-modes" role="group" aria-label="Selection mode"><button type="button" aria-pressed={mode === 'single'} onClick={() => setMode('single')}>Single month</button><button type="button" aria-pressed={mode === 'range'} onClick={() => setMode('range')}>Month range</button></div>
            {mode === 'single' ? <>
              <div className="class-period-year"><button type="button" className="class-period-icon" aria-label="Previous year" disabled={!validYear || numericYear <= 1900} onClick={() => setYear(String(numericYear - 1))}><ChevronLeft size={18}/></button><input aria-label="Year" inputMode="numeric" maxLength={4} value={year} onChange={event => setYear(event.target.value.replace(/\D/g, ''))}/><button type="button" className="class-period-icon" aria-label="Next year" disabled={!validYear || numericYear >= 9999} onClick={() => setYear(String(numericYear + 1))}><ChevronRight size={18}/></button></div>
              <div className="class-period-months" role="group" aria-label="Month">{months.map((name, index) => <button type="button" key={name} aria-label={name} aria-pressed={month === index} onClick={() => setMonth(index)}>{name.slice(0, 3)}{month === index && <Check size={13}/>}</button>)}</div>
            </> : <div className="class-period-range"><label>From<input type="month" min="1900-01" max="9999-12" value={from} onInput={event => setFrom(event.currentTarget.value)}/></label><label>To<input type="month" min={from || '1900-01'} max="9999-12" value={to} onInput={event => setTo(event.currentTarget.value)}/></label><p>Includes both the start and end month.</p></div>}
            {!valid && <p className="class-period-error" role="alert">{mode === 'single' ? 'Enter a year between 1900 and 9999.' : !start || !end ? 'Choose a valid start and end month.' : 'End month must be on or after the start month.'}</p>}
            <div className="class-period-shortcuts" aria-label="Quick periods"><button type="button" onClick={() => quick(0)}>This month</button><button type="button" onClick={() => quick(-1)}>Last month</button><button type="button" onClick={() => quick(0, true)}>This year</button></div>
            {mode === 'range' && <div className="class-period-summary" aria-live="polite"><CalendarDays size={16}/><span>{valid ? `${months[start!.month].slice(0, 3)} ${start!.year} – ${months[end!.month].slice(0, 3)} ${end!.year}` : 'Select a valid period'}{mode === 'range' && valid && <small>{count} {count === 1 ? 'month' : 'months'} selected</small>}</span></div>}
          </div>
          <footer><button type="button" onClick={() => setOpen(false)}>Cancel</button><button type="submit" className="primary" disabled={!valid}>Apply period <Check size={15}/></button></footer>
        </form>
      </div>
    </ModalLayer>, document.body)}
  </>;
}

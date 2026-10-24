'use client';
import { useState } from 'react';
import ModalLayer from '../ModalLayer';
import { ArrowLeft, ArrowRight, Check, FileSpreadsheet, Upload, X, AlertTriangle } from 'lucide-react';
import { Class, Student } from '@/types';

interface Props { activeClass: Class; onClose: () => void; onSave: (value: Class) => Promise<boolean>; onUpdate: (value: Class) => void }
export function RosterImport({ activeClass, onClose, onSave, onUpdate }: Props) {
  const [spreadsheet, setSpreadsheet] = useState<typeof import('xlsx') | null>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [nameColumn, setNameColumn] = useState('');
  const [rollColumn, setRollColumn] = useState('');
  const [emailColumn, setEmailColumn] = useState('');
  const [dateColumn,setDateColumn]=useState('');
  const [statusColumn,setStatusColumn]=useState('');
  const [stage, setStage] = useState<'upload' | 'map' | 'validate'>('upload');
  const [skipInvalid, setSkipInvalid] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const columns = Object.keys(rows[0] || {});
  const pick = (value: unknown) => String(value ?? '').trim().slice(0, 300);
  const attendanceDate = (value:unknown) => {
    if (typeof value === 'number') { const date=spreadsheet?.SSF.parse_date_code(value); return date?`${date.y}-${String(date.m).padStart(2,'0')}-${String(date.d).padStart(2,'0')}`:''; }
    const raw=String(value??'').trim();
    const parts=/^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(raw);
    const normalized=parts?`${parts[3]}-${parts[2]}-${parts[1]}`:raw;
    const date=new Date(normalized+'T12:00:00Z');
    return /^\d{4}-\d{2}-\d{2}$/.test(normalized)&&!Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===normalized?normalized:'';
  };
  const attendanceStatus=(value:unknown):'P'|'A'|'L'|null=>({P:'P',PRESENT:'P',A:'A',ABSENT:'A',L:'L',LATE:'L'} as Record<string,'P'|'A'|'L'>)[String(value??'').trim().toUpperCase()]||null;
  const seenRolls = new Set(activeClass.students.map(student => student.rollNo));
  const errors = rows.flatMap((row, index) => {
    const name = pick(row[nameColumn]);
    const roll = rollColumn ? pick(row[rollColumn]) : '';
    const duplicate = !!roll && seenRolls.has(roll);
    if (roll) seenRolls.add(roll);
    const invalidDate=dateColumn&&!attendanceDate(row[dateColumn]);
    const invalidStatus=statusColumn&&!attendanceStatus(row[statusColumn]);
    const invalidName=name.length>160;
    return !name || invalidName || duplicate || invalidDate || invalidStatus ? [{ index, row: index + 2, value: invalidDate?pick(row[dateColumn]):invalidStatus?pick(row[statusColumn]):name||'(empty)', message: !name ? 'Student name is required.' : invalidName ? 'Student name must not exceed 160 characters.' : duplicate ? 'Roll number must be unique.' : invalidDate ? 'Invalid attendance date. Use YYYY-MM-DD or DD-MM-YYYY.' : 'Attendance status must be Present, Absent, Late, P, A or L.' }] : [];
  });
  const invalidIndices = new Set(errors.map(error => error.index));
  const validRows = rows.filter((_, index) => !invalidIndices.has(index));
  async function load(file: File | undefined) {
    if (!file) return;
    setError('');
    if (file.size > 5 * 1024 * 1024) { setError('Choose a file smaller than 5 MB.'); return; }
    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) { setError('Choose a CSV or Excel roster.'); return; }
    try {
      let parsed: Record<string, unknown>[];
      if (/\.csv$/i.test(file.name)) {
        const { default: Papa } = await import('papaparse');
        parsed = Papa.parse<Record<string, unknown>>(await file.text(), { header: true, skipEmptyLines: true }).data;
      } else {
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(await file.arrayBuffer(), { sheetRows: 10002, cellFormula: false, cellHTML: false });
        parsed = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: '' });
        setSpreadsheet(XLSX);
      }
      if (!parsed.length || parsed.length > 10000) throw new Error('Import between 1 and 10,000 rows. Your plan limits also apply.');
      const keys = Object.keys(parsed[0]);
      const detect = (pattern: RegExp) => keys.find(key => pattern.test(key)) || '';
      setNameColumn(detect(/^(name|student.?name|full.?name)$/i));
      setRollColumn(detect(/^(roll.?no|roll.?number|admission.?no|student.?id)$/i));
      setEmailColumn(detect(/^(email|e-mail|email.?address)$/i));
      setDateColumn(detect(/^(date|attendance.?date)$/i));
      setStatusColumn(detect(/^(status|attendance.?status)$/i));
      setRows(parsed); setFileName(file.name); setStage('map');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to read this roster. Please check the file.'); }
  }
  async function downloadErrors() {
    try {
    const { default: Papa } = await import('papaparse');
    const csv = Papa.unparse(errors.map(({ row, value, message }) => ({ Row: row, Value: value, Error: message })), { escapeFormulae: true });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); const link = document.createElement('a'); link.href = url; link.download = 'roster-errors.csv'; link.click(); URL.revokeObjectURL(url);
    } catch { setError('Unable to download the validation errors. Please try again.'); }
  }
  async function save() {
    setBusy(true); setError('');
    try {
      const incoming: Student[] = validRows.map((row, index) => ({ id: Date.now() + index, name: pick(row[nameColumn]), rollNo: rollColumn ? pick(row[rollColumn]) : '', ...(emailColumn ? { email: pick(row[emailColumn]) } : {}), attendance: dateColumn&&statusColumn ? {[attendanceDate(row[dateColumn])]:attendanceStatus(row[statusColumn])!} : {} }));
      const updated: Class = { ...activeClass, students: [...activeClass.students, ...incoming] };
      if (!await onSave(updated)) throw new Error('The roster could not be saved. Check the error above and try again.');
      onUpdate(updated); onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to import roster.'); }
    finally { setBusy(false); }
  }
  return <ModalLayer onClose={onClose} closeDisabled={busy} labelledBy="roster-import-title"><div className="classroom-import-overlay"><section className="classroom-import-dialog">
    <header><div><h2 id="roster-import-title">{stage === 'validate' ? 'Validate import data' : 'Import students from CSV / Excel'}</h2><p>{stage === 'validate' ? 'Review the validation results before importing.' : `Add students to ${activeClass.name}. Existing attendance is preserved.`}</p></div><button aria-label="Close import" onClick={onClose} disabled={busy}><X size={20}/></button></header>
    <div className="classroom-import-body"><ol className="classroom-import-steps">{['Upload file', 'Map columns', 'Validate', 'Import'].map((label, index) => { const current = stage === 'upload' ? 0 : stage === 'map' ? 1 : 2; return <li key={label} className={index <= current ? 'current' : ''}><span>{index < current ? <Check size={14}/> : index + 1}</span>{label}</li>; })}</ol>
    {error && <div className="classroom-error" role="alert">{error}</div>}
    {stage === 'upload' ? <label className="classroom-upload-zone"><Upload size={32}/><strong>Upload your student roster</strong><span>Choose a CSV or Excel file, up to 5 MB.</span><input type="file" accept=".csv,.xlsx,.xls" onChange={event => void load(event.target.files?.[0])}/><em>Choose file</em></label> : <>
      <div className="classroom-import-file"><FileSpreadsheet size={28}/><div><strong>{fileName}</strong><small>{rows.length} rows · {activeClass.name}</small></div><label>Change file<input type="file" accept=".csv,.xlsx,.xls" onChange={event => void load(event.target.files?.[0])}/></label></div>
      {stage === 'map' ? <><h3>Map columns</h3><p className="classroom-muted">Select which columns match the student details.</p><div className="classroom-import-mapping">{[{ label: 'Student name', value: nameColumn, set: setNameColumn, required: true }, { label: 'Roll number', value: rollColumn, set: setRollColumn }, { label: 'Email address', value: emailColumn, set: setEmailColumn },{label:'Attendance date (optional)',value:dateColumn,set:setDateColumn},{label:'Attendance status (optional)',value:statusColumn,set:setStatusColumn}].map(field => <label key={field.label}>{field.label}{field.required && ' *'}<select value={field.value} onChange={event => field.set(event.target.value)}><option value="">{field.required ? 'Select a column' : 'Do not import'}</option>{columns.map(column => <option key={column} value={column}>{column}</option>)}</select></label>)}</div>{(!!dateColumn!==!!statusColumn)&&<div className="classroom-error">Map both attendance date and attendance status, or leave both unmapped.</div>}<h3>Preview (first 4 rows)</h3><div className="classroom-import-table"><table><thead><tr><th>Student name</th><th>Roll number</th><th>Email address</th>{dateColumn&&<th>Attendance date</th>}{statusColumn&&<th>Attendance status</th>}</tr></thead><tbody>{rows.slice(0, 4).map((row, index) => <tr key={index}><td>{pick(row[nameColumn]) || '—'}</td><td>{pick(row[rollColumn]) || '—'}</td><td>{pick(row[emailColumn]) || '—'}</td>{dateColumn&&<td>{attendanceDate(row[dateColumn])||pick(row[dateColumn])||'—'}</td>}{statusColumn&&<td>{attendanceStatus(row[statusColumn])||pick(row[statusColumn])||'—'}</td>}</tr>)}</tbody></table></div></> : <>
      <div className="classroom-import-counts"><div><Check/><strong>{validRows.length}</strong><span>Valid rows</span></div><div className={errors.length ? 'errors' : ''}><AlertTriangle/><strong>{errors.length}</strong><span>Rows with errors</span></div><div><FileSpreadsheet/><strong>{rows.length}</strong><span>Total rows</span></div></div>
      {errors.length ? <><div className="classroom-import-table-heading"><h3>Errors ({errors.length})</h3><button onClick={downloadErrors}>Download errors</button></div><div className="classroom-import-table"><table><thead><tr><th>Row no.</th><th>Source value</th><th>Error message</th></tr></thead><tbody>{errors.map(row => <tr key={row.index}><td>{row.row}</td><td>{row.value}</td><td>{row.message}</td></tr>)}</tbody></table></div><label className="classroom-import-skip"><input type="checkbox" checked={skipInvalid} onChange={event => setSkipInvalid(event.target.checked)}/>Skip invalid rows and import only valid data ({validRows.length} rows)</label></> : <div className="classroom-import-valid"><Check size={20}/>All rows are ready to import. Your plan limits are checked when you save.</div>}
      </>}
    </>}
    </div><footer><button onClick={() => stage === 'upload' ? onClose() : setStage(stage === 'validate' ? 'map' : 'upload')} disabled={busy}><ArrowLeft size={15}/>Back</button>{stage === 'map' && <button className="primary" disabled={!nameColumn||!!dateColumn!==!!statusColumn} onClick={() => setStage('validate')}>Validate import<ArrowRight size={15}/></button>}{stage === 'validate' && <button className="primary" disabled={busy || !validRows.length || (!!errors.length && !skipInvalid)} onClick={() => void save()}><Upload size={15}/>{busy ? 'Importing…' : 'Import students'}</button>}</footer>
  </section></div></ModalLayer>;
}

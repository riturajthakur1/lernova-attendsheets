"use client";
import { useState } from "react";
import { ArrowRight, BookOpen, CheckCircle2 } from "lucide-react";
import { workspaceApi } from "@/lib/workspace-api";
import type { WorkspaceRecord as Row } from "@/types/workspace";

export default function StudentClassJoin({ token, complete }: { token: string | null; complete: () => void }) {
  const [code, setCode] = useState("");
  const [target, setTarget] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [roll, setRoll] = useState("");
  const [custom, setCustom] = useState<Record<string, string>>({});
  const columns = Array.isArray(target?.custom_columns) ? target.custom_columns as Row[] : [];
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (!target) setTarget(await workspaceApi<Row>("/enterprise/classes/lookup", token, { method: "POST", body: JSON.stringify({ code }) }));
      else { await workspaceApi("/enterprise/classes/join", token, { method: "POST", body: JSON.stringify({ code, rollNo: roll, custom_fields: custom }) }); complete(); }
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to join this class."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="ref-join-form"><p className="ws-muted">Enter the Class Code shared by your teacher. You can join classes in your linked teacher or institution workspace.</p>{error&&<div className="ws-notice error" role="alert">{error}</div>}<label className="ws-field"><span>Class Code</span><div className="ref-code-input"><BookOpen size={20}/><input required maxLength={60} value={code} disabled={!!target||busy} onChange={e=>setCode(e.target.value)} placeholder="Enter Class Code"/></div></label>{target&&<><div className="ws-notice"><CheckCircle2 size={18}/><div><strong>{String(target.name)}</strong><br/>{String(target.teacher_name)}</div></div><label className="ws-field"><span>Roll / admission number</span><input required maxLength={80} value={roll} onChange={e=>setRoll(e.target.value)}/></label>{columns.map(column=><label className="ws-field" key={String(column.id)}><span>{String(column.label||column.id)}{column.requiredOnEnrollment?' *':''}</span>{column.type==='select'?<select required={!!column.requiredOnEnrollment} value={custom[String(column.id)]||''} onChange={e=>setCustom({...custom,[String(column.id)]:e.target.value})}><option value="">Select an option</option>{(Array.isArray(column.options)?column.options:[]).map(option=><option key={String(option)}>{String(option)}</option>)}</select>:<input maxLength={300} type={column.type==='number'?'number':'text'} required={!!column.requiredOnEnrollment} value={custom[String(column.id)]||''} onChange={e=>setCustom({...custom,[String(column.id)]:e.target.value})}/>}</label>)}</>}<div className="ws-dialog-footer">{target&&<button className="ws-button" type="button" disabled={busy} onClick={()=>{setTarget(null);setError('');}}>Use another code</button>}<button className="ws-button primary" disabled={busy}>{busy?'Please wait…':target?'Join class':'Verify Class Code'}<ArrowRight size={15}/></button></div></form>;
}

"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { AlertCircle, ArrowRight, BookOpen, CalendarDays, Camera, Check, CheckCircle2, Clock3, Info, LoaderCircle, QrCode, ShieldCheck, Smartphone, X } from "lucide-react";
import type { Html5Qrcode } from "html5-qrcode";
import { authRequest } from "@/lib/auth-context-email";
import ModalLayer from "./ModalLayer";
import "./StudentQRScanner.css";

interface ClassInfo { classid: string | number; classname: string; teachername?: string; context?: string }
interface StudentQRScannerProps { onClose: () => void; classes: ClassInfo[] }
type Phase = "idle" | "starting" | "scanning" | "processing" | "success" | "error";
interface ScanResult {
  success: boolean; message?: string; class_name?: string; session_number?: number; session_name?: string;
  date?: string; marked_at?: string; start_time?: string; end_time?: string; device_name?: string;
}
interface Confirmation extends ScanResult { confirmedClass: string; confirmedDate: string }

async function releaseCamera(engine: Html5Qrcode | null) {
  if (!engine) return;
  try { if (engine.isScanning) await engine.stop(); } catch { /* The engine may already be stopping. */ }
  try { engine.clear(); } catch { /* Its DOM host may have unmounted. */ }
}

function displayDate(value?: string) {
  if (!value) return "";
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
function displayTime(value?: string) {
  if (!value) return "";
  if (/^\d{2}:\d{2}/.test(value)) {
    const [hour, minute] = value.split(":").map(Number);
    return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function StudentQRScanner({ onClose, classes }: StudentQRScannerProps) {
  const [selectedId, setSelectedId] = useState("");
  const [choosingClass, setChoosingClass] = useState(true);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const engineRef = useRef<Html5Qrcode | null>(null);
  const mountedRef = useRef(false);
  const busyRef = useRef(false);
  const openingRef = useRef(false);
  const attemptRef = useRef(0);
  const selectedRef = useRef<ClassInfo | undefined>(undefined);
  const scannerId = `lernova-student-scanner-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const selectedClass = classes.find(cls => String(cls.classid) === selectedId);
  const cameraOn = phase === "scanning" || phase === "processing";
  const working = phase === "starting" || phase === "processing";

  useEffect(() => { selectedRef.current = selectedClass; }, [selectedClass]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      attemptRef.current += 1;
      const engine = engineRef.current;
      engineRef.current = null;
      void releaseCamera(engine);
    };
  }, []);

  const stopCamera = useCallback(async () => {
    attemptRef.current += 1;
    busyRef.current = false;
    const engine = engineRef.current;
    engineRef.current = null;
    await releaseCamera(engine);
    if (mountedRef.current) setPhase("idle");
  }, []);

  const scanned = useCallback(async (decodedText: string) => {
    if (busyRef.current || !mountedRef.current) return;
    busyRef.current = true;
    const attempt = attemptRef.current;
    const engine = engineRef.current;
    try { engine?.pause(true); } catch { /* A frame may arrive while the camera is stopping. */ }
    setPhase("processing");
    setError("");
    try {
      let parsed: unknown;
      try { parsed = JSON.parse(decodedText); } catch { throw new Error("This is not a classroom QR code. Ask your teacher to display the current attendance QR."); }
      if (decodedText.length > 4096 || !parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("This QR code is not valid for attendance.");
      const qr = parsed as Record<string, unknown>;
      if ((typeof qr.class_id !== "string" && typeof qr.class_id !== "number") || typeof qr.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(qr.date) || typeof qr.code !== "string" || !qr.code) throw new Error("This QR code is not valid for attendance.");
      const currentClass = selectedRef.current;
      if (!currentClass || String(qr.class_id) !== String(currentClass.classid)) throw new Error("This QR code belongs to a different class. Choose that class before scanning again.");
      // One submission per user-initiated scan. Never retry a potentially committed write.
      const data = await authRequest<ScanResult>("/qr/scan", { method: "POST", body: JSON.stringify({ class_id: String(qr.class_id), qr_code: decodedText }) });
      if (!data.success) throw new Error(data.message || "Attendance could not be confirmed. Ask your teacher to check your record.");
      await releaseCamera(engine);
      if (engineRef.current === engine) engineRef.current = null;
      if (!mountedRef.current || attempt !== attemptRef.current) return;
      setConfirmation({ ...data, confirmedClass: data.class_name || currentClass.classname, confirmedDate: data.date || qr.date });
      setPhase("success");
    } catch (failure) {
      await releaseCamera(engine);
      if (engineRef.current === engine) engineRef.current = null;
      if (!mountedRef.current || attempt !== attemptRef.current) return;
      const message = failure instanceof Error ? failure.message : "The QR code could not be verified. Please try again.";
      setError(/timed out/i.test(message) ? "We could not confirm whether attendance was saved. Ask your teacher to check your record before scanning again." : message);
      setPhase("error");
    }
  }, []);

  const startCamera = async () => {
    if (!selectedClass || working || cameraOn || openingRef.current) return;
    openingRef.current = true;
    const attempt = ++attemptRef.current;
    busyRef.current = false;
    selectedRef.current = selectedClass;
    setConfirmation(null);
    setError("");
    setPhase("starting");
    const previous = engineRef.current;
    engineRef.current = null;
    await releaseCamera(previous);
    if (!mountedRef.current || attempt !== attemptRef.current) return;
    let engine: Html5Qrcode | null = null;
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (!mountedRef.current || attempt !== attemptRef.current) return;
      engine = new Html5Qrcode(scannerId, { verbose: false });
      engineRef.current = engine;
      // Camera permission is requested only after the student presses the camera button.
      await engine.start({ facingMode: "environment" }, { fps: 12, aspectRatio: 1, qrbox: (width, height) => { const size = Math.max(80, Math.floor(Math.min(width, height, 360) * .74)); return { width: size, height: size }; } }, value => { if (attempt === attemptRef.current) void scanned(value); }, () => {});
      if (!mountedRef.current || attempt !== attemptRef.current) { await releaseCamera(engine); return; }
      if (!busyRef.current) setPhase("scanning");
    } catch {
      await releaseCamera(engine);
      if (engineRef.current === engine) engineRef.current = null;
      if (!mountedRef.current || attempt !== attemptRef.current) return;
      setError("Camera access is unavailable. Allow camera access in your browser’s site settings, check that another app is not using it, then try again.");
      setPhase("error");
    } finally {
      openingRef.current = false;
    }
  };

  if (choosingClass) return <ModalLayer onClose={onClose} labelledBy="student-scanner-title"><div className="fixed inset-0 student-qr-overlay"><section className="student-qr-scanner student-qr-picker lernova-modal-surface">
    <header className="student-qr-title"><div><span className="student-qr-step">STEP 1 OF 2</span><h1 id="student-scanner-title">Which class are you attending?</h1><p>Choose from your enrolled classes, then scan the QR displayed by your teacher.</p></div><button className="student-qr-close" onClick={onClose} aria-label="Close QR scanner"><X size={20} /></button></header>
    <form onSubmit={event => { event.preventDefault(); if (selectedClass) setChoosingClass(false); }}>
      <label className="student-qr-class-label"><span>Enrolled class</span><select aria-label="Choose class for QR attendance" value={selectedId} onChange={event => setSelectedId(event.target.value)} disabled={!classes.length} required><option value="">{classes.length ? 'Select a class' : 'No enrolled classes'}</option>{classes.map(cls => <option key={String(cls.classid)} value={String(cls.classid)}>{cls.classname}{cls.context ? ` · ${cls.context}` : cls.teachername ? ` · ${cls.teachername}` : ''}</option>)}</select></label>
      {selectedClass && <div className="student-qr-selected-class"><BookOpen size={21} /><div><strong>{selectedClass.classname}</strong><small>{selectedClass.teachername || 'Teacher assignment pending'}</small>{selectedClass.context && <small>{selectedClass.context}</small>}</div></div>}
      {!classes.length && <p className="student-qr-no-classes">Your enrolled classes will appear here. Join a class or connect your department and batch before scanning.</p>}
      <div className="student-qr-help-note"><Camera size={18} /><p>Your camera stays off until you enable it on the next step.</p></div>
      <footer className="student-qr-picker-actions"><button type="button" className="student-qr-button" onClick={onClose}>Cancel</button><button type="submit" className="student-qr-button primary" disabled={!selectedClass}>Continue to scanner<ArrowRight size={16} /></button></footer>
    </form>
  </section></div></ModalLayer>;

  return <ModalLayer onClose={onClose} labelledBy="student-scanner-title"><div className="fixed inset-0 student-qr-overlay"><section className="student-qr-scanner lernova-modal-surface">
    <header className="student-qr-mobile-brand"><div><Image src="/logo.png" width={33} height={33} alt="" /><span>Lernova<small>ATTENDSHEETS</small></span></div><button onClick={onClose} aria-label="Close QR scanner"><X size={23} /></button></header>
    <div className="student-qr-scanner-inner"><header className="student-qr-title"><div><h1 id="student-scanner-title">Scan QR to mark your attendance</h1><p>Point your camera at the QR code displayed in class.</p></div><button className="student-qr-close" onClick={onClose} aria-label="Close QR scanner"><X size={20} /></button></header>
      <div className="student-qr-columns"><section className="student-qr-camera-panel"><div className="student-qr-chosen"><div><small>STEP 2 OF 2 · SELECTED CLASS</small><strong>{selectedClass?.classname || 'Class no longer available'}</strong></div><button type="button" className="student-qr-button" disabled={working} onClick={async () => { await stopCamera(); setConfirmation(null); setError(''); setChoosingClass(true); }}>Change class</button></div>
        <div className={`student-qr-viewfinder ${cameraOn ? "camera-on" : ""}`}><div id={scannerId} className="student-qr-reader" />{!cameraOn && <div className="student-qr-camera-empty"><QrCode size={51} strokeWidth={1.3} /><strong>{phase === "success" ? "Attendance recorded" : "Scan your classroom QR"}</strong><p>{phase === "success" ? "Your camera has been turned off." : "Ask your teacher to show the QR code for this class."}</p></div>}<div className="student-qr-corners" aria-hidden="true"><i /><i /><i /><i /></div>{cameraOn && <span className="student-qr-frame-hint">Position the QR code within the frame</span>}{working && <div className="student-qr-processing" role="status"><LoaderCircle size={30} /><span>{phase === "processing" ? "Verifying attendance…" : "Opening camera…"}</span></div>}</div>
        {phase === "success" ? <div className="student-qr-camera-off"><CheckCircle2 size={18} /><span>Camera turned off after confirmation</span></div> : <div className="student-qr-camera-permission"><Camera size={23} /><div><strong>{cameraOn ? "Camera is on" : "Allow camera access"}</strong><p>{cameraOn ? "Hold the current QR code inside the frame." : "We need camera access to scan the class QR code."}</p></div>{cameraOn ? <button className="student-qr-button" disabled={working} onClick={() => void stopCamera()}>Stop camera</button> : <button className="student-qr-button" disabled={!selectedClass || working} onClick={() => void startCamera()}>{phase === "error" ? "Try camera again" : "Enable camera"}</button>}</div>}
        {!classes.length && <p className="student-qr-no-classes">Join a class before scanning its attendance QR code.</p>}
      </section>
      {confirmation ? <section className="student-qr-confirmation" aria-live="polite"><span className="student-qr-success-symbol"><Check size={35} strokeWidth={3} /></span><h2>You’re marked present!</h2><p>Your attendance has been recorded for this session.</p><dl><div><dt>Class</dt><dd><BookOpen size={15} />{confirmation.confirmedClass}</dd></div><div><dt>Session</dt><dd>{confirmation.session_name || (confirmation.session_number ? `Session ${confirmation.session_number}` : "Attendance session")}{displayDate(confirmation.confirmedDate) && <small>{displayDate(confirmation.confirmedDate)}</small>}{confirmation.start_time && <small>{displayTime(confirmation.start_time)}{confirmation.end_time ? ` – ${displayTime(confirmation.end_time)}` : ""}</small>}</dd></div>{confirmation.marked_at && <div><dt>Marked at</dt><dd><Clock3 size={15} />{displayTime(confirmation.marked_at)}</dd></div>}<div><dt>Method</dt><dd>QR Scan</dd></div>{confirmation.device_name && <div><dt>Device</dt><dd><Smartphone size={15} />{confirmation.device_name}</dd></div>}</dl><div className="student-qr-confirmation-note"><ShieldCheck size={18} /><span>Your registered device was verified for this sign-in.</span></div><button className="student-qr-button primary" onClick={onClose}>Back to my attendance <ArrowRight size={16} /></button></section>
        : <section className={`student-qr-instructions ${error ? "has-error" : ""}`} aria-live="polite">{error ? <><span className="student-qr-error-symbol"><AlertCircle size={30} /></span><h2>Attendance not confirmed</h2><p className="student-qr-error-message">{error}</p><div className="student-qr-help-note"><Info size={18} /><p>Use the latest QR displayed by your teacher. Codes rotate regularly and only work for the selected class.</p></div><button className="student-qr-button primary" onClick={() => void startCamera()} disabled={!selectedClass || working}>Scan again <QrCode size={16} /></button></> : <><span className="student-qr-guide-symbol"><QrCode size={30} /></span><h2>Ready when you are</h2><p>Your attendance is recorded after a valid classroom QR is verified.</p><ol><li><span>1</span><div><strong>Choose your class</strong><p>Select the class you are attending.</p></div></li><li><span>2</span><div><strong>Enable your camera</strong><p>Allow camera access when your browser asks.</p></div></li><li><span>3</span><div><strong>Scan the current code</strong><p>Hold your teacher’s QR code steady inside the frame.</p></div></li></ol>{selectedClass && <div className="student-qr-selected-class"><BookOpen size={21} /><div><strong>{selectedClass.classname}</strong>{selectedClass.teachername && <small>{selectedClass.teachername}</small>}</div></div>}<div className="student-qr-help-note"><CalendarDays size={18} /><p>Your attendance date and session come from the QR displayed by your teacher.</p></div></>}</section>}
      </div>
    </div>
  </section></div></ModalLayer>;
}

export default StudentQRScanner;

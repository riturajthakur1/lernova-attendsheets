import { apiFetch, authorizationHeaders, currentAccessToken, API_URL } from '@/lib/api-client';

import ModalLayer from './ModalLayer';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, QrCode, Users, Clock, CheckCircle, Maximize2, Square, Play, FileDown, RefreshCw, ShieldCheck, Pause } from 'lucide-react';
import QRCode from 'qrcode';
import Image from 'next/image';
import { authRequest } from '@/lib/auth-context-email';


interface QRAttendanceModalProps {
    students?: Array<{id:number;name:string;rollNo:string}>;
    exportsAllowed?: boolean;
    classId: number;
    className: string;
    totalStudents: number;
    currentDate: string;
    onClose: () => void;
}

export const QRAttendanceModal: React.FC<QRAttendanceModalProps> = ({
    students = [],
    exportsAllowed = true,
    classId,
    className,
    totalStudents,
    currentDate,
    onClose,
}) => {
    const [restoring, setRestoring] = useState(true);
    const [paused, setPaused] = useState(false);
    const [pausing, setPausing] = useState(false);
    const [scanLog, setScanLog] = useState<Array<{student_record_id:string|number;scanned_at:string}>>([]);
    const [arrivals, setArrivals] = useState<Array<string | number>>([]);
    const [completed, setCompleted] = useState<{present:number;absent:number}|null>(null);
    const [endedElsewhere, setEndedElsewhere] = useState(false);
    const [starting, setStarting] = useState(false);
    const [startedAt, setStartedAt] = useState('');
    const [endedAt, setEndedAt] = useState('');
    const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
    const [currentCode, setCurrentCode] = useState<string>('');
    const [scannedCount, setScannedCount] = useState<number>(0);
    const [rotationInterval, setRotationInterval] = useState<number>(5);
    const [isActive, setIsActive] = useState<boolean>(false);
    const [isStopping, setIsStopping] = useState<boolean>(false);
    const [timeLeft, setTimeLeft] = useState(5);
    const [sessionNumber, setSessionNumber] = useState<number>(1);
    const [isZoomed, setIsZoomed] = useState<boolean>(false);
    const [notification, setNotification] = useState<{
        type: 'success' | 'error' | 'info';
        message: string;
    } | null>(null);

    const lastCodeRef = useRef<string>('');
    const isGeneratingQR = useRef<boolean>(false);
    const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const lastRotationTimeRef = useRef<number>(0);
    const lastScannedCountRef = useRef<number>(0);

    const showNotification = (type: 'success' | 'error' | 'info', message: string) => {
        setNotification({ type, message });
        setTimeout(() => setNotification(null), 5000);
    };

    const generateQRCode = useCallback(async (code: string) => {
        if (isGeneratingQR.current || code === lastCodeRef.current) {
            return;
        }

        isGeneratingQR.current = true;
        lastCodeRef.current = code;

        try {
            const qrData = {
                class_id: String(classId),
                date: currentDate,
                code: code,
            };

            const url = await QRCode.toDataURL(JSON.stringify(qrData), {
                width: 400,
                margin: 2,
                color: { dark: '#142825', light: '#ffffff' },
            });

            setQrCodeUrl(url);
        } catch (error) {
            console.error('[QR] Generation error:', error);
        } finally {
            isGeneratingQR.current = false;
        }
    }, [classId, currentDate]);

    useEffect(() => {
      let active = true;
      authRequest<{active:boolean;session?:{current_code:string;scanned_students:Array<string|number>;scans?:Array<{student_record_id:string|number;scanned_at:string}>;paused?:boolean;started_at:string;code_generated_at:string;session_number:number;rotation_interval:number}}>(`/qr/session/${classId}?date=${currentDate}`).then(result=>{
        if (!active || !result.active || !result.session) return;
        const session=result.session;
        setIsActive(true);setPaused(!!session.paused);setCurrentCode(session.current_code);setArrivals(session.scanned_students||[]);setScanLog(session.scans||[]);setStartedAt(session.started_at);setSessionNumber(session.session_number||1);setRotationInterval(session.rotation_interval||5);setScannedCount(session.scanned_students?.length||0);lastScannedCountRef.current=session.scanned_students?.length||0;lastRotationTimeRef.current=new Date(session.code_generated_at).getTime();void generateQRCode(session.current_code);
      }).catch(error=>{if(active)setNotification({type:'error',message:error instanceof Error?error.message:'Unable to check your saved session.'});}).finally(()=>{if(active)setRestoring(false);});
      return ()=>{active=false;};
    },[classId,currentDate,generateQRCode]);

    const startSession = async () => {
        setStarting(true);
        try {
            const token = currentAccessToken();
            if (!token) {
                showNotification('error', 'Please login again');
                return;
            }

            const response = await apiFetch(
                `${API_URL}/qr/start-session`,
                {
                    method: 'POST',
                    headers: {
                        ...authorizationHeaders(token),
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        class_id: String(classId),
                        date: currentDate,
                        rotation_interval: rotationInterval,
                    }),
                }
            );

            if (!response.ok) {
                const text = await response.text();
                throw new Error(text || 'Failed to start session');
            }

            const data = await response.json();
            const session = data.session;

            lastCodeRef.current = '';
            lastRotationTimeRef.current = Date.now();

            setIsActive(true);
            setPaused(!!session.paused);
            setScanLog(session.scans || []);
            setCompleted(null);
            setEndedElsewhere(false);
            setStartedAt(session.started_at || new Date().toISOString());
            setArrivals(session.scanned_students || []);
            setRotationInterval(Number(session.rotation_interval));
            setCurrentCode(session.current_code);
            lastScannedCountRef.current = session.scanned_students?.length ?? 0;
            setScannedCount(lastScannedCountRef.current);
            setSessionNumber(session.session_number || 1);
            setTimeLeft(Number(session.rotation_interval));

            await generateQRCode(session.current_code);
            showNotification('success', `Session ${session.session_number} started!`);
        } catch (err: unknown) {
            console.error('[QR] Start error:', err);
            showNotification('error', err instanceof Error ? err.message : 'Error starting QR session');
        } finally { setStarting(false); }
    };

    useEffect(() => {
        if (!isActive) {
            if (timerIntervalRef.current) {
                clearInterval(timerIntervalRef.current);
                timerIntervalRef.current = null;
            }
            return;
        }

        timerIntervalRef.current = setInterval(() => {
            const elapsed = (Date.now() - lastRotationTimeRef.current) / 1000;
            const remaining = Math.max(0, rotationInterval - elapsed);
            setTimeLeft(Math.ceil(remaining));
        }, 100);

        return () => {
            if (timerIntervalRef.current) {
                clearInterval(timerIntervalRef.current);
                timerIntervalRef.current = null;
            }
        };
    }, [isActive, rotationInterval]);

    useEffect(() => {
        if (!isActive) {
            if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
            }
            return;
        }

        let cancelled = false;
        let polling = false;
        const pollSession = async () => {
            if (cancelled || polling) return;
            polling = true;
            try {
                const token = currentAccessToken();
                if (!token) return;

                const res = await apiFetch(
                    `${API_URL}/qr/session/${classId}?date=${currentDate}`,
                    { headers: { ...authorizationHeaders(token) } }
                );

                if (!res.ok) return;
                const data = await res.json();
                if (cancelled) return;
                if (!data.active || !data.session) {
                    setIsActive(false);
                    setEndedElsewhere(true);
                    setPaused(false);
                    setIsZoomed(false);
                    setQrCodeUrl('');
                    setCurrentCode('');
                    setTimeLeft(0);
                    lastCodeRef.current = '';
                    // Another window has ended this session. Refresh the saved sheet,
                    // without inventing a final count or completion timestamp.
                    window.dispatchEvent(new CustomEvent('qr-session-completed', {
                        detail: { classId, date: currentDate }
                    }));
                    return;
                }

                const session = data.session;
                setPaused(!!session.paused);
                setScanLog(session.scans || []);
                const serverCode = session.current_code;
                
                const newScannedCount = session.scanned_students?.length ?? 0;
                
                // ✅ NEW: Dispatch event when student count changes (real-time updates)
                if (newScannedCount > lastScannedCountRef.current) {
                    if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('qr-student-scanned', {
                            detail: { classId, date: currentDate, count: newScannedCount }
                        }));
                    }
                }
                
                lastScannedCountRef.current = newScannedCount;
                setScannedCount(newScannedCount);
                setArrivals(session.scanned_students || []);
                setSessionNumber(session.session_number || 1);

                if (serverCode !== currentCode) {
                    setCurrentCode(serverCode);
                    setRotationInterval(Number(session.rotation_interval));
                    lastRotationTimeRef.current = Date.now();
                    await generateQRCode(serverCode);
                }
            } catch (e) {
                if (!cancelled) console.error('[QR] Poll error:', e);
            } finally {
                polling = false;
            }
        };

        pollSession();
        pollIntervalRef.current = setInterval(pollSession, 2000);

        return () => {
            cancelled = true;
            if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
            }
        };
    }, [isActive, classId, currentDate, currentCode, generateQRCode]);

    const stopSession = async () => {
        setIsStopping(true);
        try {
            const token = currentAccessToken();
            if (!token) {
                showNotification('error', 'Please login again');
                setIsStopping(false);
                return;
            }

            const response = await apiFetch(
                `${API_URL}/qr/stop-session`,
                {
                    method: 'POST',
                    headers: {
                        ...authorizationHeaders(token),
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        class_id: String(classId),
                        date: currentDate
                    }),
                }
            );

            if (!response.ok) {
                const text = await response.text();
                throw new Error(text || 'Failed to stop session');
            }

            const data = await response.json();
            showNotification('success', `Session completed! ${data.scanned_count} present, ${data.absent_count} absent.`);
            
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('qr-session-completed', {
                    detail: { classId, date: currentDate }
                }));
            }
            
            setIsActive(false);
            setScanLog(data.scans || []);
            setEndedAt(new Date().toISOString());
            setCompleted({present: data.scanned_count, absent: data.absent_count});
        } catch (err) {
            console.error('Stop error:', err);
            showNotification('error', err instanceof Error ? err.message : 'Failed to stop session');
        } finally {
            setIsStopping(false);
        }
    };

    const togglePause = async () => {
      setPausing(true);
      try {
        const result = await authRequest<{session:{paused:boolean;current_code:string;code_generated_at:string}}>('/qr/pause-session', {method:'POST',body:JSON.stringify({class_id:String(classId),date:currentDate,paused:!paused})});
        setPaused(result.session.paused);
        if (!result.session.paused) { setCurrentCode(result.session.current_code); lastRotationTimeRef.current=Date.now(); await generateQRCode(result.session.current_code); }
      } catch(error) { showNotification('error',error instanceof Error?error.message:'Unable to update the session.'); }
      finally { setPausing(false); }
    };
    const endedSessionView = <>
      <div className="classroom-qr-completed"><Square size={35}/><div><strong>This session has ended</strong><span>The QR code is no longer active. Review the attendance sheet for the saved results.</span></div></div>
      <footer><button onClick={onClose}><FileDown size={16}/>View attendance</button><button className="primary" onClick={()=>void startSession()} disabled={starting}><Play size={15}/>{starting?'Starting…':'Start new session'}</button></footer>
    </>;
    const arrivedStudents = arrivals.map(id => students.find(row => String(row.id) === String(id))).filter((row): row is NonNullable<typeof row> => !!row);
    const scanTime = (identifier:number) => {const entry=scanLog.find(row=>String(row.student_record_id)===String(identifier));return entry?new Date(entry.scanned_at).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—';};
    const dateLabel = new Date(currentDate+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
    const timeLabel = (value:string) => value ? new Date(value).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'}) : '—';
    const exportLog = () => {
      if (!exportsAllowed) return;
      const cell=(value:string)=>`"${(/^[\s]*[=+@\-]/.test(value)?"'":"")+value.replaceAll('"','""')}"`;
      const csv=[['Student name','Roll number','Scan time','Status'],...arrivedStudents.map(row=>[row.name,row.rollNo,scanTime(row.id),'Present'])].map(row=>row.map(cell).join(',')).join('\r\n');
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const link=document.createElement('a');link.href=url;link.download='qr-attendance-log.csv';link.click();URL.revokeObjectURL(url);
    };
    return <ModalLayer onClose={onClose} labelledBy="qr-session-title"><div className="classroom-qr-overlay">
      <header className="classroom-qr-title"><div><h2 id="qr-session-title">{completed?'Session completed':endedElsewhere?'Session ended':isActive?'Live attendance session':'Start QR attendance'}</h2><p>{completed?'Attendance session has ended successfully.':endedElsewhere?'The session ended in another window. Your saved attendance is ready to review.':'Students can scan this QR to mark their attendance.'}</p></div><button onClick={onClose} aria-label={isActive?'Close live session display':'Close QR attendance'}><X size={20}/></button></header>
      {notification&&<div className={`classroom-qr-notice ${notification.type}`} role={notification.type==='error'?'alert':'status'}><CheckCircle size={17}/><span>{notification.message}</span><button aria-label="Dismiss notification" onClick={()=>setNotification(null)}><X size={15}/></button></div>}
      <div className="classroom-qr-grid"><section className="classroom-qr-card"><div className="classroom-qr-class"><h3>{className}</h3><span>Session {sessionNumber}</span></div><p className="classroom-muted">{dateLabel}{startedAt&&` · Started ${timeLabel(startedAt)}`}</p>
        {completed?<><div className="classroom-qr-completed"><CheckCircle size={35}/><div><strong>Session completed successfully</strong><span>All attendance data has been recorded.</span></div></div><div className="classroom-qr-summary"><div><strong>{completed.present}</strong><span>Present</span><Users size={22}/></div><div><strong>{completed.absent}</strong><span>Absent</span><Users size={22}/></div></div><dl className="classroom-qr-times"><div><dt>Start time</dt><dd>{timeLabel(startedAt)}</dd></div><div><dt>End time</dt><dd>{timeLabel(endedAt)}</dd></div><div><dt>Total students</dt><dd>{totalStudents}</dd></div></dl><footer><button onClick={onClose}><FileDown size={16}/>View attendance</button><button className="primary" onClick={()=>void startSession()} disabled={starting}><Play size={15}/>{starting?'Starting…':'Start new session'}</button></footer></>:endedElsewhere?endedSessionView:isActive?<><div className="classroom-qr-display"><div className="classroom-qr-image">{paused?<div className="classroom-qr-paused"><Pause size={40}/><strong>Session paused</strong><span>Students cannot scan until you resume.</span></div>:qrCodeUrl&&<Image src={qrCodeUrl} width={400} height={400} unoptimized alt="Live classroom attendance QR code"/>}<button disabled={paused} onClick={()=>setIsZoomed(true)} aria-label="Enlarge QR code"><Maximize2 size={15}/></button></div><div className="classroom-qr-live-stats"><div><span>{paused?'Code paused':'Rotating code in'}</span><strong>{paused?'Paused':`00:${String(timeLeft).padStart(2,'0')}`}</strong><RefreshCw size={17}/></div><div><strong>{scannedCount} / {totalStudents}</strong><span>students checked in</span><progress max={Math.max(1,totalStudents)} value={scannedCount}/></div></div></div><div className="classroom-qr-trust"><ShieldCheck size={16}/><span>Only enrolled students using a trusted device can scan this code.</span></div><footer><button onClick={()=>void togglePause()} disabled={pausing}>{paused?<Play size={14}/>:<Pause size={14}/>} {pausing?'Updating…':paused?'Resume session':'Pause session'}</button><button className="danger" onClick={()=>void stopSession()} disabled={isStopping}><Square size={14}/>{isStopping?'Ending session…':'End session'}</button></footer></>:<div className="classroom-qr-setup"><QrCode size={45}/><h4>Ready for your class?</h4><p>Choose how often your QR code changes, then start the session.</p><label>QR rotation interval<div><input type="range" min="3" max="30" value={rotationInterval} onChange={event=>{setRotationInterval(Number(event.target.value));setTimeLeft(Number(event.target.value));}}/><span><Clock size={15}/>{rotationInterval}s</span></div></label><button className="primary" onClick={()=>void startSession()} disabled={starting||restoring}><Play size={15}/>{restoring?'Checking saved session…':starting?'Starting…':'Start live session'}</button><p className="classroom-muted">When the session ends, enrolled students who did not scan are marked absent.</p></div>}
      </section><section className="classroom-qr-card classroom-qr-log"><header><h3>{completed?'Scan log':endedElsewhere?'Last observed arrivals':'Live student arrivals'} ({scannedCount})</h3><button onClick={exportLog} disabled={!exportsAllowed||!arrivedStudents.length} title={exportsAllowed?'Export scan log':'Exports are disabled by your institution'}>Export</button></header><div className="classroom-qr-log-table"><table><thead><tr><th>#</th><th>Student name</th><th>Roll no.</th><th>Scan time</th><th>Status</th></tr></thead><tbody>{arrivedStudents.map((row,index)=><tr key={row.id}><td>{index+1}</td><td>{row.name}</td><td>{row.rollNo||'—'}</td><td>{scanTime(row.id)}</td><td><span>Present</span></td></tr>)}</tbody></table></div>{!arrivedStudents.length&&<div className="classroom-qr-log-empty"><Users size={25}/><h4>{completed?'No QR scans recorded':endedElsewhere?'No arrivals observed':'Waiting for students'}</h4><p>{completed||endedElsewhere?'View the attendance sheet for the completed session.':'Student arrivals will appear here as their attendance is recorded.'}</p></div>}</section></div>
      {isZoomed&&<ModalLayer onClose={()=>setIsZoomed(false)} label="Enlarged classroom QR code"><div className="classroom-qr-zoom"><button aria-label="Close enlarged QR code" onClick={()=>setIsZoomed(false)}><X size={25}/></button><h3>{className}</h3>{qrCodeUrl&&<Image width={600} height={600} src={qrCodeUrl} unoptimized alt="Enlarged live attendance QR code"/>}<p>Scan the current QR code to mark your attendance.</p></div></ModalLayer>}
    </div></ModalLayer>;
};

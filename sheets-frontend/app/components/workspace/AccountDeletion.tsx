'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context-email';
import ModalLayer from '../ModalLayer';
import './account-deletion.css';

export default function AccountDeletion() {
  const { user, deleteAccount } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  if (!user || !['teacher', 'student'].includes(user.role || '')) return null;
  if (user.institution_id) return <div className="rs-info rs-spacing"><p>Your institution administrator manages account deletion. Contact them to remove your institute account.</p></div>;
  function close() {
    if (pending.current) return;
    setOpen(false); setPassword(''); setConfirmation(''); setError('');
  }
  return <div className="account-deletion rs-spacing">
    <button className="ws-button danger" type="button" onClick={() => setOpen(true)}>Delete my account</button>
    {open && <ModalLayer onClose={close} closeDisabled={busy} labelledBy="delete-account-title">
      <div className="ws-dialog-overlay account-deletion-overlay"><div className="ws-dialog lernova-modal-surface account-deletion-dialog">
        <header className="ws-dialog-head"><h2 id="delete-account-title">Delete your account?</h2></header>
        <form className="ws-dialog-body" onSubmit={async event => {
          event.preventDefault();
          if (pending.current || confirmation !== 'DELETE') return;
          pending.current = true; setBusy(true); setError('');
          const result = await deleteAccount(password);
          if (result.success) router.replace('/auth');
          else { setError(result.message); pending.current = false; setBusy(false); }
        }}>
          <p className="ws-muted">{user.role === 'teacher' ? 'Your account, classes, attendance and class enrollments will be permanently deleted. Connected students keep their own accounts.' : 'Your account, class enrollments and active attendance records will be permanently deleted.'} This cannot be undone. Restricted security and privacy records follow the retention policy.</p>
          <label className="ws-field"><span>Current password</span><input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} maxLength={200} required disabled={busy}/></label>
          <label className="ws-field"><span>Type DELETE to confirm</span><input value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" required disabled={busy}/></label>
          {error && <p className="ws-notice error" role="alert">{error}</p>}
          <div className="ws-dialog-actions"><button className="ws-button" type="button" onClick={close} disabled={busy}>Cancel</button><button className="ws-button danger" type="submit" disabled={busy || confirmation !== 'DELETE' || !password}>{busy ? 'Deleting…' : 'Permanently delete account'}</button></div>
        </form>
      </div>
    </div></ModalLayer>}
  </div>;
}

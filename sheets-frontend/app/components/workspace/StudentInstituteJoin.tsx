'use client';

import { useState } from 'react';
import { workspaceApi } from '@/lib/workspace-api';

export default function StudentInstituteJoin({ token, complete, assigned }: {
  token: string | null; complete: () => void; assigned: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (assigned) return <p className="ws-muted">Your department and batch are connected. Matching course classes are joined automatically, including newly assigned courses. Contact your administrator to change your batch.</p>;
  return <form className="ref-join-form" onSubmit={async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      await workspaceApi('/enterprise/institutions/join', token, { method: 'POST', body: JSON.stringify({
        department_code: form.get('department_code'), batch_code: form.get('batch_code'),
      }) });
      complete();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to join your batch.'); }
    finally { setBusy(false); }
  }}>
    <p className="ws-muted">Enter the two codes shared by your institution. Your matching classes will be added automatically.</p>
    {error && <p className="ws-notice error" role="alert">{error}</p>}
    <label className="ws-field"><span>Department Code</span><input name="department_code" required maxLength={60} disabled={busy}/></label>
    <label className="ws-field"><span>Batch Code</span><input name="batch_code" required maxLength={60} disabled={busy}/></label>
    <div className="ws-dialog-footer"><button className="ws-button primary" disabled={busy}>{busy ? 'Joining…' : 'Join batch'}</button></div>
  </form>;
}

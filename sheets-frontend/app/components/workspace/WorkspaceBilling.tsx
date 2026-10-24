'use client';

import { ShieldCheck } from 'lucide-react';
import type { WorkspaceData } from '@/types/workspace';
import { TestCheckout } from '../TestCheckout';

export default function WorkspaceBilling({ data }: { data: WorkspaceData }) {
  const limits = data.plan.limits || {};
  const canManage = data.user.role === 'owner' || data.user.role === 'teacher' && !data.institution;
  const usage = [
    { label: 'Classes', key: 'classes', limit: 'max_classes' },
    { label: 'Teachers', key: 'teachers', limit: 'max_teachers' },
    ...(data.institution ? [{ label: 'Department dashboards', key: 'departments', limit: 'max_dept_dashboards' }] : []),
  ];
  return <div className="rs-billing">
    <div className="rs-grid">
      <section className="rs-panel"><header><h2>Current plan</h2><p>Your workspace plan and activation status.</p></header><div className="rs-panel-body">
        <h3 className="rs-plan-name">{data.plan.name || 'Free'}</h3>
        <dl className="rs-access"><div><dt>Workspace</dt><dd>{String(data.institution?.name || 'Personal workspace')}</dd></div><div><dt>Activation</dt><dd>{String(data.institution?.billing_status || 'Managed by Lernova').replaceAll('_', ' ')}</dd></div><div><dt>Students per class</dt><dd>{limits.max_students_per_class == null ? 'Unlimited' : String(limits.max_students_per_class)}</dd></div><div><dt>Custom PDF branding</dt><dd>{limits.custom_pdf_branding ? 'Included' : 'Not included'}</dd></div></dl>
        <div className="rs-info"><ShieldCheck size={17} /><p>{canManage ? 'Live payments are not enabled. Plan activation is managed by Lernova. Optional test payments do not change your plan.' : 'Your institution owner manages this plan and its billing.'}</p></div>
      </div></section>
      <section className="rs-panel"><header><h2>Plan usage</h2><p>Usage is calculated from your saved workspace records.</p></header><div className="rs-panel-body">{usage.map(item => {
        const used = data.usage[item.key] || 0;
        const limit = limits[item.limit];
        const cap = typeof limit === 'number' ? limit : null;
        return <div className="ws-limit" key={item.key}><div className="ws-limit-label"><span>{item.label}</span><strong>{used} / {cap === null ? 'Unlimited' : cap}</strong></div><div className="ws-bar"><i style={{ width: `${cap ? Math.min(100, used / cap * 100) : 0}%` }} /></div></div>;
      })}</div></section>
    </div>
    {canManage && <TestCheckout initialPlan={data.user.role === 'teacher' ? 'pro' : 'std'} />}
  </div>;
}

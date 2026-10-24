'use client';
import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Plus, X, BarChart3, Settings, LayoutDashboard, Edit2, Smartphone, Users, ClipboardCheck, Layers3, FileDown, ChevronDown } from 'lucide-react';
import { Class } from '@/types';
interface SidebarProps {
  collapsed: boolean;
  canManageClasses?: boolean;
  classes: Class[];
  activeClassId: number | null;
  onClassSelect: (id: number) => void;
  onAddClass: () => void;
  onDeleteClass: (id: number, e: React.MouseEvent) => void;
  onViewAllClasses: () => void;
  onViewSnapshot: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  onUpdateClassName: (id: number, newName: string) => void;
  onOpenDeviceRequests: () => void;
  pendingDeviceRequests?: number; 
}


export const Sidebar: React.FC<SidebarProps> = ({canManageClasses = true, collapsed, classes, activeClassId, onClassSelect, onAddClass, onDeleteClass, onViewAllClasses, onUpdateClassName, pendingDeviceRequests}) => {
 const [showClasses,setShowClasses]=useState(false); const [editing,setEditing]=useState<number|null>(null); const [name,setName]=useState('');
 const close=()=>document.querySelector<HTMLButtonElement>('[data-mobile-menu]')?.click();
 const choose=(action:()=>void)=>{action(); if(window.innerWidth<1024)close();};
 return <>
 {!collapsed&&<button className="classroom-scrim" aria-label="Close classroom navigation" onClick={close}/>}
 <aside className={`classroom-sidebar ${collapsed?'collapsed':''}`} aria-label="Classroom navigation">
  <div className="classroom-brand"><Link href="/dashboard/overview"><Image src="/logo.png" alt="" width={36} height={36}/><span><strong>Lernova</strong><small>ATTENDSHEETS</small></span></Link><button onClick={close} className="classroom-close" aria-label="Close menu"><X size={19}/></button></div>
  <Link href="/dashboard/overview" className="classroom-workspace-label"><span>Teacher workspace<small>My attendance workspace</small></span><ChevronDown size={14}/></Link>
  <nav className="classroom-nav">
   <Link href="/dashboard/overview"><LayoutDashboard size={17}/>Overview</Link>
   <Link href="/dashboard/classes"><Layers3 size={17}/>Classes</Link>
   <button className={activeClassId?'active':''} onClick={()=>choose(()=>{if(activeClassId)onClassSelect(activeClassId);else onViewAllClasses();})}><ClipboardCheck size={17}/>Mark attendance</button>
   <Link href="/dashboard/students"><Users size={17}/>Students</Link>
   <Link href="/dashboard/reports"><BarChart3 size={17}/>Analytics</Link>
   <Link href="/dashboard/reports"><FileDown size={17}/>Exports</Link>
   <Link href="/dashboard/devices"><Smartphone size={17}/>Device management{!!pendingDeviceRequests&&<b>{pendingDeviceRequests}</b>}</Link>
   <Link href="/dashboard/settings"><Settings size={17}/>Settings</Link>
  </nav>
  <div className="classroom-class-list"><div><button onClick={()=>setShowClasses(!showClasses)} aria-expanded={showClasses}>MY CLASSES <ChevronDown size={13}/></button>{canManageClasses&&<button onClick={()=>choose(onAddClass)} aria-label="Add new class"><Plus size={15}/></button>}</div>
  {showClasses&&classes.map(cls=><div key={cls.id} className={activeClassId===cls.id?'selected':''}>{editing===cls.id?<form onSubmit={e=>{e.preventDefault();if(name.trim())onUpdateClassName(cls.id,name.trim());setEditing(null);}}><input aria-label="Class name" value={name} onChange={e=>setName(e.target.value)} autoFocus/><button type="submit" aria-label="Save class name">✓</button><button type="button" onClick={()=>setEditing(null)} aria-label="Cancel editing"><X size={12}/></button></form>:<><button className="classroom-class-name" onClick={()=>choose(()=>onClassSelect(cls.id))}><span>{cls.name}</span><small>{cls.students.length} students</small></button>{canManageClasses&&<><button title="Edit class name" onClick={()=>{setEditing(cls.id);setName(cls.name);}}><Edit2 size={12}/></button><button title="Delete class" onClick={e=>onDeleteClass(cls.id,e)}><X size={13}/></button></>}</>}</div>)}
  {!classes.length&&showClasses&&<p>No classes yet.</p>}</div>
  <div className="classroom-sidebar-user"><Link href="/dashboard/settings?tab=account" className="classroom-account-settings-link"><span className="classroom-avatar"><Settings size={18}/></span><div><strong>Account settings</strong><small>Profile, security & preferences</small></div></Link></div>
 </aside></>;
};

'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  Edit2,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  LockKeyhole,
  Mail,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Smartphone,
  Sun,
  Ticket,
  Users,
  X,
} from 'lucide-react';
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
  pendingAbsenceCount?: number;
  workspaceName?: string;
  userName?: string;
  onToggleCollapse?: () => void;
}

const initials = (value?: string) =>
  String(value || 'L')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

export const Sidebar: React.FC<SidebarProps> = ({
  canManageClasses = true,
  collapsed,
  classes,
  activeClassId,
  onClassSelect,
  onAddClass,
  onDeleteClass,
  onViewAllClasses,
  onUpdateClassName,
  pendingDeviceRequests = 0,
  pendingAbsenceCount = 0,
  workspaceName = 'Lernova',
  userName,
  onToggleCollapse,
}) => {
  const [showClasses, setShowClasses] = useState(true);
  const [sidebarDark, setSidebarDark] = useState(false);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [name, setName] = useState('');

  const close = () => document.querySelector<HTMLButtonElement>('[data-mobile-menu]')?.click();
  const choose = (action: () => void) => {
    action();
    if (typeof window !== 'undefined' && window.innerWidth < 1024) close();
  };

  const trimmed = query.trim().toLowerCase();
  const primaryLinks = [
    { href: '/dashboard/overview', label: 'Overview', icon: LayoutDashboard },
    { href: '/dashboard/classes', label: 'Classes', icon: BookOpen },
    { href: '/dashboard/students', label: 'Students', icon: GraduationCap },
    { href: '/dashboard/attendance', label: 'Attendance', icon: Users },
  ].filter((item) => !trimmed || item.label.toLowerCase().includes(trimmed));

  const workspaceLinks = [
    {
      href: '/dashboard/absences',
      label: 'Absence reasons',
      icon: Mail,
      count: pendingAbsenceCount,
      locked: false,
    },
    {
      href: '/dashboard/devices',
      label: 'Devices',
      icon: Smartphone,
      count: pendingDeviceRequests,
      locked: false,
    },
    { href: '/dashboard/codes', label: 'Join codes', icon: Ticket, count: 0, locked: false },
    { href: '/dashboard/reports', label: 'Reports', icon: FileBarChart, count: 0, locked: false },
    { href: '/dashboard/settings', label: 'Settings', icon: Settings, count: 0, locked: true },
  ].filter((item) => !trimmed || item.label.toLowerCase().includes(trimmed));

  const filteredClasses = trimmed
    ? classes.filter((cls) => cls.name.toLowerCase().includes(trimmed))
    : classes;

  const markMatches = !trimmed || 'mark attendance classroom'.includes(trimmed);

  return (
    <>
      {!collapsed && (
        <button
          className="classroom-scrim"
          aria-label="Close classroom navigation"
          onClick={close}
        />
      )}
      <aside
        className={`classroom-sidebar ${collapsed ? 'collapsed' : ''} ${sidebarDark ? 'is-dark' : ''}`}
        aria-label="Classroom navigation"
      >
        <div className="cl-sb-head">
          <Link
            href="/dashboard/overview"
            className="cl-sb-workspace-btn"
            title={workspaceName}
          >
            <span className="cl-sb-logo-tile">
              <Image src="/logo.png" alt="" width={20} height={20} />
            </span>
            <span className="cl-sb-workspace-name">{workspaceName}</span>
            <ChevronDown size={14} className="cl-sb-workspace-caret" aria-hidden="true" />
          </Link>

          <div className="cl-sb-controls">
            <button
              type="button"
              className="cl-sb-ctrl-btn cl-sb-theme-btn"
              aria-label={sidebarDark ? 'Switch to light sidebar' : 'Switch to dark sidebar'}
              title={sidebarDark ? 'Light sidebar' : 'Dark sidebar'}
              onClick={() => setSidebarDark((dark) => !dark)}
            >
              {sidebarDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <button
              type="button"
              className="cl-sb-ctrl-btn cl-sb-collapse-btn"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => (onToggleCollapse ? onToggleCollapse() : close())}
            >
              <PanelLeft size={14} />
            </button>
            <button
              type="button"
              className="cl-sb-ctrl-btn classroom-close"
              aria-label="Close menu"
              onClick={close}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="cl-sb-search-wrap">
          <div className="cl-sb-search">
            <Search size={15} className="cl-sb-search-icon" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search navigation and classes"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="cl-sb-search-clear"
                aria-label="Clear sidebar search"
                onClick={() => setQuery('')}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        <nav className="classroom-nav">
          {primaryLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} title={item.label}>
                <Icon size={17} />
                <span className="cl-sb-label">{item.label}</span>
              </Link>
            );
          })}

          {workspaceLinks.length > 0 && <div className="cl-sb-group">Workspace</div>}
          {workspaceLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} title={item.label}>
                <Icon size={17} />
                <span className="cl-sb-label">{item.label}</span>
                {item.count > 0 && <span className="cl-sb-count">{item.count}</span>}
                {item.locked && item.count === 0 && (
                  <LockKeyhole size={14} className="cl-sb-lock" aria-hidden="true" />
                )}
              </Link>
            );
          })}

          {markMatches && (
            <>
              <div className="cl-sb-group">Classroom</div>
              <button
                type="button"
                className={activeClassId ? 'active' : ''}
                title="Mark attendance"
                onClick={() =>
                  choose(() => {
                    if (activeClassId) onClassSelect(activeClassId);
                    else onViewAllClasses();
                  })
                }
              >
                <ClipboardCheck size={17} />
                <span className="cl-sb-label">Mark attendance</span>
              </button>
            </>
          )}

          <div className="classroom-class-list">
            <div className="classroom-class-list-head">
              <button
                type="button"
                onClick={() => setShowClasses(!showClasses)}
                aria-expanded={showClasses}
              >
                <span>My classes</span>
                <ChevronDown
                  size={13}
                  style={{
                    transform: showClasses ? 'rotate(0deg)' : 'rotate(-90deg)',
                    transition: 'transform 0.15s ease',
                  }}
                />
              </button>
              {canManageClasses && (
                <button
                  type="button"
                  onClick={() => choose(onAddClass)}
                  aria-label="Add new class"
                  title="Add class"
                >
                  <Plus size={14} />
                </button>
              )}
            </div>

            {showClasses &&
              filteredClasses.map((cls) => (
                <div
                  key={cls.id}
                  className={`classroom-class-item ${activeClassId === cls.id ? 'selected' : ''}`}
                >
                  {editing === cls.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (name.trim()) onUpdateClassName(cls.id, name.trim());
                        setEditing(null);
                      }}
                    >
                      <input
                        aria-label="Class name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoFocus
                      />
                      <button type="submit" aria-label="Save class name">
                        ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        aria-label="Cancel editing"
                      >
                        <X size={12} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="classroom-class-name"
                        onClick={() => choose(() => onClassSelect(cls.id))}
                      >
                        <span>{cls.name}</span>
                        <small>{cls.students.length} students</small>
                      </button>
                      {canManageClasses && (
                        <>
                          <button
                            type="button"
                            title="Edit class name"
                            onClick={() => {
                              setEditing(cls.id);
                              setName(cls.name);
                            }}
                          >
                            <Edit2 size={12} />
                          </button>
                          <button
                            type="button"
                            title="Delete class"
                            onClick={(e) => onDeleteClass(cls.id, e)}
                          >
                            <X size={13} />
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              ))}

            {!filteredClasses.length && showClasses && (
              <p>{classes.length ? 'No matching classes.' : 'No classes yet.'}</p>
            )}
          </div>
        </nav>

        <div className="classroom-sidebar-user">
          <Link
            href="/dashboard/settings?tab=account"
            className="classroom-account-settings-link"
          >
            <span className="classroom-avatar">{initials(userName)}</span>
            <div className="cl-sb-account-meta">
              <strong>{userName || 'Account settings'}</strong>
              <small>Account settings</small>
            </div>
          </Link>
        </div>
      </aside>
    </>
  );
};

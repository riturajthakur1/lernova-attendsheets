import type { WorkspaceRole } from '@/types/workspace';

export type SettingsTab = 'account' | 'security' | 'billing' | 'institution' | 'attendance' | 'notifications' | 'branding';

export function settingsTabsFor(role: WorkspaceRole, premium = false): { id: SettingsTab; label: string }[] {
  return [
    { id: 'account', label: 'Account' },
    { id: 'security', label: 'Security' },
    ...(role === 'owner' || role === 'teacher' ? [{ id: 'billing' as const, label: 'Billing & plan' }] : []),
    ...(role === 'owner' ? [{ id: 'institution' as const, label: 'Institution' }] : []),
    ...(role === 'owner' || role === 'teacher' ? [{ id: 'attendance' as const, label: 'Attendance policy' }] : []),
    { id: 'notifications', label: 'Notifications' },
    ...(role === 'owner' && premium ? [{ id: 'branding' as const, label: 'Report branding' }] : []),
  ];
}

export function resolveSettingsTab(requested: string | null, tabs: { id: SettingsTab }[]): SettingsTab {
  const tab = requested === 'profile' ? 'account' : requested;
  return tabs.find(item => item.id === tab)?.id || 'account';
}

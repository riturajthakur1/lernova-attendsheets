import type { WorkspaceRecord, WorkspaceData } from '@/types/workspace';

type Row = WorkspaceRecord;
type IdentityMap = Record<string, Record<string, string>>;
const roster = (value: unknown): Row[] => Array.isArray(value) ? value : [];
const emailKey = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';

/** Never merge students by name or roll number: these can repeat across batches. */
export function rosterStudentEntries(classes: Row[], accounts: Row[] = [], identities: IdentityMap = {}) {
  const emails = new Map(accounts.filter(person => person.id != null && emailKey(person.email)).map(person => [emailKey(person.email), String(person.id)]));
  const entries = classes.flatMap(cls => roster(cls.students).map((student, index) => {
    const accountId = identities[String(cls.id)]?.[String(student.id)] || student.student_id;
    const email = emailKey(student.email);
    if (accountId && email) emails.set(email, String(accountId));
    return { cls, student, index, accountId, email };
  }));
  return entries.map(({ cls, student, index, accountId, email }) => {
    const resolved = accountId || emails.get(email);
    return { cls, student, key: resolved ? `account:${resolved}` : email ? `email:${email}` : `roster:${cls.id}:${student.id ?? index}` };
  });
}

export function workspaceStudentCount(data: Pick<WorkspaceData, 'classes' | 'students' | 'student_identity_keys'>) {
  return new Set([
    ...data.students.map(person => `account:${person.id}`),
    ...rosterStudentEntries(data.classes, data.students, data.student_identity_keys).map(entry => entry.key),
  ]).size;
}

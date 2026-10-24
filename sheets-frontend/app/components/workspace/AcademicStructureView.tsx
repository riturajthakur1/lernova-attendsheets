'use client';

import Link from 'next/link';
import ModalLayer from '../ModalLayer';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, BookOpen, Building2, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, Folder, Layers3, LayoutGrid, List, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { classForTeachingUnit, parentKindsFor, rootLevel, structureFor, teachingKindsFor } from '@/lib/institution-structure';
import { workspaceApi } from '@/lib/workspace-api';
import type { AcademicUnit, WorkspaceData, WorkspaceRecord } from '@/types/workspace';
import './academic-structure.css';

export type AcademicStructureProps = {
  data: WorkspaceData;
  token: string | null;
  onSaved: () => void;
  editRoot: (row?: WorkspaceRecord) => void;
  removeRoot: (row: WorkspaceRecord) => void;
  onAssignTeacher?: (unit: AcademicUnit) => void;
  onOpenClass?: (row: WorkspaceRecord) => void;
};
type StructureNode = { id: string; name: string; kind: string; parentId: string; row: WorkspaceRecord; isRoot: boolean };
type UnitDialog = { mode: 'create' | 'edit' | 'delete'; kind: string; id?: string; name: string; parentId: string; startDate: string; endDate: string };
const nameOf = (row: WorkspaceRecord) => String(row.name || 'Untitled');
const dateText = (value: unknown) => {
  if (!value || typeof value !== 'string') return '';
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const periodText = (row: WorkspaceRecord) => {
  const start = dateText(row.start_date), end = dateText(row.end_date);
  return start && end ? `${start} – ${end}` : start ? `From ${start}` : end ? `Until ${end}` : 'Dates not set';
};
const hasDates = (kind: string) => kind === 'batch' || kind === 'semester';

export function AcademicStructureView({ data, token, onSaved, editRoot, removeRoot, onAssignTeacher, onOpenClass }: AcademicStructureProps) {
  const structure = structureFor(data);
  const root = rootLevel(data);
  const levels = structure?.levels.length ? structure.levels : [root];
  const units = structure?.units || [];
  const teachingKinds = teachingKindsFor(data);
  const manager = data.user.role === 'owner' || data.user.role === 'hod';
  const nodes: StructureNode[] = [
    ...data.departments.map(row => ({ id: String(row.id), name: nameOf(row), kind: root.kind, parentId: structure ? '' : String(row.parent_id || ''), row, isRoot: true })),
    ...units.map(row => ({ id: row.id, name: row.name, kind: row.kind, parentId: row.parent_id, row, isRoot: false })),
  ];
  const nodeById = new Map(nodes.map(node => [node.id, node]));
  const [selectedId, setSelectedId] = useState('');
  const [activeKind, setActiveKind] = useState(root.kind);
  const [parentFilter, setParentFilter] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [dialog, setDialog] = useState<UnitDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef<AbortController | null>(null);
  const saving = useRef(false);
  const tabLevels = [{ kind: 'all', label: 'All levels', singular: 'Group', optional: false }, ...levels];
  const selected = nodes.find(node => node.id === selectedId);
  const selectedLevel = selected ? levels.findIndex(level => level.kind === selected.kind) : -1;
  const nextLevel = levels[selectedLevel + 1];
  const semesterLevel = levels.find(level => level.kind === 'semester');
  const curriculumLevel = semesterLevel ? levels[levels.indexOf(semesterLevel) + 1] : undefined;
  const chosenLevel = levels.find(level => level.kind === activeKind);
  const creationLevel = chosenLevel || nextLevel;
  const kindLabel = (kind: string) => levels.find(level => level.kind === kind)?.singular || root.singular;
  const teachingUnitFor = (node: StructureNode) => units.find(unit => unit.id === node.id && teachingKinds.includes(unit.kind));
  const linkedClassFor = (node: StructureNode) => { const unit = teachingUnitFor(node); return unit ? classForTeachingUnit(data, unit) : undefined; };
  const teacherFor = (node: StructureNode) => {
    const unit = teachingUnitFor(node), linked = linkedClassFor(node);
    const person = data.teachers.find(teacher => String(teacher.id) === String(linked?.teacher_id || unit?.assigned_teacher_id || ''));
    return String(person?.name || linked?.teacher_name || unit?.assigned_teacher_name || 'Assigned teacher');
  };
  const parentLabel = (kind: string) => parentKindsFor(levels, kind).map(parent => kindLabel(parent)).join(' or ');

  function pathFor(node: StructureNode) {
    const path: StructureNode[] = [], visited = new Set<string>();
    let current: StructureNode | undefined = node;
    while (current && !visited.has(current.id)) {
      visited.add(current.id); path.unshift(current);
      current = nodeById.get(current.parentId);
    }
    return path;
  }
  function descendantsOf(node: StructureNode) {
    return nodes.filter(item => item.id !== node.id && pathFor(item).some(parent => parent.id === node.id));
  }
  function classesFor(node: StructureNode) {
    const ids = new Set([node.id, ...descendantsOf(node).map(item => item.id)]);
    return data.classes.filter(row => node.isRoot
      ? ids.has(String(row.department_id || ''))
      : ids.has(String(row.academic_unit_id || '')) || ids.has(String(row.batch_id || '')));
  }
  function summaryFor(node: StructureNode) {
    const children = descendantsOf(node);
    const parts: string[] = [];
    if (node.kind === 'batch' && semesterLevel) {
      const semesters = children.filter(item => item.kind === 'semester').length;
      parts.push(`${semesters} ${semesters === 1 ? 'semester' : 'semesters'}`);
    }
    if (hasDates(node.kind) && curriculumLevel) {
      const count = children.filter(item => item.kind === curriculumLevel.kind).length;
      parts.push(`${count} ${(count === 1 ? curriculumLevel.singular : curriculumLevel.label).toLocaleLowerCase()}`);
    } else parts.push(`${children.length} groups`);
    const classes = classesFor(node).length;
    parts.push(`${classes} connected ${classes === 1 ? 'class' : 'classes'}`);
    return parts.join(' · ');
  }
  const scope = selected ? descendantsOf(selected) : nodes;
  function parentsFor(kind: string) {
    const allowed = parentKindsFor(levels, kind);
    return nodes.filter(node => allowed.includes(node.kind) && (!selected || node.id === selected.id || scope.some(item => item.id === node.id)));
  }
  const matchingParents = chosenLevel ? parentsFor(chosenLevel.kind) : [];
  const effectiveParent = matchingParents.some(node => node.id === parentFilter) ? parentFilter : '';
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visible = scope.filter(node => (activeKind === 'all' || node.kind === activeKind)
    && (!effectiveParent || node.parentId === effectiveParent)
    && (!normalizedQuery || pathFor(node).map(item => item.name).join(' ').toLocaleLowerCase().includes(normalizedQuery)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const creationParents = creationLevel ? parentsFor(creationLevel.kind) : [];
  const canCreate = manager && !!creationLevel && (creationLevel.kind === root.kind || creationParents.length > 0);
  const selectedClasses = selected ? classesFor(selected) : [];
  const dialogLevel = dialog ? levels.find(level => level.kind === dialog.kind) : undefined;
  const dialogParentKinds = dialogLevel ? parentKindsFor(levels, dialogLevel.kind) : [];
  const dialogNode = nodes.find(node => node.id === dialog?.id);
  const dialogBatchId = dialogNode ? pathFor(dialogNode).find(node => node.kind === 'batch')?.id : undefined;
  const canMoveParent = dialog?.mode === 'edit' && dialog.kind === curriculumLevel?.kind && !!dialogBatchId;
  const dialogParents = nodes.filter(node => dialogParentKinds.includes(node.kind)
    && (dialog?.mode !== 'create' || !selected || node.id === selected.id || scope.some(item => item.id === node.id))
    && (!canMoveParent || pathFor(node).some(parent => parent.id === dialogBatchId)));
  const prerequisiteKinds = creationLevel ? parentKindsFor(levels, creationLevel.kind) : [];
  const prerequisiteLevel = levels.find(level => level.kind === (prerequisiteKinds.includes('batch') ? 'batch' : prerequisiteKinds[0]));

  useEffect(() => () => request.current?.abort(), []);


  function selectNode(node?: StructureNode) {
    setSelectedId(node?.id || ''); setParentFilter(''); setQuery(''); setNotice('');
    const index = node ? levels.findIndex(level => level.kind === node.kind) : -1;
    setActiveKind(levels[index + 1]?.kind || 'all');
    if (node) {
      const parents = pathFor(node).map(item => item.id);
      setCollapsed(current => current.filter(id => !parents.includes(id)));
    }
  }
  function chooseLevel(kind: string) {
    const index = levels.findIndex(level => level.kind === kind);
    // Returning to an earlier level shows its siblings, rather than an empty
    // descendant list that cannot contain groups from that earlier level.
    if (selected && index >= 0 && index <= selectedLevel) {
      const context = pathFor(selected).reverse().find(node => levels.findIndex(level => level.kind === node.kind) < index);
      setSelectedId(context?.id || '');
    }
    setActiveKind(kind); setParentFilter(''); setQuery('');
  }
  function countForLevel(kind: string) {
    if (kind === 'all') return scope.length;
    const index = levels.findIndex(level => level.kind === kind);
    const context = selected && index <= selectedLevel
      ? pathFor(selected).reverse().find(node => levels.findIndex(level => level.kind === node.kind) < index)
      : selected;
    return nodes.filter(node => node.kind === kind && (!context || pathFor(node).some(parent => parent.id === context.id))).length;
  }
  function createUnit(kind = creationLevel?.kind) {
    if (!manager || !kind) return;
    if (kind === root.kind) { editRoot(); return; }
    const parents = parentsFor(kind);
    if (!parents.length) return;
    const parent = parents.find(node => node.id === selected?.id) || parents.find(node => node.id === effectiveParent) || (parents.length === 1 ? parents[0] : undefined);
    setError(''); setDialog({ mode: 'create', kind, name: '', parentId: parent?.id || '', startDate: '', endDate: '' });
  }
  function editNode(node: StructureNode) {
    if (!manager) return;
    if (node.isRoot) { editRoot(node.row); return; }
    setError(''); setDialog({ mode: 'edit', id: node.id, kind: node.kind, name: node.name, parentId: node.parentId, startDate: String(node.row.start_date || ''), endDate: String(node.row.end_date || '') });
  }
  function deleteNode(node: StructureNode) {
    if (!manager) return;
    if (node.isRoot) { removeRoot(node.row); return; }
    setError(''); setDialog({ mode: 'delete', id: node.id, kind: node.kind, name: node.name, parentId: node.parentId, startDate: '', endDate: '' });
  }
  function closeDialog() { if (!saving.current) { setDialog(null); setError(''); } }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || !manager || saving.current) return;
    const target = { ...dialog };
    const name = target.name.trim();
    if (target.mode !== 'delete') {
      if (!name || name.length > 120) { setError('Enter a name between 1 and 120 characters.'); return; }
      if ((target.mode === 'create' || canMoveParent) && !dialogParents.some(node => node.id === target.parentId)) { setError(`Choose a ${parentLabel(target.kind).toLocaleLowerCase() || 'parent'} before continuing.`); return; }
      if (nodes.some(node => node.id !== target.id && node.kind === target.kind && node.parentId === target.parentId && node.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) { setError('This name already exists under the selected parent.'); return; }
      if (hasDates(target.kind) && target.startDate && target.endDate && target.startDate > target.endDate) { setError('The end date must be on or after the start date.'); return; }
    }
    const controller = new AbortController(); request.current = controller;
    saving.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const dates = hasDates(target.kind) ? target.mode === 'create'
        ? { ...(target.startDate ? { start_date: target.startDate } : {}), ...(target.endDate ? { end_date: target.endDate } : {}) }
        : { start_date: target.startDate || null, end_date: target.endDate || null } : {};
      const payload = target.mode === 'create' ? { kind: target.kind, name, parent_id: target.parentId, ...dates }
        : { name, ...dates, ...(canMoveParent && target.parentId !== dialogNode?.parentId ? { parent_id: target.parentId } : {}) };
      await workspaceApi(`/enterprise/academic-units${target.mode === 'create' ? '' : `/${encodeURIComponent(target.id || '')}`}`, token, {
        method: target.mode === 'create' ? 'POST' : target.mode === 'edit' ? 'PATCH' : 'DELETE',
        ...(target.mode === 'delete' ? {} : { body: JSON.stringify(payload) }), signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setDialog(null);
      if (target.mode === 'delete' && target.id === selectedId) {
        const parent = nodes.find(node => node.id === target.parentId);
        selectNode(parent);
      }
      setNotice(`${kindLabel(target.kind)} ${target.mode === 'delete' ? 'deleted' : target.mode === 'create' ? 'created' : 'updated'} successfully.`);
      onSaved();
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Unable to save this change. Please try again.'); }
    finally { if (request.current === controller) { saving.current = false; if (!controller.signal.aborted) setBusy(false); } }
  }

  function tree(items: StructureNode[], ancestors: string[] = []) {
    return <ul>{items.filter(node => !ancestors.includes(node.id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(node => {
      const children = nodes.filter(item => item.parentId === node.id);
      const expanded = !collapsed.includes(node.id);
      return <li key={node.id}><div className={`as-tree-row ${selected?.id === node.id ? 'selected' : ''}`}>
        {children.length ? <button type="button" className="as-tree-toggle" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${node.name}`} aria-expanded={expanded} onClick={() => setCollapsed(current => expanded ? [...current, node.id] : current.filter(id => id !== node.id))}>{expanded ? <ChevronDown size={13}/> : <ChevronRight size={13}/>}</button> : <span className="as-tree-leaf"><Folder size={13}/></span>}
        <button type="button" className="as-tree-select" aria-current={selected?.id === node.id ? 'true' : undefined} onClick={() => selectNode(node)}><span>{node.name}</span><small>{kindLabel(node.kind)}</small></button>
      </div>{children.length > 0 && expanded && tree(children, [...ancestors, node.id])}</li>;
    })}</ul>;
  }

  return <div className="academic-structure">
    {notice && <div className="ws-notice as-notice" role="status"><CheckCircle2 size={16}/>{notice}</div>}
    <div className="as-layout">
      <aside className="ws-card as-sidebar"><header><span><Layers3 size={17}/>Academic structure</span><small>{structure?.institution_type || 'Institution'} workspace</small></header>
        <nav aria-label="Academic hierarchy"><button type="button" className={`as-tree-all ${!selected ? 'selected' : ''}`} aria-current={!selected ? 'true' : undefined} onClick={() => selectNode()}><Building2 size={16}/><span>{String(data.institution?.name || 'All departments')}</span><small>{data.departments.length}</small></button>
          {nodes.length ? tree(nodes.filter(node => !node.parentId || !nodes.some(parent => parent.id === node.parentId))) : <p className="as-tree-empty">Your {root.label.toLocaleLowerCase()} will appear here.</p>}
        </nav>
        <p className="as-sidebar-help">{semesterLevel ? 'Add semesters within a batch to organise its curriculum by term. Semesters are optional.' : structure ? 'Choose a group to explore its next level and connected classes.' : 'Organise departments and review their connected classes.'}</p>
      </aside>
      <div className="as-content">
        <nav className="as-breadcrumb" aria-label="Academic structure breadcrumb"><ol><li><button type="button" aria-current={!selected ? 'page' : undefined} onClick={() => selectNode()}>All {root.label.toLocaleLowerCase()}</button></li>{selected && pathFor(selected).map(node => <li key={node.id}><ChevronRight size={12}/><button type="button" aria-current={node.id === selected.id ? 'page' : undefined} onClick={() => selectNode(node)}>{node.name}</button></li>)}</ol></nav>
        {selected && <section className="ws-card as-selected"><div className="as-node-symbol">{hasDates(selected.kind) ? <CalendarDays size={22}/> : <Folder size={22}/>}</div><div className="as-selected-copy"><span>{kindLabel(selected.kind)}</span><h2>{selected.name}</h2><p>{hasDates(selected.kind) ? `${periodText(selected.row)} · ` : ''}{summaryFor(selected)}</p></div>{teachingUnitFor(selected) && <div className="as-course-selected"><span className={`as-assignment-badge ${linkedClassFor(selected) || selected.row.has_class ? "assigned" : ""}`}>{linkedClassFor(selected) || selected.row.has_class ? teacherFor(selected) : "Teacher not assigned"}</span>{manager && <button type="button" className="ws-button primary" disabled={!onAssignTeacher} onClick={() => onAssignTeacher?.(teachingUnitFor(selected)!)}>{linkedClassFor(selected) || selected.row.has_class ? "Reassign teacher" : "Assign teacher"}</button>}{linkedClassFor(selected) && onOpenClass && <button type="button" className="ws-button" onClick={() => onOpenClass(linkedClassFor(selected)!)}>Open class</button>}</div>}{manager && <div className="as-node-actions"><button type="button" className="ws-button" onClick={() => editNode(selected)}><Pencil size={13}/>Edit</button><button type="button" className="ws-icon-button as-delete" aria-label={`Delete ${selected.name}`} onClick={() => deleteNode(selected)}><Trash2 size={15}/></button></div>}</section>}
        <section className="ws-card as-explorer">
          <div className="as-levels" role="tablist" aria-label="Academic levels">{tabLevels.map((level, index) => <button type="button" key={level.kind} id={`academic-tab-${level.kind}`} role="tab" tabIndex={activeKind === level.kind ? 0 : -1} aria-selected={activeKind === level.kind} aria-controls="academic-level-content" onClick={() => chooseLevel(level.kind)} onKeyDown={event => {
            let next = index;
            if (event.key === 'ArrowRight') next = (index + 1) % tabLevels.length;
            else if (event.key === 'ArrowLeft') next = (index - 1 + tabLevels.length) % tabLevels.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = tabLevels.length - 1;
            else return;
            event.preventDefault(); chooseLevel(tabLevels[next].kind);
            event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
          }}>{level.label}{level.optional && <small className="as-optional" title="Organise a batch by semester, or add curriculum directly to the batch.">Optional</small>}<span>{countForLevel(level.kind)}</span></button>)}</div>
          <div className="as-explorer-head"><div><h2>{chosenLevel?.label || 'All academic groups'}</h2><p>{selected ? `Within ${selected.name}` : `Build and explore your ${String(structure?.institution_type || 'institution').toLocaleLowerCase()} hierarchy.`}</p></div>{manager && (selected?.kind === 'batch' && semesterLevel ? <div className="as-create-actions"><button type="button" className="ws-button primary" onClick={() => createUnit('semester')}><Plus size={15}/>Add semester</button>{curriculumLevel && <button type="button" className="ws-button" onClick={() => createUnit(curriculumLevel.kind)}><Plus size={14}/>Add {curriculumLevel.singular.toLocaleLowerCase()}</button>}</div> : creationLevel && <button type="button" className="ws-button primary" onClick={() => createUnit()} disabled={!canCreate}><Plus size={15}/>Add {creationLevel.singular.toLocaleLowerCase()}</button>)}</div>
          {chosenLevel?.kind === 'semester' && <p className="as-level-help">Group {curriculumLevel?.label.toLocaleLowerCase() || 'curriculum'} within each semester. You can also keep curriculum directly under a batch.</p>}
          <div className="as-toolbar"><label className="as-search"><Search size={15}/><input type="search" aria-label="Search academic groups" placeholder={selected ? `Search within ${selected.name}…` : 'Search academic groups…'} value={query} onChange={event => { setQuery(event.target.value); if (event.target.value.trim()) { setActiveKind('all'); setParentFilter(''); } }}/></label>{matchingParents.length > 0 && <select aria-label={`Filter by ${chosenLevel ? parentLabel(chosenLevel.kind).toLocaleLowerCase() : 'parent group'}`} value={effectiveParent} onChange={event => setParentFilter(event.target.value)}><option value="">All {chosenLevel ? parentKindsFor(levels, chosenLevel.kind).map(kind => levels.find(level => level.kind === kind)?.label.toLocaleLowerCase()).join(' / ') : 'parents'}</option>{matchingParents.map(node => <option key={node.id} value={node.id}>{pathFor(node).map(item => item.name).join(' / ')}</option>)}</select>}<div className="as-view-toggle" role="group" aria-label="Display groups"><button type="button" aria-label="Grid view" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><LayoutGrid size={15}/></button><button type="button" aria-label="List view" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={17}/></button></div></div>
          <div id="academic-level-content" role="tabpanel" tabIndex={0} aria-labelledby={`academic-tab-${activeKind}`}>
            {visible.length ? <div className={`as-units ${view}`}>{visible.map(node => <article className="as-unit" key={node.id}><div className="as-unit-top"><span className="as-unit-kind">{hasDates(node.kind) ? <CalendarDays size={14}/> : <Folder size={14}/>} {kindLabel(node.kind)}</span>{manager && <div className="as-unit-actions"><button type="button" aria-label={`Edit ${node.name}`} onClick={() => editNode(node)}><Pencil size={13}/></button><button type="button" aria-label={`Delete ${node.name}`} onClick={() => deleteNode(node)}><Trash2 size={13}/></button></div>}</div><button type="button" className="as-unit-open" onClick={() => selectNode(node)}><h3>{node.name}</h3><ArrowRight size={16}/></button><p className="as-unit-path">{pathFor(node).slice(0, -1).map(item => item.name).join(' / ') || String(data.institution?.name || 'Institution')}</p>{hasDates(node.kind) && <p className="as-unit-date"><CalendarDays size={12}/>{periodText(node.row)}</p>}{teachingUnitFor(node) && <div className="as-course-assignment"><span className={`as-assignment-badge ${linkedClassFor(node) || node.row.has_class ? "assigned" : ""}`}>{linkedClassFor(node) || node.row.has_class ? teacherFor(node) : "Teacher not assigned"}</span>{manager && <button type="button" className="ws-button" disabled={!onAssignTeacher} onClick={() => onAssignTeacher?.(teachingUnitFor(node)!)}>{linkedClassFor(node) || node.row.has_class ? "Reassign teacher" : "Assign teacher"}</button>}{linkedClassFor(node) && onOpenClass && <button type="button" className="as-open-class" onClick={() => onOpenClass(linkedClassFor(node)!)}>Open class <ArrowRight size={12}/></button>}{linkedClassFor(node)?.code ? <small>Class Code: {String(linkedClassFor(node)?.code)}</small> : null}{Number(node.row.linked_class_count || 0) > 1 && <small className="as-legacy-note">{String(node.row.linked_class_count)} existing classes retained</small>}</div>}<footer>{hasDates(node.kind) ? <span className="as-unit-summary">{summaryFor(node)}</span> : <><span><Layers3 size={12}/>{descendantsOf(node).length} groups</span><span><BookOpen size={12}/>{classesFor(node).length} classes</span></>}</footer></article>)}</div> : <div className="as-empty"><span><Folder size={28}/></span><h3>{normalizedQuery || effectiveParent ? 'No matching groups' : selected && !nextLevel ? 'This is the final academic level' : `No ${(chosenLevel?.label || 'groups').toLocaleLowerCase()} yet`}</h3><p>{normalizedQuery || effectiveParent ? 'Try another name or clear the parent filter.' : selected && !nextLevel ? teachingUnitFor(selected) ? linkedClassFor(selected) || selected.row.has_class ? 'This course is an attendance class. Open it above to view its roster and attendance.' : 'Assign a teacher to use this course as an attendance class.' : 'Connected classes are shown below.' : canCreate && creationLevel ? `Add a ${creationLevel.singular.toLocaleLowerCase()} to organise your academic structure.` : creationLevel && prerequisiteLevel ? `Create a ${parentLabel(creationLevel.kind).toLocaleLowerCase()} first, then add ${creationLevel.label.toLocaleLowerCase()} beneath it.` : 'Your authorised academic groups will appear here.'}</p>{(normalizedQuery || effectiveParent) ? <button type="button" className="ws-button" onClick={() => { setQuery(''); setParentFilter(''); }}>Clear filters</button> : canCreate && creationLevel ? <button type="button" className="ws-button primary" onClick={() => createUnit()}><Plus size={14}/>Add {creationLevel.singular.toLocaleLowerCase()}</button> : prerequisiteLevel && manager ? <button type="button" className="ws-button" onClick={() => chooseLevel(prerequisiteLevel.kind)}>View {prerequisiteLevel.label.toLocaleLowerCase()}</button> : null}</div>}
          </div>
          {visible.length > 0 && <div className="as-result-count">{visible.length} {visible.length === 1 ? 'group' : 'groups'}{selected ? ` within ${selected.name}` : ''}</div>}
        </section>
        {selected && <section className="ws-card as-classes"><header><div><h2>Connected classes <span>{selectedClasses.length}</span></h2><p>Classes assigned to this group or its descendants.</p></div><Link href={`${data.user.role === 'hod' ? '/hod' : data.user.role === 'teacher' ? '/dashboard' : data.user.role === 'student' ? '/student/dashboard' : '/admin'}/classes`}>View classes<ArrowRight size={13}/></Link></header>{selectedClasses.length ? <ul>{selectedClasses.slice(0, 20).map(row => <li key={String(row.id)}><span className="as-class-symbol"><BookOpen size={16}/></span><div><strong>{nameOf(row)}</strong><small>{String(row.academic_path_label || row.batch_name || row.subject || 'Attendance class')}</small></div><span>{Array.isArray(row.students) ? row.students.length : 0} students</span>{onOpenClass && <button type="button" className="as-open-class" onClick={() => onOpenClass(row)}>Open class<ArrowRight size={12}/></button>}</li>)}</ul> : <div className="as-no-classes"><BookOpen size={21}/><p>No teacher-assigned classes in this group yet.</p><small>Assign teachers to its courses, subjects or modules. Each becomes the attendance class.</small></div>}{selectedClasses.length > 20 && <p className="as-class-limit">Showing 20 of {selectedClasses.length} classes. Open Classes to view all.</p>}</section>}
      </div>
    </div>
    {dialog && <ModalLayer onClose={closeDialog} closeDisabled={busy} labelledBy="academic-dialog-title" describedBy="academic-dialog-description"><div className="ws-dialog-overlay as-dialog-overlay"><div className="ws-dialog as-dialog lernova-modal-surface">
      <div className="ws-dialog-head"><h2 id="academic-dialog-title">{dialog.mode === 'delete' ? 'Delete' : dialog.mode === 'edit' ? 'Edit' : 'Add'} {kindLabel(dialog.kind).toLocaleLowerCase()}</h2><button type="button" className="ws-icon-button" aria-label="Close dialog" disabled={busy} onClick={closeDialog}><X size={19}/></button></div>
      <form onSubmit={submit}>
        <div className="ws-dialog-body">
          <p id="academic-dialog-description" className="as-dialog-description">{dialog.mode === 'delete'
            ? <>Delete <strong>{dialog.name}</strong>? This removes the saved {kindLabel(dialog.kind).toLocaleLowerCase()}. Groups with children or assigned classes must be emptied first.</>
            : dialog.kind === 'semester' ? <>Set the semester name and optional dates. Its {curriculumLevel?.label.toLocaleLowerCase() || 'curriculum'} and classes will appear beneath it.</>
            : canMoveParent ? <>Keep this {kindLabel(dialog.kind).toLocaleLowerCase()} in its current batch, or assign it to a semester within that batch. Connected classes and attendance stay with it.</>
            : <>Keep each {kindLabel(dialog.kind).toLocaleLowerCase()} within its assigned {parentLabel(dialog.kind).toLocaleLowerCase() || 'parent group'}.</>}</p>
          {error && <div className="ws-notice error" role="alert"><AlertCircle size={16}/>{error}</div>}
          {dialog.mode === 'delete' ? <div className="as-delete-target"><Folder size={19}/><div><strong>{dialog.name}</strong><small>{dialogNode ? pathFor(dialogNode).map(item => item.name).join(' / ') : kindLabel(dialog.kind)}</small></div></div> : <fieldset disabled={busy}>
            <label className="ws-field"><span>{kindLabel(dialog.kind)} name <span aria-hidden="true">*</span></span><input data-initial-focus value={dialog.name} required maxLength={120} placeholder={dialog.kind === 'semester' ? 'e.g. Semester 1' : undefined} onChange={event => setDialog({ ...dialog, name: event.target.value })}/></label>
            <label className="ws-field"><span>{parentLabel(dialog.kind) || 'Parent group'} <span aria-hidden="true">*</span></span>{dialog.mode === 'create' || canMoveParent
              ? <select required value={dialog.parentId} onChange={event => setDialog({ ...dialog, parentId: event.target.value })}><option value="">Choose {parentLabel(dialog.kind).toLocaleLowerCase() || 'a parent'}</option>{dialogParents.map(node => <option key={node.id} value={node.id}>{pathFor(node).map(item => item.name).join(' / ')}</option>)}</select>
              : <input readOnly value={nodes.find(node => node.id === dialog.parentId)?.name || 'Assigned parent'}/>}
              <small>{canMoveParent ? 'Choose the current batch or one of its semesters. Moving to another batch is not supported.' : dialog.mode === 'edit' ? 'The academic level and parent remain fixed.' : dialogParentKinds.includes('semester') && dialogParentKinds.includes('batch') ? 'Choose a semester for term-wise curriculum, or choose a batch to keep it directly within the batch.' : `Choose an existing ${parentLabel(dialog.kind).toLocaleLowerCase() || 'parent group'}.`}</small>
            </label>
            {hasDates(dialog.kind) && <div className="as-date-fields"><label className="ws-field"><span>{kindLabel(dialog.kind)} start date <small>(optional)</small></span><input type="date" value={dialog.startDate} max={dialog.endDate || undefined} onChange={event => setDialog({ ...dialog, startDate: event.target.value })}/></label><label className="ws-field"><span>{kindLabel(dialog.kind)} end date <small>(optional)</small></span><input type="date" value={dialog.endDate} min={dialog.startDate || undefined} onChange={event => setDialog({ ...dialog, endDate: event.target.value })}/></label></div>}
          </fieldset>}
        </div>
        <div className="ws-dialog-footer"><button type="button" data-initial-focus={dialog.mode === 'delete' ? true : undefined} className="ws-button" disabled={busy} onClick={closeDialog}>Cancel</button><button type="submit" className={`ws-button ${dialog.mode === 'delete' ? 'danger' : 'primary'}`} disabled={busy}>{busy && <Loader2 size={14} className="ws-spinner"/>}{busy ? dialog.mode === 'delete' ? 'Deleting…' : 'Saving…' : dialog.mode === 'delete' ? `Delete ${kindLabel(dialog.kind).toLocaleLowerCase()}` : 'Save changes'}</button></div>
      </form>
    </div></div></ModalLayer>}
  </div>;
}

export default AcademicStructureView;

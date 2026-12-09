"""Typed academic trees layered over existing department permission roots.

Only indexes are created at startup. Institution records, roots, batches and other
academic units are created solely by authorized user actions.
"""
from contextvars import ContextVar
from contextlib import contextmanager, nullcontext
from datetime import date, datetime, timezone
import re
import secrets
import uuid

from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError


def level(kind, label, singular, optional=False):
    return {'kind': kind, 'label': label, 'singular': singular, **({'optional': True} if optional else {})}


SCHEMAS = {
    'University': [level('department', 'Departments / Schools', 'Department / School'), level('program', 'Programs', 'Program'), level('batch', 'Batches', 'Batch'), level('course', 'Courses / Subjects', 'Course / Subject')],
    'College': [level('department', 'Departments', 'Department'), level('program', 'Programs', 'Program'), level('batch', 'Batches', 'Batch'), level('course', 'Courses / Subjects', 'Course / Subject')],
    'School': [level('section', 'Sections', 'Section'), level('grade', 'Grades / Classes', 'Grade / Class'), level('batch', 'Batches', 'Batch'), level('division', 'Divisions', 'Division'), level('subject', 'Subjects', 'Subject')],
    'Coaching centre': [level('exam_category', 'Exam categories', 'Exam category'), level('program', 'Programs', 'Program'), level('batch', 'Batches', 'Batch'), level('subject', 'Subjects', 'Subject'), level('topic', 'Topics', 'Topic')],
    'Training institute': [level('training_category', 'Training categories', 'Training category'), level('program', 'Programs / Courses', 'Program / Course'), level('batch', 'Batches', 'Batch'), level('module', 'Modules', 'Module'), level('lesson', 'Lessons', 'Lesson')],
    'Other': [level('category', 'Categories', 'Category'), level('program', 'Programs / Courses', 'Program / Course'), level('batch', 'Batches', 'Batch'), level('module', 'Modules', 'Module'), level('lesson', 'Lessons', 'Lesson')],
}

TEACHING_KINDS = {
    'University': ['course'], 'College': ['course'],
    'School': ['subject'], 'Coaching centre': ['subject'],
    'Training institute': ['module'], 'Other': ['module'],
}

# Existing batch-to-curriculum links remain valid. Semesters are explicitly
# created by an administrator, never generated for existing institutions.
for levels in SCHEMAS.values():
    batch_index = next(index for index, item in enumerate(levels) if item['kind'] == 'batch')
    levels.insert(batch_index + 1, level('semester', 'Semesters', 'Semester', optional=True))


def allowed_parent_kinds(schema, kind):
    """Return the preceding level, including any optional levels it can skip."""
    kinds = [item['kind'] for item in schema]
    if kind not in kinds[1:]:
        return []
    index, result = kinds.index(kind) - 1, []
    while index >= 0:
        result.append(kinds[index])
        if not schema[index].get('optional'):
            break
        index -= 1
    return result


def fail(status, message):
    raise HTTPException(status_code=status, detail=message)


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def canonical_type(value):
    if not isinstance(value, str):
        return None
    return next((name for name in SCHEMAS if value.strip().casefold() == name.casefold()), None)


def institution_types():
    return {'types': [{'type': name, 'levels': [dict(item) for item in levels], 'teaching_kinds': TEACHING_KINDS[name]} for name, levels in SCHEMAS.items()]}


class UnitCreate(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    kind: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=120)
    parent_id: str = Field(min_length=1, max_length=200)
    start_date: str | None = Field(default=None, max_length=10)
    end_date: str | None = Field(default=None, max_length=10)


class UnitUpdate(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    start_date: str | None = Field(default=None, max_length=10)
    end_date: str | None = Field(default=None, max_length=10)
    parent_id: str | None = Field(default=None, min_length=1, max_length=200)


class TeacherAssignment(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    teacher_id: str = Field(min_length=1, max_length=200)
    enrollment_mode: str | None = Field(default=None, max_length=40)
    class_id: str | int | None = None


class InstitutionStructure:
    def __init__(self, enterprise):
        self._read_snapshot = ContextVar('structure_read_snapshot', default=None)
        self.service = enterprise
        self.db = enterprise.db
        self.units = self.db.academic_units
        self.units.create_index('id', unique=True)
        # database_schema.ensure_query_indexes() may already own this key set
        # under a query_* name; create_index rejects a second name for it.
        unit_keys = [('institution_id', 1), ('department_id', 1), ('kind', 1)]
        unit_index_keys = [list(info['key']) for info in self.units.index_information().values()]
        if unit_keys not in unit_index_keys:
            self.units.create_index(unit_keys)
        self.units.create_index([('institution_id', 1), ('parent_id', 1)])
        self.db.classes.create_index([('institution_id', 1), ('batch_id', 1)])
        self.db.classes.create_index([('institution_id', 1), ('academic_unit_id', 1)])
        # Legacy data may contain multiple classrooms per curriculum node. Do
        # not rewrite or discard them to create an index. All new assignments
        # claim a separate unique key, after checking those legacy links too.
        self.db.classes.create_index('academic_assignment_key', unique=True, sparse=True)

    @contextmanager
    def read_snapshot(self, account):
        tenant = account.get('institution_id')
        snapshot = None
        if tenant:
            snapshot = {'tenant': tenant, 'institutions': {tenant: self.db.institutions.find_one({'id': tenant})},
                        'academic_units': {row['id']: row for row in self.units.find({'institution_id': tenant})},
                        'departments': {row['id']: row for row in self.db.departments.find({'institution_id': tenant})}}
        token = self._read_snapshot.set(snapshot)
        try:
            yield
        finally:
            self._read_snapshot.reset(token)

    def display_record(self, collection, identifier, tenant):
        snapshot = self._read_snapshot.get()
        if snapshot and snapshot['tenant'] == tenant:
            return snapshot[collection].get(identifier)
        query = {'id': identifier}
        if collection != 'institutions':
            query['institution_id'] = tenant
        return self.db[collection].find_one(query)

    def institution(self, account):
        identifier = account.get('institution_id')
        return self.display_record('institutions', identifier, identifier) if identifier else None

    def schema(self, institution):
        return SCHEMAS[canonical_type((institution or {}).get('type')) or 'Other']

    def teaching_kinds(self, institution):
        return TEACHING_KINDS[canonical_type((institution or {}).get('type')) or 'Other']

    def requires_batch(self, institution):
        return bool(institution and (canonical_type(institution.get('type')) or self.units.find_one({'institution_id': institution['id']}, {'_id': 1})))

    def class_write_lock(self, account):
        identifier = account.get('institution_id')
        return self.service.lock('departments:' + identifier) if identifier else nullcontext()

    def path(self, unit):
        institution_id = unit.get('institution_id')
        institution = self.display_record('institutions', institution_id, institution_id)
        if not institution:
            fail(422, 'The academic unit belongs to an unavailable institution.')
        schema = self.schema(institution)
        kinds = [item['kind'] for item in schema]
        kind = unit.get('kind')
        if kind not in kinds[1:]:
            fail(422, 'The academic hierarchy is invalid.')
        current, result, visited = unit, [], set()
        department_id = unit.get('department_id')
        while True:
            identifier = current.get('id')
            if not isinstance(identifier, str) or identifier in visited or current.get('kind') not in kinds[1:] or current.get('institution_id') != institution_id or current.get('department_id') != department_id:
                fail(422, 'The academic hierarchy is invalid.')
            visited.add(identifier)
            result.append({'id': identifier, 'kind': current['kind'], 'name': current.get('name', '')})
            allowed = allowed_parent_kinds(schema, current['kind'])
            if kinds[0] in allowed:
                break
            current = self.display_record('academic_units', current.get('parent_id'), institution_id)
            if not current or current.get('kind') not in allowed:
                fail(422, 'The academic hierarchy is incomplete or skips a required level.')
        if current.get('parent_id') != department_id:
            fail(422, 'The academic hierarchy has a different permission root.')
        department = self.display_record('departments', department_id, institution_id)
        if not department:
            fail(422, 'The academic hierarchy has no permission root.')
        result.append({'id': department_id, 'kind': kinds[0], 'name': department.get('name', '')})
        return list(reversed(result))

    def context(self, item):
        unit_id = item.get('academic_unit_id')
        unit = self.display_record('academic_units', unit_id, item.get('institution_id')) if isinstance(unit_id, str) and unit_id else None
        try:
            path = self.path(unit) if unit else []
        except HTTPException:
            path = []
        batch = next((entry for entry in path if entry['kind'] == 'batch'), None)
        semester = next((entry for entry in path if entry['kind'] == 'semester'), None)
        program = next((entry for entry in path if entry['kind'] in {'program', 'grade'}), None)
        return {'academic_path': path, 'academic_path_label': ' / '.join(entry['name'] for entry in path),
                'batch_id': batch['id'] if batch else None, 'batch_name': batch['name'] if batch else '',
                'semester_id': semester['id'] if semester else None, 'semester_name': semester['name'] if semester else '',
                'program_name': program['name'] if program else ''}

    def enrich_class(self, item):
        return {**item, **self.context(item)}

    def visible_units(self, account, classes=None):
        if not account.get('institution_id'):
            return []
        institution_id, role = account['institution_id'], account.get('role')
        if role in {'owner', 'hod'}:
            return list(self.units.find({'institution_id': institution_id, 'department_id': {'$in': list(self.service.department_ids(account))}}, {'_id': 0}))
        classes = classes if classes is not None else list(self.db.classes.find(self.service.class_filter(account)))
        ids = set()
        if role == 'teacher' and account.get('department_id'):
            ids.update(row['id'] for row in self.units.find({'institution_id': institution_id, 'department_id': account['department_id']}, {'id': 1}))
        for item in classes:
            ids.update(entry['id'] for entry in self.context(item)['academic_path'][1:])
        return list(self.units.find({'institution_id': institution_id, 'id': {'$in': list(ids)}}, {'_id': 0}))

    def scoped_unit(self, account, identifier, mutation=False):
        if not isinstance(identifier, str) or not identifier or len(identifier) > 200:
            fail(422, 'Choose a valid academic unit.')
        row = self.units.find_one({'id': identifier, 'institution_id': account.get('institution_id')}, {'_id': 0})
        if not row:
            fail(404, 'Academic unit not found in your workspace.')
        if mutation or account.get('role') in {'owner', 'hod'}:
            self.service.department(account, row['department_id'])
        elif identifier not in {item['id'] for item in self.visible_units(account)}:
            fail(404, 'Academic unit not found in your workspace.')
        return row

    def workspace(self, account, classes):
        institution = self.institution(account)
        if not institution:
            return None
        units = self.visible_units(account, classes)
        enriched = []
        visible_classes = {}
        for item in classes:
            if item.get('institution_id') == institution['id'] and item.get('academic_unit_id'):
                visible_classes.setdefault(item['academic_unit_id'], []).append(item)
        teachers = {row['id']: row for row in self.db.users.find({'id': {'$in': list({item.get('teacher_id') for item in classes})}}, {'id': 1, 'name': 1})}
        for unit in units:
            context = self.context({'institution_id': unit['institution_id'], 'academic_unit_id': unit['id']})
            linked = visible_classes.get(unit['id'], [])
            assignment = {'is_teaching_unit': unit['kind'] in self.teaching_kinds(institution), 'has_class': bool(linked)}
            if account.get('role') in {'owner', 'hod'}:
                assignment['linked_class_count'] = len(linked)
            if len(linked) == 1:
                teacher = teachers.get(linked[0].get('teacher_id'), {})
                assignment.update(assigned_class_id=linked[0]['id'], assigned_teacher_id=linked[0].get('teacher_id'), assigned_teacher_name=teacher.get('name', ''))
            enriched.append({**unit, **context, **assignment})
        return {'institution_type': canonical_type(institution.get('type')) or 'Other',
                'levels': [dict(item) for item in self.schema(institution)], 'units': enriched,
                'requires_batch': self.requires_batch(institution), 'teaching_kinds': self.teaching_kinds(institution)}

    def context_departments(self, account, classes):
        if not account.get('institution_id'):
            return []
        role = account.get('role')
        identifiers = set(self.service.department_ids(account)) if role != 'student' else set()
        for item in classes:
            if item.get('institution_id') == account.get('institution_id') and item.get('department_id'):
                identifiers.add(item['department_id'])
        # Existing department nesting remains a permission model; show only needed ancestor context.
        if role in {'student', 'teacher'}:
            pending = list(identifiers)
            while pending:
                row = self.db.departments.find_one({'id': pending.pop(), 'institution_id': account.get('institution_id')})
                parent = (row or {}).get('parent_id')
                if parent and parent not in identifiers:
                    identifiers.add(parent); pending.append(parent)
        rows = list(self.db.departments.find({'institution_id': account.get('institution_id'), 'id': {'$in': list(identifiers)}}, {'_id': 0}))
        if role in {'student', 'teacher'}:
            return [{key: row.get(key) for key in ('id', 'institution_id', 'name', 'parent_id')} for row in rows]
        return rows

    def assign_class(self, account, teacher, payload, existing=None):
        for key in ('academic_unit_id', 'batch_id'):
            if key in payload and payload[key] is not None and (not isinstance(payload[key], str) or not payload[key].strip() or len(payload[key]) > 200):
                fail(422, 'Choose valid academic unit and batch identifiers.')
        institution_id = teacher.get('institution_id')
        institution = self.display_record('institutions', institution_id, institution_id) if institution_id else None
        supplied = 'academic_unit_id' in payload
        unit_id = payload.get('academic_unit_id') if supplied else (existing or {}).get('academic_unit_id')
        if not institution:
            if payload.get('academic_unit_id') or payload.get('batch_id'):
                fail(422, 'Academic units are available only in institution workspaces.')
            payload.pop('academic_unit_id', None)
            payload.pop('batch_id', None)
            return payload
        if not unit_id:
            if payload.get('batch_id'):
                fail(422, 'Select an academic unit; the batch is assigned by the server.')
            if existing and existing.get('academic_unit_id'):
                fail(422, 'A class cannot be removed from its academic structure. Select another teaching course.')
            if existing is None and self.requires_batch(institution):
                fail(422, 'Create a batch and select its course, subject or module before assigning an institution class.')
            # Read-time empty context must not add or clear assignment fields on
            # an ordinary save of an unassigned legacy classroom.
            payload.pop('academic_unit_id', None)
            payload.pop('batch_id', None)
            return payload
        if not isinstance(unit_id, str):
            fail(422, 'Choose a valid academic unit.')
        row = self.units.find_one({'id': unit_id, 'institution_id': institution_id}, {'_id': 0})
        if not row:
            fail(404, 'Academic unit not found in your institution.')
        unchanged = bool(existing and unit_id == existing.get('academic_unit_id'))
        if account['role'] in {'owner', 'hod'}:
            self.service.department(account, row['department_id'])
        elif row['department_id'] != (existing or {}).get('department_id') or not unchanged:
            if row['department_id'] != teacher.get('department_id'):
                fail(403, 'Choose an academic unit in your assigned department.')
        path = self.path(row)
        batch = next((entry for entry in path if entry['kind'] == 'batch'), None)
        if not batch:
            fail(422, 'Select a course, subject or module within a batch.')
        teachable = row['kind'] in self.teaching_kinds(institution)
        if not teachable and not unchanged:
            fail(422, 'Select a course, subject or module to assign as the teaching class.')
        if teachable:
            duplicates = self.db.classes.find({'institution_id': institution_id, 'academic_unit_id': unit_id}, {'id': 1})
            if any(not existing or str(other['id']) != str(existing['id']) for other in duplicates):
                # Existing duplicate classrooms remain editable without claiming
                # the new key; creating, adopting or reassigning one is blocked.
                if not unchanged or any(key in payload and payload[key] != existing.get(key) for key in ('teacher_id', 'academic_unit_id')):
                    fail(409, 'This course already has an assigned class. Open its existing class to manage it.')
            else:
                payload['academic_assignment_key'] = institution_id + ':' + unit_id
            # A course is its attendance class. Ignore stale client-side names
            # on roster saves and use the authoritative curriculum name.
            payload['name'] = row['name']
        if 'batch_id' in payload and payload['batch_id'] != batch['id']:
            fail(422, 'The batch must match the selected academic unit.')
        if 'department_id' in payload and payload['department_id'] != row['department_id']:
            fail(422, 'The department must match the selected academic unit.')
        if account['role'] == 'teacher' and existing and row['department_id'] != existing.get('department_id'):
            fail(403, 'Only an administrator can change a class department.')
        payload.update(academic_unit_id=unit_id, batch_id=batch['id'], department_id=row['department_id'], institution_id=institution_id)
        return payload

    def sync_class_labels(self, item):
        """Keep persisted labels consistent for legacy readers and join codes."""
        identifier = str(item['id'])
        self.db.enterprise_codes.update_many({'kind': 'class', 'entity_id': identifier}, {'$set': {'label': item['name']}})
        self.db.absence_reasons.update_many({'class_id': identifier}, {'$set': {'class_name': item['name'], 'teacher_id': item['teacher_id'], 'department_id': item.get('department_id')}})

    def reconcile_teacher_change(self, before, after):
        if before and before.get('teacher_id') != after.get('teacher_id'):
            # Active QR tokens belong to their issuing teacher. Retire those
            # ephemeral tokens without modifying historical marks or sessions.
            # The replacement teacher can then start their own QR attendance.
            with self.service.lock('qr:' + str(after['id'])):
                variants = [after['id'], str(after['id']).strip()]
                try:
                    variants.append(int(str(after['id']).strip()))
                except (ValueError, TypeError):
                    pass
                self.db.qr_sessions.delete_many({'class_id': {'$in': variants}, 'teacher_id': before.get('teacher_id')})

    def assign_teacher(self, account, identifier, payload):
        self.service.require(account, {'owner', 'hod'})
        mode = payload.enrollment_mode
        if mode is not None and mode not in {'manual_entry', 'enrollment_via_id', 'import_data'}:
            fail(422, 'Choose a supported enrollment mode.')
        if payload.class_id is not None and (isinstance(payload.class_id, bool) or not str(payload.class_id).strip() or len(str(payload.class_id)) > 200):
            fail(422, 'Choose a valid existing class.')
        self.service.rate_limit('academic-assign:' + account['id'], 120)
        with self.service.lock('classes:' + str(account.get('institution_id'))), self.class_write_lock(account):
            unit = self.scoped_unit(account, identifier, mutation=True)
            if unit['kind'] not in self.teaching_kinds(self.institution(account)):
                fail(422, 'Assign a teacher to a course, subject or module.')
            matches = list(self.db.classes.find({'institution_id': account['institution_id'], 'academic_unit_id': identifier}))
            if len(matches) > 1:
                fail(409, 'This course has multiple legacy classes. Resolve those links before assigning a teacher.')
            item = matches[0] if matches else None
            if item:
                self.service.scoped_class(account, item['id'])
            if payload.class_id is not None:
                adopted = self.service.scoped_class(account, payload.class_id)
                if item and str(item['id']) != str(adopted['id']):
                    fail(409, 'This course already has an assigned class.')
                old_unit = adopted.get('academic_unit_id')
                if old_unit and old_unit != identifier:
                    old = self.units.find_one({'id': old_unit, 'institution_id': account['institution_id']})
                    if old and old.get('kind') in self.teaching_kinds(self.institution(account)):
                        fail(409, 'This class is already linked to another teaching course.')
                context = self.context({'institution_id': unit['institution_id'], 'academic_unit_id': identifier})
                previous_batch = adopted.get('batch_id') or self.context(adopted)['batch_id']
                if previous_batch and previous_batch != context['batch_id']:
                    fail(422, 'Choose an existing class from the same batch.')
                if adopted.get('department_id') and adopted['department_id'] != unit['department_id']:
                    fail(422, 'Choose an existing class from the same permission branch.')
                item = adopted
            changes = {'teacher_id': payload.teacher_id, 'academic_unit_id': identifier}
            if mode is not None:
                changes['enrollment_mode'] = mode
            if item:
                self.service.before_class_update(account, item, changes)
                try:
                    self.db.classes.update_one({'_id': item['_id']}, {'$set': {**changes, 'updated_at': timestamp()}})
                except DuplicateKeyError:
                    fail(409, 'This course already has an assigned class.')
                result = self.db.classes.find_one({'_id': item['_id']}, {'_id': 0})
            else:
                changes.update(name=unit['name'], students=[], enrollment_mode=mode or 'enrollment_via_id')
                self.service.before_class_create(account, changes)
                class_id = 100000000000000 + secrets.randbelow(899999999999999)
                while self.db.classes.find_one({'id': class_id}):
                    class_id = 100000000000000 + secrets.randbelow(899999999999999)
                result = {**changes, 'id': class_id, 'class_id': str(class_id), 'subject': '', 'customColumns': [], 'sorting_mode': 'ascending', 'created_at': timestamp(), 'updated_at': timestamp()}
                try:
                    self.db.classes.insert_one(result.copy())
                except DuplicateKeyError:
                    fail(409, 'This course already has an assigned class.')
            self.service.sync_batch_class(result)
            self.sync_class_labels(result)
            self.reconcile_teacher_change(item, result)
            result['code'] = self.service.create_code('class', result['id'], result['name'], result['institution_id'])['code']
            self.service.after_attendance_change(result)
        self.service.audit(account, 'academic_unit.teacher_assigned', identifier, class_id=result['id'], teacher_id=result['teacher_id'])
        result['teacher_name'] = (self.db.users.find_one({'id': result['teacher_id']}) or {}).get('name', '')
        return self.enrich_class(result)

    def validate_dates(self, kind, changes, current=None):
        dates = {'start_date', 'end_date'} & changes.keys()
        if dates and kind not in {'batch', 'semester'}:
            fail(422, 'Start and end dates are available only for batches and semesters.')
        for field in dates:
            value = changes[field]
            if value in (None, ''):
                changes[field] = None
                continue
            try:
                if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value) or date.fromisoformat(value).isoformat() != value:
                    raise ValueError()
            except (ValueError, TypeError):
                fail(422, 'Batch and semester dates must use YYYY-MM-DD.')
        result = {**(current or {}), **changes}
        if result.get('start_date') and result.get('end_date') and result['start_date'] > result['end_date']:
            fail(422, 'The start date must be on or before the end date.')

    def create(self, account, payload):
        self.service.require(account, {'owner', 'hod'})
        institution = self.institution(account)
        if not institution:
            fail(403, 'Academic structure requires an institution workspace.')
        changes = payload.model_dump(exclude_unset=True)
        name = changes['name'].strip()
        if not name:
            fail(422, 'Enter an academic unit name.')
        kinds = [entry['kind'] for entry in self.schema(institution)]
        if changes['kind'] not in kinds[1:]:
            fail(422, 'Choose a supported academic level. Create permission roots in the root structure tab.')
        index = kinds.index(changes['kind'])
        self.validate_dates(changes['kind'], changes)
        self.service.rate_limit('academic-create:' + account['id'], 120)
        with self.class_write_lock(account):
            if index == 1:
                parent = self.service.department(account, changes['parent_id'])
                department_id = parent['id']
            else:
                parent = self.scoped_unit(account, changes['parent_id'], mutation=True)
                if parent['kind'] not in allowed_parent_kinds(self.schema(institution), changes['kind']):
                    fail(422, 'Choose a parent from the preceding academic level or skip an optional semester.')
                self.path(parent)
                department_id = parent['department_id']
            item = {**changes, 'id': str(uuid.uuid4()), 'name': name, 'department_id': department_id,
                    'institution_id': institution['id'], 'created_at': timestamp(), 'updated_at': timestamp()}
            self.units.insert_one(item.copy())
            if item['kind'] == 'batch':
                self.service.create_code('batch', item['id'], item['name'], item['institution_id'], department_id=item['department_id'])
            result = {**item, **self.context({'institution_id': item['institution_id'], 'academic_unit_id': item['id']})}
        self.service.audit(account, 'academic_unit.created', item['id'], kind=item['kind'])
        return result

    def update(self, account, identifier, payload):
        self.service.require(account, {'owner', 'hod'})
        changes = payload.model_dump(exclude_unset=True)
        if not changes:
            fail(422, 'Choose a name, dates or course semester to update.')
        with self.class_write_lock(account):
            item = self.scoped_unit(account, identifier, mutation=True)
            if 'name' in changes:
                if not isinstance(changes['name'], str) or not changes['name'].strip():
                    fail(422, 'Enter an academic unit name.')
                changes['name'] = changes['name'].strip()
            self.validate_dates(item['kind'], changes, item)
            if 'parent_id' in changes:
                schema = self.schema(self.institution(account))
                kinds = [entry['kind'] for entry in schema]
                semester_index = kinds.index('semester')
                if item['kind'] != kinds[semester_index + 1] or not isinstance(changes['parent_id'], str):
                    fail(422, 'Only the curriculum level below a semester can be reassigned within its batch.')
                parent = self.scoped_unit(account, changes['parent_id'], mutation=True)
                if parent['kind'] not in allowed_parent_kinds(schema, item['kind']) or parent['department_id'] != item['department_id']:
                    fail(422, 'Choose this course\'s batch or one of its semesters.')
                old_path = self.path(item)
                new_path = self.path({**item, 'parent_id': parent['id']})
                old_batch = next((entry['id'] for entry in old_path if entry['kind'] == 'batch'), None)
                new_batch = next((entry['id'] for entry in new_path if entry['kind'] == 'batch'), None)
                if not old_batch or old_batch != new_batch:
                    fail(422, 'Courses can only move between semesters within the same batch.')
            self.units.update_one({'id': identifier, 'institution_id': account['institution_id']}, {'$set': {**changes, 'updated_at': timestamp()}})
            if 'name' in changes and item['kind'] in self.teaching_kinds(self.institution(account)):
                self.db.classes.update_many({'institution_id': account['institution_id'], 'academic_unit_id': identifier}, {'$set': {'name': changes['name'], 'updated_at': timestamp()}})
                for linked in self.db.classes.find({'institution_id': account['institution_id'], 'academic_unit_id': identifier}):
                    self.sync_class_labels(linked)
            if item['kind'] == 'batch' and 'name' in changes:
                self.db.enterprise_codes.update_one({'kind': 'batch', 'entity_id': identifier}, {'$set': {'label': changes['name']}})
            updated = self.units.find_one({'id': identifier, 'institution_id': account['institution_id']}, {'_id': 0})
            result = {**updated, **self.context({'institution_id': updated['institution_id'], 'academic_unit_id': updated['id']})}
        self.service.audit(account, 'academic_unit.updated', identifier, fields=list(changes))
        return result

    def delete(self, account, identifier):
        self.service.require(account, {'owner', 'hod'})
        with self.class_write_lock(account):
            item = self.scoped_unit(account, identifier, mutation=True)
            if self.units.find_one({'institution_id': account['institution_id'], 'parent_id': identifier}) or self.db.classes.find_one({'institution_id': account['institution_id'], '$or': [{'academic_unit_id': identifier}, {'batch_id': identifier}]}):
                fail(409, 'Move or remove linked classes and child academic units before deleting this unit.')
            if item['kind'] == 'batch' and self.db.students.find_one({'institution_id': account['institution_id'], 'batch_id': identifier}):
                fail(409, 'Reassign the batch students before deleting this batch.')
            self.units.delete_one({'id': item['id'], 'institution_id': account['institution_id']})
            self.db.enterprise_codes.delete_many({'kind': 'batch', 'entity_id': identifier})
        self.service.audit(account, 'academic_unit.deleted', identifier, kind=item['kind'])
        return {'success': True}


def register_institution_structure(app, service, authenticated):
    @app.get('/enterprise/institution-types')
    def types():
        return institution_types()

    @app.post('/enterprise/academic-units')
    def create(payload: UnitCreate, account=Depends(authenticated)):
        return service.structure.create(account, payload)

    @app.patch('/enterprise/academic-units/{identifier}')
    def update(identifier: str, payload: UnitUpdate, account=Depends(authenticated)):
        return service.structure.update(account, identifier, payload)

    @app.post('/enterprise/academic-units/{identifier}/assign-teacher')
    def assign_teacher(identifier: str, payload: TeacherAssignment, account=Depends(authenticated)):
        return service.structure.assign_teacher(account, identifier, payload)

    @app.delete('/enterprise/academic-units/{identifier}')
    def delete(identifier: str, account=Depends(authenticated)):
        return service.structure.delete(account, identifier)

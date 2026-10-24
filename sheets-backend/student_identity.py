"""Count people independently of the number of class roster records they have."""


def roster_student_entries(db, classes, accounts=()):
    class_ids = [str(item['id']) for item in classes]
    variants = class_ids + [int(value) for value in class_ids if value.isdigit()]
    enrolled = {(str(row['class_id']), str(row.get('student_record_id'))): str(row['student_id'])
                for row in db.enrollments.find({'class_id': {'$in': variants}, 'status': 'active'},
                                              {'class_id': 1, 'student_record_id': 1, 'student_id': 1})}
    email_ids = {str(person.get('email', '')).strip().lower(): str(person['id'])
                 for person in accounts if person.get('email') and person.get('id')}
    entries = []
    for cls in classes:
        for index, row in enumerate(cls.get('students', [])):
            student_id = enrolled.get((str(cls['id']), str(row.get('id')))) or row.get('student_id')
            email = str(row.get('email') or '').strip().lower()
            if student_id and email:
                email_ids[email] = str(student_id)
            entries.append((cls, row, index, str(student_id) if student_id else None, email))
    # Resolve aliases after inspecting every class, including legacy email-only rosters.
    for cls, row, index, student_id, email in entries:
        person_id = student_id or email_ids.get(email)
        key = ('account', person_id) if person_id else ('email', email) if email else ('roster', str(cls['id']), str(row.get('id', index)))
        yield cls, row, key


def workspace_student_count(db, classes, accounts=()):
    keys = {('account', str(person['id'])) for person in accounts}
    keys.update(key for _, _, key in roster_student_entries(db, classes, accounts))
    return len(keys)

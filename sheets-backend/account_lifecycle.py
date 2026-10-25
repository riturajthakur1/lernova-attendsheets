"""Account removal helpers. Call only after ownership and password checks."""
import re


def delete_class_data(db, item):
    identifiers = list({str(item['id']), item['id']})
    query = {'class_id': {'$in': identifiers}}
    db.students.update_many({'enrolled_classes.class_id': {'$in': identifiers}},
                            {'$pull': {'enrolled_classes': query}})
    for name in ('enrollments', 'qr_sessions', 'attendance_sessions', 'absence_reasons'):
        db[name].delete_many(query)
    db.enterprise_codes.delete_many({'kind': 'class', 'entity_id': {'$in': identifiers}})
    db.attendance_derivations.delete_many({'_id': str(item.get('teacher_id')) + ':' + str(item['id'])})
    db.classes.delete_one({'id': item['id'], 'teacher_id': item.get('teacher_id')})


def student_class_query(account, enrollments):
    ids = [str(row['class_id']) for row in enrollments]
    return {'$or': [
        {'id': {'$in': ids + [int(value) for value in ids if value.isdigit()]}},
        {'students.student_id': account['id']},
        {'students.email': {'$regex': '^' + re.escape(account['email']) + '$', '$options': 'i'}},
    ]}


def delete_personal_data(db, account, institution_id=None):
    """Erase active account data; restricted audit/privacy records retain their policy."""
    identifier, email = account['id'], account['email']
    if account['role'] == 'teacher':
        query = {'teacher_id': identifier}
        if institution_id is not None:
            query['institution_id'] = institution_id
        for item in db.classes.find(query):
            delete_class_data(db, item)
        db.students.update_many({'teacher_id': identifier}, {'$unset': {'teacher_id': ''}})
        db.students.update_many({'linked_teacher_id': identifier},
                               {'$unset': {'linked_teacher_id': '', 'teacher_id': ''}})
    else:
        enrollments = list(db.enrollments.find({'student_id': identifier}))
        by_class = {}
        for enrollment in enrollments:
            by_class.setdefault(str(enrollment['class_id']), []).append(enrollment.get('student_record_id'))
        query = student_class_query(account, enrollments)
        if institution_id is not None:
            query['institution_id'] = institution_id
        classes = db.classes.find(query)
        for item in classes:
            roster_ids = {str(value) for value in by_class.get(str(item['id']), [])}
            removed = [row['id'] for row in item.get('students', [])
                       if str(row.get('id')) in roster_ids or row.get('student_id') == identifier
                       or str(row.get('email', '')).lower() == email.lower()]
            if removed:
                db.classes.update_one({'_id': item['_id']}, {'$pull': {'students': {'id': {'$in': removed}}}})
            db.qr_sessions.update_many({'class_id': {'$in': [item['id'], str(item['id'])]}},
                {'$pull': {'scanned_students': {'$in': [identifier, *removed]}}})
            # Session snapshots can contain the same student's attendance.
            for name in ('attendance_sessions', 'qr_sessions'):
                db[name].update_many({'class_id': {'$in': [item['id'], str(item['id'])]}},
                                    {'$pull': {'attendance': {'student_id': {'$in': [identifier, *removed]}}}})
        scope = {'institution_id': institution_id} if institution_id is not None else {}
        db.qr_sessions.update_many(scope, {'$pull': {'scanned_students': identifier}})
        db.enrollments.delete_many({'student_id': identifier})
    for name in ('absence_reasons', 'device_requests', 'enterprise_device_requests'):
        db[name].delete_many({'$or': [{'student_id': identifier}, {'teacher_id': identifier}, {'approver_id': identifier}]})
    db.enterprise_codes.delete_many({'entity_id': identifier})
    for name in ('verification_codes', 'password_reset_codes', 'enterprise_signup'):
        db[name].delete_many({'email': email})
    db['students' if account['role'] == 'student' else 'users'].delete_one({'id': identifier})

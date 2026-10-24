"""Additive query indexes and documented, backwards-compatible document shapes."""
INDEXES = {
    'users': [(('institution_id', 1), ('role', 1), ('department_id', 1))],
    'students': [(('institution_id', 1), ('department_id', 1), ('batch_id', 1))],
    'classes': [(('institution_id', 1), ('department_id', 1), ('batch_id', 1)),
                (('teacher_id', 1), ('institution_id', 1))],
    'enrollments': [(('student_id', 1), ('status', 1), ('class_id', 1)),
                    (('class_id', 1), ('status', 1), ('student_id', 1)),
                    (('class_id', 1), ('student_record_id', 1))],
    'attendance_sessions': [(('class_id', 1), ('date', 1), ('id', 1))],
    'enterprise_codes': [(('institution_id', 1), ('kind', 1)), (('entity_id', 1), ('kind', 1))],
    'absence_reasons': [(('class_id', 1), ('active', 1), ('status', 1)),
                        (('institution_id', 1), ('department_id', 1), ('active', 1))],
    'enterprise_device_requests': [(('student_id', 1), ('device_id', 1), ('status', 1)),
                                    (('approver_id', 1), ('status', 1))],
    'academic_units': [(('institution_id', 1), ('department_id', 1), ('kind', 1))],
    'guardian_consents': [(('child_email', 1), ('guardian_email', 1), ('status', 1)),
                          (('status', 1), ('updated_at', -1))],
    'privacy_requests': [(('account_id', 1), ('created_at', -1)), (('status', 1), ('created_at', -1))],
}

SCHEMAS = {
    'users': {'bsonType': 'object', 'required': ['id', 'email', 'name', 'password'],
              'properties': {'id': {'bsonType': 'string'}, 'email': {'bsonType': 'string'},
                             'name': {'bsonType': 'string', 'minLength': 1, 'maxLength': 160}, 'password': {'bsonType': 'string'},
                             'role': {'enum': ['teacher', 'owner', 'hod']}}},
    'students': {'bsonType': 'object', 'required': ['id', 'email', 'name', 'password'],
                 'properties': {'id': {'bsonType': 'string'}, 'email': {'bsonType': 'string'},
                                'name': {'bsonType': 'string', 'minLength': 1, 'maxLength': 160}, 'password': {'bsonType': 'string'},
                                'enrolled_classes': {'bsonType': 'array'}}},
    'classes': {'bsonType': 'object', 'required': ['id', 'name', 'students'],
                'properties': {'id': {'bsonType': ['string', 'int', 'long']}, 'name': {'bsonType': 'string'},
                               'students': {'bsonType': 'array'}, 'customColumns': {'bsonType': 'array'}}},
    'enrollments': {'bsonType': 'object', 'required': ['student_id', 'class_id', 'status'],
                    'properties': {'student_id': {'bsonType': 'string'},
                                   'class_id': {'bsonType': ['string', 'int', 'long']},
                                   'status': {'enum': ['active', 'inactive']}}},
}


def ensure_query_indexes(db):
    """Never drop indexes, rewrite IDs, merge accounts, or delete historical records."""
    for name, definitions in INDEXES.items():
        existing = {tuple(info['key']) for info in db[name].index_information().values()}
        for keys in definitions:
            if keys not in existing:
                db[name].create_index(list(keys), name='query_' + '_'.join(key for key, _ in keys))

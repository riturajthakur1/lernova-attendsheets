import json
import os
import hashlib
import hmac
from typing import Optional, Dict, Any, List
from datetime import datetime
from pymongo import MongoClient, ASCENDING
from pymongo.errors import DuplicateKeyError, ServerSelectionTimeoutError, ConnectionFailure
import atexit
from console_encoding import configure_console_streams
from database_schema import ensure_query_indexes
from student_identity import workspace_student_count

configure_console_streams()

class MongoDBManager:
    """Manages MongoDB database operations for Lernova Attendsheets"""
    
    def __init__(self, mongo_uri: str, db_name: str = "lernova_db"):
        """
        Initialize MongoDB connection with optimized connection pool settings
        
        Args:
            mongo_uri: MongoDB connection URI
            db_name: Name of the database to use
        """
        try:
            
            # ✅ OPTIMIZED CONNECTION POOL CONFIGURATION
            self.client = MongoClient(
                mongo_uri,
                # Connection Pool Settings
                timeoutMS=15000,         # Bound each database operation, including server selection
                maxPoolSize=50,          # Maximum number of connections in the pool
                minPoolSize=0,          # Open connections on demand
                maxIdleTimeMS=45000,     # Close idle connections after 45 seconds
                
                # Timeout Settings (CRITICAL FIX)
                serverSelectionTimeoutMS=10000,  # 10s timeout for finding server
                connectTimeoutMS=10000,          # 10s timeout for initial connection
                socketTimeoutMS=20000,           # 20s timeout for socket operations
                
                # Retry Settings
                retryWrites=True,        # Automatically retry failed writes
                retryReads=True,         # Automatically retry failed reads
                
                # Write Concern (for data durability)
                w='majority',            # Wait for majority of nodes to confirm
                
                # Connection Options
                maxConnecting=5,         # Max connections being established at once
                waitQueueTimeoutMS=10000, # Max time to wait for connection from pool
                
                # Heartbeat and Monitoring
                heartbeatFrequencyMS=10000,  # Check server health every 10s
                
                # Application Name (for MongoDB logs)
                appName='LernovaAttendsheets'
            )
            
            # Test connection immediately
            self.client.admin.command('ping')
            
            # Get database
            self.db = self.client[db_name]
            
            # Initialize collections
            self.users = self.db['users']
            self.students = self.db['students']
            self.classes = self.db['classes']
            self.enrollments = self.db['enrollments']
            self.contact_messages = self.db['contact_messages']
            self.qr_sessions = self.db['qr_sessions']
            self.attendance_sessions = self.db['attendance_sessions']
            self.verification_codes = self.db['verification_codes']
            self.password_reset_codes = self.db['password_reset_codes']
            self.device_requests = self.db['device_requests']
            self._otp_hash_pepper = os.getenv("OTP_HASH_PEPPER") or os.getenv("SECRET_KEY", "")
            
            # Create indexes for better performance
            self._create_indexes()
            
            # Log connection pool info
            
        except ServerSelectionTimeoutError as e:
            raise
            
        except ConnectionFailure as e:
            raise
            
        except Exception as e:
            raise
    
    def check_connection_health(self) -> dict:
        """
        Check MongoDB connection pool health
        Returns connection pool statistics
        """
        try:
            # Ping the server
            self.client.admin.command('ping')
            
            # Get server status (requires admin privileges)
            try:
                server_status = self.client.admin.command('serverStatus')
                connections = server_status.get('connections', {})
                
                return {
                    'status': 'healthy',
                    'current_connections': connections.get('current', 'N/A'),
                    'available_connections': connections.get('available', 'N/A'),
                    'total_created': connections.get('totalCreated', 'N/A'),
                }
            except Exception:
                # If no admin access, just return basic health
                return {
                    'status': 'healthy',
                    'message': 'Connected but no admin access for detailed stats'
                }
                
        except Exception as e:
            return {
                'status': 'unhealthy',
                'error': 'Database health check failed'
            }
    
    def close_connection(self):
        """Gracefully close MongoDB connection"""
        try:
            if self.client:
                self.client.close()
        except Exception as e:
            pass
    
    def _create_indexes(self):
        """Create database indexes for efficient queries"""
        def _ensure_index(collection, keys, *, unique: bool = False, expire_after_seconds: Optional[int] = None):
            """Ensure required indexes without deleting existing database indexes."""
            desired_key = list(keys)
            for name, info in collection.index_information().items():
                if info.get("key") != desired_key:
                    continue
                if unique and not info.get("unique", False):
                    # MongoDB permits a separately named unique index alongside a
                    # nonunique index. Duplicate data must be resolved explicitly.
                    continue
                if expire_after_seconds is not None and info.get("expireAfterSeconds") != expire_after_seconds:
                    raise RuntimeError(f"Review the TTL index {name} on {collection.name} before starting; no index was removed.")
                return
            kwargs: Dict[str, Any] = {"unique": unique}
            if unique:
                kwargs["name"] = "lernova_" + "_".join(key for key, _ in keys) + "_unique"
            if expire_after_seconds is not None:
                kwargs["expireAfterSeconds"] = expire_after_seconds
            collection.create_index(keys, **kwargs)

        ensure_query_indexes(self.db)

        # User indexes
        _ensure_index(self.users, [("email", ASCENDING)], unique=True)
        _ensure_index(self.users, [("id", ASCENDING)], unique=True)

        # Student indexes
        _ensure_index(self.students, [("email", ASCENDING)], unique=True)
        _ensure_index(self.students, [("id", ASCENDING)], unique=True)

        # Class indexes
        # Retain legacy class_id indexes. Every new class supplies both id
        # and class_id, so preserving these indexes does not block new classes.
        _ensure_index(self.classes, [("id", ASCENDING), ("teacher_id", ASCENDING)], unique=False)
        _ensure_index(self.classes, [("teacher_id", ASCENDING)], unique=False)

        # Enrollment indexes
        _ensure_index(self.enrollments, [("class_id", ASCENDING)], unique=False)
        _ensure_index(self.enrollments, [("student_id", ASCENDING)], unique=False)
        _ensure_index(self.enrollments, [("class_id", ASCENDING), ("student_id", ASCENDING)], unique=False)

        # QR session indexes
        _ensure_index(self.qr_sessions, [("class_id", ASCENDING), ("date", ASCENDING)], unique=False)

        # Attendance session indexes
        _ensure_index(self.attendance_sessions, [("class_id", ASCENDING)], unique=False)
        _ensure_index(self.attendance_sessions, [("class_id", ASCENDING), ("date", ASCENDING)], unique=False)
        _ensure_index(self.verification_codes, [("expires_at_dt", ASCENDING)], unique=False, expire_after_seconds=0)
        _ensure_index(self.password_reset_codes, [("expires_at_dt", ASCENDING)], unique=False, expire_after_seconds=0)


    def _hash_one_time_code(self, code: str) -> str:
        normalized = str(code).strip()
        if self._otp_hash_pepper:
            return hmac.new(
                self._otp_hash_pepper.encode("utf-8"),
                normalized.encode("utf-8"),
                hashlib.sha256
            ).hexdigest()
        return hashlib.sha256(normalized.encode("utf-8")).hexdigest()
    
    def _class_id_variants(self, class_id: Any) -> List[Any]:
        """Return possible representations of a class id (string/int) to safely query MongoDB."""
        if class_id is None:
            return []

        variants: List[Any] = []

        if isinstance(class_id, str):
            s = class_id.strip()
            variants.append(s)
            try:
                variants.append(int(s))
            except (ValueError, TypeError):
                pass
        else:
            variants.append(class_id)
            variants.append(str(class_id))

        # De-dupe while preserving order (type matters in MongoDB)
        deduped: List[Any] = []
        seen = set()
        for v in variants:
            key = (type(v), v)
            if key in seen:
                continue
            seen.add(key)
            deduped.append(v)

        return deduped

    def _class_filter(self, class_id: Any, teacher_id: Optional[str] = None) -> Dict[str, Any]:
        variants = self._class_id_variants(class_id)
        filt: Dict[str, Any] = {"id": {"$in": variants}} if variants else {"id": class_id}
        if teacher_id is not None:
            filt["teacher_id"] = teacher_id
        return filt

    def _class_rel_id(self, class_id: Any) -> str:
        """Canonical class_id representation for related collections (enrollments/qr_sessions/etc)."""
        return str(class_id).strip()

    def _sort_students_by_roll(self, students: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Sort students by rollNo.

        Rules:
        - numeric roll numbers first (1, 2, 10)
        - then alphanumeric roll numbers (A1, CS-02) using natural-ish ordering
        - then empty/missing roll numbers last
        """
        def key_fn(s: Dict[str, Any]):
            raw = (s.get("rollNo") or "").strip()
            name = (s.get("name") or "").strip().casefold()

            if not raw:
                return (2, float("inf"), "", name)

            if raw.isdigit():
                return (0, int(raw), "", name)

            # For mixed strings, use a tuple that still gives stable ordering
            return (1, float("inf"), raw.casefold(), name)

        return sorted(list(students or []), key=key_fn)

    def get_current_session_number_for_date(self, class_data: dict, date: str) -> int:
        """
        Calculate what the next session number should be based on existing attendance.
        
        Logic:
        - Look at all students' attendance for this date
        - Find the maximum number of sessions already marked
        - Return max_sessions + 1
        - If no sessions exist, return 1
        """
        max_sessions = 0
        
        students = class_data.get("students", [])
        
        for student in students:
            attendance = student.get("attendance", {})
            day_data = attendance.get(date)
            
            if not day_data:
                continue
            
            # Count sessions for this student on this date
            session_count = 0
            
            if isinstance(day_data, dict) and "sessions" in day_data:
                # NEW FORMAT: { sessions: [...], updated_at: "..." }
                session_count = len([s for s in day_data["sessions"] if s.get("status")])
            elif isinstance(day_data, dict) and "status" in day_data:
                # OLD FORMAT: { status: 'P', count: 2 }
                session_count = day_data.get("count", 1)
            elif isinstance(day_data, str):
                # VERY OLD FORMAT: 'P' | 'A' | 'L'
                session_count = 1
            
            # Track the maximum across all students
            max_sessions = max(max_sessions, session_count)
        
        # Next session number is max + 1 (or 1 if no sessions exist)
        return max_sessions + 1


    # ==================== USER OPERATIONS ====================
    
    def create_user(self, user_id: str, email: str, name: str, password_hash: str) -> Dict[str, Any]:
        """Create a new teacher user"""
        user_data = {
            "id": user_id,
            "email": email,
            "name": name,
            "password": password_hash,
            "created_at": datetime.utcnow().isoformat(),
            "verified": True,
            "role": "teacher",
            "overview": {
                "total_classes": 0,
                "total_students": 0,
                "last_updated": datetime.utcnow().isoformat()
            }
        }
        
        try:
            self.users.insert_one(user_data)
            user_data.pop('_id', None)  # Remove MongoDB _id field
            return user_data
        except DuplicateKeyError:
            raise ValueError("User with this email already exists")
    
    def create_student(self, student_id: str, email: str, name: str, password_hash: str) -> Dict[str, Any]:
        """Create a new student user"""
        student_data = {
            "id": student_id,
            "email": email,
            "name": name,
            "password": password_hash,
            "created_at": datetime.utcnow().isoformat(),
            "verified": True,
            "role": "student",
            "enrolled_classes": [],
            "trusted_devices": []
        }
        
        try:
            self.students.insert_one(student_data)
            student_data.pop('_id', None)
            return student_data
        except DuplicateKeyError:
            raise ValueError("Student with this email already exists")
    
    def get_user(self, user_id: str) -> Optional[Dict[str, Any]]:
        """Get user data by user_id"""
        user = self.users.find_one({"id": user_id}, {"_id": 0})
        return user
    
    def get_student(self, student_id: str) -> Optional[Dict[str, Any]]:
        """Get student data by student_id"""
        student = self.students.find_one({"id": student_id}, {"_id": 0})
        return student
    
    def get_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        """Get user by email (teachers)"""
        user = self.users.find_one({"email": email}, {"_id": 0})
        return user
    
    def get_student_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        """Get student by email"""
        student = self.students.find_one({"email": email}, {"_id": 0})
        return student
    
    def update_user(self, user_id: str, **updates) -> Dict[str, Any]:
        """Update user data"""
        user_data = self.get_user(user_id)
        if not user_data:
            raise ValueError(f"User {user_id} not found")
        
        updates["updated_at"] = datetime.utcnow().isoformat()
        self.users.update_one({"id": user_id}, {"$set": updates})
        
        return self.get_user(user_id)
    
    def update_student(self, student_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        """Update student data and sync name changes to all class records."""
        student_data = self.get_student(student_id)
        if not student_data:
            raise ValueError(f"Student {student_id} not found")
    
        updates["updated_at"] = datetime.utcnow().isoformat()
        self.students.update_one({"id": student_id}, {"$set": updates})
    
        # ✅ If name changed, propagate to all class student records
        if "name" in updates and updates["name"] != student_data.get("name"):
            self._sync_student_name_to_classes(student_id, updates["name"])
    
        return self.get_student(student_id)

    def _sync_student_name_to_classes(self, student_id: str, new_name: str) -> None:
        """
        Propagate a student's new name into every class document that embeds them.
    
        Enrollment records link student_id → student_record_id (the id of the
        student object inside the class's `students` array).  We iterate over all
        active enrollments, then do an array-element update on each class doc.
        """
        try:
            enrollments = list(self.enrollments.find(
                {"student_id": student_id},   # active OR inactive — keep name fresh
                {"_id": 0, "class_id": 1, "student_record_id": 1}
            ))
    
            if not enrollments:
                return
    
    
            for enrollment in enrollments:
                class_id = enrollment.get("class_id")
                student_record_id = enrollment.get("student_record_id")
    
                if not class_id or not student_record_id:
                    continue
    
                # class_id in enrollments is always a string; the classes collection
                # stores `id` as int or string depending on how it was created.
                id_variants = self._class_id_variants(class_id)
    
                result = self.classes.update_one(
                    {
                        "id": {"$in": id_variants},
                        "students.id": student_record_id
                    },
                    {
                        "$set": {
                            "students.$.name": new_name,
                            "updated_at": datetime.utcnow().isoformat()
                        }
                    }
                )
    
                if result.modified_count:
                    pass
                else:
                    pass
    
        except Exception as e:
            # Name sync is best-effort; don't crash the profile update
            pass
    
    def delete_user(self, user_id: str) -> bool:
        """Delete user and all associated data"""
        try:
            # Get all classes for this user
            classes = list(self.classes.find({"teacher_id": user_id}, {"_id": 0}))
            
            # Clean up enrollments for each class
            for cls in classes:
                class_id = str(cls.get("id"))
                
                # Get all enrollments for this class
                enrollments = list(self.enrollments.find({"class_id": class_id}))
                
                # Update each enrolled student
                for enrollment in enrollments:
                    student_id = enrollment.get("student_id")
                    if student_id:
                        student = self.get_student(student_id)
                        if student:
                            enrolled_classes = student.get("enrolled_classes", [])
                            enrolled_classes = [ec for ec in enrolled_classes if ec.get("class_id") != class_id]
                            self.update_student(student_id, {"enrolled_classes": enrolled_classes})
                
                # Delete all enrollments for this class
                self.enrollments.delete_many({"class_id": class_id})
                
                # Delete QR sessions for this class
                self.qr_sessions.delete_many({"class_id": class_id})
                
                # Delete attendance sessions for this class
                self.attendance_sessions.delete_many({"class_id": class_id})
            
            # Delete all classes
            self.classes.delete_many({"teacher_id": user_id})
            
            # Delete user
            result = self.users.delete_one({"id": user_id})
            
            return result.deleted_count > 0
        except Exception as e:
            return False
    
    def delete_student(self, student_id: str) -> bool:
        """Delete student account and all their data"""
        try:
            student_data = self.get_student(student_id)
            if not student_data:
                return False
            
            enrolled_classes = student_data.get("enrolled_classes", [])
            
            # Clean up enrollments
            for enrollment_info in enrolled_classes:
                class_id = enrollment_info.get("class_id")
                if not class_id:
                    continue
                
                
                # Delete enrollment records
                self.enrollments.delete_many({"student_id": student_id, "class_id": class_id})
                
                # Update teacher overview
                class_data = self.get_class_by_id(class_id)
                if class_data:
                    teacher_id = class_data.get("teacher_id")
                    if teacher_id:
                        self.update_user_overview(teacher_id)
            
            # Delete student
            result = self.students.delete_one({"id": student_id})
            
            return result.deleted_count > 0
        except Exception as e:
            return False
            
    def update_user_overview(self, user_id: str):
        """Update user overview statistics"""
        user_data = self.get_user(user_id)
        if not user_data:
            return
        
        classes = self.get_all_classes(user_id)
        
        total_students = workspace_student_count(self.db, classes)
        
        overview = {
            "totalClasses": len(classes),
            "totalStudents": total_students,
            "lastUpdated": datetime.utcnow().isoformat()
        }
        
        self.update_user(user_id, overview=overview)
    
    # ==================== CLASS OPERATIONS ====================
    
    def create_class(self, user_id: str, class_data: Dict[str, Any]) -> Dict[str, Any]:
        """Create a new class"""
        # Keep the original ID type (int or string) from frontend
        class_id = class_data["id"]
        enrollment_mode = class_data.get("enrollment_mode", "manual_entry")
        sorting_mode = class_data.get(
            "sorting_mode",
            "file_order" if enrollment_mode == "import_data" else "ascending"
        )
        
        
        # Always keep students stored roll-number sorted.
        students_sorted = self._sort_students_by_roll(class_data.get("students", []))

        full_class_data = {
            **class_data,
            "students": students_sorted,
            "id": class_id,  # Preserve original type
            # Keep a string version as well for backward compatibility with older DBs / indexes
            "class_id": self._class_rel_id(class_id),
            "teacher_id": user_id,
            "enrollment_mode": enrollment_mode,
            "sorting_mode": sorting_mode,
            "created_at": datetime.utcnow().isoformat(),
            "updated_at": datetime.utcnow().isoformat(),
            "statistics": self.calculate_class_statistics({**class_data, "students": students_sorted}, str(class_id))
        }
        
        self.classes.insert_one(full_class_data.copy())

        self.update_user_overview(user_id)
        
        full_class_data.pop('_id', None)
        return full_class_data
    
    def get_class(self, user_id: str, class_id: str) -> Optional[Dict[str, Any]]:
        """Get a specific class"""
        cls = self.classes.find_one(self._class_filter(class_id, teacher_id=user_id), {"_id": 0})
        if not cls:
            return None

        # Handle enrollment modes
        enrollment_mode = cls.get("enrollment_mode", "manual_entry")
        is_link_based = enrollment_mode in ("link_based_enrollment", "enrollment_via_id")

        if is_link_based:
            # Only show active enrolled students
            rel_class_id = self._class_rel_id(cls.get("id"))
            enrollments = list(self.enrollments.find({"class_id": rel_class_id, "status": "active"}))
            active_student_ids = {e.get("student_record_id") for e in enrollments}

            all_students = cls.get("students", [])
            cls["students"] = [s for s in all_students if s.get("id") in active_student_ids]

        # Always return roll-number sorted
        cls["students"] = self._sort_students_by_roll(cls.get("students", []))
        return cls
    
    def get_class_by_id(self, class_id: str) -> Optional[Dict[str, Any]]:
        """Get class by class_id only (for internal use)"""
        cls = self.classes.find_one(self._class_filter(class_id), {"_id": 0})
        if cls and isinstance(cls, dict):
            cls["students"] = self._sort_students_by_roll(cls.get("students", []))
        return cls
    
    def get_all_classes(self, user_id: str) -> List[Dict[str, Any]]:
        """Get all classes for a user"""
        classes = list(self.classes.find({"teacher_id": user_id}, {"_id": 0}))

        # Filter students based on enrollment mode
        for cls in classes:
            enrollment_mode = cls.get("enrollment_mode", "manual_entry")
            is_link_based = enrollment_mode in ("link_based_enrollment", "enrollment_via_id")

            if is_link_based:
                rel_class_id = self._class_rel_id(cls.get("id"))
                enrollments = list(self.enrollments.find({"class_id": rel_class_id, "status": "active"}))
                active_student_ids = {e.get("student_record_id") for e in enrollments}

                all_students = cls.get("students", [])
                cls["students"] = [s for s in all_students if s.get("id") in active_student_ids]

            cls["students"] = self._sort_students_by_roll(cls.get("students", []))

        return classes
    
    def update_class(self, user_id: str, class_id: str, class_data: Dict[str, Any]) -> Dict[str, Any]:
        """Update a class"""

        existing_class = self.classes.find_one(
            self._class_filter(class_id, teacher_id=user_id),
            {"_id": 0}
        )

        if not existing_class:
            all_classes = list(self.classes.find({"teacher_id": user_id}, {"id": 1, "name": 1, "_id": 0}))
            for c in all_classes:
                pass
            raise ValueError(f"Class not found - ID: {class_id}, User: {user_id}")

        stored_class_id = existing_class.get("id")
        rel_class_id = self._class_rel_id(stored_class_id)

        statistics_students = class_data.get('students', existing_class.get('students', []))
        if 'students' not in class_data:
            class_data['students'] = existing_class.get('students', [])
        elif existing_class.get('enrollment_mode') in {'enrollment_via_id', 'link_based_enrollment'}:
            # Enrollment controls membership; filtered attendance sheets omit historical rows.
            submitted = {str(row['id']) for row in class_data['students']}
            class_data['students'] = class_data['students'] + [
                row for row in existing_class.get('students', []) if str(row['id']) not in submitted
            ]

        # Handle student deletions - use ALL students from database, not filtered
        old_student_ids = {s.get("id") for s in existing_class.get("students", [])}
        new_student_ids = {s.get("id") for s in class_data.get("students", [])}
        deleted_student_ids = old_student_ids - new_student_ids

        if deleted_student_ids:
            for student_id in deleted_student_ids:
                self.enrollments.update_many(
                    {"class_id": rel_class_id, "student_record_id": student_id},
                    {"$set": {"status": "inactive", "unenrolled_at": datetime.utcnow().isoformat()}}
                )

        # Preserve enrollment_mode from existing class
        if "enrollment_mode" not in class_data and "enrollment_mode" in existing_class:
            class_data["enrollment_mode"] = existing_class["enrollment_mode"]
        if ("sorting_mode" not in class_data) or (class_data.get("sorting_mode") in (None, "")):
            class_data["sorting_mode"] = existing_class.get(
                "sorting_mode",
                "file_order" if existing_class.get("enrollment_mode") == "import_data" else "ascending"
            )

        # Keep stored students sorted by roll number
        class_data["students"] = self._sort_students_by_roll(class_data.get("students", []))

        class_data["updated_at"] = datetime.utcnow().isoformat()
        class_data["teacher_id"] = user_id
        class_data["id"] = stored_class_id
        class_data["statistics"] = self.calculate_class_statistics(
            {**class_data, 'students': statistics_students}, rel_class_id)


        result = self.classes.update_one(
            {"teacher_id": user_id, "id": stored_class_id},
            {"$set": class_data}
        )


        self.update_user_overview(user_id)

        return self.get_class(user_id, stored_class_id)
    
    def delete_class(self, user_id: str, class_id: str) -> bool:
        """Delete a class"""
        try:
            class_doc = self.classes.find_one(self._class_filter(class_id, teacher_id=user_id), {"_id": 0, "id": 1})
            if not class_doc:
                return False

            stored_class_id = class_doc.get("id")
            rel_class_id = self._class_rel_id(stored_class_id)

            # Delete enrollments / sessions (these collections store class_id as string)
            self.enrollments.delete_many({"class_id": rel_class_id})
            self.qr_sessions.delete_many({"class_id": rel_class_id})
            self.attendance_sessions.delete_many({"class_id": rel_class_id})

            # Delete class (classes collection stores id as int/int64)
            result = self.classes.delete_one({"teacher_id": user_id, "id": stored_class_id})

            if result.deleted_count > 0:
                self.update_user_overview(user_id)
                return True
            return False
        except Exception as e:
            return False
    
    def calculate_class_statistics(self, class_data: Dict[str, Any], class_id: str) -> Dict[str, Any]:
        """Calculate class statistics"""
        students = class_data.get("students", [])
        total_students = len(students)
        
        if total_students == 0:
            return {
                "totalStudents": 0,
                "averageAttendance": 0,
                "totalSessions": 0
            }
        
        # Calculate attendance statistics
        total_attendance_sum = 0
        students_with_attendance = 0
        total_sessions = 0
        
        for student in students:
            attendance = student.get("attendance", {})
            if attendance:
                present_count = sum(1 for v in attendance.values() if v == "P" or (isinstance(v, dict) and any(s.get("status") == "P" for s in v.get("sessions", []))))
                total_days = len(attendance)
                if total_days > 0:
                    total_attendance_sum += (present_count / total_days) * 100
                    students_with_attendance += 1
                    total_sessions = max(total_sessions, total_days)
        
        average_attendance = (total_attendance_sum / students_with_attendance) if students_with_attendance > 0 else 0
        
        return {
            "totalStudents": total_students,
            "averageAttendance": round(average_attendance, 2),
            "totalSessions": total_sessions
        }
    
    # ==================== ENROLLMENT OPERATIONS ====================
    
    def enroll_student(self, student_id: str, class_id: str, student_info: Dict[str, Any]) -> Dict[str, Any]:
        """Enroll a student in a class"""
        # Check if student exists
        student = self.get_student(student_id)
        if not student:
            raise ValueError("Student not found")
        
        # Check if class exists
        class_data = self.get_class_by_id(class_id)
        if not class_data:
            raise ValueError("Class not found")

        # Enrollment values are data, never a way to replace roster identity or attendance.
        custom_fields = student_info.get("custom_fields") or {}
        allowed_columns = {str(column.get("id")) for column in class_data.get("customColumns", [])}
        reserved = {"id", "name", "email", "rollNo", "attendance", "student_id", "teacher_id", "institution_id", "department_id"}
        if not isinstance(custom_fields, dict) or any(
            not isinstance(key, str) or key in reserved or key.startswith("$") or "." in key
            or key not in allowed_columns or not isinstance(value, (str, int, float, bool))
            or len(str(value)) > 300
            for key, value in custom_fields.items()
        ):
            raise ValueError("Invalid enrollment custom field")
        
        teacher_id = class_data.get("teacher_id")
        
        rel_class_id = self._class_rel_id(class_data.get("id"))

        # Check for existing enrollment
        existing_enrollment = self.enrollments.find_one({
            "student_id": student_id,
            "class_id": rel_class_id,
            "status": "active"
        })
        
        if existing_enrollment:
            raise ValueError("Student already enrolled in this class")
        
        # Check for previous inactive enrollment
        previous_enrollment = self.enrollments.find_one({
            "student_id": student_id,
            "class_id": rel_class_id,
            "status": "inactive"
        })
        
        if previous_enrollment:
            # Reactivate enrollment
            student_record_id = previous_enrollment.get("student_record_id")
            if not any(str(item.get("id")) == str(student_record_id) for item in class_data.get("students", [])):
                restored = {
                    "id": student_record_id,
                    "name": student.get("name"),
                    "email": student.get("email"),
                    "rollNo": student_info.get("rollNo"),
                    "attendance": {},
                    **custom_fields,
                }
                self.classes.update_one(self._class_filter(class_data["id"]), {"$push": {"students": restored}})
            self.enrollments.update_one(
                {"_id": previous_enrollment["_id"]},
                {"$set": {"status": "active", "enrolled_at": datetime.utcnow().isoformat()}}
            )
            
            message = "Re-enrolled in class (previous data preserved)"
        else:
            # Create new enrollment
            import secrets
            student_record_id = f"{rel_class_id}_student_{secrets.token_hex(12)}"
            
            # Add student to class (keep list sorted by rollNo)
            new_student = {
                "id": student_record_id,
                "name": student.get("name"),
                "rollNo": student_info.get("rollNo"),
                "email": student.get("email"),
                "attendance": {},
                # Spread custom field values directly onto the student record so they
                # appear as regular columns (keyed by column id) in the teacher's sheet.
                **custom_fields,
            }

            # Append atomically so simultaneous enrollments do not overwrite each other.
            # Class reads already sort the roster for display.
            self.classes.update_one(
                self._class_filter(class_data.get("id")),
                {"$push": {"students": new_student}, "$set": {"updated_at": datetime.utcnow().isoformat()}}
            )
            
            # Create enrollment record
            enrollment = {
                "student_id": student_id,
                "class_id": rel_class_id,
                "student_record_id": student_record_id,
                "status": "active",
                "enrolled_at": datetime.utcnow().isoformat()
            }
            
            self.enrollments.insert_one(enrollment)
            
            message = "Successfully enrolled in class"
        
        # Update student's enrolled classes
        enrolled_classes = student.get("enrolled_classes", [])
        if not any(ec.get("class_id") == rel_class_id for ec in enrolled_classes):
            enrolled_classes.append({
                "class_id": rel_class_id,
                "class_name": class_data.get("name"),
                "teacher_id": teacher_id,
                "enrolled_at": datetime.utcnow().isoformat()
            })
            self.update_student(student_id, {"enrolled_classes": enrolled_classes})
        
        # Update teacher overview
        self.update_user_overview(teacher_id)
        
        return {
            "success": True,
            "message": message,
            "student_record_id": student_record_id
        }
    
    def unenroll_student(self, student_id: str, class_id: str) -> bool:
        """Unenroll a student from a class"""
        enrollment = self.enrollments.find_one({
            "student_id": student_id,
            "class_id": class_id,
            "status": "active"
        })
        
        if not enrollment:
            return False
        
        # Mark enrollment as inactive
        self.enrollments.update_one(
            {"_id": enrollment["_id"]},
            {"$set": {"status": "inactive", "unenrolled_at": datetime.utcnow().isoformat()}}
        )
        
        # Update student's enrolled classes
        student = self.get_student(student_id)
        if student:
            enrolled_classes = student.get("enrolled_classes", [])
            enrolled_classes = [ec for ec in enrolled_classes if ec.get("class_id") != class_id]
            self.update_student(student_id, {"enrolled_classes": enrolled_classes})
        
        # Update teacher overview
        class_data = self.get_class_by_id(class_id)
        if class_data:
            teacher_id = class_data.get("teacher_id")
            if teacher_id:
                self.update_user_overview(teacher_id)
        
        return True
    
    def get_student_enrollments(self, student_id: str) -> List[Dict[str, Any]]:
        """Get all active enrollments for a student"""
        enrollments = list(self.enrollments.find(
            {"student_id": student_id, "status": "active"},
            {"_id": 0}
        ))
        return enrollments
    
    def calculate_student_statistics(self, student_record: Dict[str, Any], thresholds: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        """Calculate attendance statistics for a student (session-aware, matches file-based behavior)."""
        if not thresholds:
            thresholds = {
                "excellent": 95.000,
                "good": 90.000,
                "moderate": 85.000,
                "atRisk": 85.000
            }

        attendance = student_record.get("attendance", {})
        if not attendance:
            return {
                "total_classes": 0,
                "present": 0,
                "absent": 0,
                "late": 0,
                "percentage": 0.0,
                "status": "no data"
            }

        present = 0
        absent = 0
        late = 0
        total = 0

        for _date_key, value in attendance.items():
            if isinstance(value, dict):
                # NEW FORMAT: { sessions: [...], updated_at: "..." }
                if 'sessions' in value and isinstance(value.get('sessions'), list):
                    sessions = value.get('sessions') or []
                    for session in sessions:
                        status = (session or {}).get('status')
                        if status in ["P", "A", "L"]:
                            total += 1
                            if status == "P":
                                present += 1
                            elif status == "A":
                                absent += 1
                            elif status == "L":
                                late += 1
                # OLD FORMAT: { status: 'P', count: 2 }
                elif 'status' in value:
                    status = value.get('status')
                    count = value.get('count', 1)
                    if status in ["P", "A", "L"]:
                        try:
                            count_int = int(count)
                        except Exception:
                            count_int = 1
                        total += count_int
                        if status == "P":
                            present += count_int
                        elif status == "A":
                            absent += count_int
                        elif status == "L":
                            late += count_int
            elif isinstance(value, str):
                if value in ["P", "A", "L"]:
                    total += 1
                    if value == "P":
                        present += 1
                    elif value == "A":
                        absent += 1
                    elif value == "L":
                        late += 1

        percentage = ((present + late) / total * 100) if total > 0 else 0.0

        if percentage >= thresholds.get("excellent", 95.0):
            status = "excellent"
        elif percentage >= thresholds.get("good", 90.0):
            status = "good"
        elif percentage >= thresholds.get("moderate", 85.0):
            status = "moderate"
        else:
            status = "at risk"

        return {
            "total_classes": total,
            "present": present,
            "absent": absent,
            "late": late,
            "percentage": round(percentage, 3),
            "status": status
        }

    def get_student_class_details(self, student_id: str, class_id: str) -> Optional[Dict[str, Any]]:
        """Get detailed class information for a student (shape matches file-based API)."""
        enrollment = self.enrollments.find_one({
            "student_id": student_id,
            "class_id": class_id,
            "status": "active"
        })

        if not enrollment:
            return None

        class_data = self.get_class_by_id(class_id)
        if not class_data:
            return None

        student_record_id = enrollment.get("student_record_id")

        # Find student record in class
        student_record = None
        for s in class_data.get("students", []):
            if s.get("id") == student_record_id:
                student_record = s
                break

        if not student_record:
            return None

        thresholds = class_data.get("thresholds")
        statistics = self.calculate_student_statistics(student_record, thresholds)

        teacher_id = class_data.get("teacher_id")
        teacher_name = "Unknown"
        if teacher_id:
            teacher = self.get_user(teacher_id)
            if teacher:
                teacher_name = teacher.get("name", "Unknown")

        return {
            "class_id": class_id,
            "class_name": class_data.get("name", ""),
            "teacher_id": teacher_id,
            "teacher_name": teacher_name,
            "student_record": student_record,
            "thresholds": thresholds,
            "statistics": statistics
        }

        # ==================== DEVICE MANAGEMENT METHODS ====================
    
    def find_student_by_device(self, device_id: str) -> Optional[Dict[str, Any]]:
        """Find a student by device ID"""
        try:
            student = self.students.find_one(
                {"trusted_devices.id": device_id},
                {"_id": 0}
            )
            return student
        except Exception as e:
            return None
    
    def create_device_request(self, request_data: Dict[str, Any]) -> str:
        """Create a new device request"""
        try:
            request_id = f"req_{int(datetime.utcnow().timestamp())}_{request_data['student_id']}"
            request_data["id"] = request_id
            request_data["created_at"] = datetime.utcnow().isoformat()
            
            self.device_requests.insert_one(request_data)
            return request_id
        except Exception as e:
            raise
    
    def get_device_request(self, request_id: str) -> Optional[Dict[str, Any]]:
        """Get a device request by ID"""
        try:
            request = self.device_requests.find_one({"id": request_id}, {"_id": 0})
            return request
        except Exception as e:
            return None
    
    def get_device_requests_for_students(self, student_ids: List[str]) -> List[Dict[str, Any]]:
        """Get all pending device requests for a list of students"""
        try:
            requests = list(self.device_requests.find(
                {
                    "student_id": {"$in": student_ids},
                    "status": "pending"
                },
                {"_id": 0}
            ).sort("created_at", -1))
            
            return requests
        except Exception as e:
            return []
    
    def update_device_request(self, request_id: str, updates: Dict[str, Any]) -> bool:
        """Update a device request"""
        try:
            result = self.device_requests.update_one(
                {"id": request_id},
                {"$set": updates}
            )
            return result.modified_count > 0
        except Exception as e:
            return False
    
    def teacher_has_student(self, teacher_id: str, student_id: str) -> bool:
        """Check if a teacher has a specific student in any of their classes"""
        try:
            # Get all classes for this teacher
            classes = list(self.classes.find({"teacher_id": teacher_id}, {"_id": 0, "id": 1}))
            
            if not classes:
                return False
            
            # Check if student is enrolled in any of these classes
            class_ids = [str(cls["id"]) for cls in classes]
            
            enrollment = self.enrollments.find_one({
                "class_id": {"$in": class_ids},
                "student_id": student_id,
                "status": "active"
            })
            
            return enrollment is not None
        except Exception as e:
            return False
    
    def get_pending_device_request_count(self, teacher_id: str) -> int:
        """Get count of pending device requests for a teacher's students"""
        try:
            # Get all classes for this teacher
            classes = list(self.classes.find({"teacher_id": teacher_id}, {"_id": 0, "id": 1}))
            
            if not classes:
                return 0
            
            # Get all enrolled student IDs
            class_ids = [str(cls["id"]) for cls in classes]
            enrollments = list(self.enrollments.find(
                {"class_id": {"$in": class_ids}, "status": "active"},
                {"_id": 0, "student_id": 1}
            ))
            
            student_ids = [e["student_id"] for e in enrollments]
            
            if not student_ids:
                return 0
            
            # Count pending requests
            count = self.device_requests.count_documents({
                "student_id": {"$in": student_ids},
                "status": "pending"
            })
            
            return count
        except Exception as e:
            return 0

    def get_all_student_devices_for_teacher(self, teacher_id: str) -> List[Dict[str, Any]]:
        """
        Get all devices for all students enrolled in teacher's classes.
        Returns list of students with their devices.
        """
        try:
            # Get all classes for this teacher
            classes = list(self.classes.find({"teacher_id": teacher_id}, {"_id": 0, "id": 1}))
            
            if not classes:
                return []
            
            # Get all class IDs (as strings for enrollment lookup)
            class_ids = [str(cls["id"]) for cls in classes]
            
            # Get all enrolled student IDs across all classes
            enrolled_student_ids = set()
            enrollments = list(self.enrollments.find({
                "class_id": {"$in": class_ids},
                "status": "active"
            }, {"_id": 0, "student_id": 1}))
            
            for enrollment in enrollments:
                enrolled_student_ids.add(enrollment["student_id"])
            
            if not enrolled_student_ids:
                return []
            
            # Get device info for each student
            student_devices = []
            for student_id in enrolled_student_ids:
                student = self.students.find_one({"id": student_id}, {"_id": 0})
                if student:
                    devices = student.get("trusted_devices", [])
                    if devices:  # Only include students who have devices
                        student_devices.append({
                            "student_id": student_id,
                            "student_name": student.get("name", "Unknown"),
                            "student_email": student.get("email", ""),
                            "devices": devices
                        })
            
            # Sort by student name
            student_devices.sort(key=lambda x: x["student_name"].lower())
            
            return student_devices
            
        except Exception as e:
            return []

    def remove_student_device_by_teacher(self, teacher_id: str, student_id: str, device_id: str) -> bool:
        """
        Remove a device from a student's trusted devices (teacher action).
        Validates that teacher has this student in their classes.
        """
        try:
            # Verify teacher has this student
            has_access = self.teacher_has_student(teacher_id, student_id)
            if not has_access:
                return False
            
            from security_controls import revoke_student_device
            return revoke_student_device(self.students, student_id, device_id)

        except Exception as e:  # ✅ ADD THIS
            return False
    
    # ==================== QR SESSION OPERATIONS ====================
    
    def get_qr_session_file(self, class_id: str, date: str) -> str:
        """Get QR session identifier (for compatibility)"""
        return f"qr_{class_id}_{date}"
    
    def start_qr_session(self, class_id: str, teacher_id: str, date: str, rotation_interval: int = 5) -> Dict[str, Any]:
        """Start QR session - session number based on CURRENT attendance state"""
        import random
        import string
    
        
        rel_class_id = self._class_rel_id(class_id)
        class_id_variants = self._class_id_variants(class_id)
    
        # Check for existing active session
        existing_session = self.qr_sessions.find_one({
            "class_id": {"$in": class_id_variants},
            "date": date,
            "status": "active"
        }, {"_id": 0})
    
        if existing_session:
            raise ValueError("An active QR session already exists for this date")
    
        # Get class data
        class_data = self.get_class_by_id(class_id)
        if not class_data:
            raise ValueError("Class not found")
    
        if class_data.get("teacher_id") != teacher_id:
            raise ValueError("Unauthorized")
    
        # ✅ FIX: Calculate session number from CURRENT state
        session_number = self.get_current_session_number_for_date(class_data, date)
        
    
        # Generate QR code
        qr_code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=8))
    
        now_iso = datetime.utcnow().isoformat()
    
        # Store class_id as STRING for cross-device consistency
        session_data = {
            "class_id": rel_class_id,
            "teacher_id": teacher_id,
            "date": date,
            "status": "active",
            "current_code": qr_code,
            "rotation_interval": int(rotation_interval) if rotation_interval is not None else 5,
            "session_number": session_number,  # ✅ Dynamic based on current state
            "scanned_students": [],
            "started_at": now_iso,
            "last_rotation": now_iso,
            "code_generated_at": now_iso
        }
    
        self.qr_sessions.insert_one(session_data.copy())
        session_data.pop('_id', None)
    
        return session_data
        
    def _maybe_rotate_qr_session(self, session: Dict[str, Any]) -> Dict[str, Any]:
        """Rotate current_code if the rotation interval has elapsed."""
        import random
        import string

        rotation_interval = session.get("rotation_interval", 5)
        try:
            rotation_interval = int(rotation_interval)
        except Exception:
            rotation_interval = 5

        # Determine last rotation timestamp
        last_rotation_raw = session.get("last_rotation") or session.get("code_generated_at") or session.get("started_at")

        def _parse_iso(value: Any) -> datetime:
            if isinstance(value, datetime):
                return value
            s = str(value) if value is not None else ""
            # Accept both "...Z" and non-Z ISO strings
            if s.endswith("Z"):
                s = s[:-1]
            try:
                return datetime.fromisoformat(s)
            except Exception:
                return datetime.utcnow()

        last_rotation_dt = _parse_iso(last_rotation_raw)

        elapsed = (datetime.utcnow() - last_rotation_dt).total_seconds()
        if elapsed < rotation_interval:
            return session

        new_code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=8))
        now_iso = datetime.utcnow().isoformat()

        self.qr_sessions.update_one(
            {"class_id": session.get("class_id"), "date": session.get("date"), "status": "active"},
            {"$set": {"current_code": new_code, "last_rotation": now_iso, "code_generated_at": now_iso}}
        )

        session["current_code"] = new_code
        session["last_rotation"] = now_iso
        session["code_generated_at"] = now_iso
        return session

    def get_qr_session(self, class_id: str, date: str) -> Optional[Dict[str, Any]]:
        """Get active QR session (auto-rotates code based on interval)."""
        class_id_variants = self._class_id_variants(class_id)
        session = self.qr_sessions.find_one({
            "class_id": {"$in": class_id_variants},
            "date": date,
            "status": "active"
        }, {"_id": 0})

        if not session:
            return None

        # Auto-rotate if needed
        session = self._maybe_rotate_qr_session(session)
        return session
    
    def stop_qr_session(self, class_id: str, teacher_id: str, date: str) -> Dict[str, Any]:
        """Stop QR session and mark absent students"""
        rel_class_id = self._class_rel_id(class_id)
        session = self.get_qr_session(rel_class_id, date)
        
        if not session or session.get("status") != "active":
            raise ValueError("No active session")
        
        if session.get("teacher_id") != teacher_id:
            raise ValueError("Unauthorized")
        
        qr_session_number = session.get("session_number", 1)
        scanned_ids = set(session.get("scanned_students", []))
        
        
        # Get all active enrollments (enrollments store class_id as string)
        rel_class_id = self._class_rel_id(class_id)
        enrollments = list(self.enrollments.find({
            "class_id": rel_class_id,
            "status": "active"
        }))
        
        active_student_ids = {e.get("student_record_id") for e in enrollments}
        
        # Get class data
        class_data = self.get_class_by_id(class_id)
        students = class_data.get('students', [])
        
        # Mark absent for non-scanned students
        marked_absent = 0
        for student in students:
            student_record_id = student.get('id')
            if student_record_id in active_student_ids and student_record_id not in scanned_ids:
                if 'attendance' not in student:
                    student['attendance'] = {}
                
                current_value = student['attendance'].get(date)
                
                if qr_session_number == 1:
                    student['attendance'][date] = 'A'
                else:
                    # Build or update sessions array
                    if isinstance(current_value, str) or current_value is None:
                        sessions = []
                        for i in range(1, qr_session_number + 1):
                            sessions.append({
                                "id": f"session_{i}",
                                "name": f"QR Session {i}",
                                "status": current_value if (i == 1 and isinstance(current_value, str)) else "A"
                            })
                        student['attendance'][date] = {
                            "sessions": sessions,
                            "updated_at": datetime.utcnow().isoformat()
                        }
                    elif isinstance(current_value, dict) and 'sessions' in current_value:
                        sessions = current_value.get('sessions', [])
                        existing_ids = {s.get('id') for s in sessions}
                        for i in range(1, qr_session_number + 1):
                            session_id = f"session_{i}"
                            if session_id not in existing_ids:
                                sessions.insert(i - 1, {
                                    "id": session_id,
                                    "name": f"QR Session {i}",
                                    "status": "A"
                                })
                        student['attendance'][date] = {
                            "sessions": sessions,
                            "updated_at": datetime.utcnow().isoformat()
                        }
                
                marked_absent += 1
        
        # Update class in database
        self.classes.update_one(
            self._class_filter(class_data.get("id"), teacher_id=teacher_id),
            {"$set": {"students": students, "updated_at": datetime.utcnow().isoformat()}}
        )
        
        # Close QR session (use the stored class_id type from the session doc)
        session_class_id = session.get("class_id", self._class_rel_id(class_id))
        self.qr_sessions.update_one(
            {"class_id": session_class_id, "date": date, "status": "active"},
            {"$set": {"status": "stopped", "stopped_at": datetime.utcnow().isoformat()}}
        )
        
        return {
            "success": True,
            "scanned_count": len(scanned_ids),
            "absent_count": marked_absent,
            "date": date,
            "session_number": qr_session_number
        }
    
    def scan_qr_code(self, student_id: str, class_id: str, qr_code: str, date: str) -> Dict[str, Any]:
        """Process QR code scan by student"""
        
        # Load QR session
        session = self.get_qr_session(class_id, date)
        
        if not session or session.get("status") != "active":
            raise ValueError("No active QR session")
        
        # Validate QR code
        try:
            qr_data = json.loads(qr_code)
            qr_code_value = qr_data.get("code")
        except:
            qr_code_value = qr_code
        
        if session.get("current_code") != qr_code_value:
            raise ValueError("Invalid or expired QR code")
        
        qr_session_number = session.get("session_number", 1)
        
        # Find enrollment
        rel_class_id = self._class_rel_id(class_id)
        enrollment = self.enrollments.find_one({
            "student_id": student_id,
            "class_id": rel_class_id,
            "status": "active"
        })
        
        if not enrollment:
            raise ValueError("Student not actively enrolled in this class")
        
        student_record_id = enrollment.get("student_record_id")
        
        # Get class data
        class_data = self.get_class_by_id(class_id)
        if not class_data:
            raise ValueError("Class not found")
        
        # Find student record
        students = class_data.get('students', [])
        student_record = None
        student_index = None
        for idx, s in enumerate(students):
            if s.get('id') == student_record_id:
                student_record = s
                student_index = idx
                break
        
        if not student_record:
            raise ValueError("Student record not found")
        
        # Initialize attendance
        if 'attendance' not in student_record:
            student_record['attendance'] = {}
        
        current_value = student_record['attendance'].get(date)
        
        # Update attendance based on session number
        if qr_session_number == 1:
            student_record['attendance'][date] = 'P'
        else:
            # Second+ session - need sessions array
            if current_value is None or isinstance(current_value, str):
                sessions = []
                for i in range(1, qr_session_number + 1):
                    sessions.append({
                        "id": f"session_{i}",
                        "name": f"QR Session {i}",
                        "status": current_value if (i == 1 and isinstance(current_value, str)) else "A" if i < qr_session_number else "P"
                    })
                student_record['attendance'][date] = {
                    "sessions": sessions,
                    "updated_at": datetime.utcnow().isoformat()
                }
            elif isinstance(current_value, dict) and 'sessions' in current_value:
                sessions = current_value.get('sessions', [])
                existing_ids = {s.get('id') for s in sessions}
                
                for i in range(1, qr_session_number + 1):
                    session_id = f"session_{i}"
                    if session_id not in existing_ids:
                        sessions.insert(i - 1, {
                            "id": session_id,
                            "name": f"QR Session {i}",
                            "status": "P" if i == qr_session_number else "A"
                        })
                
                for s in sessions:
                    if s.get('id') == f"session_{qr_session_number}":
                        s['status'] = 'P'
                        break
                
                student_record['attendance'][date] = {
                    "sessions": sessions,
                    "updated_at": datetime.utcnow().isoformat()
                }
        
        # Update in database
        students[student_index] = student_record
        self.classes.update_one(
            self._class_filter(class_data.get("id"), teacher_id=class_data.get("teacher_id")),
            {"$set": {"students": students}}
        )
        
        # Record scan in session
        scanned = session.get("scanned_students", [])
        if student_record_id not in scanned:
            scanned.append(student_record_id)
        
        self.qr_sessions.update_one(
            {"class_id": session.get("class_id", rel_class_id), "date": date, "status": "active"},
            {"$set": {
                "scanned_students": scanned,
                "last_scan_at": datetime.utcnow().isoformat()
            }}
        )
        
        
        return {
            "success": True,
            "message": f"Attendance marked as Present (Session #{qr_session_number})",
            "scan_count": qr_session_number,
            "session_number": qr_session_number,
            "date": date
        }
    
    # ==================== ATTENDANCE SESSION OPERATIONS ====================
    
    def create_attendance_session(self, user_id: str, class_id: str, session_data: Dict[str, Any]) -> Dict[str, Any]:
        """Create attendance session"""
        import random
        import string

        if not self.get_class(user_id, class_id):
            raise ValueError("Class not found")
        datetime.strptime(session_data.get("date", ""), "%Y-%m-%d")
        
        session_id = f"session_{''.join(random.choices(string.ascii_lowercase + string.digits, k=8))}"
        
        full_session_data = {
            **session_data,
            "id": session_id,
            "class_id": str(class_id),
            "teacher_id": user_id,
            "created_at": datetime.utcnow().isoformat()
        }
        
        self.attendance_sessions.insert_one(full_session_data.copy())
        full_session_data.pop('_id', None)
        
        return full_session_data
    
    def get_class_sessions(self, user_id: str, class_id: str, date: Optional[str] = None) -> List[Dict[str, Any]]:
        """Get all sessions for a class"""
        if not self.get_class(user_id, class_id):
            return []
        query = {"class_id": str(class_id)}
        if date:
            query["date"] = date
        
        sessions = list(self.attendance_sessions.find(query, {"_id": 0}))
        return sessions
    
    def delete_attendance_session(self, user_id: str, class_id: str, session_id: str) -> bool:
        """Delete attendance session"""
        if not self.get_class(user_id, class_id):
            return False
        result = self.attendance_sessions.delete_one({"id": session_id, "class_id": str(class_id)})
        return result.deleted_count > 0

    def update_session_attendance(self, user_id: str, class_id: str, session_id: str, student_id: str, status: str) -> bool:
        """Update one student's session while preserving other students and dates."""
        if status not in {"P", "A", "L"}:
            raise ValueError("Invalid attendance status")
        class_data = self.get_class(user_id, class_id)
        if not class_data:
            return False
        session = self.attendance_sessions.find_one({"class_id": str(class_id), "id": session_id})
        if not session:
            return False
        date = session.get("date", "")
        datetime.strptime(date, "%Y-%m-%d")
        student = next((item for item in class_data.get("students", []) if str(item.get("id")) == str(student_id)), None)
        if not student:
            return False
        existing = (student.get("attendance") or {}).get(date)
        if isinstance(existing, dict) and isinstance(existing.get("sessions"), list):
            sessions = [dict(item) for item in existing["sessions"]]
        elif isinstance(existing, str) and existing in {"P", "A", "L"}:
            sessions = [{"id": "daily", "name": "Daily attendance", "status": existing}]
        else:
            sessions = []
        target = next((item for item in sessions if item.get("id") == session_id), None)
        if target:
            target["status"] = status
        else:
            sessions.append({"id": session_id, "name": session.get("sessionName", "Session"), "status": status})
        timestamp = datetime.utcnow().isoformat()
        updated = {"sessions": sessions, "updated_at": timestamp}
        query = self._class_filter(class_data["id"], teacher_id=user_id)
        query["students.id"] = student["id"]
        result = self.classes.update_one(query, {"$set": {f"students.$.attendance.{date}": updated, "updated_at": timestamp}})
        return result.matched_count > 0

    def get_student_day_attendance(self, user_id: str, class_id: str, student_id: str, date: str) -> Dict[str, Any]:
        """Return only an owned class's selected student's day summary."""
        datetime.strptime(date, "%Y-%m-%d")
        class_data = self.get_class(user_id, class_id)
        if not class_data:
            raise ValueError("Class not found")
        student = next((item for item in class_data.get("students", []) if str(item.get("id")) == str(student_id)), None)
        if not student:
            raise ValueError("Student not found in class")
        entry = (student.get("attendance") or {}).get(date)
        sessions = entry.get("sessions", []) if isinstance(entry, dict) and "sessions" in entry else ([{"id": "daily", "name": "Daily attendance", "status": entry.get("status") if isinstance(entry, dict) else entry}] if entry else [])
        counts = {"present": 0, "absent": 0, "late": 0}
        for item in sessions:
            key = {"P": "present", "A": "absent", "L": "late"}.get(item.get("status"))
            if key:
                counts[key] += 1
        total = sum(counts.values())
        return {"student_id": str(student_id), "class_id": str(class_id), "date": date, "sessions": sessions, **counts, "total_sessions": total, "attendance_percent": round((counts["present"] + counts["late"]) * 100 / total, 1) if total else None}
    
    # ==================== CONTACT OPERATIONS ====================
    
    def save_contact_message(self, email: str, message_data: Dict[str, Any]) -> bool:
        """Save contact form message"""
        try:
            contact_data = {
                "email": email,
                **message_data,
                "created_at": datetime.utcnow().isoformat()
            }
            
            self.contact_messages.insert_one(contact_data)
            return True
        except Exception as e:
            return False
    
    # ==================== DATABASE STATS ====================
    
    def get_database_stats(self) -> Dict[str, Any]:
        """Get database statistics"""
        return {
            "database": "mongodb",
            "users": self.users.count_documents({}),
            "students": self.students.count_documents({}),
            "classes": self.classes.count_documents({}),
            "enrollments": self.enrollments.count_documents({}),
            "active_qr_sessions": self.qr_sessions.count_documents({"status": "active"}),
            "contact_messages": self.contact_messages.count_documents({})
        }
    
    # ==================== COMPATIBILITY METHODS (for file-based API) ====================
    
    def get_class_file(self, user_id: str, class_id: str) -> str:
        """Compatibility method - returns a class identifier for MongoDB.

        NOTE: This is *not* a real file path; it's an opaque identifier used by legacy endpoints
        that were written for file storage.
        """
        return f"mongodb_class|{user_id}|{class_id}"

    def _parse_mongodb_class_ref(self, ref: str) -> Optional[Dict[str, str]]:
        """Parse our compatibility class ref string into {user_id, class_id}."""
        if ref.startswith("mongodb_class|"):
            parts = ref.split("|", 2)
            if len(parts) != 3:
                return None
            _, user_id, class_id = parts
            return {"user_id": user_id, "class_id": class_id}

        # Back-compat: old format used underscores, which breaks because user_id contains '_'.
        if ref.startswith("mongodb_class_"):
            rest = ref.replace("mongodb_class_", "", 1)
            pieces = rest.split("_")
            if len(pieces) < 2:
                return None
            class_id = pieces[-1]
            user_id = "_".join(pieces[:-1])
            return {"user_id": user_id, "class_id": class_id}

        return None

    def read_json(self, file_path: str) -> Optional[Dict[Any, Any]]:
        """Compatibility method - reads class from MongoDB instead of file"""
        parsed = self._parse_mongodb_class_ref(file_path)
        if not parsed:
            return None

        user_id = parsed["user_id"]
        class_id = parsed["class_id"]

        return self.classes.find_one(self._class_filter(class_id, teacher_id=user_id), {"_id": 0})
    
    def write_json(self, file_path: str, data: Dict[Any, Any]):
        """Compatibility method - writes class to MongoDB instead of file"""
        parsed = self._parse_mongodb_class_ref(file_path)
        if not parsed:
            raise ValueError(f"Invalid file path: {file_path}")

        user_id = parsed["user_id"]
        class_id = parsed["class_id"]

        existing = self.classes.find_one(self._class_filter(class_id, teacher_id=user_id), {"_id": 0, "id": 1})
        if not existing:
            raise ValueError(f"Class not found - ID: {class_id}, User: {user_id}")

        stored_class_id = existing.get("id")

        data["updated_at"] = datetime.utcnow().isoformat()
        data["teacher_id"] = user_id
        data["id"] = stored_class_id

        self.classes.update_one(
            {"teacher_id": user_id, "id": stored_class_id},
            {"$set": data}
        )

    # ==========================================
    # VERIFICATION CODES METHODS
    # ==========================================
    
    def store_verification_code(self, email: str, code: str, data: Dict[str, Any]) -> None:
        """
        Store verification code in MongoDB (replaces in-memory dict)
        
        Args:
            email: User's email address
            code: 6-digit verification code
            data: Additional data (name, password, role, device_info, etc.)
        """
        expires_raw = data.get("expires_at")
        expires_at_dt: Optional[datetime] = None
        if isinstance(expires_raw, datetime):
            expires_at_dt = expires_raw
        elif isinstance(expires_raw, str):
            try:
                expires_at_dt = datetime.fromisoformat(expires_raw)
            except ValueError:
                expires_at_dt = None

        verification_data = {
            "email": email,
            "code_hash": self._hash_one_time_code(code),
            "attempts": 0,
            "created_at": datetime.utcnow().isoformat(),
            "expires_at_dt": expires_at_dt,
            **data  # Include all additional fields (name, password, role, device_info, expires_at, etc.)
        }
        
        # Upsert: replace if exists, insert if new
        self.verification_codes.update_one(
            {"email": email},
            {"$set": verification_data},
            upsert=True
        )
    
    def get_verification_code(self, email: str) -> Optional[Dict[str, Any]]:
        """
        Get verification code data for an email
        
        Args:
            email: User's email address
            
        Returns:
            Verification code data if found, None otherwise
        """
        result = self.verification_codes.find_one({"email": email}, {"_id": 0})
        return result
    
    def delete_verification_code(self, email: str) -> bool:
        """
        Delete verification code for an email
        
        Args:
            email: User's email address
            
        Returns:
            True if deleted, False if not found
        """
        result = self.verification_codes.delete_one({"email": email})
        return result.deleted_count > 0
    
    def check_verification_code_exists(self, email: str) -> bool:
        """
        Check if a verification code exists for an email
        
        Args:
            email: User's email address
            
        Returns:
            True if exists, False otherwise
        """
        count = self.verification_codes.count_documents({"email": email})
        return count > 0

    def verify_verification_code(self, email: str, submitted_code: str, stored_data: Optional[Dict[str, Any]] = None) -> bool:
        record = stored_data or self.get_verification_code(email)
        if not record:
            return False

        submitted_hash = self._hash_one_time_code(submitted_code)
        stored_hash = record.get("code_hash")
        if stored_hash and hmac.compare_digest(stored_hash, submitted_hash):
            return True

        # Backward compatibility for legacy records that still store plaintext `code`.
        legacy_code = record.get("code")
        if isinstance(legacy_code, str) and hmac.compare_digest(legacy_code, str(submitted_code).strip()):
            self.verification_codes.update_one(
                {"email": email},
                {"$set": {"code_hash": submitted_hash}, "$unset": {"code": ""}}
            )
            return True

        return False

    # ==========================================
    # PASSWORD RESET CODES METHODS
    # ==========================================
    
    def store_password_reset_code(self, email: str, code: str, data: Dict[str, Any]) -> None:
        """
        Store password reset code in MongoDB (replaces in-memory dict)
        
        Args:
            email: User's email address
            code: 6-digit reset code
            data: Additional data (user_id, expires_at, etc.)
        """
        expires_raw = data.get("expires_at")
        expires_at_dt: Optional[datetime] = None
        if isinstance(expires_raw, datetime):
            expires_at_dt = expires_raw
        elif isinstance(expires_raw, str):
            try:
                expires_at_dt = datetime.fromisoformat(expires_raw)
            except ValueError:
                expires_at_dt = None

        reset_data = {
            "email": email,
            "code_hash": self._hash_one_time_code(code),
            "attempts": 0,
            "created_at": datetime.utcnow().isoformat(),
            "expires_at_dt": expires_at_dt,
            **data  # Include all additional fields
        }
        
        # Upsert: replace if exists, insert if new
        self.password_reset_codes.update_one(
            {"email": email},
            {"$set": reset_data},
            upsert=True
        )
    
    def get_password_reset_code(self, email: str) -> Optional[Dict[str, Any]]:
        """
        Get password reset code data for an email
        
        Args:
            email: User's email address
            
        Returns:
            Password reset code data if found, None otherwise
        """
        result = self.password_reset_codes.find_one({"email": email}, {"_id": 0})
        return result
    
    def delete_password_reset_code(self, email: str) -> bool:
        """
        Delete password reset code for an email
        
        Args:
            email: User's email address
            
        Returns:
            True if deleted, False if not found
        """
        result = self.password_reset_codes.delete_one({"email": email})
        return result.deleted_count > 0
    
    def check_password_reset_code_exists(self, email: str) -> bool:
        """
        Check if a password reset code exists for an email
        
        Args:
            email: User's email address
            
        Returns:
            True if exists, False otherwise
        """
        count = self.password_reset_codes.count_documents({"email": email})
        return count > 0

    def verify_password_reset_code(self, email: str, submitted_code: str, stored_data: Optional[Dict[str, Any]] = None) -> bool:
        record = stored_data or self.get_password_reset_code(email)
        if not record:
            return False

        submitted_hash = self._hash_one_time_code(submitted_code)
        stored_hash = record.get("code_hash")
        if stored_hash and hmac.compare_digest(stored_hash, submitted_hash):
            return True

        # Backward compatibility for legacy records that still store plaintext `code`.
        legacy_code = record.get("code")
        if isinstance(legacy_code, str) and hmac.compare_digest(legacy_code, str(submitted_code).strip()):
            self.password_reset_codes.update_one(
                {"email": email},
                {"$set": {"code_hash": submitted_hash}, "$unset": {"code": ""}}
            )
            return True

        return False

def cleanup():
    """Cleanup function to close MongoDB connections on shutdown"""
    try:
        # This will be implemented in your main.py
        pass
    except Exception as e:
        pass

atexit.register(cleanup)

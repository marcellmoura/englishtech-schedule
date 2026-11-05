export const schemaVersion = 8;

export const initialSchema = `
  CREATE TABLE users (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    email TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(email)) > 0),
    password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
    role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE lessons (
    id TEXT PRIMARY KEY NOT NULL,
    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    starts_at TEXT NOT NULL CHECK (julianday(starts_at) IS NOT NULL),
    ends_at TEXT NOT NULL CHECK (julianday(ends_at) IS NOT NULL),
    status TEXT NOT NULL DEFAULT 'scheduled'
      CHECK (status IN ('scheduled', 'absence-reported', 'cancelled-by-teacher', 'completed', 'student-absent')),
    absence_type TEXT CHECK (absence_type IN ('replacement', 'counted')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (student_id <> teacher_id),
    CHECK (julianday(ends_at) > julianday(starts_at)),
    CHECK (
      (status = 'absence-reported' AND absence_type IS NOT NULL) OR
      (status <> 'absence-reported' AND absence_type IS NULL)
    )
  );

  CREATE INDEX lessons_student_date ON lessons(student_id, starts_at);
  CREATE INDEX lessons_teacher_date ON lessons(teacher_id, starts_at);
`;

export const sessionsSchema = `
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY NOT NULL CHECK (length(token_hash) = 64),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL CHECK (expires_at > created_at)
  );
  CREATE INDEX sessions_user ON sessions(user_id);
  CREATE INDEX sessions_expiration ON sessions(expires_at);
`;

export const occurrencesSchema = `
  CREATE TABLE lesson_occurrences (
    id TEXT PRIMARY KEY NOT NULL,
    lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE RESTRICT,
    actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    type TEXT NOT NULL CHECK (type = 'student-absence'),
    absence_type TEXT NOT NULL CHECK (absence_type IN ('replacement', 'counted')),
    reported_at TEXT NOT NULL CHECK (julianday(reported_at) IS NOT NULL),
    starts_at TEXT NOT NULL CHECK (julianday(starts_at) IS NOT NULL),
    UNIQUE (lesson_id, type)
  );
`;

export const teacherCancellationSchema = `
  CREATE TABLE lesson_occurrences_new (
    id TEXT PRIMARY KEY NOT NULL,
    lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE RESTRICT,
    actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    type TEXT NOT NULL CHECK (type IN ('student-absence', 'teacher-cancellation')),
    absence_type TEXT CHECK (absence_type IN ('replacement', 'counted')),
    reported_at TEXT NOT NULL CHECK (julianday(reported_at) IS NOT NULL),
    starts_at TEXT NOT NULL CHECK (julianday(starts_at) IS NOT NULL),
    CHECK ((type = 'student-absence' AND absence_type IS NOT NULL) OR
      (type = 'teacher-cancellation' AND absence_type IS NULL)),
    UNIQUE (lesson_id, type)
  );
  INSERT INTO lesson_occurrences_new
    SELECT id, lesson_id, actor_id, type, absence_type, reported_at, starts_at FROM lesson_occurrences;
  DROP TABLE lesson_occurrences;
  ALTER TABLE lesson_occurrences_new RENAME TO lesson_occurrences;
`;

export const lessonResultSchema = `
  CREATE TABLE lesson_occurrences_new (
    id TEXT PRIMARY KEY NOT NULL,
    lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE RESTRICT,
    actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    type TEXT NOT NULL CHECK (type IN ('student-absence', 'teacher-cancellation', 'lesson-completed', 'student-absent')),
    absence_type TEXT CHECK (absence_type IN ('replacement', 'counted')),
    reported_at TEXT NOT NULL CHECK (julianday(reported_at) IS NOT NULL),
    starts_at TEXT NOT NULL CHECK (julianday(starts_at) IS NOT NULL),
    CHECK ((type = 'student-absence' AND absence_type IS NOT NULL) OR
      (type IN ('teacher-cancellation', 'lesson-completed', 'student-absent') AND absence_type IS NULL)),
    UNIQUE (lesson_id, type)
  );
  INSERT INTO lesson_occurrences_new
    SELECT id, lesson_id, actor_id, type, absence_type, reported_at, starts_at FROM lesson_occurrences;
  DROP TABLE lesson_occurrences;
  ALTER TABLE lesson_occurrences_new RENAME TO lesson_occurrences;
`;

export const replacementsSchema = `
  CREATE TABLE lesson_replacements (
    original_lesson_id TEXT PRIMARY KEY NOT NULL REFERENCES lessons(id) ON DELETE RESTRICT,
    replacement_lesson_id TEXT NOT NULL UNIQUE REFERENCES lessons(id) ON DELETE RESTRICT,
    scheduled_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    scheduled_at TEXT NOT NULL CHECK (julianday(scheduled_at) IS NOT NULL),
    CHECK (original_lesson_id <> replacement_lesson_id)
  );
`;

export const notificationsSchema = `
 CREATE TABLE notifications (
  id TEXT PRIMARY KEY NOT NULL, recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE RESTRICT,
  event_key TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL,
  lesson_starts_at TEXT NOT NULL CHECK(julianday(lesson_starts_at) IS NOT NULL),
  created_at TEXT NOT NULL CHECK(julianday(created_at) IS NOT NULL),
  read_at TEXT CHECK(read_at IS NULL OR julianday(read_at) IS NOT NULL), UNIQUE(event_key,recipient_id)
 );
 CREATE INDEX notifications_recipient ON notifications(recipient_id,created_at);
`;

export const notificationSchedulesSchema = `
  ALTER TABLE notifications ADD COLUMN lesson_ends_at TEXT
    CHECK(lesson_ends_at IS NULL OR (julianday(lesson_ends_at) IS NOT NULL AND julianday(lesson_ends_at)>julianday(lesson_starts_at)));
  ALTER TABLE notifications ADD COLUMN previous_starts_at TEXT
    CHECK(previous_starts_at IS NULL OR julianday(previous_starts_at) IS NOT NULL);
  ALTER TABLE notifications ADD COLUMN previous_ends_at TEXT
    CHECK((previous_starts_at IS NULL AND previous_ends_at IS NULL) OR
      (previous_starts_at IS NOT NULL AND previous_ends_at IS NOT NULL AND julianday(previous_ends_at) IS NOT NULL AND julianday(previous_ends_at)>julianday(previous_starts_at)));
`;

ALTER TABLE app.lesson_records ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1);

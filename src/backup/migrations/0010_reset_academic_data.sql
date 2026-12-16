-- 0010: start fresh — wipe all academic data, keep structure and accounts.
-- Run this ONCE in the Supabase SQL Editor, then run the Class 8
-- subjects file (mosan-0009b-class8-subjects.sql) after it.
--
-- DELETED (all rows): marks, result_subjects, results, enrollments,
-- students, student_subjects, teacher_assignments, subject_assignments,
-- exam_subjects, exams, subjects, audit_logs.
--   That means: every student's marks and published results are gone,
--   every enrolment is gone, and every teacher assignment is gone —
--   teachers will need re-assigning to the new subjects.
-- KEPT: academic_years (2026), classes (6-10), sections, groups,
-- grading_scales (Bangladesh scale), school_settings (name, EIIN, phone),
-- profiles and user_roles (the admin and teacher accounts still sign in).
-- Nothing in this file touches Auth users.
-- This cannot be undone. Only run it if you mean a clean slate.

begin;
delete from marks;
delete from result_subjects;
delete from results;
delete from enrollments;
delete from student_subjects;
delete from teacher_assignments;
delete from subject_assignments;
delete from exam_subjects;
delete from students;
delete from exams;
delete from subjects;
delete from audit_logs;
commit;

-- After this, check the counts (all should be 0):
-- select 'marks', count(*) from marks union all
-- select 'results', count(*) from results union all
-- select 'enrollments', count(*) from enrollments union all
-- select 'students', count(*) from students union all
-- select 'exam_subjects', count(*) from exam_subjects union all
-- select 'exams', count(*) from exams union all
-- select 'subjects', count(*) from subjects;

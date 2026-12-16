-- 0014: per-component (category-wise) pass marks for exam subjects.
--
-- The Exam Subjects page already had one total pass_mark per subject.
-- This adds pass_marks jsonb next to components, so every category gets its
-- own pass mark, e.g. Written 70 -> pass 23, MCQ 30 -> pass 10,
-- Practical 10 -> pass 3, Written 100 -> pass 33.
--
-- The total pass_mark column is unchanged. Publishing still grades on the
-- combined total only; enforcing a per-component pass (a failed component
-- fails the subject) is a separate decision and is NOT part of this step.

alter table exam_subjects
  add column if not exists pass_marks jsonb not null
    default '{"cq":0,"mcq":0,"practical":0,"written":0}'::jsonb;

-- Backfill: 33% of each component maximum, rounded (70 -> 23, 30 -> 10,
-- 10 -> 3, 100 -> 33, 50 -> 17). Only rows still on the all-zero default
-- are touched, so re-running this file never overwrites values set in-app.
update exam_subjects
set pass_marks = jsonb_build_object(
  'cq', round(((components->>'cq')::numeric * 0.33))::int,
  'mcq', round(((components->>'mcq')::numeric * 0.33))::int,
  'practical', round(((components->>'practical')::numeric * 0.33))::int,
  'written', round(((components->>'written')::numeric * 0.33))::int
)
where pass_marks = '{"cq":0,"mcq":0,"practical":0,"written":0}'::jsonb;

-- A component pass mark must sit between 0 and that component's maximum.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'exam_subjects_pass_marks_range') then
    alter table exam_subjects
      add constraint exam_subjects_pass_marks_range check (
        (pass_marks->>'cq')::int between 0 and (components->>'cq')::int
        and (pass_marks->>'mcq')::int between 0 and (components->>'mcq')::int
        and (pass_marks->>'practical')::int between 0 and (components->>'practical')::int
        and (pass_marks->>'written')::int between 0 and (components->>'written')::int
      );
  end if;
end $$;

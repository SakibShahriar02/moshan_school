-- 0013: Pre-selection Examination 2026 + its per-paper component maxima.
-- Run after 0011 (it needs the corrected full marks). Creates the exam if
-- it does not exist yet and (re)sets the component maxima for the 10
-- Class 8 papers to the values read from the school's Pre-selection sheet:
--   Bangla 1st  CQ 70 + MCQ 30 = 100 | Bangla 2nd  CQ 35 + MCQ 15 = 50
--   English 1st Written 100          | English 2nd Written 50
--   Math / Islam / BGS / Science     CQ 70 + MCQ 30 = 100 each
--   ICT  CQ 10 + MCQ 15 + Practical 25 = 50
--   Home Economics  CQ 20 + MCQ 20 + Practical 10 = 50
-- The combined papers total 150 each (1st 100 + 2nd 50), which is what the
-- sheet grades: Bangla 131/150 -> A+, English 100/150 -> A-.

insert into exams (academic_year_id, name, status)
select id, 'Pre-selection Examination', 'active' from academic_years where name = '2026'
on conflict (academic_year_id, name) do nothing;

insert into exam_subjects (exam_id, subject_id, components, pass_mark)
select ex.id, s.id, v.components, 33
from exams ex
join academic_years y on y.id = ex.academic_year_id and y.name = '2026'
join subjects s on s.class_level = 8
join (values
  ('BAN1', '{"cq": 70, "mcq": 30, "practical": 0, "written": 0}'::jsonb),
  ('BAN2', '{"cq": 35, "mcq": 15, "practical": 0, "written": 0}'::jsonb),
  ('ENG1', '{"cq": 0, "mcq": 0, "practical": 0, "written": 100}'::jsonb),
  ('ENG2', '{"cq": 0, "mcq": 0, "practical": 0, "written": 50}'::jsonb),
  ('MAT8', '{"cq": 70, "mcq": 30, "practical": 0, "written": 0}'::jsonb),
  ('REL8', '{"cq": 70, "mcq": 30, "practical": 0, "written": 0}'::jsonb),
  ('ICT8', '{"cq": 10, "mcq": 15, "practical": 25, "written": 0}'::jsonb),
  ('BGS8', '{"cq": 70, "mcq": 30, "practical": 0, "written": 0}'::jsonb),
  ('SCI8', '{"cq": 70, "mcq": 30, "practical": 0, "written": 0}'::jsonb),
  ('HEC',  '{"cq": 20, "mcq": 20, "practical": 10, "written": 0}'::jsonb)
) as v(code, components) on v.code = s.code
where ex.name = 'Pre-selection Examination'
on conflict (exam_id, subject_id) do update
  set components = excluded.components, pass_mark = excluded.pass_mark;

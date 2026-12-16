-- 0021: Agriculture subject for Class 8 Section A; Home Economics
-- scoped to Class 8 Section B.
--
-- The school's setup (confirmed by the admin 2026-12-16): Agriculture
-- mirrors Home Economics — 50 marks, a required subject, Class 8 only.
-- Boys (Section A) take Agriculture instead of Home Economics; girls
-- (Section B) keep Home Economics. Both subjects are 50 marks, so
-- section totals stay comparable for merit ranking.
--
-- Run AFTER 0020 (it needs the subject_sections table). This file:
--   * adds the Agriculture subject (code AGR8, কৃষি শিক্ষা, 50 marks,
--     Class 8, required) if it does not exist yet;
--   * adds its Pre-selection Exam Subjects row, copying Home
--     Economics' live component maxima and pass marks exactly, so the
--     two subjects mirror each other whatever HEC is set to;
--   * scopes Home Economics to Class 8 Section B and Agriculture to
--     Class 8 Section A.
-- It deletes and updates nothing. Safe to run twice (existing rows
-- are left untouched). Take a backup first as usual.
--
-- PART 1 is read-only: run it first and check the output names the
-- right Class 8 sections, the Home Economics row and the
-- Pre-selection exam. PART 2 applies the change and stops with a
-- named error if any lookup is missing.

-- ================= PART 1 — DIAGNOSTIC (read-only) =================
select 'class8 sections' as check_name, s.name as section_name, s.id as section_id
from sections s join classes c on c.id = s.class_id where c.level = 8
union all
select 'home economics subject', s.code || ' full ' || s.full_marks, s.id
from subjects s where s.code = 'HEC'
union all
select 'hec exam config', es.components::text || ' pass ' || es.pass_mark, es.id
from exam_subjects es
join subjects s on s.id = es.subject_id and s.code = 'HEC'
join exams e on e.id = es.exam_id and e.name = 'Pre-selection Examination'
union all
select 'agriculture subject (expect none yet)', s.code, s.id
from subjects s where s.code = 'AGR8';

-- ================= PART 2 — APPLY =================
do $$
declare
  v_sec_a uuid;
  v_sec_b uuid;
  v_hec uuid;
  v_agr uuid;
  v_exam uuid;
  v_hec_es record;
begin
  select s.id into v_sec_a from sections s join classes c on c.id = s.class_id
   where c.level = 8 and lower(btrim(s.name)) = 'a';
  if v_sec_a is null then raise exception 'Class 8 Section A not found — check the Part 1 output'; end if;

  select s.id into v_sec_b from sections s join classes c on c.id = s.class_id
   where c.level = 8 and lower(btrim(s.name)) = 'b';
  if v_sec_b is null then raise exception 'Class 8 Section B not found — check the Part 1 output'; end if;

  select id into v_hec from subjects where code = 'HEC';
  if v_hec is null then raise exception 'Home Economics subject (code HEC) not found — check the Part 1 output'; end if;

  select id into v_exam from exams where name = 'Pre-selection Examination'
   order by created_at desc limit 1;
  if v_exam is null then raise exception 'Pre-selection Examination not found — check the Part 1 output'; end if;

  select es.components, es.pass_mark, es.pass_marks into v_hec_es
  from exam_subjects es where es.exam_id = v_exam and es.subject_id = v_hec;
  if not found then raise exception 'Home Economics has no Exam Subjects row for Pre-selection — configure it there first, then re-run'; end if;

  insert into subjects (name, name_bn, code, full_marks, class_level, is_optional, combined_code)
  values ('Agriculture', 'কৃষি শিক্ষা', 'AGR8', 50, 8, false, '')
  on conflict (code) do nothing;
  select id into v_agr from subjects where code = 'AGR8';

  insert into exam_subjects (exam_id, subject_id, components, pass_mark, pass_marks, enforce_component_pass)
  values (v_exam, v_agr, v_hec_es.components, v_hec_es.pass_mark, coalesce(v_hec_es.pass_marks, '{}'::jsonb), false)
  on conflict (exam_id, subject_id) do nothing;

  insert into subject_sections (subject_id, section_id) values (v_hec, v_sec_b)
  on conflict do nothing;
  insert into subject_sections (subject_id, section_id) values (v_agr, v_sec_a)
  on conflict do nothing;

  raise notice 'Agriculture (AGR8) ready for Class 8 Section A; Home Economics scoped to Class 8 Section B.';
end $$;

-- ================= PART 3 — CONFIRM (read-only) =================
select s.code, s.name, sec.name as section_name
from subject_sections ss
join subjects s on s.id = ss.subject_id
join sections sec on sec.id = ss.section_id
join classes c on c.id = sec.class_id
where c.level = 8
order by s.code;

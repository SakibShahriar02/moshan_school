-- 0011: combined subjects (papers graded as one subject).
-- The school's Pre-selection sheet grades Bangla 1st + 2nd papers together
-- as "Bangla" (131/150 -> A+) and English 1st + 2nd as "English"
-- (100/150 -> A-). Papers are still entered per paper; only the grading
-- (publish, 0012) combines them.
-- NOTE: subjects.group_id is the academic group (General/Science/...),
-- not this. These three columns describe a paper group; blank (NULL or '')
-- means the subject stands alone.
alter table subjects add column if not exists combined_code text;
alter table subjects add column if not exists combined_name text;
alter table subjects add column if not exists combined_name_bn text;

-- Class 8 papers from the Pre-selection sheet (no-ops if 0009b was not run).
update subjects set combined_code = 'BAN', combined_name = 'Bangla', combined_name_bn = 'বাংলা'
  where code in ('BAN1', 'BAN2');
update subjects set combined_code = 'ENG', combined_name = 'English', combined_name_bn = 'ইংরেজি'
  where code in ('ENG1', 'ENG2');

-- Full-marks corrections, from the sheet's own grades:
-- Bangla 2nd paper and English 2nd paper are 50 marks, not 100 (0009b set
-- both to 100). The combined papers total 150 (1st paper 100 + 2nd paper
-- 50, the JSC pattern): Bangla 131/150 = 87% -> A+, English 100/150 = 67%
-- -> A-. With 100 + 100 the combined total would be 200, Bangla would
-- grade A- and the GPA would come out 4.38, not the sheet's 4.63.
update subjects set full_marks = 50 where code in ('BAN2', 'ENG2');
-- Home Economics is 50 marks (47 -> A+), not 100 as 0009b set it.
update subjects set full_marks = 50 where code = 'HEC';

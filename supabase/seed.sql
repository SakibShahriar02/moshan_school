-- ============================================================================
-- DEMONSTRATION DATA ONLY — clearly labelled demo seed.
-- Do NOT use these names for real results. Import real students via the
-- Excel import page, and have the administrator verify subject lists and
-- grading policies before publishing any real results.
-- ============================================================================
insert into academic_years (name, is_current) values ('2026', true) on conflict (name) do nothing;
insert into groups (name) values ('General'),('Science'),('Humanities'),('Business Studies') on conflict (name) do nothing;
insert into classes (name, level) values ('Class 6',6),('Class 7',7),('Class 8',8),('Class 9',9),('Class 10',10) on conflict (level) do nothing;

-- Sections: A for every class (extend as needed)
insert into sections (class_id, name)
select id, 'A' from classes on conflict (class_id, name) do nothing;

-- Grading scale (Bangladesh standard) for 2026
insert into grading_scales (academic_year_id, min_percent, max_percent, grade, point)
select id, 80, 100, 'A+', 5.00 from academic_years where name='2026' on conflict do nothing;
insert into grading_scales (academic_year_id, min_percent, max_percent, grade, point)
select id, 70, 79.99, 'A', 4.00 from academic_years where name='2026' on conflict do nothing;
insert into grading_scales (academic_year_id, min_percent, max_percent, grade, point)
select id, 60, 69.99, 'A-', 3.50 from academic_years where name='2026' on conflict do nothing;
insert into grading_scales (academic_year_id, min_percent, max_percent, grade, point)
select id, 50, 59.99, 'B', 3.00 from academic_years where name='2026' on conflict do nothing;
insert into grading_scales (academic_year_id, min_percent, max_percent, grade, point)
select id, 40, 49.99, 'C', 2.00 from academic_years where name='2026' on conflict do nothing;
insert into grading_scales (academic_year_id, min_percent, max_percent, grade, point)
select id, 33, 39.99, 'D', 1.00 from academic_years where name='2026' on conflict do nothing;
insert into grading_scales (academic_year_id, min_percent, max_percent, grade, point)
select id, 0, 32.99, 'F', 0.00 from academic_years where name='2026' on conflict do nothing;

-- Subjects, Classes 6-8 (General). ICT is 50 marks; all others 100.
-- NOTE: verify this list with the school before publishing real results.
insert into subjects (name, code, full_marks, class_level) values
('Bangla','BAN',100,6),('English','ENG',100,6),('Mathematics','MAT',100,6),
('Science','SCI',100,6),('Bangladesh & Global Studies','BGS',100,6),
('Religion','REL',100,6),('ICT','ICT',50,6),('Agriculture','AGR',100,6)
on conflict (code) do nothing;

-- Classes 9-10 Science subjects — ILLUSTRATIVE sample only, NOT a verified
-- curriculum. The administrator must verify/replace before real use.
insert into subjects (name, code, full_marks, is_optional, class_level) values
('Physics','PHY',100,false,9),('Chemistry','CHE',100,false,9),('Biology','BIO',100,false,9),
('Higher Mathematics','HMAT',100,true,9)
on conflict (code) do nothing;

-- Exams for 2026
insert into exams (academic_year_id, name)
select id, 'First Term' from academic_years where name='2026' on conflict do nothing;
insert into exams (academic_year_id, name)
select id, 'Midterm' from academic_years where name='2026' on conflict do nothing;
insert into exams (academic_year_id, name)
select id, 'Annual Examination' from academic_years where name='2026' on conflict do nothing;

-- 12 DEMO students (names clearly marked Demo). Real names must be imported.
insert into students (student_code, full_name) values
('MHS001','Demo Student 01'),('MHS002','Demo Student 02'),('MHS003','Demo Student 03'),
('MHS004','Demo Student 04'),('MHS005','Demo Student 05'),('MHS006','Demo Student 06'),
('MHS007','Demo Student 07'),('MHS008','Demo Student 08'),('MHS009','Demo Student 09'),
('MHS010','Demo Student 10'),('MHS011','Demo Student 11'),('MHS012','Demo Student 12')
on conflict (student_code) do nothing;

-- Enrol demo students: MHS001-006 in Class 6-A, MHS007-012 in Class 7-A, General, 2026
insert into enrollments (student_id, academic_year_id, class_id, section_id, group_id, roll_number)
select s.id, y.id, c.id, sec.id, g.id, row_number() over ()
from students s
join academic_years y on y.name='2026'
join classes c on c.level=6
join sections sec on sec.class_id=c.id and sec.name='A'
join groups g on g.name='General'
where s.student_code in ('MHS001','MHS002','MHS003','MHS004','MHS005','MHS006')
on conflict do nothing;

insert into school_settings (school_name, school_name_bn) values
('Mosan High School','মোসান উচ্চ বিদ্যালয়') on conflict do nothing;

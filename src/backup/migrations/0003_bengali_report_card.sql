-- 0003: Bengali report card support
-- Adds Bengali subject names, school EIIN / established year, and allows the
-- Pre-selection exam type used on the school's own result sheet.
-- Values below come from the school's Moshan_Result_Sheet.docx (EIIN 117839,
-- established 1972, Mirpur, Kushtia, mobile 01717968142, school name
-- মশান মাধ্যমিক বিদ্যালয়). Edit them in School Settings afterwards if needed.

alter table subjects
  add column if not exists name_bn text;

alter table school_settings
  add column if not exists eiin text,
  add column if not exists established_year text;

-- Allow the Pre-selection exam type alongside the three existing ones.
alter table exams drop constraint if exists exams_name_check;
alter table exams add constraint exams_name_check
  check (name in ('First Term', 'Midterm', 'Annual Examination', 'Pre-selection Examination'));

-- Bengali names for the subjects already in the system (matched by code).
update subjects set name_bn = 'বাংলা' where code = 'BAN' and name_bn is null;
update subjects set name_bn = 'ইংরেজি' where code = 'ENG' and name_bn is null;
update subjects set name_bn = 'গণিত' where code = 'MAT' and name_bn is null;
update subjects set name_bn = 'সাধারণ বিজ্ঞান' where code = 'SCI' and name_bn is null;
update subjects set name_bn = 'বাংলাদেশ ও বিশ্ব পরিচয়' where code = 'BGS' and name_bn is null;
update subjects set name_bn = 'ইসলাম ও নৈতিক শিক্ষা' where code = 'REL' and name_bn is null;
update subjects set name_bn = 'তথ্য ও যোগাযোগ প্রযুক্তি' where code = 'ICT' and name_bn is null;
update subjects set name_bn = 'কৃষি শিক্ষা' where code = 'AGR' and name_bn is null;
update subjects set name_bn = 'পদার্থবিজ্ঞান' where code = 'PHY' and name_bn is null;
update subjects set name_bn = 'রসায়ন' where code = 'CHE' and name_bn is null;
update subjects set name_bn = 'জীববিজ্ঞান' where code = 'BIO' and name_bn is null;
update subjects set name_bn = 'উচ্চতর গণিত' where code = 'HMAT' and name_bn is null;

-- School details from the school's own result sheet (only fills empty fields).
update school_settings set
  school_name_bn = coalesce(nullif(school_name_bn, ''), 'মশান মাধ্যমিক বিদ্যালয়'),
  address = coalesce(nullif(address, ''), 'মিরপুর, কুষ্টিয়া'),
  phone = coalesce(nullif(phone, ''), '01717968142'),
  eiin = coalesce(nullif(eiin, ''), '117839'),
  established_year = coalesce(nullif(established_year, ''), '1972');

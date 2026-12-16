-- Class 8 subjects from the school's own Pre-selection 2026 result sheet
-- (photo of the Bengali sheet, student Samira Khatun, Class 8 Section B).
-- All 10 rows of the sheet, stored at class_level 8 so they are the
-- subject set for Class 8 only (Classes 6-7 keep the level-6 set, 9-10
-- keep the level-9 set — the band rule shows one level per class).
-- Codes are new on purpose: BAN/ENG/MAT/REL/ICT/BGS/SCI already exist at
-- level 6, and codes must be unique.
-- Full marks are the standard 100, except ICT 50 (the sheet shows ICT
-- with a practical component out of 25, i.e. a 50-mark subject).
-- NOTE: the sheet grades Bangla as ONE subject (1st + 2nd papers combined,
-- 131/150 = A+) and English the same (100/150 = A-). That combining is
-- built in 0011/0012; the 2nd papers are 50 marks (corrected in 0011).
-- Idempotent: re-running it changes nothing (on conflict do nothing).

insert into subjects (name, name_bn, code, full_marks, class_level) values
  ('Bangla 1st Paper', 'বাংলা ১ম পত্র', 'BAN1', 100, 8),
  ('Bangla 2nd Paper', 'বাংলা ২য় পত্র', 'BAN2', 100, 8),
  ('English 1st Paper', 'ইংরেজি ১ম পত্র', 'ENG1', 100, 8),
  ('English 2nd Paper', 'ইংরেজি ২য় পত্র', 'ENG2', 100, 8),
  ('Mathematics', 'গণিত', 'MAT8', 100, 8),
  ('Islam and Moral Education', 'ইসলাম ও নৈতিক শিক্ষা', 'REL8', 100, 8),
  ('Information and Communication Technology', 'তথ্য ও যোগাযোগ প্রযুক্তি', 'ICT8', 50, 8),
  ('Bangladesh and Global Studies', 'বাংলাদেশ ও বিশ্ব পরিচয়', 'BGS8', 100, 8),
  ('General Science', 'সাধারণ বিজ্ঞান', 'SCI8', 100, 8),
  ('Home Economics', 'গার্হস্থ্য অর্থনীতি', 'HEC', 100, 8)
on conflict (code) do nothing;

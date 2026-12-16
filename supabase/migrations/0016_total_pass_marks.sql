-- 0016: correct the total pass mark for subjects whose full marks are not 100.
--
-- Migration 0013 set pass_mark = 33 for every subject, but 33 is 33% of 100.
-- For a 50-mark subject (ICT, Home Economics) the 33% total pass is 17, not
-- 33 — a 33 total pass on 50 marks would mean a 66% bar. Fix the rows that
-- are still on that blanket 33. Rows whose total pass was already changed by
-- hand (anything other than 33) are left alone, and 100-mark subjects are
-- already correct at 33.
--
-- From here on the Exam Subjects page fills the total pass in as 33% of the
-- subject's full marks (and keeps it editable), so new subjects get the
-- right value from the start.

update exam_subjects es
set pass_mark = round(s.full_marks * 0.33)::int
from subjects s
where es.subject_id = s.id
  and es.pass_mark = 33
  and s.full_marks <> 100;

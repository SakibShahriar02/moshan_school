-- 0017: the total pass mark is the sum of the component pass marks.
--
-- The Exam Subjects page shows each component's own pass mark and a Total
-- pass for the subject. The total must be the sum of the parts (e.g.
-- Written pass 17 + MCQ pass 10 = total pass 27), so a student who passes
-- every component also passes the total. The values stored so far do not
-- follow that rule: Bangla 2nd showed 26, Home Economics and ICT showed 18,
-- because the total was filled in as 33% of the full marks instead.
-- This sets every total pass to the sum of its component pass marks.
-- The total stays editable on the Exam Subjects page afterwards; changing
-- a component pass there re-derives the total the same way.

update exam_subjects
set pass_mark = coalesce((pass_marks->>'cq')::int, 0)
                + coalesce((pass_marks->>'mcq')::int, 0)
                + coalesce((pass_marks->>'practical')::int, 0)
                + coalesce((pass_marks->>'written')::int, 0);

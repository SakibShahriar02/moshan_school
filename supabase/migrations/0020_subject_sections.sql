-- 0020: section-scoped subjects (e.g. Home Economics for Section B,
-- Agriculture for Section A).
--
-- Some subjects belong to one section only. This migration adds that
-- link and teaches publishing to respect it:
--
--   * New table subject_sections (subject_id, section_id). A subject
--     with NO rows here applies to every section, exactly as today —
--     nothing changes for existing subjects until rows are added.
--     A subject WITH rows applies only to the listed sections.
--   * calculate_and_publish_results now skips, for each student, any
--     subject restricted to other sections: it is not required, not
--     graded, and does not appear on the report card. A subject
--     restricted to the student's own section behaves exactly as
--     before (missing marks still block publishing, absence still
--     fails a required subject).
--   * Marks Entry, the Excel marks import and the Subjects page are
--     updated in the matching code upload so restricted subjects only
--     appear where they belong. Run this SQL BEFORE uploading those
--     files (the pages read the new table).
--
-- Data impact: adds one empty table and replaces the publish
-- function. No existing row is deleted, dropped or updated; published
-- results stay exactly as they are until re-published. Safe to run
-- twice. Take a backup first as usual.

create table if not exists subject_sections (
  subject_id uuid not null references subjects(id) on delete cascade,
  section_id uuid not null references sections(id) on delete cascade,
  primary key (subject_id, section_id)
);

alter table subject_sections enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'subject_sections' and policyname = 'admin full subject_sections') then
    create policy "admin full subject_sections" on subject_sections for all using (is_admin()) with check (is_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'subject_sections' and policyname = 'head teacher read subject_sections') then
    create policy "head teacher read subject_sections" on subject_sections for select using (is_head_teacher());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'subject_sections' and policyname = 'teacher read subject_sections') then
    create policy "teacher read subject_sections" on subject_sections for select using (app_user_role() = 'teacher');
  end if;
end $$;

create or replace function calculate_and_publish_results(p_exam_id uuid)
returns jsonb language plpgsql security definer as $$
declare
  r record; grp record; total numeric; full_total numeric; pct numeric; gp numeric;
  req_points numeric; bonus numeric; req_count int; failed boolean; gpa numeric;
  merit_rank int; prev_total numeric; published_count int := 0;
  grp_count int;
  grp_grade text;
  subj_ids uuid[] := '{}';
  subj_obtained numeric[] := '{}';
  subj_grades text[] := '{}';
  subj_points numeric[] := '{}';
  v_result_id uuid;
  v_missing text;
begin
  if app_user_role() not in ('admin','head_teacher') then
    raise exception 'Only admin or head teacher may publish results';
  end if;

  for r in select e.*, st.full_name as student_name, st.student_code
           from enrollments e
           join students st on st.id = e.student_id
           join exams ex on ex.id = p_exam_id
           where e.academic_year_id = ex.academic_year_id loop
    total := 0; full_total := 0; req_points := 0; bonus := 0; req_count := 0; failed := false;
    grp_count := 0;
    subj_ids := '{}'; subj_obtained := '{}'; subj_grades := '{}'; subj_points := '{}';
    -- One row per combined subject (or per standalone subject): papers
    -- sharing a combined_code are summed before grading. gpass is the
    -- combined pass mark: the sum of the papers' Total pass marks.
    -- gcompfail is true when any paper with separate-pass enforcement
    -- switched on has a component below its own pass mark.
    -- Section scope (0020): a subject with rows in subject_sections
    -- applies only to those sections; a subject with no rows applies
    -- to every section.
    for grp in select coalesce(nullif(s.combined_code, ''), s.code) as gkey,
                      (array_agg(s.id order by s.code))[1] as rep_id,
                      sum(s.full_marks) as gfull,
                      sum(coalesce(m.total, 0)) as gobtained,
                      sum(es.pass_mark) as gpass,
                      bool_and(s.is_optional) as goptional,
                      bool_or(coalesce(m.is_absent, false)) as gabsent,
                      bool_or(
                        es.enforce_component_pass
                        and not coalesce(m.is_absent, false)
                        and (
                          (coalesce((es.components->>'cq')::int, 0) > 0
                            and coalesce(m.cq, 0) < coalesce((es.pass_marks->>'cq')::int, 0))
                          or (coalesce((es.components->>'mcq')::int, 0) > 0
                            and coalesce(m.mcq, 0) < coalesce((es.pass_marks->>'mcq')::int, 0))
                          or (coalesce((es.components->>'practical')::int, 0) > 0
                            and coalesce(m.practical, 0) < coalesce((es.pass_marks->>'practical')::int, 0))
                          or (coalesce((es.components->>'written')::int, 0) > 0
                            and coalesce(m.written, 0) < coalesce((es.pass_marks->>'written')::int, 0))
                        )
                      ) as gcompfail,
                      count(*) filter (where m.total is null and not coalesce(m.is_absent, false)) as missing
               from exam_subjects es
               join subjects s on s.id = es.subject_id
               join classes cl on cl.id = r.class_id
               left join marks m on m.exam_subject_id = es.id and m.enrollment_id = r.id
               where es.exam_id = p_exam_id
                 and s.class_level = (
                   select coalesce(max(s2.class_level), s.class_level)
                   from subjects s2 where s2.class_level <= cl.level
                 )
                 and (
                   not exists (select 1 from subject_sections ss where ss.subject_id = s.id)
                   or exists (select 1 from subject_sections ss where ss.subject_id = s.id and ss.section_id = r.section_id)
                 )
               group by coalesce(nullif(s.combined_code, ''), s.code)
               order by min(s.code) loop
      grp_count := grp_count + 1;
      full_total := full_total + grp.gfull;
      if grp.missing > 0 then
        select s.name into v_missing
        from exam_subjects es
        join subjects s on s.id = es.subject_id
        left join marks m on m.exam_subject_id = es.id and m.enrollment_id = r.id
        where es.exam_id = p_exam_id
          and coalesce(nullif(s.combined_code, ''), s.code) = grp.gkey
          and m.total is null and not coalesce(m.is_absent, false)
        order by s.code limit 1;
        raise exception 'Incomplete marks: % (%) is missing %', r.student_name, r.student_code, v_missing;
      end if;
      if grp.gabsent then failed := failed or not grp.goptional; end if;
      pct := case when grp.gfull > 0 then grp.gobtained * 100.0 / grp.gfull else 0 end;
      gp := case when pct >= 80 then 5 when pct >= 70 then 4 when pct >= 60 then 3.5
                 when pct >= 50 then 3 when pct >= 40 then 2 when pct >= 33 then 1 else 0 end;
      grp_grade := case when gp >= 5 then 'A+' when gp >= 4 then 'A' when gp >= 3.5 then 'A-'
                        when gp >= 3 then 'B' when gp >= 2 then 'C' when gp >= 1 then 'D' else 'F' end;
      -- Combined pass mark (0018): a combined total below it fails the
      -- subject (F, 0 points), whatever the individual components scored.
      -- Absent groups are handled above and are not re-judged here.
      if not grp.gabsent and grp.gobtained < grp.gpass then
        gp := 0;
        grp_grade := 'F';
      end if;
      -- Separate component pass marks (0019): only for papers whose
      -- enforcement switch is on. A component below its own pass mark
      -- fails the subject even when the combined total passes.
      if not grp.gabsent and grp.gcompfail then
        gp := 0;
        grp_grade := 'F';
      end if;
      if gp = 0 and not grp.goptional then failed := true; end if;
      total := total + grp.gobtained;
      if grp.goptional then bonus := bonus + greatest(gp - 2, 0);
      else req_points := req_points + gp; req_count := req_count + 1; end if;
      subj_ids := subj_ids || grp.rep_id;
      subj_obtained := subj_obtained || grp.gobtained;
      subj_grades := subj_grades || grp_grade;
      subj_points := subj_points || gp;
    end loop;
    -- The exam has no subjects configured for this student's class (e.g. a
    -- Class 8 exam published while Class 6 students are enrolled): the
    -- exam does not apply to them, so publish nothing instead of an F.
    if grp_count = 0 then continue; end if;
    gpa := case when failed or req_count = 0 then 0 else least(5, round((req_points + bonus) / req_count, 2)) end;
    insert into results (enrollment_id, exam_id, total_marks, gpa,
      grade, status, passed, published_at)
    values (r.id, p_exam_id, total, gpa,
      case when gpa >= 5 then 'A+' when gpa >= 4 then 'A' when gpa >= 3.5 then 'A-'
           when gpa >= 3 then 'B' when gpa >= 2 then 'C' when gpa >= 1 then 'D' else 'F' end,
      'published', not failed, now())
    on conflict (enrollment_id, exam_id) do update
      set total_marks = excluded.total_marks, gpa = excluded.gpa, grade = excluded.grade,
          status = 'published', passed = excluded.passed, published_at = now(), updated_at = now()
    returning id into v_result_id;
    -- Subject-wise rows for the report cards (rewritten on re-publish):
    -- one row per combined subject, keyed by its first paper.
    delete from result_subjects where result_subjects.result_id = v_result_id;
    for i in 1..coalesce(array_length(subj_ids, 1), 0) loop
      insert into result_subjects (result_id, subject_id, obtained, grade, point)
      values (v_result_id, subj_ids[i], subj_obtained[i], subj_grades[i], subj_points[i]);
    end loop;
    published_count := published_count + 1;
  end loop;

  -- merit ranking: passing students only, by total desc, ties share rank
  merit_rank := 0; prev_total := null;
  for r in select id, total_marks, row_number() over (order by total_marks desc) as pos
           from results where exam_id = p_exam_id and passed
           order by total_marks desc loop
    if prev_total is null or r.total_marks <> prev_total then merit_rank := r.pos; end if;
    update results set merit_position = merit_rank where id = r.id;
    prev_total := r.total_marks;
  end loop;

  insert into audit_logs (user_id, action, table_name, details)
  values (auth.uid(), 'publish_results', 'results', jsonb_build_object('exam_id', p_exam_id, 'count', published_count));
  return jsonb_build_object('published', published_count);
end;
$$;

-- 0007: publish must write result_subjects (subject-wise marks).
-- The report cards (Bengali and English) read their subject rows from
-- result_subjects, but calculate_and_publish_results only ever wrote the
-- results row — so the card showed the total and merit position, but no
-- subject rows at all. This version collects each subject's obtained
-- marks, grade and point while it computes, then writes one
-- result_subjects row per subject of the student's class after the
-- results row is upserted (re-publishing deletes and rewrites them, so
-- re-publishing an already-published exam backfills the rows too).

create or replace function calculate_and_publish_results(p_exam_id uuid)
returns jsonb language plpgsql security definer as $$
declare
  r record; subj record; total numeric; full_total numeric; pct numeric; gp numeric;
  req_points numeric; bonus numeric; req_count int; failed boolean; gpa numeric;
  merit_rank int; prev_total numeric; published_count int := 0;
  subj_grade text;
  subj_ids uuid[] := '{}';
  subj_obtained numeric[] := '{}';
  subj_grades text[] := '{}';
  subj_points numeric[] := '{}';
  v_result_id uuid;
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
    subj_ids := '{}'; subj_obtained := '{}'; subj_grades := '{}'; subj_points := '{}';
    -- completeness: every subject of the student's own class must have a mark
    for subj in select s.*, es.id as es_id, es.components, m.total as mtotal, m.is_absent
                from exam_subjects es
                join subjects s on s.id = es.subject_id
                join classes cl on cl.id = r.class_id
                left join marks m on m.exam_subject_id = es.id and m.enrollment_id = r.id
                where es.exam_id = p_exam_id
                  and s.class_level = (
                    select coalesce(max(s2.class_level), s.class_level)
                    from subjects s2 where s2.class_level <= cl.level
                  ) loop
      full_total := full_total + subj.full_marks;
      -- A missing mark row leaves is_absent NULL, and `not NULL` is NULL,
      -- so the plain `not subj.is_absent` test silently passed students
      -- with no mark at all (and published them as failed). coalesce it.
      if subj.mtotal is null and not coalesce(subj.is_absent, false) then
        raise exception 'Incomplete marks: % (%) is missing %', r.student_name, r.student_code, subj.name;
      end if;
      if subj.is_absent then failed := failed or not subj.is_optional; end if;
      pct := case when subj.full_marks > 0 then coalesce(subj.mtotal,0) * 100.0 / subj.full_marks else 0 end;
      gp := case when pct >= 80 then 5 when pct >= 70 then 4 when pct >= 60 then 3.5
                 when pct >= 50 then 3 when pct >= 40 then 2 when pct >= 33 then 1 else 0 end;
      subj_grade := case when gp >= 5 then 'A+' when gp >= 4 then 'A' when gp >= 3.5 then 'A-'
                         when gp >= 3 then 'B' when gp >= 2 then 'C' when gp >= 1 then 'D' else 'F' end;
      if gp = 0 and not subj.is_optional then failed := true; end if;
      total := total + coalesce(subj.mtotal, 0);
      if subj.is_optional then bonus := bonus + greatest(gp - 2, 0);
      else req_points := req_points + gp; req_count := req_count + 1; end if;
      subj_ids := subj_ids || subj.id; -- s.* carries the subject's own id
      subj_obtained := subj_obtained || coalesce(subj.mtotal, 0);
      subj_grades := subj_grades || subj_grade;
      subj_points := subj_points || gp;
    end loop;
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
    -- Subject-wise rows for the report cards (rewritten on re-publish).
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

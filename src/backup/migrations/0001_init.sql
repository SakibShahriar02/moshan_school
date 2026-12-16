-- Mosan High School Result Management System — initial schema
-- Run in Supabase SQL editor / `supabase db push`. All tables RLS-protected.
-- No public registration: users are created by an admin via Supabase Auth
-- and then given a row in profiles + user_roles (see README.md).

create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- roles ----------
create table user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique,
  role text not null check (role in ('admin','teacher','head_teacher')),
  created_at timestamptz not null default now()
);
create table profiles (
  id uuid primary key,
  full_name text not null,
  email text not null unique,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on profiles for each row execute function set_updated_at();

create table school_settings (
  id uuid primary key default gen_random_uuid(),
  school_name text not null default 'Mosan High School',
  school_name_bn text default 'মোসান উচ্চ বিদ্যালয়',
  address text,
  phone text,
  email text,
  logo_url text,
  current_academic_year_id uuid,
  updated_at timestamptz not null default now()
);
create trigger school_settings_updated_at before update on school_settings for each row execute function set_updated_at();

create table academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, -- e.g. '2026'
  start_date date, end_date date, is_current boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create trigger academic_years_updated_at before update on academic_years for each row execute function set_updated_at();

create table classes (
  id uuid primary key default gen_random_uuid(),
  name text not null, -- 'Class 6' .. 'Class 10'
  level int not null check (level between 6 and 10),
  created_at timestamptz not null default now(),
  unique (level)
);
create table sections (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  name text not null, -- 'A', 'B'
  created_at timestamptz not null default now(),
  unique (class_id, name)
);
create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name in ('General','Science','Humanities','Business Studies')),
  description text,
  created_at timestamptz not null default now()
);

-- Student identity is separate from yearly enrolment.
create table students (
  id uuid primary key default gen_random_uuid(),
  student_code text not null unique check (student_code ~ '^MHS[0-9]{3}$'),
  full_name text not null,
  full_name_bn text,
  gender text check (gender in ('Male','Female','Other')),
  date_of_birth date,
  guardian_name text, guardian_phone text,
  address text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create trigger students_updated_at before update on students for each row execute function set_updated_at();
create index idx_students_code on students(student_code);

create table enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  academic_year_id uuid not null references academic_years(id) on delete cascade,
  class_id uuid not null references classes(id),
  section_id uuid not null references sections(id),
  group_id uuid not null references groups(id),
  roll_number int not null check (roll_number > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (student_id, academic_year_id, class_id, section_id),
  unique (academic_year_id, class_id, section_id, roll_number)
);
create trigger enrollments_updated_at before update on enrollments for each row execute function set_updated_at();
create index idx_enrollments_year_class on enrollments(academic_year_id, class_id, section_id);

create table subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  full_marks int not null default 100 check (full_marks > 0),
  is_optional boolean not null default false,
  class_level int check (class_level between 6 and 10), -- null = all levels
  group_id uuid references groups(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create trigger subjects_updated_at before update on subjects for each row execute function set_updated_at();

create table subject_assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  academic_year_id uuid not null references academic_years(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (class_id, group_id, subject_id, academic_year_id)
);
create table student_subjects (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  is_optional boolean not null default false,
  created_at timestamptz not null default now(),
  unique (enrollment_id, subject_id)
);
create table teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null, -- references profiles.id (auth user)
  class_id uuid not null references classes(id) on delete cascade,
  section_id uuid references sections(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  academic_year_id uuid not null references academic_years(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (teacher_id, class_id, section_id, subject_id, academic_year_id)
);
create index idx_teacher_assignments_teacher on teacher_assignments(teacher_id);

create table exams (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references academic_years(id) on delete cascade,
  name text not null check (name in ('First Term','Midterm','Annual Examination')),
  start_date date, end_date date,
  status text not null default 'draft' check (status in ('draft','active','completed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (academic_year_id, name)
);
create trigger exams_updated_at before update on exams for each row execute function set_updated_at();

-- components JSONB: {"cq":30,"mcq":20,"practical":25,"written":25} (sums to full marks)
create table exam_subjects (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  components jsonb not null default '{"cq":0,"mcq":0,"practical":0,"written":0}'::jsonb,
  pass_mark int not null default 33,
  created_at timestamptz not null default now(),
  unique (exam_id, subject_id)
);

create table marks (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  exam_subject_id uuid not null references exam_subjects(id) on delete cascade,
  cq numeric, mcq numeric, practical numeric, written numeric,
  total numeric generated always as (coalesce(cq,0)+coalesce(mcq,0)+coalesce(practical,0)+coalesce(written,0)) stored,
  is_absent boolean not null default false,
  status text not null default 'draft' check (status in ('draft','submitted','approved')),
  entered_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (enrollment_id, exam_subject_id),
  check (cq is null or (cq >= 0)),
  check (mcq is null or (mcq >= 0)),
  check (practical is null or (practical >= 0)),
  check (written is null or (written >= 0))
);
create trigger marks_updated_at before update on marks for each row execute function set_updated_at();
create index idx_marks_exam_subject on marks(exam_subject_id);

-- Component maxima enforced by trigger (component maxima live in exam_subjects.components).
create or replace function enforce_mark_maxima() returns trigger language plpgsql as $$
declare comp jsonb;
begin
  select components into comp from exam_subjects where id = new.exam_subject_id;
  if comp is null then raise exception 'exam_subject not found'; end if;
  if new.cq is not null and new.cq > coalesce((comp ->> 'cq')::numeric, 0) then raise exception 'CQ % exceeds maximum %', new.cq, (comp ->> 'cq'); end if;
  if new.mcq is not null and new.mcq > coalesce((comp ->> 'mcq')::numeric, 0) then raise exception 'MCQ % exceeds maximum %', new.mcq, (comp ->> 'mcq'); end if;
  if new.practical is not null and new.practical > coalesce((comp ->> 'practical')::numeric, 0) then raise exception 'Practical % exceeds maximum %', new.practical, (comp ->> 'practical'); end if;
  if new.written is not null and new.written > coalesce((comp ->> 'written')::numeric, 0) then raise exception 'Written % exceeds maximum %', new.written, (comp ->> 'written'); end if;
  return new;
end $$;
create trigger marks_maxima before insert or update on marks for each row execute function enforce_mark_maxima();

create table grading_scales (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid references academic_years(id) on delete cascade,
  min_percent numeric not null, max_percent numeric not null,
  grade text not null, point numeric not null,
  created_at timestamptz not null default now(),
  unique (academic_year_id, min_percent)
);

create table results (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  exam_id uuid not null references exams(id) on delete cascade,
  total_marks numeric not null default 0,
  gpa numeric not null default 0 check (gpa >= 0 and gpa <= 5),
  grade text not null default 'F',
  status text not null default 'draft' check (status in ('draft','submitted','approved','published','locked')),
  passed boolean not null default false,
  merit_position int,
  published_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (enrollment_id, exam_id)
);
create trigger results_updated_at before update on results for each row execute function set_updated_at();
create index idx_results_exam on results(exam_id);

create table result_subjects (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references results(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  obtained numeric, grade text, point numeric,
  created_at timestamptz not null default now(),
  unique (result_id, subject_id)
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  action text not null,
  table_name text,
  record_id uuid,
  details jsonb,
  created_at timestamptz not null default now()
);
create index idx_audit_created on audit_logs(created_at desc);

-- FK added after academic_years exists
alter table school_settings add constraint fk_current_year foreign key (current_academic_year_id) references academic_years(id);

-- ---------- RLS ----------
alter table profiles enable row level security;
alter table user_roles enable row level security;
alter table school_settings enable row level security;
alter table academic_years enable row level security;
alter table classes enable row level security;
alter table sections enable row level security;
alter table groups enable row level security;
alter table students enable row level security;
alter table enrollments enable row level security;
alter table subjects enable row level security;
alter table subject_assignments enable row level security;
alter table student_subjects enable row level security;
alter table teacher_assignments enable row level security;
alter table exams enable row level security;
alter table exam_subjects enable row level security;
alter table marks enable row level security;
alter table grading_scales enable row level security;
alter table results enable row level security;
alter table result_subjects enable row level security;
alter table audit_logs enable row level security;

create or replace function app_user_role() returns text language sql stable as $$
  select role from user_roles where user_id = auth.uid() limit 1 $$;
create or replace function is_admin() returns boolean language sql stable as $$ select app_user_role() = 'admin' $$;
create or replace function is_head_teacher() returns boolean language sql stable as $$ select app_user_role() = 'head_teacher' $$;

-- Admin: full access everywhere. Head teacher: read all + approve. Teacher: own assignments only.
-- (Policies below are the baseline; tighten per table in Supabase dashboard as needed.)
do $$
declare t text;
begin
  for t in select unnest(array['profiles','user_roles','school_settings','academic_years','classes','sections','groups','students','enrollments','subjects','subject_assignments','student_subjects','teacher_assignments','exams','exam_subjects','marks','grading_scales','results','result_subjects','audit_logs']) loop
    execute format('create policy "admin full %s" on %I for all using (is_admin()) with check (is_admin())', t, t);
    execute format('create policy "head teacher read %s" on %I for select using (is_head_teacher())', t, t);
    execute format('create policy "teacher read %s" on %I for select using (app_user_role() = ''teacher'')', t, t);
  end loop;
end $$;

-- Teachers may write marks only for their assigned class/subject.
create policy "teacher write own marks" on marks for insert with check (
  app_user_role() = 'teacher' and exists (
    select 1 from teacher_assignments ta
    join exam_subjects es on es.id = marks.exam_subject_id
    join enrollments e on e.id = marks.enrollment_id
    where ta.teacher_id = auth.uid() and ta.subject_id = es.subject_id
      and ta.class_id = e.class_id and (ta.section_id is null or ta.section_id = e.section_id)
  ));
create policy "teacher update own marks" on marks for update using (
  app_user_role() = 'teacher' and exists (
    select 1 from teacher_assignments ta
    join exam_subjects es on es.id = marks.exam_subject_id
    join enrollments e on e.id = marks.enrollment_id
    where ta.teacher_id = auth.uid() and ta.subject_id = es.subject_id
      and ta.class_id = e.class_id and (ta.section_id is null or ta.section_id = e.section_id)
  ));

-- ---------- published-result lock ----------
create or replace function block_published_result_edit() returns trigger language plpgsql as $$
begin
  if old.status in ('published','locked') and new.status = old.status then
    raise exception 'Published/locked results cannot be edited. Unlock first (admin/head teacher).';
  end if;
  return new;
end $$;
create trigger results_lock before update on results for each row execute function block_published_result_edit();

-- ---------- server-side result calculation ----------
-- SECURITY DEFINER: validates completeness, computes GPA server-side, ranks,
-- sets status published, and writes audit_logs. Only admin/head_teacher may call it (RLS + role check).
create or replace function calculate_and_publish_results(p_exam_id uuid)
returns jsonb language plpgsql security definer as $$
declare
  r record; subj record; total numeric; full_total numeric; pct numeric; gp numeric;
  req_points numeric; bonus numeric; req_count int; failed boolean; gpa numeric;
  merit_rank int; prev_total numeric; published_count int := 0;
begin
  if app_user_role() not in ('admin','head_teacher') then
    raise exception 'Only admin or head teacher may publish results';
  end if;

  for r in select e.* from enrollments e
           join exams ex on ex.id = p_exam_id
           where e.academic_year_id = ex.academic_year_id loop
    total := 0; full_total := 0; req_points := 0; bonus := 0; req_count := 0; failed := false;
    -- completeness: every required subject must have a submitted mark
    for subj in select s.*, es.id as es_id, es.components, m.total as mtotal, m.is_absent
                from exam_subjects es
                join subjects s on s.id = es.subject_id
                left join marks m on m.exam_subject_id = es.id and m.enrollment_id = r.id
                where es.exam_id = p_exam_id loop
      full_total := full_total + s.full_marks;
      if m.total is null and not m.is_absent then
        raise exception 'Incomplete marks: enrollment % missing subject %', r.id, s.name;
      end if;
      if m.is_absent then failed := failed or not s.is_optional; end if;
      pct := case when s.full_marks > 0 then coalesce(m.total,0) * 100.0 / s.full_marks else 0 end;
      gp := case when pct >= 80 then 5 when pct >= 70 then 4 when pct >= 60 then 3.5
                 when pct >= 50 then 3 when pct >= 40 then 2 when pct >= 33 then 1 else 0 end;
      if gp = 0 and not s.is_optional then failed := true; end if;
      total := total + coalesce(m.total, 0);
      if s.is_optional then bonus := bonus + greatest(gp - 2, 0);
      else req_points := req_points + gp; req_count := req_count + 1; end if;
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
          status = 'published', passed = excluded.passed, published_at = now(), updated_at = now();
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
end $$;

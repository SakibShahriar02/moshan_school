-- 0004: per-mark approval (admin / head teacher).
-- Teachers submit marks on the Marks Entry page; an admin or head teacher
-- approves them there with the Approve button on each submitted row.
-- Approving is a status change only — the marks themselves are locked.
-- * Admins already have full access (policy "admin full marks").
-- * Head teachers get a narrow update policy below; the trigger restricts
--   them to flipping status between submitted and approved, and forbids
--   editing mark values.
-- * Teachers keep their own-marks update policy, but the trigger stops them
--   approving marks or touching a mark once it is approved.
-- Approved marks still count for publishing: calculate_and_publish_results
-- only requires a mark total to exist, it does not check marks.status.

create policy "head teacher approve marks" on marks for update
  using (is_head_teacher()) with check (is_head_teacher());

create or replace function restrict_mark_status_change() returns trigger language plpgsql as $$
begin
  if app_user_role() = 'head_teacher' then
    -- Head teachers may only flip approval; never edit the marks themselves.
    if old.cq is distinct from new.cq or old.mcq is distinct from new.mcq
       or old.practical is distinct from new.practical or old.written is distinct from new.written
       or old.is_absent is distinct from new.is_absent
       or old.enrollment_id is distinct from new.enrollment_id
       or old.exam_subject_id is distinct from new.exam_subject_id then
      raise exception 'Head teachers may only approve marks, not edit them.';
    end if;
    if not ((old.status = 'submitted' and new.status = 'approved')
         or (old.status = 'approved' and new.status = 'submitted')) then
      raise exception 'Head teachers may only move marks between submitted and approved.';
    end if;
  elsif app_user_role() = 'teacher' then
    -- Teachers may not approve marks, and may not touch a mark once approved.
    if old.status = 'approved' then
      raise exception 'An approved mark cannot be changed. Ask an admin or head teacher to send it back first.';
    end if;
    if new.status = 'approved' then
      raise exception 'Only an admin or head teacher can approve marks.';
    end if;
  end if;
  return new;
end;
$$;

create trigger marks_status_guard before update on marks
  for each row execute function restrict_mark_status_change();

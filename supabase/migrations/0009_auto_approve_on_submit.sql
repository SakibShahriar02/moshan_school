-- 0009: submitting a mark approves it automatically.
-- There is no separate approval step on Marks Entry any more: when a
-- teacher (or admin) clicks Submit, the save writes status 'approved'
-- directly. The old trigger blocked teachers from ever setting a mark to
-- approved ("Only an admin or head teacher can approve marks"), which
-- would make every teacher submit fail on the update path, so the teacher
-- branch below is relaxed to allow draft -> approved in the same save
-- that enters the marks.
-- What stays locked:
-- * Once a mark is approved, a teacher cannot change it (values or
--   status) — they must ask an admin or head teacher to send it back
--   (approved -> submitted) first.
-- * Head teachers may still only flip marks between submitted and
--   approved, and never edit mark values.
-- * Admins are unrestricted, as before.
-- Publishing is unchanged: calculate_and_publish_results only requires a
-- mark total to exist, it does not check marks.status. Marks that were
-- 'submitted' before this change keep that status and publish fine; the
-- next Submit re-saves them as approved.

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
    -- Submitting is approving: a teacher may move their own draft to
    -- approved in the same save that enters the marks. Once approved,
    -- the mark is locked for the teacher.
    if old.status = 'approved' then
      raise exception 'An approved mark cannot be changed. Ask an admin or head teacher to send it back first.';
    end if;
  end if;
  return new;
end;
$$;

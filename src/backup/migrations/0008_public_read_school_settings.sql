-- 0008: let anyone read school_settings (public school info).
-- The login page shows the school name from Settings, but it renders
-- before sign-in, when only the anon key is available. Without a public
-- read policy the query returns nothing and the page falls back to the
-- hardcoded name. School name / address / phone / EIIN are public
-- information (they are printed on every report card), so a SELECT-only
-- policy is safe; writes stay admin-only.

create policy "public read school_settings" on school_settings for select using (true);

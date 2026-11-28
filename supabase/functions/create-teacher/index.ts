// Edge Function: create-teacher
// Creates a teacher login (Supabase Auth) + profiles row + user_roles row (teacher).
// Called from the Mosan app (Teachers page) by an admin. The caller must be
// signed in as an admin; the function verifies that before doing anything.
// Uses the auto-injected SUPABASE_SERVICE_ROLE_KEY — never put that key in
// frontend code. Deploy: Supabase Dashboard → Edge Functions → New function
// named "create-teacher", paste this file, Deploy. No extra secrets needed.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!

    // 1. Who is calling? Must be a signed-in admin.
    const authHeader = req.headers.get('Authorization') ?? ''
    const token = authHeader.replace('Bearer ', '')
    if (!token) throw new Error('Not signed in.')
    const anon = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user }, error: userErr } = await anon.auth.getUser(token)
    if (userErr || !user) throw new Error('Not signed in.')

    const admin = createClient(supabaseUrl, serviceKey)
    const { data: roleRow, error: roleErr } = await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .single()
    if (roleErr || roleRow?.role !== 'admin') {
      throw new Error('Only an admin can add teachers.')
    }

    // 2. Validate input.
    const { full_name, email, password, phone } = await req.json()
    if (!full_name || !email || !password) {
      throw new Error('Full name, email and a temporary password are required.')
    }
    if (password.length < 8) {
      throw new Error('Temporary password must be at least 8 characters.')
    }

    // 3. Create the Auth user (email confirmed so they can sign in at once).
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name },
    })
    if (createErr) throw createErr
    const newUser = created.user

    // 4. Profile + teacher role rows.
    const { error: profErr } = await admin.from('profiles').insert({
      id: newUser.id,
      full_name,
      email,
      phone: phone || null,
    })
    if (profErr) throw profErr
    const { error: roleInsertErr } = await admin.from('user_roles').insert({
      user_id: newUser.id,
      role: 'teacher',
    })
    if (roleInsertErr) throw roleInsertErr

    return new Response(
      JSON.stringify({ ok: true, user_id: newUser.id, email, full_name }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to add teacher.'
    return new Response(
      JSON.stringify({ ok: false, error: message }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  }
})

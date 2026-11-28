// Edge Function: manage-teacher
// Lets an admin edit (name, phone) or delete a teacher.
// Delete removes the teacher's sign-in account (Supabase Auth) plus their
// profile row, teacher role and class assignments. Creating a teacher is the
// separate "create-teacher" function.
// The caller must be signed in as an admin; the function verifies that
// before doing anything. Only users with the teacher role can be edited or
// deleted through this function — admins and head teachers are refused.
// Uses the auto-injected SUPABASE_SERVICE_ROLE_KEY — never put that key in
// frontend code. Deploy: Supabase Dashboard → Edge Functions → New function
// named "manage-teacher", paste this file, Deploy. No extra secrets needed.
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
      return new Response(JSON.stringify({ ok: false, error: 'Only an admin can manage teachers.' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const body = await req.json()
    const action = body.action as string
    const userId = body.user_id as string
    if (!userId) throw new Error('user_id is required.')
    if (userId === user.id) throw new Error('You cannot manage your own account here.')

    // 2. The target must be a teacher — never an admin or head teacher.
    const { data: targetRole, error: targetErr } = await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .single()
    if (targetErr || !targetRole) throw new Error('Teacher not found.')
    if (targetRole.role !== 'teacher') throw new Error('Only teachers can be managed here.')

    if (action === 'update') {
      const fullName = String(body.full_name ?? '').trim()
      if (!fullName) throw new Error('Full name is required.')
      const phone = body.phone ? String(body.phone).trim() : null
      const { error: updErr } = await admin.from('profiles').update({ full_name: fullName, phone }).eq('id', userId)
      if (updErr) throw new Error(updErr.message)
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    if (action === 'delete') {
      // Remove class assignments first (teacher_id has no FK cascade).
      const { error: asgErr } = await admin.from('teacher_assignments').delete().eq('teacher_id', userId)
      if (asgErr) throw new Error(asgErr.message)
      const { error: roleDelErr } = await admin.from('user_roles').delete().eq('user_id', userId)
      if (roleDelErr) throw new Error(roleDelErr.message)
      const { error: profErr } = await admin.from('profiles').delete().eq('id', userId)
      if (profErr) throw new Error(profErr.message)
      const { error: authErr } = await admin.auth.admin.deleteUser(userId)
      if (authErr) throw new Error(authErr.message)
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    throw new Error('Unknown action. Use "update" or "delete".')
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Failed.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})

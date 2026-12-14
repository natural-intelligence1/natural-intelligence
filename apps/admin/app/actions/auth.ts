'use server'

import { createServerSupabaseClient } from '@natural-intelligence/db'
import { redirect } from 'next/navigation'

// Signing in here used to mean: prove you hold ANY account on the NI Supabase
// project. The admin app shares that project with the client and practitioner
// apps, so every NI client could obtain a session cookie scoped to the admin
// domain with their ordinary credentials. The protected LAYOUT then kept them
// off the pages — but a server action is a POST to the route, and the layout's
// redirect runs when the route re-renders, which is after the mutation.
//
// So the session itself is the thing that must not be issued. This is defence
// in depth, not the primary fix: every action proves its own authority through
// requireAdminContext. Both are needed. One guard that has to hold everywhere
// is one guard too few.
export async function adminLogin(formData: FormData) {
  const supabase = createServerSupabaseClient()

  const { data, error } = await supabase.auth.signInWithPassword({
    email: formData.get('email') as string,
    password: formData.get('password') as string,
  })

  if (error || !data.user) {
    redirect(`/login?error=${encodeURIComponent(error?.message ?? 'Sign-in failed')}`)
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .single()

  // An unreadable profile is not an admin. Failing open here would hand back
  // exactly the session this function exists to withhold.
  if (profileError || profile?.role !== 'admin') {
    await supabase.auth.signOut()
    // Deliberately the same wording a wrong password gets: whether an address
    // holds an NI account, and whether that account is an administrator, are
    // both things an anonymous caller should not be able to probe for.
    redirect(`/login?error=${encodeURIComponent('Invalid login credentials')}`)
  }

  redirect('/dashboard')
}

export async function adminLogout() {
  const supabase = createServerSupabaseClient()
  await supabase.auth.signOut()
  redirect('/login')
}

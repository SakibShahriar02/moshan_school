import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/**
 * The school name as set by the admin in Settings (school_settings).
 * Used everywhere the name is shown — navbar, login page, report cards,
 * tabulation and every Excel export — so renaming the school in Settings
 * renames it everywhere instead of leaving hardcoded copies behind.
 * Falls back to 'Mosan High School' until the row loads (or if the
 * public read policy from migration 0008 has not been applied yet, which
 * matters on the login page: it renders before sign-in).
 */
export function useSchoolName() {
  const [schoolName, setSchoolName] = useState('Mosan High School')
  useEffect(() => {
    supabase.from('school_settings').select('school_name').limit(1).single().then(({ data }) => {
      if (data?.school_name) setSchoolName(data.school_name)
    })
  }, [])
  return schoolName
}

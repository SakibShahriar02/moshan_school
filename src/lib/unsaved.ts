import { useEffect } from 'react'

/**
 * Tracks pages with unsaved changes so navigation can warn before the
 * work is lost. Pages call useUnsavedGuard(key, dirty); the Layout's
 * sidebar links and Sign out check hasUnsaved() before navigating, and
 * the hook also arms the browser's own leave warning (tab close /
 * refresh) while dirty.
 */
const dirtyKeys = new Set<string>()

export function setUnsaved(key: string, dirty: boolean) {
  if (dirty) dirtyKeys.add(key)
  else dirtyKeys.delete(key)
}

export function hasUnsaved(): boolean {
  return dirtyKeys.size > 0
}

export function useUnsavedGuard(key: string, dirty: boolean) {
  useEffect(() => {
    setUnsaved(key, dirty)
    return () => setUnsaved(key, false)
  }, [key, dirty])

  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
}

/** True when it is safe to leave: nothing unsaved, or the user confirmed. */
export function confirmLeaveIfUnsaved(): boolean {
  return !hasUnsaved() || window.confirm('You have unsaved changes. Leave without saving?')
}

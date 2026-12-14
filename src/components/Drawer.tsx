import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * Slide-over drawer (right side panel) for Add / Edit forms.
 * Usage: render it always and control with `open`; it animates in and out,
 * closes on backdrop click, the × button or Escape, and locks page scroll
 * while open. `onClose` is called when the user closes it.
 */
export default function Drawer({ title, sub, open, onClose, dirty, children }: {
  title: string
  sub?: string
  open: boolean
  onClose: () => void
  /** When true, closing first asks whether to discard the unsaved changes. */
  dirty?: boolean
  children: React.ReactNode
}) {
  const [visible, setVisible] = useState(open)
  const [slidIn, setSlidIn] = useState(false)
  const [confirming, setConfirming] = useState(false)

  // Closing with unsaved changes asks first instead of silently discarding.
  function requestClose() {
    if (dirty) setConfirming(true)
    else onClose()
  }

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    setConfirming(false)
    if (open) {
      setVisible(true)
      t = setTimeout(() => setSlidIn(true), 20)
    } else {
      setSlidIn(false)
      t = setTimeout(() => setVisible(false), 300)
    }
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirming) setConfirming(false)
      else requestClose()
    }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose, dirty, confirming])

  if (!visible) return null
  // Rendered through a portal at the end of <body>: pages wrap content in
  // space-y-6, whose margin-top would otherwise push this fixed overlay
  // 24px down and leave an uncovered strip at the top of the screen.
  return createPortal(
    <div className="no-print fixed inset-0 z-50" role="dialog" aria-modal="true">
      <div className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${slidIn ? 'opacity-100' : 'opacity-0'}`} onClick={requestClose} />
      <div className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-xl transition-transform duration-300 ${slidIn ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex items-start justify-between border-b border-gray-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-navy-700">{title}</h2>
            {sub && <p className="text-sm text-gray-500">{sub}</p>}
          </div>
          <button type="button" onClick={requestClose} aria-label="Close" className="rounded-lg px-2 py-1 text-xl leading-none text-gray-400 hover:bg-gray-100 hover:text-gray-700">×</button>
        </div>
        {/* The form fills the drawer height and its last row (the action
            buttons) is pinned to the bottom as a footer, so short forms
            don't leave a large empty gap below the buttons. Long forms
            scroll as before, with the buttons after the last field. */}
        <div className="flex flex-1 flex-col overflow-y-auto px-5 py-4 [&>form]:flex [&>form]:flex-1 [&>form]:flex-col [&>form>*:last-child]:!mt-auto [&>form>*:last-child]:-mx-5 [&>form>*:last-child]:border-t [&>form>*:last-child]:border-gray-100 [&>form>*:last-child]:px-5 [&>form>*:last-child]:pt-4">{children}</div>
        {confirming && (
          <div className="absolute inset-x-0 bottom-0 z-10 border-t border-amber-200 bg-amber-50 px-5 py-3">
            <p className="text-sm font-medium text-amber-900">Discard unsaved changes?</p>
            <p className="mt-0.5 text-xs text-amber-700">What you typed in this form has not been saved yet.</p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => setConfirming(false)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">Keep editing</button>
              <button type="button" onClick={() => { setConfirming(false); onClose() }} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50">Discard changes</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

import { useEffect, useState } from 'react'

/**
 * Slide-over drawer (right side panel) for Add / Edit forms.
 * Usage: render it always and control with `open`; it animates in and out,
 * closes on backdrop click, the × button or Escape, and locks page scroll
 * while open. `onClose` is called when the user closes it.
 */
export default function Drawer({ title, sub, open, onClose, children }: {
  title: string
  sub?: string
  open: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  const [visible, setVisible] = useState(open)
  const [slidIn, setSlidIn] = useState(false)

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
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
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey) }
  }, [open, onClose])

  if (!visible) return null
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      <div className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${slidIn ? 'opacity-100' : 'opacity-0'}`} onClick={onClose} />
      <div className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-xl transition-transform duration-300 ${slidIn ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex items-start justify-between border-b border-gray-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-navy-700">{title}</h2>
            {sub && <p className="text-sm text-gray-500">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg px-2 py-1 text-xl leading-none text-gray-400 hover:bg-gray-100 hover:text-gray-700">×</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

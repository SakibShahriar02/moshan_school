import { useEffect, useMemo, useRef, useState } from 'react'
import { matchesQuery } from '../lib/reportCardFilters'

export interface SearchableOption {
  value: string
  label: string
  sublabel?: string
  group?: string
  searchText: string
}

interface Props {
  value: string | null
  onChange: (value: string | null) => void
  options: SearchableOption[]
  placeholder?: string
  disabled?: boolean
  className?: string
}

/** Select2-style dropdown: a button that opens a panel with a search
 *  box on top and a scrollable, grouped option list. Type to filter
 *  (name, ID, roll — every word must match), arrow keys move, Enter
 *  picks, Esc closes, and the × clears the selection. */
export default function SearchableSelect({ value, onChange, options, placeholder = 'Select…', disabled, className }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const selected = options.find((o) => o.value === value) ?? null
  const filtered = useMemo(() => options.filter((o) => matchesQuery(o.searchText, query)), [options, query])

  // Group headers in first-seen order; options arrive pre-sorted.
  const groups = useMemo(() => {
    const out: { group: string; items: { opt: SearchableOption; index: number }[] }[] = []
    filtered.forEach((opt, index) => {
      const g = opt.group ?? ''
      const last = out[out.length - 1]
      if (last && last.group === g) last.items.push({ opt, index })
      else out.push({ group: g, items: [{ opt, index }] })
    })
    return out
  }, [filtered])

  useEffect(() => {
    if (!open) return
    setQuery('')
    const selIdx = filtered.findIndex((o) => o.value === value)
    setActive(selIdx >= 0 ? selIdx : 0)
    inputRef.current?.focus()
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => { setActive(0) }, [query])

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const pick = (opt: SearchableOption) => {
    onChange(opt.value)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, filtered.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (filtered[active]) pick(filtered[active]) }
    else if (e.key === 'Escape') { setOpen(false) }
  }

  return (
    <div ref={rootRef} className={`relative ${className ?? ''}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm focus:border-emerald-500 focus:outline-none disabled:opacity-50"
      >
        <span className={`truncate ${selected ? 'text-gray-800' : 'text-gray-400'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {selected && (
            <span
              role="button"
              aria-label="Clear selection"
              onClick={(e) => { e.stopPropagation(); onChange(null) }}
              className="rounded px-1 text-gray-400 hover:text-gray-700"
            >
              ×
            </span>
          )}
          <span className="text-gray-400">▾</span>
        </span>
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-72 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
          <div className="border-b border-gray-100 p-2">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Search name, ID or roll…"
              className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
          <div ref={listRef} className="max-h-72 overflow-y-auto py-1">
            {filtered.length === 0 && <p className="px-3 py-3 text-sm text-gray-400">No students found</p>}
            {groups.map(({ group, items }) => (
              <div key={group || 'all'}>
                {group && groups.length > 1 && (
                  <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{group}</p>
                )}
                {items.map(({ opt, index }) => (
                  <button
                    key={opt.value}
                    type="button"
                    data-idx={index}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => pick(opt)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm ${index === active ? 'bg-emerald-50' : ''} ${opt.value === value ? 'font-medium text-emerald-700' : 'text-gray-800'}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{opt.label}</span>
                      {opt.sublabel && <span className="block truncate text-xs text-gray-400">{opt.sublabel}</span>}
                    </span>
                    {opt.value === value && <span className="shrink-0 text-emerald-600">✓</span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

import type { ReactNode, InputHTMLAttributes, ButtonHTMLAttributes } from 'react'
import { cn } from '../lib/utils'

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-xl bg-white shadow-sm border border-gray-200', className)}>{children}</div>
}
export function CardHeader({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  // On phones the header stacks: title on top, action (e.g. the Add button)
  // full-width below it, instead of squeezing title, subtitle and button
  // into one row. From sm up it is the usual side-by-side layout.
  return (
    <div className="flex flex-col gap-3 px-5 py-4 border-b border-gray-100 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0"><h2 className="text-lg font-semibold text-navy-700">{title}</h2>{sub && <p className="text-sm text-gray-500">{sub}</p>}</div>
      {action}
    </div>
  )
}
export function Btn({ className, ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  // Taller on phones (40px touch target), standard height from sm up.
  return <button {...p} className={cn('inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50 sm:py-2', className)} />
}
export function BtnGhost({ className, ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className={cn('inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50', className)} />
}
export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn('w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500', className)} />
}
export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cn('rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white focus:border-emerald-500 focus:outline-none', className)}>{children}</select>
}
export function Empty({ text }: { text: string }) {
  return <div className="px-5 py-10 text-center text-sm text-gray-500">{text}</div>
}
export function Loading() {
  return <div className="px-5 py-10 text-center text-sm text-gray-500">Loading…</div>
}
export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = { gray: 'bg-gray-100 text-gray-700', green: 'bg-emerald-100 text-emerald-800', amber: 'bg-amber-100 text-amber-800', red: 'bg-red-100 text-red-800', blue: 'bg-blue-100 text-blue-800' }
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
}
export function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-3xl font-bold text-navy-700">{value}</p>
      {sub && <p className="mt-1 text-xs text-gray-400">{sub}</p>}
    </Card>
  )
}

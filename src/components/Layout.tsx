import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Users, GraduationCap, CalendarDays, Layers, BookOpen, ClipboardList, ListChecks, PenLine, BarChart3, FileText, Printer, FileSpreadsheet, UserCog, ScrollText, Settings, LifeBuoy, ArrowUpCircle, LogOut, School, Menu, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { confirmLeaveIfUnsaved } from '../lib/unsaved'
import { supabase } from '../lib/supabase'
import { cn } from '../lib/utils'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'teacher', 'head_teacher'] },
  { to: '/students', label: 'Students', icon: Users, roles: ['admin', 'head_teacher'] },
  { to: '/teachers', label: 'Teachers', icon: GraduationCap, roles: ['admin', 'head_teacher'] },
  { to: '/academic-years', label: 'Academic Years', icon: CalendarDays, roles: ['admin'] },
  { to: '/classes', label: 'Classes & Sections', icon: Layers, roles: ['admin'] },
  { to: '/groups', label: 'Groups', icon: Users, roles: ['admin'] },
  { to: '/subjects', label: 'Subjects', icon: BookOpen, roles: ['admin', 'head_teacher'] },
  { to: '/exams', label: 'Examinations', icon: ClipboardList, roles: ['admin', 'head_teacher'] },
  { to: '/exam-subjects', label: 'Exam Subjects', icon: ListChecks, roles: ['admin', 'head_teacher'] },
  { to: '/marks', label: 'Marks Entry', icon: PenLine, roles: ['admin', 'teacher', 'head_teacher'] },
  { to: '/results', label: 'Result Processing', icon: BarChart3, roles: ['admin', 'head_teacher'] },
  { to: '/tabulation', label: 'Tabulation Sheets', icon: FileText, roles: ['admin', 'teacher', 'head_teacher'] },
  { to: '/report-cards', label: 'Report Cards', icon: Printer, roles: ['admin', 'teacher', 'head_teacher'] },
  { to: '/excel', label: 'Excel Import / Export', icon: FileSpreadsheet, roles: ['admin', 'head_teacher'] },
  { to: '/users', label: 'User Management', icon: UserCog, roles: ['admin'] },
  { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText, roles: ['admin', 'head_teacher'] },
  { to: '/settings', label: 'School Settings', icon: Settings, roles: ['admin'] },
  { to: '/promote', label: 'Promote to Next Year', icon: ArrowUpCircle, roles: ['admin'] },
  { to: '/help', label: 'Help & Guidance', icon: LifeBuoy, roles: ['admin', 'teacher', 'head_teacher'] },
]

export default function Layout() {
  const { user, role, signOut } = useAuth()
  const navigate = useNavigate()
  // The school name shown here comes from School Settings (school_settings),
  // so whatever name the admin saves there is what the navbar shows.
  const [schoolName, setSchoolName] = useState('Mosan High School')
  useEffect(() => {
    supabase.from('school_settings').select('school_name').limit(1).single().then(({ data }) => {
      if (data?.school_name) setSchoolName(data.school_name)
    })
  }, [])
  const items = NAV.filter((n) => !role || n.roles.includes(role))
  // Mobile navigation: below the lg breakpoint the sidebar is hidden, so the
  // menu opens as a slide-over drawer with the same links.
  const [navOpen, setNavOpen] = useState(false)
  useEffect(() => {
    if (!navOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setNavOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navOpen])
  const signOutAll = async () => { if (!confirmLeaveIfUnsaved()) return; await signOut(); navigate('/login') }
  // Sidebar navigation warns before leaving a page with unsaved changes
  // (pages register their dirty state via useUnsavedGuard).
  const guardNav = (e: React.MouseEvent) => { if (!confirmLeaveIfUnsaved()) { e.preventDefault(); return } setNavOpen(false) }
  // Shared sidebar content — desktop aside and the mobile drawer render it.
  const navContent = (
    <>
      <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
        <School className="h-8 w-8 shrink-0 text-emerald-400" />
        <div className="min-w-0 pr-8"><p className="font-bold leading-tight truncate">{schoolName}</p><p className="text-xs text-white/60">Result Management System</p></div>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} onClick={guardNav} className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm', isActive ? 'bg-emerald-600 text-white' : 'text-white/80 hover:bg-white/10')}>
            <Icon className="h-4 w-4 shrink-0" /> <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 px-5 py-4 text-xs text-white/70">
        <p className="truncate">{user?.email}</p>
        <p className="capitalize">{role?.replace('_', ' ') ?? 'No role assigned'}</p>
        <button onClick={signOutAll} className="mt-2 inline-flex items-center gap-1 text-white hover:text-emerald-300"><LogOut className="h-3.5 w-3.5" /> Sign out</button>
      </div>
    </>
  )
  return (
    <div className="flex min-h-screen">
      <aside className="no-print fixed inset-y-0 left-0 w-64 bg-navy-700 text-white flex flex-col max-lg:hidden">
        {navContent}
      </aside>
      {navOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="absolute inset-0 bg-black/40" onClick={() => setNavOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-navy-700 text-white flex flex-col shadow-xl">
            <button type="button" onClick={() => setNavOpen(false)} aria-label="Close menu" className="absolute right-3 top-4 rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
            {navContent}
          </aside>
        </div>
      )}
      <div className="flex-1 lg:ml-64 min-w-0">
        <header className="no-print sticky top-0 z-10 bg-white border-b border-gray-200 px-4 sm:px-5 py-3 flex items-center gap-3 lg:hidden">
          <button type="button" onClick={() => setNavOpen(true)} aria-label="Open menu" className="rounded-lg p-1.5 text-navy-700 hover:bg-gray-100"><Menu className="h-6 w-6" /></button>
          <span className="min-w-0 flex-1 truncate font-bold text-navy-700">{schoolName}</span>
          <button onClick={signOutAll} className="shrink-0 text-sm text-gray-600">Sign out</button>
        </header>
        <main className="p-6 max-w-[1600px] mx-auto"><Outlet /></main>
      </div>
    </div>
  )
}

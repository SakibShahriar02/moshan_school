import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './contexts/AuthContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Students from './pages/Students'
import Teachers from './pages/Teachers'
import AcademicYears from './pages/AcademicYears'
import ClassesSections from './pages/ClassesSections'
import Groups from './pages/Groups'
import Subjects from './pages/Subjects'
import Exams from './pages/Exams'
import ExamSubjects from './pages/ExamSubjects'
import MarksEntry from './pages/MarksEntry'
import Results from './pages/Results'
import Tabulation from './pages/Tabulation'
import ReportCard from './pages/ReportCard'
import ExcelPage from './pages/ExcelPage'
import Users from './pages/Users'
import AuditLogs from './pages/AuditLogs'
import Settings from './pages/Settings'
import Help from './pages/Help'
import Promote from './pages/Promote'
import type { Role } from './lib/supabase'
import { Loading } from './components/ui'

function RequireAuth({ children, roles }: { children: React.ReactNode; roles?: Role[] }) {
  const { user, role, loading } = useAuth()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace />
  if (roles && role && !roles.includes(role)) {
    return <div className="p-8 text-sm text-red-600">You do not have permission to view this page (requires: {roles.join(', ')}). Your role: {role}.</div>
  }
  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />
        <Route path="students" element={<RequireAuth roles={['admin', 'head_teacher']}><Students /></RequireAuth>} />
        <Route path="teachers" element={<RequireAuth roles={['admin', 'head_teacher']}><Teachers /></RequireAuth>} />
        <Route path="academic-years" element={<RequireAuth roles={['admin']}><AcademicYears /></RequireAuth>} />
        <Route path="classes" element={<RequireAuth roles={['admin']}><ClassesSections /></RequireAuth>} />
        <Route path="groups" element={<RequireAuth roles={['admin']}><Groups /></RequireAuth>} />
        <Route path="subjects" element={<RequireAuth roles={['admin', 'head_teacher']}><Subjects /></RequireAuth>} />
        <Route path="exams" element={<RequireAuth roles={['admin', 'head_teacher']}><Exams /></RequireAuth>} />
        <Route path="exam-subjects" element={<RequireAuth roles={['admin', 'head_teacher']}><ExamSubjects /></RequireAuth>} />
        <Route path="marks" element={<MarksEntry />} />
        <Route path="results" element={<RequireAuth roles={['admin', 'head_teacher']}><Results /></RequireAuth>} />
        <Route path="tabulation" element={<Tabulation />} />
        <Route path="report-cards" element={<ReportCard />} />
        <Route path="excel" element={<RequireAuth roles={['admin', 'head_teacher']}><ExcelPage /></RequireAuth>} />
        <Route path="users" element={<RequireAuth roles={['admin']}><Users /></RequireAuth>} />
        <Route path="audit-logs" element={<RequireAuth roles={['admin', 'head_teacher']}><AuditLogs /></RequireAuth>} />
        <Route path="settings" element={<RequireAuth roles={['admin']}><Settings /></RequireAuth>} />
        <Route path="help" element={<Help />} />
        <Route path="promote" element={<RequireAuth roles={['admin']}><Promote /></RequireAuth>} />
        <Route path="*" element={<div className="p-8 text-sm text-gray-500">Page not found.</div>} />
      </Route>
    </Routes>
  )
}

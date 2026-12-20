import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarDays,
  FileSpreadsheet,
  FileText,
  KanbanSquare,
  LayoutDashboard,
  Settings,
  Sparkles,
} from 'lucide-react'

export const CORE_NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/applications', label: 'Applications', icon: Briefcase },
  { to: '/kanban', label: 'Kanban Board', icon: KanbanSquare },
  { to: '/interviews', label: 'Interviews', icon: CalendarDays },
  { to: '/reminders', label: 'Reminders', icon: Bell },
  { to: '/resumes', label: 'Resumes', icon: FileText },
  { to: '/analyzer', label: 'Resume Analyzer', icon: Sparkles },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/reports', label: 'Reports', icon: FileSpreadsheet },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export const UPCOMING_NAV_ITEMS = []

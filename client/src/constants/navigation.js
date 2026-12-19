import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarDays,
  FileText,
  KanbanSquare,
  LayoutDashboard,
  Settings,
} from 'lucide-react'

export const CORE_NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/applications', label: 'Applications', icon: Briefcase },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export const UPCOMING_NAV_ITEMS = [
  { id: 'kanban', label: 'Kanban Board', icon: KanbanSquare },
  { id: 'interviews', label: 'Interviews', icon: CalendarDays },
  { id: 'resumes', label: 'Resumes', icon: FileText },
  { id: 'reminders', label: 'Reminders', icon: Bell },
]

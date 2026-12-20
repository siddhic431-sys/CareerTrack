import { Bell, Briefcase, Database, Palette, Shield, User } from 'lucide-react'
import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { AppearanceSection } from '../components/settings/AppearanceSection'
import { CareerPreferencesSection } from '../components/settings/CareerPreferencesSection'
import { DataPrivacySection } from '../components/settings/DataPrivacySection'
import { NotificationsSection } from '../components/settings/NotificationsSection'
import { ProfileSection } from '../components/settings/ProfileSection'
import { SecuritySection } from '../components/settings/SecuritySection'
import { useAuth } from '../hooks/useAuth'

const SECTIONS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'preferences', label: 'Career Preferences', icon: Briefcase },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'privacy', label: 'Data & Privacy', icon: Database },
]

export function SettingsPage() {
  const { user, updateProfile, updatePreferences, clearLocalAuth } = useAuth()
  const outlet = useOutletContext() || {}
  const [activeSection, setActiveSection] = useState('profile')

  const handleSavePreferences = async (payload) => {
    await updatePreferences(payload)
    outlet.triggerReminderRefresh?.()
    outlet.triggerRefresh?.()
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Account Settings</h2>
        <p className="text-xs text-slate-500">
          Manage your profile, career goals, regional timezone, notifications, security, and privacy.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Responsive section navigation */}
        <nav aria-label="Settings sections" className="lg:col-span-3">
          <ul className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {SECTIONS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id
              return (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setActiveSection(id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-sm ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200/70'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-600' : 'text-slate-400'}`}
                      aria-hidden="true"
                    />
                    {label}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* Active section content */}
        <div className="min-w-0 lg:col-span-9">
          {activeSection === 'profile' && (
            <ProfileSection user={user} onSave={updateProfile} />
          )}
          {activeSection === 'appearance' && <AppearanceSection />}
          {activeSection === 'preferences' && (
            <CareerPreferencesSection user={user} onSave={handleSavePreferences} />
          )}
          {activeSection === 'notifications' && (
            <NotificationsSection user={user} onSave={handleSavePreferences} />
          )}
          {activeSection === 'security' && (
            <SecuritySection user={user} onSignedOut={clearLocalAuth} />
          )}
          {activeSection === 'privacy' && (
            <DataPrivacySection user={user} onAccountDeleted={clearLocalAuth} />
          )}
        </div>
      </div>
    </div>
  )
}

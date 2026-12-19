import { SettingsView } from '../components/SettingsView'
import { useAuth } from '../hooks/useAuth'

export function SettingsPage() {
  const { user } = useAuth()
  return <SettingsView user={user} />
}

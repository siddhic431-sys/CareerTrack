import { getAvatarColorStyle, getUserInitials } from '../constants/settings'

export function UserAvatar({ user, name, color, size = 'sm', className = '' }) {
  const displayName = name ?? user?.name ?? ''
  const colorStyle = getAvatarColorStyle(color ?? user?.avatarColor)
  const initials = getUserInitials(displayName)

  const sizeClass =
    size === 'lg'
      ? 'h-14 w-14 text-lg'
      : size === 'md'
        ? 'h-9 w-9 text-xs'
        : 'h-7 w-7 text-[11px]'

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight select-none ${sizeClass} ${colorStyle.bg} ${colorStyle.text} ${className}`}
    >
      {initials}
    </span>
  )
}

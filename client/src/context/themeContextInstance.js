import { createContext } from 'react'

export const APPEARANCE_STORAGE_KEY = 'ct-appearance'
export const APPEARANCE_MODES = ['light', 'dark', 'system']

export const ThemeContext = createContext(null)

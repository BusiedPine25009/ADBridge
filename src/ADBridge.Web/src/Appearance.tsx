import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { Moon, Sun } from 'lucide-react'
import './appearance.css'

const themes = { system: 'Системная', light: 'Светлая', dark: 'Тёмная' } as const
const textSizes = { normal: 'Обычный', large: 'Крупный', 'very-large': 'Очень крупный' } as const
type Theme = keyof typeof themes
type TextSize = keyof typeof textSizes

type Appearance = {
  theme: Theme
  mode: 'light' | 'dark'
  textSize: TextSize
  setTheme: (choice: Theme) => void
  setTextSize: (choice: TextSize) => void
}

const AppearanceContext = createContext<Appearance | null>(null)
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')

function subscribeToSystemTheme(listener: () => void) {
  systemTheme.addEventListener('change', listener)
  return () => systemTheme.removeEventListener('change', listener)
}

function prefersDark() {
  return systemTheme.matches
}

function storePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // The current session can still use the settings when storage is unavailable.
  }
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const root = document.documentElement
  const [theme, setTheme] = useState<Theme>(() => {
    const choice = root.dataset.themeChoice
    return choice === 'dark' || choice === 'light' ? choice : 'system'
  })
  const [textSize, setTextSize] = useState<TextSize>(() => {
    const size = root.dataset.textSize
    return size === 'large' || size === 'very-large' ? size : 'normal'
  })
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, prefersDark)
  const mode = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme

  useLayoutEffect(() => {
    root.dataset.themeChoice = theme
    root.dataset.theme = mode
    root.dataset.textSize = textSize
    root.style.removeProperty('background-color')
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (themeColor) themeColor.content = getComputedStyle(root).getPropertyValue('--paper').trim()
  }, [root, theme, mode, textSize])

  return <AppearanceContext.Provider value={{
    theme,
    mode,
    textSize,
    setTheme(choice) {
      setTheme(choice)
      storePreference('adbridge.theme', choice)
    },
    setTextSize(choice) {
      setTextSize(choice)
      storePreference('adbridge.text-size', choice)
    },
  }}>{children}</AppearanceContext.Provider>
}

function useAppearance() {
  const appearance = useContext(AppearanceContext)
  if (!appearance) throw new Error('AppearanceProvider is missing')
  return appearance
}

export function ThemeToggle() {
  const { mode, setTheme } = useAppearance()
  const next = mode === 'dark' ? 'light' : 'dark'
  const Icon = next === 'dark' ? Moon : Sun
  const label = next === 'dark' ? 'Включить тёмную тему' : 'Включить светлую тему'

  return <button type="button" className="theme-toggle" aria-label={label} title={label}
    onClick={() => setTheme(next)}><Icon size={20} aria-hidden="true" /></button>
}

function AppearanceOptions<T extends string>({ label, name, options, value, onChange }: {
  label: string
  name: string
  options: Record<T, string>
  value: T
  onChange: (choice: T) => void
}) {
  return <fieldset className="appearance-options">
    <legend>{label}</legend>
    <div>{(Object.keys(options) as T[]).map(choice => <label key={choice}>
      <input type="radio" name={name} value={choice} checked={value === choice}
        onChange={() => onChange(choice)} />
      <span>{options[choice]}</span>
    </label>)}</div>
  </fieldset>
}

export function AppearancePage() {
  const { theme, textSize, setTheme, setTextSize } = useAppearance()

  return <main className="work-page">
    <div className="work-page-heading"><div>
      <h1>Внешний вид</h1>
      <p>Настройки сохраняются в этом браузере.</p>
    </div></div>
    <section className="work-panel appearance-panel" aria-label="Настройки внешнего вида">
      <AppearanceOptions label="Тема" name="theme" options={themes} value={theme} onChange={setTheme} />
      <AppearanceOptions label="Размер текста" name="text-size" options={textSizes} value={textSize} onChange={setTextSize} />
    </section>
  </main>
}

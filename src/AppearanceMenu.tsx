import { useSyncExternalStore } from 'react'
import { Monitor, Sun, Moon, Check, SunMoon } from 'lucide-react'
import { preference, choices, setAppearance, subscribe } from './appearance'

const modes = { auto: [Monitor, '跟随系统'], light: [Sun, '浅色'], dark: [Moon, '深色'] } as const
export function AppearanceMenu() {
  const current = useSyncExternalStore(subscribe, preference)
  const Icon = current === 'auto' ? SunMoon : modes[current][0]
  return (
    <>
      <button type="button" className="appearance" title="外观" aria-label="外观" popoverTarget="themePicker">
        <Icon size={18} />
      </button>
      <div id="themePicker" popover="auto" role="group" aria-label="外观模式">
        {choices.map((key) => {
          const [Symbol, label] = modes[key]
          return (
            <button
              type="button"
              key={key}
              aria-pressed={current === key}
              onClick={(e) => {
                setAppearance(key)
                e.currentTarget.parentElement?.hidePopover()
              }}
            >
              <Symbol size={16} />
              {label}
              {key === current && <Check size={15} />}
            </button>
          )
        })}
      </div>
    </>
  )
}

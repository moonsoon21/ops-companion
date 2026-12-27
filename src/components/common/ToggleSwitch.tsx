interface ToggleSwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
}

/** Compact 44px-tall switch (`role="switch"`) used for inactive/dismantled toggles. */
export function ToggleSwitch({ checked, onChange, label }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      className="toggle-switch"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span className={`toggle-switch__track${checked ? ' is-on' : ''}`} aria-hidden="true">
        <span className="toggle-switch__thumb" />
      </span>
      <span className="toggle-switch__label" aria-hidden="true">
        {label}
      </span>
    </button>
  )
}

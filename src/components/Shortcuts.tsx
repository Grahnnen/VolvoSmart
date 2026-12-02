import type { IconName } from './Icon';
import { Icon } from './Icon';

export interface Shortcut {
  id: string;
  label: string;
  icon: IconName;
  /** Short state line under the label, e.g. "Off", "Running". */
  status?: string;
  tone?: 'idle' | 'active' | 'pending' | 'warning' | 'muted';
  /** Not yet available (future hardware) – rendered disabled with "Soon". */
  comingSoon?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  href?: string;
}

/** Row of round quick actions under the car. Add new actions by adding items. */
export function Shortcuts({ items }: { items: Shortcut[] }) {
  return (
    <ul className="shortcuts">
      {items.map((s) => {
        const disabled = s.disabled || s.comingSoon;
        const content = (
          <>
            <span className={`shortcut__icon shortcut__icon--${s.tone ?? 'idle'}`}>
              <Icon name={s.icon} size={24} />
            </span>
            <span className="shortcut__label">{s.label}</span>
            <span className="shortcut__status">{s.comingSoon ? 'Soon' : s.status}</span>
          </>
        );
        return (
          <li key={s.id}>
            {s.href && !disabled ? (
              <a className="shortcut" href={s.href}>
                {content}
              </a>
            ) : (
              <button
                className={`shortcut${s.comingSoon ? ' shortcut--soon' : ''}`}
                disabled={disabled}
                onClick={s.onPress}
                aria-label={s.comingSoon ? `${s.label}, coming later` : `${s.label}, ${s.status ?? ''}`}
              >
                {content}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

import { formatReading } from '../utils/format';
import { CommandProgress } from './CommandProgress';
import { useHeaterFlow } from './heater/useHeaterFlow';

/**
 * Full parking-heater control (Climate page): status ring, separate
 * START / STOP actions, confirmation sheet and command progress.
 */
export function HeaterControl({ compact = false }: { compact?: boolean }) {
  const { view, remaining, online, snapshot, command, dismissCommand, requestStart, requestStop, sheets } = useHeaterFlow();

  return (
    <div className={`heater${compact ? ' heater--compact' : ''}`}>
      <div className={`heater__dial heater__dial--${view.tone}`}>
        <svg className="heater__ring" viewBox="0 0 200 200" aria-hidden="true">
          <defs>
            <linearGradient id="ring-metal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#d6dadf" />
              <stop offset="1" stopColor="#5b6067" />
            </linearGradient>
            <linearGradient id="ring-heat" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f0b07a" />
              <stop offset="1" stopColor="#b8683a" />
            </linearGradient>
          </defs>
          <circle className="heater__track" cx="100" cy="100" r="92" />
          <circle className="heater__arc" cx="100" cy="100" r="92" />
          {Array.from({ length: 60 }, (_, i) => (
            <line
              key={i}
              className="heater__tick"
              x1="100"
              y1="16"
              x2="100"
              y2={i % 5 === 0 ? 22 : 19}
              transform={`rotate(${i * 6} 100 100)`}
            />
          ))}
        </svg>
        <div className="heater__center">
          <span className="eyebrow">Parking heater</span>
          <span className="heater__state">{view.title}</span>
          <span className="heater__detail">
            {view.tone === 'active' && remaining !== null ? `${remaining} min remaining` : view.detail}
          </span>
          {!compact && (
            <span className="heater__temp">
              Interior {formatReading(snapshot?.interiorTemperature)}
              {snapshot?.interiorTemperature.value != null && '°'}
            </span>
          )}
        </div>
      </div>

      <div className="heater__actions">
        <button className="btn btn--primary" disabled={!view.canStart} onClick={requestStart}>
          Start
        </button>
        <button className="btn btn--secondary" disabled={!view.canStop} onClick={requestStop}>
          Stop
        </button>
      </div>

      {!online && snapshot && <p className="heater__hint">Vehicle is offline. Commands are unavailable.</p>}

      {command && <CommandProgress command={command} onDismiss={dismissCommand} />}

      {sheets}
    </div>
  );
}

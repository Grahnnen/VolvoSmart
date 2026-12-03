import { Icon } from '../Icon';
import type { useHeaterFlow } from './useHeaterFlow';

type Flow = ReturnType<typeof useHeaterFlow>;

/** What the one heater action is right now: start, stop, or nothing while a command runs. */
export function heaterAction({ view, online, requestStart, requestStop }: Flow) {
  const pending = view.tone === 'pending';
  const stop = view.tone === 'active' || (!view.canStart && view.canStop);
  const disabled = pending || (!view.canStart && !view.canStop);
  let label = stop ? 'Stop heater' : 'Start heater';
  if (pending) label = `${view.title}…`;
  else if (!online) label = 'Vehicle offline';
  return { pending, stop, disabled, label, onClick: stop ? requestStop : requestStart };
}

/**
 * The heater action: "Start heater" or "Stop heater", whichever applies.
 * `round` is the large circular control used on Home.
 */
export function HeaterButton({ flow, round = false }: { flow: Flow; round?: boolean }) {
  const a = heaterAction(flow);
  const icon = a.pending ? (
    <span className="spinner spinner--sm" aria-hidden="true" />
  ) : (
    <Icon name={a.stop ? 'stop' : 'flame'} size={round ? 26 : 20} />
  );

  if (round) {
    return (
      <button
        className={`heat-round${a.stop ? ' heat-round--stop' : ''}${a.pending ? ' is-pending' : ''}`}
        disabled={a.disabled}
        onClick={a.onClick}
        aria-label={a.label}
      >
        {icon}
      </button>
    );
  }

  return (
    <button
      className={`heat-btn${a.stop ? ' heat-btn--stop' : ''}${a.pending ? ' is-pending' : ''}`}
      disabled={a.disabled}
      onClick={a.onClick}
    >
      {icon}
      <span>{a.label}</span>
    </button>
  );
}

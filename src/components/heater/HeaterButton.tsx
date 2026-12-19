import { Icon } from '../Icon';
import { RemotePulse } from './RemotePulse';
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
 * The heater action: a full-width black button at rest, outlined while the heater runs.
 * The label is the verb only; the surrounding card or dial says how long it has run.
 */
export function HeaterButton({ flow }: { flow: Flow }) {
  if (flow.snapshot?.bench?.remoteTicket != null) return <RemotePulse />;
  const a = heaterAction(flow);
  const on = a.stop && !a.pending;

  return (
    <button
      className={`heater-cta${on ? ' is-on' : ''}${a.pending ? ' is-pending' : ''}`}
      disabled={a.disabled}
      onClick={a.onClick}
    >
      <span className="heater-cta__icon" aria-hidden="true">
        {a.pending ? <span className="spinner spinner--sm" /> : <Icon name={on ? 'stop' : 'flame'} size={20} />}
      </span>
      <span className="heater-cta__label">{a.label}</span>
    </button>
  );
}

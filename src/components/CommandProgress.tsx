import type { CommandRecord } from '../types';
import { isCommandActive, isUnsentCommand } from '../types';
import { Icon } from './Icon';

/**
 * Shows exactly how far a remote command has travelled:
 * Sent -> Acknowledged by vehicle -> Confirmed by heater feedback.
 */
const steps: { key: string; label: string; reached(c: CommandRecord): boolean }[] = [
  { key: 'sent', label: 'Sent', reached: (c) => c.status !== 'pending' && !isUnsentCommand(c) },
  { key: 'ack', label: 'Acknowledged', reached: (c) => !!c.acknowledgedAt || c.status === 'acknowledged' || c.status === 'completed' },
  { key: 'done', label: 'Confirmed', reached: (c) => c.status === 'completed' },
];

const verb = (c: CommandRecord) => (c.type === 'heater.start' ? 'Start' : 'Stop');

export function CommandProgress({ command, onDismiss }: { command: CommandRecord; onDismiss(): void }) {
  const failed = command.status === 'failed' || command.status === 'timeout';
  const active = isCommandActive(command);
  const reached = steps.map((s) => s.reached(command));
  const currentIndex = reached.indexOf(false);

  return (
    <div className={`cmd${failed ? ' cmd--failed' : ''}`} aria-live="polite">
      <div className="cmd__head">
        <span className="cmd__title">{verb(command)} command</span>
        {!active && (
          <button className="icon-btn" onClick={onDismiss} aria-label="Dismiss">
            <Icon name="close" size={16} />
          </button>
        )}
      </div>

      <ol className="cmd__steps">
        {steps.map((s, i) => {
          const done = reached[i];
          const current = active && i === currentIndex;
          const broke = failed && i === currentIndex;
          return (
            <li
              key={s.key}
              className={`cmd__step${done ? ' is-done' : ''}${current ? ' is-current' : ''}${broke ? ' is-failed' : ''}`}
            >
              <span className="cmd__mark">{done && <Icon name="check" size={12} strokeWidth={2} />}</span>
              <span className="cmd__label">{s.label}</span>
            </li>
          );
        })}
      </ol>

      <p className="cmd__message">
        {command.status === 'pending' && 'Sending to VolvoSmart service…'}
        {command.status === 'sent' && 'Waiting for the vehicle to acknowledge.'}
        {command.status === 'acknowledged' && 'Vehicle received the command. Waiting for heater feedback.'}
        {command.status === 'completed' && (command.message ?? 'Confirmed.')}
        {command.status === 'failed' && (command.message ?? 'The command failed.')}
        {command.status === 'timeout' && (command.message ?? 'No response from the vehicle.')}
      </p>
    </div>
  );
}

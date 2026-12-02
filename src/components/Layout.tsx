import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** Page heading used by every screen except Home. */
export function PageHeader({ eyebrow, title, aside }: { eyebrow?: string; title: string; aside?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="page-title">{title}</h1>
      </div>
      {aside}
    </header>
  );
}

/** A titled group separated by hairlines – used instead of heavy cards. */
export function Section({ title, note, children }: { title?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      {title && (
        <div className="section__head">
          <h2 className="section__title">{title}</h2>
          {note && <span className="section__note">{note}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="list">{children}</ul>;
}

export function ListRow({
  icon,
  label,
  value,
  hint,
  trailing,
  muted = false,
}: {
  icon?: IconName;
  label: ReactNode;
  value?: ReactNode;
  hint?: ReactNode;
  trailing?: ReactNode;
  muted?: boolean;
}) {
  return (
    <li className={`row${muted ? ' row--muted' : ''}`}>
      {icon && <Icon name={icon} className="row__icon" />}
      <div className="row__main">
        <span className="row__label">{label}</span>
        {hint && <span className="row__hint">{hint}</span>}
      </div>
      {value !== undefined && <span className="row__value">{value}</span>}
      {trailing}
    </li>
  );
}

/** Large numeric readout. */
export function Metric({
  label,
  value,
  unit,
  hint,
  placeholder = false,
}: {
  label: string;
  value: string;
  unit?: string;
  hint?: ReactNode;
  placeholder?: boolean;
}) {
  return (
    <div className={`metric${placeholder ? ' metric--placeholder' : ''}`}>
      <span className="eyebrow">{label}</span>
      <span className="metric__value">
        {value}
        {unit && value !== '–' && <span className="metric__unit">{unit}</span>}
      </span>
      {hint && <span className="metric__hint">{hint}</span>}
    </div>
  );
}

export function FutureTag({ children = 'Coming later' }: { children?: ReactNode }) {
  return <span className="future-tag">{children}</span>;
}

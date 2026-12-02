import { routes, type RouteId } from '../app/routes';
import { Icon } from './Icon';

export function TabBar({ current }: { current: RouteId }) {
  return (
    <nav className="tabbar" aria-label="Main">
      {routes.map((r) => (
        <a
          key={r.id}
          href={`#/${r.id === 'home' ? '' : r.id}`}
          className={`tabbar__item${current === r.id ? ' is-active' : ''}`}
          aria-current={current === r.id ? 'page' : undefined}
        >
          <Icon name={r.icon} size={23} />
          <span>{r.label}</span>
        </a>
      ))}
    </nav>
  );
}

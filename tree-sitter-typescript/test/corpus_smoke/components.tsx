import { useState, useMemo, type ReactNode, type FC, type ComponentProps } from 'react';
import type * as UI from './ui';

interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'secondary';
  icon?: ReactNode;
}

export const Button: FC<ButtonProps> = ({ variant = 'primary', icon, children, ...rest }) => (
  <button className={`btn btn-${variant}`} {...rest}>
    {icon && <span className="icon">{icon}</span>}
    {children}
  </button>
);

type Item = { id: number; label: string; done: boolean };

export function TodoList({ items, onToggle }: { items: Item[]; onToggle(id: number): void }) {
  const [filter, setFilter] = useState<'all' | 'done' | 'open'>('all');
  const visible = useMemo(
    () => items.filter((item) => (filter === 'all' ? true : filter === 'done' ? item.done : !item.done)),
    [items, filter],
  );

  return (
    <>
      <header>
        <h1>Todos &mdash; {visible.length} shown &amp; {items.length} total</h1>
        <p title="R&D backlog">Tom & Jerry's tasks</p>
      </header>
      {/* filter controls */}
      <nav aria-label="filters">
        {(['all', 'done', 'open'] as const).map((f) => (
          <Button key={f} variant={f === filter ? 'primary' : 'secondary'} onClick={() => setFilter(f)}>
            {f}
          </Button>
        ))}
      </nav>
      <ul>
        {visible.map((item) => (
          <li key={item.id} data-done={item.done} onClick={() => onToggle(item.id)}>
            <input type="checkbox" checked={item.done} readOnly />
            {item.label}
          </li>
        ))}
      </ul>
      <svg xmlns:xlink="http://www.w3.org/1999/xlink">
        <use xlink:href="#check" />
      </svg>
    </>
  );
}

export default function App(): JSX.Element {
  const items = [{ id: 1, label: 'write', done: false }] satisfies Item[];
  return <TodoList items={items} onToggle={(id) => console.log(id as number)} />;
}

export type { UI };

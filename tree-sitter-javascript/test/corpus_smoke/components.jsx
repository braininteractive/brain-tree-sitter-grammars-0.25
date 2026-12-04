import { useState, useEffect, Fragment } from 'react';
import * as UI from './ui';

/**
 * A todo list component.
 * @param {{ items: string[], title?: string }} props
 */
export function TodoList({ items, title = 'Todos', ...rest }) {
  const [done, setDone] = useState(() => new Set());

  useEffect(() => {
    document.title = `${title} (${items.length})`;
  }, [title, items.length]);

  const toggle = (item) =>
    setDone((prev) => {
      const next = new Set(prev);
      next.has(item) ? next.delete(item) : next.add(item);
      return next;
    });

  return (
    <>
      <h1 className="title" data-count={items.length} {...rest}>
        {title} &mdash; {items.length} items &amp; counting &#169; &#x2603;
      </h1>
      {/* a JSX comment */}
      {items.length === 0 ? (
        <p>Nothing to do &hellip;</p>
      ) : (
        <ul aria-label="todo items">
          {items.map((item, index) => (
            <li
              key={item}
              onClick={() => toggle(item)}
              style={{ textDecoration: done.has(item) ? 'line-through' : 'none' }}
            >
              {index + 1}. {item}
            </li>
          ))}
        </ul>
      )}
      <UI.Button.Primary disabled={done.size === 0} onClick={() => setDone(new Set())}>
        Clear
      </UI.Button.Primary>
      <svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">
        <use xlink:href="#icon" />
      </svg>
      <custom-element some-attr='single &quot;quoted&quot;' />
      <input type="checkbox" checked readOnly aria-label="Terms & Conditions" title="R&D" />
      <p>Tom & Jerry, R&D and Q&A &mdash; all welcome</p>
      <Fragment key="frag">text</Fragment>
      <Collapse in={done.size > 0} timeout={200}>
        <label for="summary" class="summary">{done.size} completed</label>
      </Collapse>
      {done.size > 0 && <span>{done.size} done</span>}
      <Slot render={(value) => <b>{value}</b>} fallback=<i>none</i> />
    </>
  );
}

const Card = ({ children, header }) => (
  <section className="card">
    {header && <header>{header}</header>}
    <div className="card-body">{children}</div>
    {...[]}
  </section>
);

export default function App() {
  return (
    <Card header={<strong>Welcome</strong>}>
      <TodoList items={['write', 'test', 'ship']} title="Today" />
    </Card>
  );
}

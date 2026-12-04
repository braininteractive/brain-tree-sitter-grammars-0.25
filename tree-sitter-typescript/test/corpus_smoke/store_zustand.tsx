import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { useShallow } from 'zustand/react/shallow';

export type Todo = { id: string; title: string; done: boolean };

interface TodoState {
  todos: Todo[];
  filter: 'all' | 'open' | 'done';
  add(title: string): void;
  toggle(id: Todo['id']): void;
  setFilter: (filter: TodoState['filter']) => void;
  clearDone: () => void;
}

export const useTodoStore = create<TodoState>()(
  devtools(
    persist(
      immer((set) => ({
        todos: [],
        filter: 'all',
        add: (title) =>
          set((state) => {
            state.todos.push({ id: crypto.randomUUID(), title, done: false });
          }),
        toggle: (id) =>
          set((state) => {
            const todo = state.todos.find((t) => t.id === id);
            if (todo) todo.done = !todo.done;
          }),
        setFilter: (filter) => set({ filter }),
        clearDone: () => set((state) => ({ todos: state.todos.filter((t) => !t.done) })),
      })),
      { name: 'todos', version: 2 },
    ),
  ),
);

const selectVisible = (state: TodoState): Todo[] =>
  state.filter === 'all' ? state.todos : state.todos.filter((t) => (state.filter === 'done' ? t.done : !t.done));

export function TodoApp() {
  const visible = useTodoStore(selectVisible);
  const { add, toggle, setFilter, filter } = useTodoStore(
    useShallow((s) => ({ add: s.add, toggle: s.toggle, setFilter: s.setFilter, filter: s.filter })),
  );

  return (
    <div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.elements.namedItem('title') as HTMLInputElement;
          if (input.value.trim()) add(input.value.trim());
          input.value = '';
        }}
      >
        <input name="title" autoComplete="off" />
      </form>
      <div role="tablist">
        {(['all', 'open', 'done'] as const).map((f) => (
          <button key={f} role="tab" aria-selected={f === filter} onClick={() => setFilter(f)}>
            {f[0]!.toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>
      <ul>
        {visible.map((todo) => (
          <li key={todo.id} className={todo.done ? 'done' : undefined}>
            <label>
              <input type="checkbox" checked={todo.done} onChange={() => toggle(todo.id)} />
              {todo.title}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

import { createContext, useContext, useReducer, forwardRef, type Dispatch, type PropsWithChildren } from 'react';

// Generic arrow functions in TSX need a trailing comma or a constraint.
export const identity = <T,>(value: T): T => value;
export const first = <T extends unknown>(values: readonly T[]): T | undefined => values[0];
export const constTuple = <const T extends readonly unknown[],>(values: T): T => values;

type State<T> = { items: T[]; selected?: T };
type Action<T> = { type: 'add'; item: T } | { type: 'select'; item: T } | { type: 'clear' };

function reducer<T>(state: State<T>, action: Action<T>): State<T> {
  switch (action.type) {
    case 'add':
      return { ...state, items: [...state.items, action.item] };
    case 'select':
      return { ...state, selected: action.item };
    case 'clear':
      return { items: [] };
  }
}

const StoreContext = createContext<[State<string>, Dispatch<Action<string>>] | null>(null);

export function StoreProvider({ children }: PropsWithChildren) {
  const store = useReducer(reducer<string>, { items: [] });
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}

interface ListProps<T> {
  items: readonly T[];
  render: (item: T, index: number) => React.ReactNode;
  keyOf?: (item: T) => React.Key;
}

export function List<T>({ items, render, keyOf = (_, i) => i }: ListProps<T> & { keyOf?: (item: T, i: number) => React.Key }) {
  return <ul>{items.map((item, i) => <li key={keyOf(item, i)}>{render(item, i)}</li>)}</ul>;
}

export const Input = forwardRef<HTMLInputElement, { label: string }>(function Input({ label }, ref) {
  return (
    <label>
      {label}
      <input ref={ref} />
    </label>
  );
});

export function Page() {
  const [state] = useStore();
  return (
    <List<string>
      items={state.items}
      render={(item) => <strong>{item.toUpperCase()}</strong>}
    />
  );
}

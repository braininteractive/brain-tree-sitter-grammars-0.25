import { createContext, useContext, useMemo, useReducer, type Dispatch, type ReactNode } from 'react';

export interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

type CartState = {
  items: readonly CartItem[];
  coupon?: string;
};

type CartAction =
  | { type: 'add'; item: Omit<CartItem, 'quantity'> }
  | { type: 'remove'; id: CartItem['id'] }
  | { type: 'setQuantity'; id: string; quantity: number }
  | { type: 'applyCoupon'; code: string }
  | { type: 'clear' };

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'add': {
      const existing = state.items.find((i) => i.id === action.item.id);
      if (existing) {
        return {
          ...state,
          items: state.items.map((i) => (i.id === existing.id ? { ...i, quantity: i.quantity + 1 } : i)),
        };
      }
      return { ...state, items: [...state.items, { ...action.item, quantity: 1 }] };
    }
    case 'remove':
      return { ...state, items: state.items.filter((i) => i.id !== action.id) };
    case 'setQuantity':
      return {
        ...state,
        items: state.items.map((i) => (i.id === action.id ? { ...i, quantity: Math.max(0, action.quantity) } : i)),
      };
    case 'applyCoupon':
      return { ...state, coupon: action.code.trim().toUpperCase() };
    case 'clear':
      return { items: [] };
    default: {
      const unreachable: never = action;
      return unreachable;
    }
  }
}

interface CartContextValue {
  state: CartState;
  dispatch: Dispatch<CartAction>;
  total: number;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);
CartContext.displayName = 'CartContext';

export function CartProvider({ children, initial = { items: [] } }: { children: ReactNode; initial?: CartState }) {
  const [state, dispatch] = useReducer(cartReducer, initial);
  const total = useMemo(
    () => state.items.reduce((sum, item) => sum + item.price * item.quantity, 0) * (state.coupon ? 0.9 : 1),
    [state],
  );
  const value = useMemo<CartContextValue>(() => ({ state, dispatch, total }), [state, total]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (ctx === undefined) {
    throw new Error('useCart must be used within a <CartProvider>');
  }
  return ctx;
}

export function CartSummary() {
  const { state, dispatch, total } = useCart();
  return (
    <aside aria-label="cart">
      <h2>Cart ({state.items.length})</h2>
      {state.items.map((item) => (
        <div key={item.id} className="row">
          <span>{item.name}</span>
          <input
            type="number"
            min={0}
            value={item.quantity}
            onChange={(e) => dispatch({ type: 'setQuantity', id: item.id, quantity: e.currentTarget.valueAsNumber })}
          />
          <button type="button" onClick={() => dispatch({ type: 'remove', id: item.id })}>
            &times;
          </button>
        </div>
      ))}
      <p>
        Total: <strong>{total.toFixed(2)}</strong> {state.coupon && <em>({state.coupon} applied)</em>}
      </p>
    </aside>
  );
}

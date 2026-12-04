import { describe, expect, it, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

type CounterProps = {
  initial?: number;
  step?: number;
  onChange?: (value: number) => void;
};

function Counter({ initial = 0, step = 1, onChange }: CounterProps) {
  const [count, setCount] = useState(initial);
  const update = (delta: number) => {
    setCount((c) => {
      const next = c + delta;
      onChange?.(next);
      return next;
    });
  };
  return (
    <div data-testid="counter">
      <button aria-label="decrement" onClick={() => update(-step)}>
        −
      </button>
      <output aria-live="polite">{count}</output>
      <button aria-label="increment" onClick={() => update(step)}>
        +
      </button>
    </div>
  );
}

describe('<Counter />', () => {
  let onChange: Mock<(value: number) => void>;

  beforeEach(() => {
    onChange = vi.fn<(value: number) => void>();
  });

  it('renders the initial value', () => {
    render(<Counter initial={5} />);
    expect(screen.getByRole('status')).toHaveTextContent('5');
  });

  it.each([
    [1, 1],
    [5, 5],
  ] as const)('increments by step %i', async (step, expected) => {
    const user = userEvent.setup();
    render(<Counter step={step} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'increment' }));
    expect(onChange).toHaveBeenCalledWith(expected);
  });

  it('decrements below zero', async () => {
    const user = userEvent.setup();
    const { container } = render(<Counter onChange={onChange} />);
    const counter = within(container.querySelector<HTMLElement>('[data-testid="counter"]')!);
    await user.click(counter.getByLabelText('decrement'));
    await waitFor(() => expect(counter.getByRole('status').textContent).toBe('-1'));
    expect(onChange.mock.calls).toEqual([[-1]]);
  });

  it('accepts a partial props object', () => {
    const props = { initial: 2 } satisfies Partial<CounterProps>;
    const { rerender } = render(<Counter {...props} />);
    rerender(<Counter {...props} initial={3} />);
    expect(screen.getByRole('status').textContent).toBe('2');
  });
});

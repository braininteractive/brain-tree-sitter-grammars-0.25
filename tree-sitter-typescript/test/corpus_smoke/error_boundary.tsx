import { Component, type ErrorInfo, type PropsWithChildren, type ReactNode } from 'react';

interface ErrorBoundaryProps extends PropsWithChildren {
  fallback: ReactNode | ((error: Error, reset: () => void) => ReactNode);
  onError?: (error: Error, info: ErrorInfo) => void;
  resetKeys?: readonly unknown[];
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  static displayName = 'ErrorBoundary';
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  override componentDidUpdate(prevProps: Readonly<ErrorBoundaryProps>): void {
    const { resetKeys = [] } = this.props;
    const previous = prevProps.resetKeys ?? [];
    if (this.state.error && resetKeys.some((key, i) => !Object.is(key, previous[i]))) {
      this.reset();
    }
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  override render(): ReactNode {
    const { error } = this.state;
    const { fallback, children } = this.props;
    if (error) {
      return typeof fallback === 'function' ? fallback(error, this.reset) : fallback;
    }
    return children;
  }
}

export abstract class BaseWidget<P extends object = {}, S = {}> extends Component<P, S> {
  protected abstract renderBody(): ReactNode;

  override render() {
    return <section className="widget">{this.renderBody()}</section>;
  }
}

export class ClockWidget extends BaseWidget<{ timeZone?: string }, { now: Date }> {
  override state = { now: new Date() };
  #timer?: ReturnType<typeof setInterval>;

  override componentDidMount() {
    this.#timer = setInterval(() => this.setState({ now: new Date() }), 1_000);
  }

  override componentWillUnmount() {
    clearInterval(this.#timer);
  }

  protected renderBody() {
    return <time>{this.state.now.toLocaleTimeString(undefined, { timeZone: this.props.timeZone })}</time>;
  }
}

export function App() {
  return (
    <ErrorBoundary
      fallback={(error, reset) => (
        <div role="alert">
          <p>Something went wrong: {error.message}</p>
          <button onClick={reset}>Try again</button>
        </div>
      )}
      onError={(error) => console.error(error)}
    >
      <ClockWidget timeZone="Europe/Paris" />
    </ErrorBoundary>
  );
}

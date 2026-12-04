import {
  forwardRef,
  useId,
  useImperativeHandle,
  useRef,
  type ComponentPropsWithoutRef,
  type ElementRef,
  type ForwardedRef,
  type ReactElement,
  type Ref,
} from 'react';

type InputProps = ComponentPropsWithoutRef<'input'> & {
  label: string;
  error?: string;
};

export const TextInput = forwardRef<HTMLInputElement, InputProps>(({ label, error, id, className, ...rest }, ref) => {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <div className={['field', className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId}>{label}</label>
      <input ref={ref} id={inputId} aria-invalid={error ? true : undefined} aria-describedby={`${inputId}-error`} {...rest} />
      {error ? (
        <small id={`${inputId}-error`} role="alert">
          {error}
        </small>
      ) : null}
    </div>
  );
});
TextInput.displayName = 'TextInput';

export interface VideoHandle {
  play(): Promise<void>;
  pause(): void;
  readonly duration: number;
}

export const Video = forwardRef<VideoHandle, { src: string; poster?: string }>(function Video({ src, poster }, ref) {
  const element = useRef<HTMLVideoElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      play: () => element.current!.play(),
      pause: () => element.current?.pause(),
      get duration() {
        return element.current?.duration ?? 0;
      },
    }),
    [],
  );
  return <video ref={element} src={src} poster={poster} controls playsInline />;
});

// Generic component through forwardRef with a cast that preserves the type parameter.
type SelectProps<T> = {
  options: readonly T[];
  value: T;
  getLabel: (option: T) => string;
  onChange: (value: T) => void;
};

function SelectInner<T>({ options, value, getLabel, onChange }: SelectProps<T>, ref: ForwardedRef<HTMLSelectElement>) {
  return (
    <select
      ref={ref}
      value={options.indexOf(value)}
      onChange={(event) => onChange(options[Number(event.target.value)]!)}
    >
      {options.map((option, index) => (
        <option key={getLabel(option)} value={index}>
          {getLabel(option)}
        </option>
      ))}
    </select>
  );
}

export const Select = forwardRef(SelectInner) as <T>(
  props: SelectProps<T> & { ref?: Ref<HTMLSelectElement> },
) => ReactElement | null;

export function Demo() {
  const video = useRef<ElementRef<typeof Video>>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <TextInput ref={input} label="Name" name="name" required />
      <Video ref={video} src="/intro.mp4" />
      <Select options={[1, 2, 3] as const} value={2} getLabel={String} onChange={(v) => console.log(v)} />
      <button onClick={() => void video.current?.play()}>Play</button>
    </>
  );
}

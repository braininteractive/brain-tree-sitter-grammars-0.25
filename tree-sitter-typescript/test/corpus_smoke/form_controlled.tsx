import { useState, type ChangeEvent, type FormEvent, type HTMLInputTypeAttribute } from 'react';

interface SignupValues {
  email: string;
  password: string;
  age: number | '';
  plan: 'free' | 'pro' | 'team';
  newsletter: boolean;
}

type FieldConfig<K extends keyof SignupValues = keyof SignupValues> = {
  name: K;
  label: string;
  type: HTMLInputTypeAttribute;
  required?: boolean;
  validate?: (value: SignupValues[K], all: SignupValues) => string | undefined;
};

const fields = [
  { name: 'email', label: 'Email', type: 'email', required: true, validate: (v) => (String(v).includes('@') ? undefined : 'Invalid email') },
  { name: 'password', label: 'Password', type: 'password', required: true },
  { name: 'age', label: 'Age', type: 'number' },
] satisfies FieldConfig[];

const initialValues: SignupValues = { email: '', password: '', age: '', plan: 'free', newsletter: true };

export function SignupForm({ onSubmit }: { onSubmit: (values: SignupValues) => Promise<void> }) {
  const [values, setValues] = useState<SignupValues>(initialValues);
  const [errors, setErrors] = useState<Partial<Record<keyof SignupValues, string>>>({});
  const [submitting, setSubmitting] = useState(false);

  function handleChange(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    const { name, value, type } = event.target;
    const next =
      type === 'checkbox' && event.target instanceof HTMLInputElement
        ? event.target.checked
        : type === 'number'
          ? value === ''
            ? ''
            : Number(value)
          : value;
    setValues((prev) => ({ ...prev, [name as keyof SignupValues]: next }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Partial<Record<keyof SignupValues, string>> = {};
    for (const field of fields as FieldConfig[]) {
      const value = values[field.name];
      if (field.required && !value) found[field.name] = `${field.label} is required`;
      const message = field.validate?.(value as never, values);
      if (message) found[field.name] = message;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitting(true);
    try {
      await onSubmit(values);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      {fields.map((field) => (
        <label key={field.name}>
          {field.label}
          <input
            name={field.name}
            type={field.type}
            value={String(values[field.name])}
            onChange={handleChange}
            aria-invalid={Boolean(errors[field.name])}
          />
          {errors[field.name] && <span className="error">{errors[field.name]}</span>}
        </label>
      ))}
      <select name="plan" value={values.plan} onChange={handleChange}>
        <option value="free">Free</option>
        <option value="pro">Pro</option>
        <option value="team">Team &amp; Enterprise</option>
      </select>
      <label>
        <input type="checkbox" name="newsletter" checked={values.newsletter} onChange={handleChange} /> Subscribe
      </label>
      <button type="submit" disabled={submitting}>
        {submitting ? 'Creating account…' : 'Sign up'}
      </button>
    </form>
  );
}

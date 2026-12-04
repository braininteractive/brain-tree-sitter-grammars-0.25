import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react';

type PolymorphicProps<C extends ElementType, Own = {}> = Own & {
  as?: C;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<C>, keyof Own | 'as' | 'children'>;

type ButtonOwnProps = {
  variant?: 'solid' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
};

const variantClass = {
  solid: 'bg-blue-600 text-white',
  outline: 'border border-blue-600 text-blue-600',
  ghost: 'text-blue-600',
} as const satisfies Record<NonNullable<ButtonOwnProps['variant']>, string>;

export function Button<C extends ElementType = 'button'>({
  as,
  variant = 'solid',
  size = 'md',
  className,
  children,
  ...rest
}: PolymorphicProps<C, ButtonOwnProps> & { className?: string }) {
  const Component: ElementType = as ?? 'button';
  return (
    <Component className={`btn btn-${size} ${variantClass[variant]} ${className ?? ''}`} {...rest}>
      {children}
    </Component>
  );
}

type TextProps<C extends ElementType> = PolymorphicProps<C, { weight?: 400 | 600 | 700; muted?: boolean }>;

export function Text<C extends ElementType = 'span'>({ as, weight = 400, muted = false, ...rest }: TextProps<C>) {
  const Tag = (as ?? 'span') as ElementType;
  return <Tag style={{ fontWeight: weight, opacity: muted ? 0.6 : 1 }} {...rest} />;
}

export function Toolbar() {
  return (
    <nav className="toolbar">
      <Button onClick={() => console.log('save')}>Save</Button>
      <Button as="a" href="/docs" variant="ghost" target="_blank" rel="noreferrer">
        Docs
      </Button>
      <Button<'label'> as="label" htmlFor="upload" variant="outline">
        Upload
      </Button>
      <Text as="h2" weight={700}>
        Settings
      </Text>
      <Text muted>Last saved just now</Text>
    </nav>
  );
}

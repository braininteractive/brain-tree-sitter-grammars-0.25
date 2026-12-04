import styled, { css, type DefaultTheme } from 'styled-components';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes } from 'react';

interface CardProps {
  $elevated?: boolean;
  $tone: 'neutral' | 'danger';
}

const toneColor = (theme: DefaultTheme, tone: CardProps['$tone']) =>
  tone === 'danger' ? theme.colors.danger : theme.colors.surface;

export const Card = styled.article<CardProps>`
  padding: ${({ theme }) => theme.space(4)};
  border-radius: 12px;
  background: ${({ theme, $tone }) => toneColor(theme, $tone)};
  ${({ $elevated }) =>
    $elevated &&
    css`
      box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
    `}
`;

export const Title = styled.h2.attrs<{ $level?: 1 | 2 | 3 }>(({ $level = 2 }) => ({ 'aria-level': $level }))`
  margin: 0 0 ${(p) => p.theme.space(2)};
  font-size: ${({ $level = 2 }) => `${2.4 - $level * 0.4}rem`};
`;

const buttonVariants = cva('inline-flex items-center rounded-md font-medium', {
  variants: {
    intent: {
      primary: 'bg-indigo-600 text-white hover:bg-indigo-500',
      secondary: 'bg-white text-gray-900 ring-1 ring-gray-300',
    },
    size: { sm: 'px-2 py-1 text-sm', md: 'px-3 py-2', lg: 'px-4 py-3 text-lg' },
  },
  defaultVariants: { intent: 'primary', size: 'md' },
});

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export function Button({ intent, size, className, ...props }: ButtonProps) {
  return <button className={buttonVariants({ intent, size, className })} {...props} />;
}

export function Panel({ danger = false }: { danger?: boolean }) {
  return (
    <Card $tone={danger ? 'danger' : 'neutral'} $elevated>
      <Title $level={1}>Account</Title>
      <p>
        Billing &amp; usage, last updated <time dateTime="2025-06-01">June 1</time>.
      </p>
      <Button intent="secondary" size="sm" onClick={() => alert('Q&A opened')}>
        Open Q&A
      </Button>
    </Card>
  );
}

import type { ReactNode } from 'react';

export function PageHeading({ title, description, actions }: { title: string; description: ReactNode; actions?: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-4">
    <div className="min-w-0">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="max-w-2xl text-text-muted">{description}</p>
    </div>
    {actions}
  </div>;
}

import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { renderSsrDocument } from '../../../src/valdevra/ssr.ts';

export * from './index.tsx';

export function renderReactElementToSsrDocument(options: {
  element: ReactElement;
  title: string;
  description?: string;
  state?: unknown;
}): string {
  const bodyHtml = renderToString(options.element);
  return renderSsrDocument({
    title: options.title,
    description: options.description,
    bodyHtml,
    state: options.state ?? null,
  });
}

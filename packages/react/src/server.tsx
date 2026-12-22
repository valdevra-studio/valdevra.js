import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { renderSsrDocument } from '../../../src/valdevra/ssr.ts';

export * from './index.tsx';
export {
  VALDEVRA_RSC_CLIENT_REF,
  VALDEVRA_RSC_SUSPENSE,
  defineClientReference,
  defineServerAction,
  rscElement,
  rscSuspense,
  renderRscFlightStream,
  createRscHandler,
  type ClientComponentReference,
  type ServerComponentFn,
  type RscElementNode,
  type RscNode,
  type FlightFrameTrace,
  type RscRenderStreamResult,
  type RscServerActionDefinition,
  type CreateRscHandlerOptions,
} from '../../../src/valdevra/rsc.ts';

export function renderReactElementToSsrDocument(options: {
  element: ReactElement;
  title: string;
  description?: string;
  state?: unknown;
  lang?: string;
  nonce?: string;
  headTags?: string;
}): string {
  const bodyHtml = renderToString(options.element);
  return renderSsrDocument({
    title: options.title,
    description: options.description,
    bodyHtml,
    state: options.state ?? null,
    lang: options.lang,
    nonce: options.nonce,
    headTags: options.headTags,
  });
}

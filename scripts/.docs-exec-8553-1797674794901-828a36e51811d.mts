import { expect, renderTestView } from '@valdevra/core/testing';
import { defineComponent, h } from '@valdevra/core/view';

const StatusBanner = defineComponent((props: { heading: string }) =>
  h('main', null, h('h1', null, props.heading), h('button', { type: 'button' }, 'Acknowledge'))
);

const rendered = renderTestView(StatusBanner, { heading: 'Release Ready' });
expect(rendered).toBeAccessible();
rendered.unmount();
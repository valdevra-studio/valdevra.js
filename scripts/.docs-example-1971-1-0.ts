import { v } from '@valdevra/core';
import { createFetchHandler, defineEndpoint } from '@valdevra/server';

const createTask = defineEndpoint({
  id: 'create-task',
  summary: 'Create a task',
  method: 'POST',
  path: '/api/tasks',
  requestSchema: v.object({ title: v.string().min(1) }),
  handler: ({ body }) => ({ task: { title: body.title } }),
});

const handleRequest = createFetchHandler({ endpoints: [createTask] });

const response = await handleRequest(
  new Request('https://app.example/api/tasks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Review the release' }),
  })
);

if (!response.ok) {
  throw new Error(`Request failed with status ${response.status}`);
}

const result: unknown = await response.json();
console.log(result);
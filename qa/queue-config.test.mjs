import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../deno-server.mjs';

test('the API receives the queue setting used by the worker', async () => {
  for (const setting of ['0', '1', '']) {
    const serve = createHandler({
      env: {SUPPORT_QUEUE_ENABLED: setting},
      apiHandler(request, config) {
        assert.equal(config.SUPPORT_QUEUE_ENABLED, setting);
        return new Response();
      }
    });
    assert.equal((await serve(new Request('https://fixture.test/api/rpc'))).status, 200);
  }
});

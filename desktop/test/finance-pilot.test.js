'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { test } = require('node:test');
const { checkLocal } = require('../finance-pilot/local.cjs');

test('the model check sends an empty loopback GET, never a prompt or redirect', async (t) => {
  const requests = [];
  const responses = [
    [200, '{"models":[{"name":"demo"}]}'],
    [200, '{"data":[]}'],
    [302, 'redirect'],
    [200, '{'],
    [200, ' '.repeat(256 * 1024) + '{"models":[]}'],
  ];
  const server = http.createServer(async (req, res) => {
    let bytes = 0;
    for await (const chunk of req) bytes += chunk.length;
    requests.push([
      req.method,
      req.url,
      bytes,
      req.headers.authorization,
      req.headers.cookie,
    ]);
    const [code, body] = responses.shift() || [500, 'unexpected'];
    res.writeHead(code, code === 302 ? { Location: '/other' } : {});
    res.end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const get = http.get;
  // Redirect the two fixed test destinations to a real ephemeral socket.
  const actual = [];
  t.mock.method(http, 'get', (options, cb) => {
    actual.push([options.hostname, options.port, options.agent]);
    return get({ ...options, port: server.address().port }, cb);
  });
  assert.equal(await checkLocal('http://example.invalid'), null);
  assert.equal(await checkLocal(0), 1);
  assert.equal(await checkLocal(1), 0);
  for (let i = 0; i < 3; i++) assert.equal(await checkLocal(0), null);
  const ports = [11434, 1234, 11434, 11434, 11434];
  assert.deepEqual(
    actual,
    ports.map((port) => ['127.0.0.1', port, false]),
  );
  assert.deepEqual(
    requests,
    ports.map((port) => [
      'GET',
      port === 1234 ? '/v1/models' : '/api/tags',
      0,
      undefined,
      undefined,
    ]),
  );
});

#!/usr/bin/env node
'use strict';
// Serve the schema over HTTP: POST /graphql with JSON { query, variables }.
// Usage: node bin/serve.js --port <n> [--store <file>] [--today <date>]
// The server binds 127.0.0.1 only. Port 0 picks a free port.

const http = require('node:http');
const { execute } = require('../src/api');
const { parseOptions, systemToday } = require('./options');

const MAX_BODY = 1024 * 1024;

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

// Build the server. options: { storePath, today }. Without today, each request reads the clock.
function createServer(options = {}) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname !== '/graphql') return send(res, 404, { errors: [{ message: 'not found' }] });
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      return send(res, 405, { errors: [{ message: 'use POST' }] });
    }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        send(res, 413, { errors: [{ message: 'body too large' }] });
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', async () => {
      if (res.writableEnded) return undefined;
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return send(res, 400, { errors: [{ message: 'body is not JSON' }] });
      }
      if (!body || typeof body.query !== 'string') {
        return send(res, 400, { errors: [{ message: 'body needs a query string' }] });
      }
      const { result } = await execute(body.query, {
        variables: body.variables, storePath: options.storePath,
        today: options.today ?? systemToday(),
      });
      return send(res, 200, result);
    });
    return undefined;
  });
}

if (require.main === module) {
  const opts = parseOptions(process.argv.slice(2), { port: { type: 'string' } });
  const port = Number(opts.port);
  if (opts.port == null || !Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('error: give --port <n> (0 to 65535)');
    process.exit(2);
  }
  const server = createServer({ storePath: opts.store, today: opts.today });
  server.listen(port, '127.0.0.1', () => {
    console.log(`listening on http://127.0.0.1:${server.address().port}/graphql`);
  });
}

module.exports = { createServer };

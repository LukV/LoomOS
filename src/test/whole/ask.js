'use strict';
// One question to app.js: run this code in the page and give what comes out.
const http = require('node:http');
module.exports = (page, code) => new Promise((ok, no) => {
  const req = http.request({ socketPath: process.env.PEER, method: 'POST' }, async (res) => {
    let body = '';
    for await (const part of res) body += part;
    const { value, error } = JSON.parse(body);
    if (error) no(new Error(error)); else ok(value);
  });
  req.on('error', no);
  req.end(JSON.stringify({ page, code }));
});

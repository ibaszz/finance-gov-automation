'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers');

const ver = (f) => /@version\s+(\S+)/.exec(read(f))[1];

test('versi skrip', () => {
  assert.equal(ver('panel-sakti.user.js'), '1.0');
  assert.equal(ver('sakti-dana-titipan.user.js'), '3.2');
});
test('index.html memuat panel di SCRIPTS', () => {
  assert.match(read('index.html'), /file:\s*'panel-sakti\.user\.js'/);
});
test('README punya baris tabel panel', () => {
  assert.match(read('README.md'), /\|\s*`panel-sakti\.user\.js`\s*\|/);
});
test('CHANGELOG memuat 3.2 dan Panel 1.0', () => {
  const c = read('CHANGELOG.md');
  assert.match(c, /^## 3\.2$/m);
  assert.match(c, /^## Panel 1\.0$/m);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { encodeFunctionCall, findFunction, keccak256, parseAbi } from '../src/abi.ts';

const erc20 = readFileSync(new URL('../fixtures/erc20.json', import.meta.url), 'utf8');

test('keccak256 matches the transfer selector', () => {
  const digest = keccak256(Buffer.from('transfer(address,uint256)', 'utf8'));
  assert.equal(digest.slice(0, 8), 'a9059cbb');
});

test('keccak256 matches the empty digest', () => {
  assert.equal(keccak256(new Uint8Array()), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
});

test('encodes an ERC-20 transfer', () => {
  const abi = parseAbi(erc20);
  const fn = findFunction(abi, 'transfer', 2);
  const data = encodeFunctionCall(fn, ['0xabc', '100']);
  const expected = '0xa9059cbb' + '0'.repeat(61) + 'abc' + '0'.repeat(62) + '64';
  assert.equal(data, expected);
});

test('encodes a dynamic string tail', () => {
  const abi = parseAbi(JSON.stringify([{ type: 'function', name: 'label', inputs: [{ type: 'string' }] }]));
  const fn = findFunction(abi, 'label', 1);
  const data = encodeFunctionCall(fn, ['hello']);
  assert.match(data, /^0x[0-9a-f]+$/);
  assert.ok(data.endsWith(Buffer.from('hello').toString('hex').padEnd(64, '0')));
});

test('encodes bool and fixed bytes values', () => {
  const abi = parseAbi(JSON.stringify([{ type: 'function', name: 'setFlag', inputs: [{ type: 'bool' }, { type: 'bytes4' }] }]));
  const fn = findFunction(abi, 'setFlag', 2);
  const data = encodeFunctionCall(fn, ['true', '0xdeadbeef']);
  assert.ok(data.includes('deadbeef'));
  assert.ok(data.includes('0'.repeat(63) + '1'));
});

test('rejects missing functions', () => {
  const abi = parseAbi(erc20);
  assert.throws(() => findFunction(abi, 'mint', 2), /function not found/);
});

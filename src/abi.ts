import { Buffer } from 'node:buffer';

export interface AbiParameter {
  name?: string;
  type: string;
}

export interface AbiFunction {
  type: 'function';
  name: string;
  inputs: AbiParameter[];
  outputs?: AbiParameter[];
  stateMutability?: string;
}

export interface TypeNode {
  base: string;
  child?: TypeNode;
  length?: number;
}

interface EncodedValue {
  dynamic: boolean;
  data: Uint8Array;
}

const MASK = (1n << 64n) - 1n;

const ROUND_CONSTANTS = [
  0x0000000000000001n,
  0x0000000000008082n,
  0x800000000000808an,
  0x8000000080008000n,
  0x000000000000808bn,
  0x0000000080000001n,
  0x8000000080008081n,
  0x8000000000008009n,
  0x000000000000008an,
  0x0000000000000088n,
  0x0000000080008009n,
  0x000000008000000an,
  0x000000008000808bn,
  0x800000000000008bn,
  0x8000000000008089n,
  0x8000000000008003n,
  0x8000000000008002n,
  0x8000000000000080n,
  0x000000000000800an,
  0x800000008000000an,
  0x8000000080008081n,
  0x8000000000008080n,
  0x0000000080000001n,
  0x8000000080008008n
];

const ROTATIONS = [
  0, 1, 62, 28, 27,
  36, 44, 6, 55, 20,
  3, 10, 43, 25, 39,
  41, 45, 15, 21, 8,
  18, 2, 61, 56, 14
];

function rotl(value: bigint, shift: number): bigint {
  if (shift === 0) return value;
  const amount = BigInt(shift);
  return ((value << amount) | (value >> (64n - amount))) & MASK;
}

function keccakF(state: bigint[]): void {
  const c = new Array<bigint>(5).fill(0n);
  const b = new Array<bigint>(25).fill(0n);
  for (let round = 0; round < 24; round++) {
    for (let x = 0; x < 5; x++) {
      c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      const d = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1);
      for (let y = 0; y < 5; y++) {
        state[x + 5 * y] ^= d;
      }
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const index = x + 5 * y;
        const nextX = y;
        const nextY = (2 * x + 3 * y) % 5;
        b[nextX + 5 * nextY] = rotl(state[index], ROTATIONS[index]);
      }
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const index = x + 5 * y;
        state[index] = b[index] ^ ((~b[(x + 1) % 5 + 5 * y] & MASK) & b[(x + 2) % 5 + 5 * y]);
      }
    }
    state[0] ^= ROUND_CONSTANTS[round];
  }
}

function readLane(bytes: Uint8Array, offset: number): bigint {
  let lane = 0n;
  for (let index = 0; index < 8; index++) {
    lane |= BigInt(bytes[offset + index]) << BigInt(8 * index);
  }
  return lane;
}

export function keccak256(input: Uint8Array): string {
  const rate = 136;
  const paddedLength = Math.ceil((input.length + 1) / rate) * rate;
  const padded = new Uint8Array(paddedLength);
  padded.set(input);
  padded[input.length] ^= 0x01;
  padded[paddedLength - 1] ^= 0x80;
  const state = new Array<bigint>(25).fill(0n);
  for (let offset = 0; offset < padded.length; offset += rate) {
    for (let lane = 0; lane < rate / 8; lane++) {
      state[lane] ^= readLane(padded, offset + lane * 8);
    }
    keccakF(state);
  }
  const out = new Uint8Array(32);
  for (let lane = 0; lane < 4; lane++) {
    let value = state[lane];
    for (let index = 0; index < 8; index++) {
      out[lane * 8 + index] = Number(value & 0xffn);
      value >>= 8n;
    }
  }
  return Buffer.from(out).toString('hex');
}

function word(value: bigint): Uint8Array {
  if (value < 0n) throw new Error('word value must be non-negative');
  const out = new Uint8Array(32);
  let current = value;
  for (let index = 31; index >= 0; index--) {
    out[index] = Number(current & 0xffn);
    current >>= 8n;
  }
  if (current !== 0n) throw new Error('word overflow');
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function padRight(bytes: Uint8Array): Uint8Array {
  const length = Math.ceil(bytes.length / 32) * 32;
  const out = new Uint8Array(length);
  out.set(bytes);
  return out;
}

function hexToBytes(value: string): Uint8Array {
  const clean = value.startsWith('0x') || value.startsWith('0X') ? value.slice(2) : value;
  if (clean.length % 2 !== 0) throw new Error('hex value must have an even length');
  if (!/^[0-9a-fA-F]*$/.test(clean)) throw new Error('invalid hex value');
  const out = new Uint8Array(clean.length / 2);
  for (let index = 0; index < out.length; index++) {
    out[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
  }
  return out;
}

function dynamicBytes(bytes: Uint8Array): EncodedValue {
  return { dynamic: true, data: concat([word(BigInt(bytes.length)), padRight(bytes)]) };
}

export function parseType(type: string): TypeNode {
  const match = /^(.*)\[([0-9]*)\]$/.exec(type);
  if (match) {
    return {
      base: 'array',
      child: parseType(match[1]),
      length: match[2] === '' ? undefined : Number(match[2])
    };
  }
  return { base: type };
}

function encodeValue(node: TypeNode, value: unknown): EncodedValue {
  if (node.base === 'array') {
    if (!Array.isArray(value)) throw new Error('expected array value');
    const child = node.child;
    if (!child) throw new Error('array type is missing an element type');
    if (node.length !== undefined && value.length !== node.length) {
      throw new Error(`expected ${node.length} array items`);
    }
    const encoded = encodeSequence(value.map(() => child), value);
    if (node.length === undefined) {
      return { dynamic: true, data: concat([word(BigInt(value.length)), encoded.data]) };
    }
    return { dynamic: encoded.dynamic, data: encoded.data };
  }
  if (node.base === 'string') {
    return dynamicBytes(Buffer.from(String(value), 'utf8'));
  }
  if (node.base === 'bytes') {
    const bytes = typeof value === 'string' && value.startsWith('0x') ? hexToBytes(value) : Buffer.from(String(value), 'utf8');
    return dynamicBytes(bytes);
  }
  if (node.base === 'bool') {
    const truthy = value === true || value === 'true' || value === '1';
    return { dynamic: false, data: word(truthy ? 1n : 0n) };
  }
  if (node.base === 'address') {
    const clean = String(value).replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]{1,40}$/.test(clean)) throw new Error('invalid address');
    return { dynamic: false, data: word(BigInt(`0x${clean.padStart(40, '0')}`)) };
  }
  if (/^uint[0-9]*$/.test(node.base)) {
    const bits = node.base === 'uint' ? 256 : Number(node.base.slice(4));
    if (!Number.isInteger(bits) || bits < 8 || bits > 256 || bits % 8 !== 0) {
      throw new Error(`invalid integer type: ${node.base}`);
    }
    const number = BigInt(String(value));
    if (number < 0n || number >= (1n << BigInt(bits))) {
      throw new Error(`value out of range for ${node.base}`);
    }
    return { dynamic: false, data: word(number) };
  }
  if (/^int[0-9]*$/.test(node.base)) {
    const bits = node.base === 'int' ? 256 : Number(node.base.slice(3));
    if (!Number.isInteger(bits) || bits < 8 || bits > 256 || bits % 8 !== 0) {
      throw new Error(`invalid integer type: ${node.base}`);
    }
    let number = BigInt(String(value));
    const limit = 1n << BigInt(bits - 1);
    if (number < -limit || number >= limit) {
      throw new Error(`value out of range for ${node.base}`);
    }
    if (number < 0n) number = (1n << BigInt(bits)) + number;
    return { dynamic: false, data: word(number) };
  }
  if (/^bytes[0-9]+$/.test(node.base)) {
    const size = Number(node.base.slice(5));
    if (!Number.isInteger(size) || size < 1 || size > 32) {
      throw new Error(`invalid fixed bytes type: ${node.base}`);
    }
    const bytes = hexToBytes(String(value));
    if (bytes.length > size) throw new Error(`value too long for ${node.base}`);
    const out = new Uint8Array(32);
    out.set(bytes);
    return { dynamic: false, data: out };
  }
  throw new Error(`unsupported type: ${node.base}`);
}

function encodeSequence(nodes: TypeNode[], values: unknown[]): EncodedValue {
  if (nodes.length !== values.length) {
    throw new Error(`expected ${nodes.length} arguments, got ${values.length}`);
  }
  const encoded = nodes.map((node, index) => encodeValue(node, values[index]));
  const headLength = encoded.reduce((sum, item) => sum + (item.dynamic ? 32 : item.data.length), 0);
  const head = new Uint8Array(headLength);
  const tails: Uint8Array[] = [];
  let headOffset = 0;
  let tailOffset = 0;
  for (const item of encoded) {
    if (item.dynamic) {
      head.set(word(BigInt(headLength + tailOffset)), headOffset);
      headOffset += 32;
      tails.push(item.data);
      tailOffset += item.data.length;
    } else {
      head.set(item.data, headOffset);
      headOffset += item.data.length;
    }
  }
  return { dynamic: encoded.some((item) => item.dynamic), data: concat([head, ...tails]) };
}

function isAbiFunction(item: unknown): item is AbiFunction {
  if (typeof item !== 'object' || item === null) return false;
  const candidate = item as { type?: unknown; name?: unknown; inputs?: unknown };
  return candidate.type === 'function' && typeof candidate.name === 'string' && Array.isArray(candidate.inputs);
}

export function parseAbi(source: string): AbiFunction[] {
  const parsed: unknown = JSON.parse(source);
  const items = Array.isArray(parsed) ? parsed : (parsed as { abi?: unknown }).abi;
  if (!Array.isArray(items)) throw new Error('ABI must be an array or contain an abi array');
  return items.filter(isAbiFunction);
}

export function findFunction(abi: AbiFunction[], name: string, argCount?: number): AbiFunction {
  const matches = abi.filter((fn) => fn.name === name);
  if (matches.length === 0) throw new Error(`function not found: ${name}`);
  if (argCount !== undefined) {
    const exact = matches.find((fn) => fn.inputs.length === argCount);
    if (exact) return exact;
  }
  return matches[0];
}

export function encodeFunctionCall(fn: AbiFunction, args: unknown[]): string {
  const signature = `${fn.name}(${fn.inputs.map((input) => input.type).join(',')})`;
  const selector = keccak256(Buffer.from(signature, 'utf8')).slice(0, 8);
  const nodes = fn.inputs.map((input) => parseType(input.type));
  const encoded = encodeSequence(nodes, args);
  return `0x${selector}${Buffer.from(encoded.data).toString('hex')}`;
}

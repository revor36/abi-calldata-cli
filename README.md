# abi-calldata-cli

`abi-calldata-cli` turns a JSON ABI function entry and a short argument list into EVM calldata. It runs on Node 22 with built-in TypeScript stripping and no package dependencies.

## Quick start

```sh
node --experimental-strip-types src/cli.ts fixtures/erc20.json transfer --args 0xabc,100
```

The command prints a single `0x` calldata string.

## Arguments and flags

```text
abienc <abi.json> <function> [--args value1,value2]
```

| Flag | Required | Meaning |
| --- | --- | --- |
| `<abi.json>` | yes | Path to a JSON ABI array or an object with an `abi` array. |
| `<function>` | yes | Function name to encode. Overloads are chosen by argument count. |
| `--args` | no | Comma-separated argument values. Use `--args=` for an empty prefix. |
| `--help` | no | Print usage and exit with status 0. |

Values are interpreted from the ABI type:

- `address` accepts `0x`-prefixed hex and left-pads to 20 bytes.
- `uint*` and `int*` accept decimal strings.
- `bool` accepts `true`, `false`, `1`, or `0`.
- `bytes` and `string` accept UTF-8 text; `bytes` also accepts `0x` hex.
- `bytesN` accepts `0x` hex and right-pads to N bytes.
- Arrays accept a JSON array string, such as `--args '[1,2]'`.

## Sample input

```sh
node --experimental-strip-types src/cli.ts fixtures/erc20.json transfer --args 0xabc,100
```

```text
0xa9059cbb0000000000000000000000000000000000000000000000000000000000000abc0000000000000000000000000000000000000000000000000000000000000064
```

The first four bytes are the selector for `transfer(address,uint256)`. The remaining words are the ABI-encoded arguments.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Calldata written to stdout. |
| `1` | Bad ABI, unknown function, unsupported type, or invalid value. |

## Development

```sh
npm test
npm run check
```

Tests cover the Keccak selector, ERC-20 transfer encoding, argument coercion, and dynamic tail offsets.

The encoder supports elementary ABI types and arrays. Tuples, nested arrays with mixed dynamic members, and overloads that share the same argument count are not supported yet.

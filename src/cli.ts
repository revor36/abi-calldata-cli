import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { encodeFunctionCall, findFunction, parseAbi } from './abi.ts';

function usage(): string {
  return [
    'abienc <abi.json> <function> [--args value1,value2]',
    '',
    'Examples:',
    '  abienc fixtures/erc20.json transfer --args 0xabc,100',
    '  abienc fixtures/erc20.json balanceOf --args 0xabc',
    ''
  ].join('\n');
}

function splitArgs(value: string): string[] {
  return value.split(',').map((item) => item.trim()).filter((item) => item.length > 0);
}

function parseCli(argv: string[]): { abiPath: string; fnName: string; args: string[] } {
  if (argv.length < 2) throw new Error('usage: abienc <abi.json> <function> [--args value1,value2]');
  const [abiPath, fnName, ...rest] = argv;
  const args: string[] = [];
  for (let index = 0; index < rest.length; index++) {
    const token = rest[index];
    if (token === '--args') {
      const value = rest[++index];
      if (!value) throw new Error('--args needs a value');
      args.push(...splitArgs(value));
    } else if (token.startsWith('--args=')) {
      args.push(...splitArgs(token.slice(7)));
    } else {
      args.push(token);
    }
  }
  return { abiPath, fnName, args };
}

export async function main(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv.includes('--help')) {
    process.stdout.write(usage());
    return 0;
  }
  try {
    const { abiPath, fnName, args } = parseCli(argv);
    const source = await readFile(resolve(abiPath), 'utf8');
    const abi = parseAbi(source);
    const fn = findFunction(abi, fnName, args.length);
    const calldata = encodeFunctionCall(fn, args);
    process.stdout.write(`${calldata}\n`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`abienc: ${message}\n`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = await main(process.argv.slice(2));
  process.exitCode = code;
}

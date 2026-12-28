import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHpccRuntimeFromConfig } from './runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../../adapters/stratagem/strategy-domain.ts';

function parseArgs(args: readonly string[]): { check: boolean; configPath: string } {
  let check = false;
  let configPath = process.env.HPCC_CONFIG_FILE ?? '';
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--check') check = true;
    else if (args[i] === '--config') {
      const next = args[i + 1];
      if (!next) throw new Error('--config requires a path');
      configPath = next;
      i += 1;
    } else throw new Error(`unknown argument: ${args[i]}`);
  }
  if (!check) throw new Error('use --check to validate and initialize the runtime');
  if (!configPath.trim()) throw new Error('configuration path is required via --config or HPCC_CONFIG_FILE');
  return { check, configPath };
}

export async function runApplicationCli(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  try {
    const parsed = parseArgs(args);
    const configPath = resolve(parsed.configPath);
    const config = JSON.parse(await readFile(configPath, 'utf8')) as unknown;
    const runtime = createHpccRuntimeFromConfig(config, (text) => Math.ceil(text.length / 4), undefined, STRATAGEM_STRATEGY_DOMAIN);
    process.stdout.write(`${JSON.stringify(runtime.health())}\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'runtime initialization failed';
    process.stderr.write(`HPCC startup failed: ${message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await runApplicationCli();
}

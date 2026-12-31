import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHpccRuntimeFromConfig } from './runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../../adapters/stratagem/strategy-domain.ts';
import { OperationalApplication } from './operational.ts';
import { loadDotEnv } from './config.ts';

function parseArgs(args: readonly string[]): { check: boolean; once: boolean; configPath: string; durationMs?: number } {
  let check = false;
  let once = false;
  let configPath = process.env.HPCC_CONFIG_FILE ?? '';
  let durationMs: number | undefined;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--check') check = true;
    else if (args[i] === '--once') once = true;
    else if (args[i] === '--duration-ms') {
      const next = args[i + 1];
      if (!next || !/^\d+$/.test(next)) throw new Error('--duration-ms requires a non-negative integer');
      durationMs = Number(next);
      i += 1;
    }
    else if (args[i] === '--config') {
      const next = args[i + 1];
      if (!next) throw new Error('--config requires a path');
      configPath = next;
      i += 1;
    } else throw new Error(`unknown argument: ${args[i]}`);
  }
  return { check, once, configPath, durationMs };
}

export async function runApplicationCli(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  try {
    await loadDotEnv();
    const parsed = parseArgs(args);
    if (!parsed.check) {
      const application = new OperationalApplication({
        ...(parsed.configPath.trim() ? { configPath: parsed.configPath } : {}),
        log: (text) => process.stdout.write(`${text}\n`),
      });
      await application.start();
      if (parsed.once) {
        if (parsed.durationMs !== undefined && parsed.durationMs > 0) await new Promise((resolveDelay) => setTimeout(resolveDelay, parsed.durationMs));
        await application.stop('controlled one-shot termination');
        return;
      }
      const stop = (signal: string) => { void application.stop(`${signal} received`); };
      process.once('SIGINT', () => stop('SIGINT'));
      process.once('SIGTERM', () => stop('SIGTERM'));
      await new Promise<void>((resolveWait) => {
        const poll = setInterval(() => { if (application.getStatus().state === 'STOPPED') { clearInterval(poll); resolveWait(); } }, 25);
      });
      return;
    }
    if (!parsed.configPath.trim()) throw new Error('configuration path is required via --config or HPCC_CONFIG_FILE');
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

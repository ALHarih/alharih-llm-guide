#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawnSync } from 'node:child_process';

const baseUrl = 'https://alharih.com/api/llm/v1';
const configRoot = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'alharih', 'llm');
const keyName = 'ALHARIH_API_KEY';
const tools = [
  ['OpenClaw', 'openclaw', 'Automatic provider setup; requires the OpenClaw CLI.'],
  ['Hermes Agent', 'hermes', 'Automatic named-provider setup; requires the Hermes CLI.'],
  ['Kilo Code', 'kilo', 'Guided provider fields; save through Kilo’s settings so its secret storage remains in control.'],
  ['Visual Studio Code', 'code', 'Guided Custom Endpoint setup; save the key through VS Code’s provider UI.'],
  ['Claude Code', 'claude', 'Requires an Anthropic Messages adapter; ALHarih currently exposes Chat Completions.'],
  ['Codex CLI', 'codex', 'Requires a Responses API adapter; ALHarih currently exposes Chat Completions.'],
  ['Antigravity CLI', 'agy', 'Requires a Gemini-compatible API adapter; ALHarih currently exposes Chat Completions.'],
];

function linePrompt(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return rl.question(prompt).finally(() => rl.close());
}

async function hiddenPrompt(prompt) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Run setup from an interactive terminal so the API key can be entered without echo.');
  }
  process.stdout.write(prompt);
  process.stdin.setEncoding('utf8');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  let value = '';
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      process.stdin.off('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      error ? reject(error) : resolve(value);
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') return finish(new Error('Setup cancelled.'));
        if (ch === '\r' || ch === '\n') return finish();
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}

function quoteBash(value) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

async function secureFile(filePath, contents) {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  await fs.promises.writeFile(filePath, contents, { mode: 0o600 });
  if (process.platform !== 'win32') {
    await fs.promises.chmod(filePath, 0o600);
    await fs.promises.chmod(path.dirname(filePath), 0o700);
    return;
  }
  const identity = `${process.env.USERDOMAIN || ''}\\${process.env.USERNAME || os.userInfo().username}`.replace(/^\\/, '');
  const acl = spawnSync('icacls.exe', [filePath, '/inheritance:r', '/grant:r', `${identity}:(F)`], { encoding: 'utf8', windowsHide: true });
  if (acl.status !== 0) throw new Error('Could not restrict the credential file to the current Windows account.');
}

async function persistShellEnvironment(apiKey, model) {
  await fs.promises.mkdir(configRoot, { recursive: true, mode: 0o700 });
  const envFile = path.join(configRoot, process.platform === 'win32' ? 'llm-env.ps1' : 'llm.env');
  if (process.platform === 'win32') {
    const safe = apiKey.replaceAll("'", "''");
    const content = `$env:ALHARIH_API_KEY = '${safe}'\n$env:ALHARIH_MODEL = '${model}'\n`;
    await secureFile(envFile, content);
    const profiles = ['PowerShell', 'WindowsPowerShell'].map((folder) => path.join(os.homedir(), 'Documents', folder, 'profile.ps1'));
    const loader = `. '${envFile.replaceAll("'", "''")}'`;
    for (const profile of profiles) {
      await fs.promises.mkdir(path.dirname(profile), { recursive: true });
      const profileText = await fs.promises.readFile(profile, 'utf8').catch(() => '');
      if (!profileText.includes(loader)) await fs.promises.appendFile(profile, `\n# ALHarih LLM environment\n${loader}\n`, 'utf8');
      await secureFile(profile, await fs.promises.readFile(profile, 'utf8'));
    }
  } else {
    const content = [
      `export ALHARIH_API_KEY=${quoteBash(apiKey)}`,
      `export ALHARIH_MODEL=${quoteBash(model)}`,
      '',
    ].join('\n');
    await secureFile(envFile, content);
    for (const profile of ['.bashrc', '.zshrc'].map((name) => path.join(os.homedir(), name))) {
      const existing = await fs.promises.readFile(profile, 'utf8').catch(() => '');
      const loader = `source ${quoteBash(envFile)}`;
      if (!existing.includes(loader)) {
        await fs.promises.mkdir(path.dirname(profile), { recursive: true, mode: 0o700 });
        await fs.promises.appendFile(profile, `\n# ALHarih LLM environment\n${loader}\n`, 'utf8');
        await fs.promises.chmod(profile, 0o600);
      }
    }
  }
  process.env.ALHARIH_API_KEY = apiKey;
  return envFile;
}

function commandExists(command) {
  const finder = process.platform === 'win32' ? 'where.exe' : 'which';
  return spawnSync(finder, [command], { stdio: 'ignore', windowsHide: true }).status === 0;
}

function run(command, args, options = {}) {
  if (process.platform === 'win32') {
    const env = { ...process.env };
    const argNames = args.map((value, index) => {
      const name = `ALHARIH_SETUP_ARG_${index}`;
      env[name] = String(value);
      return `$env:${name}`;
    });
    const script = `$ErrorActionPreference='Stop'; $cmd=Get-Command '${command}' -ErrorAction Stop; $argv=@(${argNames.join(',')}); & $cmd.Source @argv; exit $LASTEXITCODE`;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { encoding: 'utf8', windowsHide: true, env, ...options });
  }
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, ...options });
  return result;
}

async function chooseTools() {
  console.log('\nChoose the tools you use (comma-separated numbers, or "all"):\n');
  tools.forEach(([name, _command, description], i) => console.log(`  ${i + 1}. ${name} — ${description}`));
  const answer = (await linePrompt('\nYour choices: ')).trim().toLowerCase();
  if (answer === 'all') return tools.map((_, i) => i);
  const indices = [...new Set(answer.split(/[ ,]+/).filter(Boolean).map((n) => Number(n) - 1))];
  if (!indices.length || indices.some((i) => !Number.isInteger(i) || i < 0 || i >= tools.length)) {
    throw new Error('Choose one or more listed numbers, or enter "all".');
  }
  return indices;
}

async function installOpenClaw(model, makeDefault) {
  if (!commandExists('openclaw')) {
    console.log('OpenClaw CLI was not found. Install OpenClaw, then rerun this setup to apply its profile.');
    return;
  }
  const keyFile = path.join(configRoot, 'openclaw-api-key');
  const previousKey = await fs.promises.readFile(keyFile).catch((error) => { if (error.code === 'ENOENT') return null; throw error; });
  const restoreKey = async () => {
    if (previousKey) await secureFile(keyFile, previousKey);
    else await fs.promises.rm(keyFile, { force: true });
  };
  await secureFile(keyFile, process.env.ALHARIH_API_KEY);
  const patchFile = path.join(configRoot, 'openclaw.patch.json5');
  const modelRef = `alharih/${model}`;
  const patch = {
    secrets: { providers: { alharih_key_file: { source: 'file', path: keyFile, mode: 'singleValue' } } },
    models: {
      mode: 'merge',
      providers: {
        alharih: {
          name: 'ALHarih',
          baseUrl,
          api: 'openai-completions',
          apiKey: { source: 'file', provider: 'alharih_key_file', id: 'value' },
          models: [{ id: model, name: `ALHarih ${model}`, input: ['text'], reasoning: false, contextWindow: 32768, maxTokens: 4096, cost: { input: 7, output: 35, cacheRead: 0, cacheWrite: 0 } }],
        },
      },
    },
  };
  if (makeDefault) patch.agents = { defaults: { models: { [modelRef]: {} }, model: { primary: modelRef } } };
  await fs.promises.writeFile(patchFile, `${JSON.stringify(patch, null, 2)}\n`, { mode: 0o600 });
  const preview = run('openclaw', ['config', 'patch', '--file', patchFile, '--dry-run']);
  if (preview.stdout) process.stdout.write(preview.stdout);
  if (preview.status !== 0) {
    await restoreKey();
    console.log(`OpenClaw preview was rejected; no provider configuration was applied. Review the CLI output and patch at ${patchFile}`);
    if (preview.stderr) process.stderr.write(preview.stderr);
    return;
  }
  const accepted = (await linePrompt(`OpenClaw preview is valid. Apply the ALHarih provider${makeDefault ? ' and make it the default' : ''}? [y/N] `)).trim().toLowerCase();
  if (accepted !== 'y' && accepted !== 'yes') {
    await restoreKey();
    console.log(`OpenClaw changes were not applied. Preview file: ${patchFile}`);
    return;
  }
  const applied = run('openclaw', ['config', 'patch', '--file', patchFile]);
  if (applied.status !== 0) {
    await restoreKey();
    console.log('OpenClaw did not apply the patch. Its current config was left to the OpenClaw CLI to manage.');
    if (applied.stderr) process.stderr.write(applied.stderr);
    return;
  }
  if (applied.stdout) process.stdout.write(applied.stdout);
  console.log(`OpenClaw is configured${makeDefault ? ' with ALHarih as the default' : ''}.`);
}

async function installHermes(model, makeDefault) {
  if (!commandExists('hermes')) {
    console.log('Hermes CLI was not found. Install Hermes Agent, then rerun this setup to apply its profile.');
    return;
  }
  const home = os.homedir();
  const hermesDir = path.join(home, '.hermes');
  const envPath = path.join(hermesDir, '.env');
  const entries = [
    ['providers.alharih.api', baseUrl],
    ['providers.alharih.key_env', keyName],
    ['providers.alharih.transport', 'chat_completions'],
    ['providers.alharih.default_model', model],
  ];
  if (makeDefault) entries.push(['model.provider', 'custom:alharih'], ['model.default', model]);
  const backup = path.join(configRoot, `hermes-config-${Date.now()}.yaml.bak`);
  const configPath = path.join(hermesDir, 'config.yaml');
  await fs.promises.mkdir(hermesDir, { recursive: true, mode: 0o700 });
  const originalConfig = await fs.promises.readFile(configPath).catch((error) => { if (error.code === 'ENOENT') return null; throw error; });
  if (originalConfig) await fs.promises.writeFile(backup, originalConfig, { mode: 0o600 });
  await fs.promises.mkdir(configRoot, { recursive: true, mode: 0o700 });
  for (const [setting, value] of entries) {
    const result = run('hermes', ['config', 'set', setting, value]);
    if (result.status !== 0) {
      if (originalConfig) await secureFile(configPath, originalConfig);
      else await fs.promises.rm(configPath, { force: true });
      console.log(`Hermes stopped while setting ${setting}; its configuration was restored. ${originalConfig ? `Backup: ${backup}` : 'No prior Hermes config existed.'}`);
      if (result.stderr) process.stderr.write(result.stderr);
      return;
    }
  }
  await fs.promises.mkdir(hermesDir, { recursive: true, mode: 0o700 });
  const existing = await fs.promises.readFile(envPath, 'utf8').catch(() => '');
  const kept = existing.split(/\r?\n/).filter((line) => !/^\s*ALHARIH_API_KEY\s*=/.test(line));
  const secretLine = `${keyName}=${JSON.stringify(process.env.ALHARIH_API_KEY)}`;
  await secureFile(envPath, `${[...kept.filter(Boolean), secretLine].join('\n')}\n`);
  console.log(`Hermes Agent is configured${makeDefault ? ' with ALHarih as the default' : ''}. API key is stored in its private .env file.`);
}

function printGuidedSetup(name, model, makeDefault) {
  const defaultLine = makeDefault ? '  Then select this model as the default in the model picker.\n' : '';
  console.log(`\n${name} setup:`);
  if (name === 'Kilo Code') {
    console.log(`  Settings → Providers → Custom provider → OpenAI Compatible\n  Provider ID: alharih\n  Base URL: ${baseUrl}\n  Model ID: ${model}\n  Key: use {env:ALHARIH_API_KEY} in trusted global kilo.jsonc, or enter the key in Kilo's provider form.`);
    if (defaultLine) console.log(defaultLine.trim());
    console.log('  Kilo stores provider settings in its global config. Do not add the key to a project config file.');
  } else if (name === 'Visual Studio Code') {
    console.log(`  Chat: Manage Language Models → Add Models → Custom Endpoint\n  API type: Chat Completions\n  Endpoint: ${baseUrl}\n  Model ID: ${model}\n  Output limit: 4096 tokens; tool calling: enabled; images: unsupported.\n  API key: enter it in VS Code's provider dialog; VS Code saves the credential with the provider.`);
    if (defaultLine) console.log(defaultLine.trim());
  } else if (name === 'Claude Code') {
    console.log('  Direct configuration is unavailable: Claude Code needs Anthropic Messages. Changing ANTHROPIC_BASE_URL alone will not translate the protocol.');
  } else if (name === 'Codex CLI') {
    console.log('  Direct configuration is unavailable: Codex custom providers use Responses, which ALHarih does not expose yet.');
  } else if (name === 'Antigravity CLI') {
    console.log('  Direct configuration is unavailable: Antigravity needs a Gemini-compatible API, which ALHarih does not expose yet.');
  }
}

async function main() {
  console.log('ALHarih LLM setup — choose the tools you want to configure.');
  const selected = await chooseTools();
  const apiKey = (await hiddenPrompt('\nEnter an ALHarih inference API key (input hidden): ')).trim();
  if (!apiKey) throw new Error('No API key entered.');

  let response;
  try {
    response = await fetch(`${baseUrl}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error('Could not reach the ALHarih models endpoint. No configuration was changed.');
  }
  if (!response.ok) throw new Error(`The key was not accepted by the ALHarih models endpoint (HTTP ${response.status}). No configuration was changed.`);
  const payload = await response.json();
  const modelIds = Array.isArray(payload.data) ? payload.data.map((item) => item?.id).filter((id) => typeof id === 'string') : [];
  if (!modelIds.length) throw new Error('The models endpoint returned no selectable models. No configuration was changed.');
  console.log('\nAvailable models:');
  modelIds.forEach((id, index) => console.log(`  ${index + 1}. ${id}`));
  const answer = (await linePrompt(`Choose a model [1]: `)).trim();
  const index = answer ? Number(answer) - 1 : 0;
  if (!Number.isInteger(index) || index < 0 || index >= modelIds.length) throw new Error('Choose one of the listed model numbers.');
  const model = modelIds[index];
  if (!/^[A-Za-z0-9._:/-]+$/.test(model)) throw new Error('The selected model ID contains characters unsupported by the setup tool. No configuration was changed.');
  const makeDefault = (await linePrompt('Make ALHarih the default model in selected compatible tools? [y/N] ')).trim().toLowerCase();
  const useAsDefault = makeDefault === 'y' || makeDefault === 'yes';

  const envFile = await persistShellEnvironment(apiKey, model);
  process.env.ALHARIH_API_KEY = apiKey;
  console.log(`\nKey validated and saved in your user config at ${envFile}.`);
  console.log('The key is kept out of the terminal output and passed to supported clients through private key files or environment references.');

  for (const index of selected) {
    const [name, command] = tools[index];
    if (name === 'OpenClaw') await installOpenClaw(model, useAsDefault);
    else if (name === 'Hermes Agent') await installHermes(model, useAsDefault);
    else printGuidedSetup(name, model, useAsDefault);
  }
  console.log('\nRerun this command to change the selected tools or switch models. Existing unrelated provider entries are preserved.');
}

main().catch((error) => {
  console.error(`Setup stopped: ${error.message}`);
  process.exitCode = 1;
});

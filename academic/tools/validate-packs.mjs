import { readFile, readdir } from 'node:fs/promises';
import { basename } from 'node:path';
import { validateBlueprint, validatePack } from '../engine.js';

const bundled = new URL('../packs/', import.meta.url);
const args = process.argv.slice(2);
const usage = `Usage:
  node academic/tools/validate-packs.mjs [pack.json ...]
  node academic/tools/validate-packs.mjs --blueprint pack.json blueprint.json`;

function label(path) {
  return basename(path instanceof URL ? path.pathname : path);
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new Error(`${label(path)}: ${error.message}`);
  }
}

async function checkPack(path) {
  const input = await readJson(path);
  try {
    const pack = validatePack(input);
    console.log(`${label(path)}: ${pack.id} v${pack.version}, ${pack.topics.length} topics, ${pack.challenges.length} questions, ${pack.cases.length} cases, ${pack.puzzles?.length ?? 0} puzzles`);
    return pack;
  } catch (error) {
    throw new Error(`${label(path)}: ${error.message}`);
  }
}

async function run() {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return;
  }
  if (args[0] === '--blueprint' && args.length === 3) {
    const pack = await checkPack(args[1]);
    const blueprint = await readJson(args[2]);
    try {
      validateBlueprint(pack, blueprint);
      console.log(`${label(args[2])}: valid for ${pack.id}`);
    } catch (error) {
      throw new Error(`${label(args[2])}: ${error.message}`);
    }
    return;
  }
  if (args.some(arg => arg.startsWith('-'))) throw new Error(usage);
  const paths = args.length ? args : (await readdir(bundled))
    .filter(name => name.endsWith('.json')).sort().map(name => new URL(name, bundled));
  if (!paths.length) throw new Error('No JSON content packs found.');
  for (const path of paths) {
    try {
      await checkPack(path);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}

try {
  await run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

#!/usr/bin/env node
/**
 * Validate this repository's skill and the manifests that publish it:
 *  - skills/microfrontends/SKILL.md has frontmatter whose `name` matches its directory,
 *    a description within the 1024-char limit installers enforce, and a real body
 *  - every references/... file a SKILL.md points at exists
 *  - .claude-plugin/plugin.json and marketplace.json parse, and agree on the name
 *  - every relative link in README.md resolves
 * Exit code 1 on any failure (CI-friendly).
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const PLUGIN = 'microfrontends';
const SKILLS_DIR = join(ROOT, 'skills');

const problems = [];

/**
 * Read a JSON file, recording a problem rather than throwing when it is missing or malformed.
 *
 * @param {string} path repo-relative path to the file.
 * @returns {object | null} the parsed value, or null when it could not be read.
 */
function readJson(path) {
  if (!existsSync(join(ROOT, path))) {
    problems.push(`${path}: missing`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
  } catch (err) {
    problems.push(`${path}: invalid JSON (${err.message})`);
    return null;
  }
}

const skills = existsSync(SKILLS_DIR)
  ? readdirSync(SKILLS_DIR).filter((d) => statSync(join(SKILLS_DIR, d)).isDirectory())
  : [];
if (!skills.includes(PLUGIN)) problems.push(`skills/${PLUGIN}: the skill is missing`);

for (const skill of skills) {
  const where = `skills/${skill}/SKILL.md`;
  const file = join(SKILLS_DIR, skill, 'SKILL.md');
  if (!existsSync(file)) {
    problems.push(`${where}: missing`);
    continue;
  }
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(readFileSync(file, 'utf8'));
  if (!match) {
    problems.push(`${where}: missing frontmatter block`);
    continue;
  }
  const fields = {};
  for (const line of match[1].split('\n')) {
    const kv = /^([A-Za-z][\w-]*):(.*)$/.exec(line);
    if (kv) fields[kv[1]] = kv[2].trim();
  }
  if (fields.name !== skill)
    problems.push(`${where}: name "${fields.name}" does not match directory "${skill}"`);
  if (!fields.description) problems.push(`${where}: missing "description"`);
  else if (fields.description.length > 1024)
    problems.push(`${where}: description exceeds 1024 characters (${fields.description.length})`);
  if (match[2].trim().length < 100) problems.push(`${where}: body looks empty`);

  // Files the skill sends the agent to: a moved file stays invisible until a run follows the link.
  for (const [, path] of match[2].matchAll(/`(references\/[\w.-]+\.md)`/g)) {
    if (!existsSync(join(dirname(file), path)))
      problems.push(`${where}: points at "${path}", which does not exist`);
  }
}

// The manifests: one malformed field breaks every install, and breaks it silently.
const plugin = readJson('.claude-plugin/plugin.json');
if (plugin) {
  if (plugin.name !== PLUGIN)
    problems.push(`.claude-plugin/plugin.json: "name" must be "${PLUGIN}"`);
  if (!plugin.description) problems.push('.claude-plugin/plugin.json: missing "description"');
  // Without a version Claude Code uses the commit SHA, so every push reaches installed users.
  if (plugin.version)
    problems.push('.claude-plugin/plugin.json: remove "version" (it pins installs)');
  if (!plugin.author?.name) problems.push('.claude-plugin/plugin.json: missing "author.name"');
}

const marketplace = readJson('.claude-plugin/marketplace.json');
if (marketplace) {
  if (!marketplace.owner?.name)
    problems.push('.claude-plugin/marketplace.json: missing "owner.name"');
  const entry = (marketplace.plugins ?? []).find((candidate) => candidate.name === PLUGIN);
  if (!entry) problems.push(`.claude-plugin/marketplace.json: no plugin entry named "${PLUGIN}"`);
  else if (entry.source !== './')
    problems.push(
      `.claude-plugin/marketplace.json: plugin "${PLUGIN}" source must be "./" (this repo is the plugin)`
    );
}

if (existsSync(join(ROOT, 'README.md'))) {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  for (const [, target] of readme.matchAll(/]\(([^)]+)\)/g)) {
    if (/^(https?:|#|mailto:)/.test(target)) continue;
    if (!existsSync(join(ROOT, target.split('#')[0])))
      problems.push(`README.md: link "${target}" does not resolve`);
  }
}

if (problems.length > 0) {
  console.error('Skill verification failed:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`Plugin "${PLUGIN}" valid: ${skills.length} skill, manifests, README links.`);

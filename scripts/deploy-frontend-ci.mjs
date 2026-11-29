import assert from 'node:assert/strict';
import { readFileSync, appendFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';

assert.equal(process.env.GITHUB_ACTIONS, 'true', 'This helper is for GitHub-hosted Linux runners; use deploy-frontend.ps1 locally.');
assert.equal(process.platform, 'linux');
const hosting = JSON.parse(readFileSync('.local-tools/ci-hosting.json', 'utf8'));
let token = execFileSync('az', ['staticwebapp', 'secrets', 'list', '--name', hosting.name, '--resource-group', hosting.resourceGroup, '--query', 'properties.apiKey', '--output', 'tsv', '--only-show-errors'], { encoding: 'utf8' }).trim();
assert.ok(token, 'Could not obtain the deployment token.');
// This workflow command registers the value with GitHub's log masker.
console.log(`::add-mask::${token}`);
const deployment = spawnSync('./.local-tools/swa-cli/node_modules/.bin/swa', ['deploy', 'frontend/dist', '--env', 'production', '--no-use-keychain'], {
  env: { ...process.env, SWA_CLI_DEPLOYMENT_TOKEN: token }, stdio: 'inherit',
});
token = undefined;
if (deployment.error || deployment.status !== 0) throw new Error('Azure frontend deployment failed.');
appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\nPublished frontend: ${hosting.url}\n`);

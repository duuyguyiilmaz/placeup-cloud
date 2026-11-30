import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);

function configure(mode) {
  function required(name) {
    const value = process.env[name];
    if (!value || /[\r\n]/.test(value)) throw new Error(`Missing or invalid public CI setting: ${name}`);
    return value;
  }
  function json(path, value) { writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`); }
  function outputs(stack) { return JSON.parse(execFileSync('terraform', [`-chdir=infra/${stack}`, 'output', '-json'], { encoding: 'utf8' })); }
  function backend(stack) {
    writeFileSync(`infra/${stack}/backend.local.hcl`, Object.entries({
      storage_account_name: required('STATE_STORAGE_ACCOUNT'), container_name: 'tfstate', key: `application/${stack}.tfstate`,
      use_azuread_auth: true, use_oidc: true, use_cli: false,
      tenant_id: required('ARM_TENANT_ID'), client_id: required('ARM_CLIENT_ID'), subscription_id: required('ARM_SUBSCRIPTION_ID'),
    }).map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join('\n'));
  }

  if (mode === 'azure') {
    backend('azure');
    json('infra/azure/terraform.auto.tfvars.json', {
      tenant_id: required('ARM_TENANT_ID'), subscription_id: required('ARM_SUBSCRIPTION_ID'),
      hosting_location: required('AZURE_HOSTING_LOCATION'), resource_group_location: 'westeurope', use_cli_auth: false,
      application_owner_object_ids: [required('BOOTSTRAP_OWNER_ID'), required('AZURE_PRINCIPAL_ID')],
    });
  } else if (mode === 'aws') {
    backend('aws');
    const azure = outputs('azure');
    json('infra/aws/terraform.auto.tfvars.json', {
      aws_account_id: required('AWS_ACCOUNT_ID'), region: required('AWS_REGION'),
      entra_tenant_id: azure.tenant_id.value, entra_api_client_id: azure.api_client_id.value,
      entra_frontend_client_id: azure.frontend_client_id.value,
      cors_origins: ['http://localhost:5173', 'http://127.0.0.1:5173', azure.frontend_url.value],
    });
  } else if (mode === 'frontend') {
    const azure = outputs('azure');
    const aws = outputs('aws');
    const ga = process.env.GA_MEASUREMENT_ID || '';
    if (ga && !/^G-[A-Z0-9]{6,20}$/.test(ga)) throw new Error('Invalid public GA4 measurement ID.');
    const settings = {
      VITE_ENTRA_TENANT_ID: azure.tenant_id.value, VITE_ENTRA_CLIENT_ID: azure.frontend_client_id.value,
      VITE_ENTRA_API_SCOPE: azure.api_scope.value, VITE_API_BASE_URL: aws.api_url.value,
      VITE_GA_MEASUREMENT_ID: ga, VITE_GA_DEBUG: 'false',
    };
    writeFileSync('frontend/.env.local', Object.entries(settings).map(([key, value]) => `${key}=${value}`).join('\n'));
    mkdirSync('.local-tools', { recursive: true });
    json('.local-tools/ci-hosting.json', { url: azure.frontend_url.value, name: azure.frontend_name.value, resourceGroup: azure.frontend_resource_group.value });
  } else throw new Error('Use config-azure, config-aws or config-frontend.');
  console.log(`Prepared public ${mode} configuration; no credentials written.`);
}

async function verifyOidc() {
  const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience', 'sts.amazonaws.com');
  const response = await fetch(url, { headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` }, signal: AbortSignal.timeout(15_000) });
  assert.ok(response.ok, 'GitHub OIDC token request failed.');
  const token = (await response.json()).value;
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  const context = process.env.GITHUB_EVENT_NAME === 'pull_request' ? 'pull_request' : `ref:${process.env.GITHUB_REF}`;
  const expected = `repository_id:${process.env.GITHUB_REPOSITORY_ID}:actor_id:${process.env.GITHUB_ACTOR_ID}:${context}`;
  assert.equal(claims.sub, expected, 'OIDC subject does not match the repository/actor/context trust template.');
  assert.equal(claims.aud, 'sts.amazonaws.com');
  console.log('GitHub OIDC subject matches the immutable repository, allowed actor and workflow context.');
}

function deployFrontend() {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'This helper is for GitHub-hosted Linux runners; run the CI workflow from main for deployment.');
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
}

async function checkHosting(frontendUrl) {
  const configFile = new URL('../frontend/.env.local', import.meta.url);
  if (existsSync(configFile)) process.loadEnvFile(fileURLToPath(configFile));
  const frontend = new URL(frontendUrl || process.env.FRONTEND_URL);
  const api = new URL(process.env.VITE_API_BASE_URL);
  assert.equal(frontend.protocol, 'https:', 'The published frontend must use HTTPS.');

  async function get(url, options) {
    return fetch(url, { signal: AbortSignal.timeout(30_000), ...options });
  }

  async function verify() {
    const page = await get(frontend);
    assert.equal(page.status, 200, 'Frontend must return HTTP 200.');
    const html = await page.text();
    assert.match(html, /id="root"/, 'Expected the PlaceUp React entry point.');
    const mainAsset = /<script\b[^>]*src="([^"]+)"/.exec(html)?.[1];
    assert.ok(mainAsset, 'The frontend must reference a compiled script.');
    const script = await get(new URL(mainAsset, frontend));
    assert.equal(script.status, 200, 'The main script must load.');
    assert.match(script.headers.get('content-type'), /javascript/, 'The main script must not be an HTML fallback.');
    console.log('OK: published React page and compiled script');

    const callback = await get(new URL('/auth-redirect.html', frontend));
    assert.equal(callback.status, 200, 'Microsoft callback must load.');
    assert.match(callback.headers.get('cache-control'), /no-store/, 'Microsoft callback must not be cached.');
    assert.equal(callback.headers.get('referrer-policy'), 'no-referrer');
    const bridgeAsset = /<script\b[^>]*src="([^"]+)"/.exec(await callback.text())?.[1];
    assert.ok(bridgeAsset, 'Microsoft callback must include the redirect bridge.');
    const bridgeScript = await get(new URL(bridgeAsset, frontend));
    assert.equal(bridgeScript.status, 200);
    assert.match(bridgeScript.headers.get('content-type'), /javascript/);
    console.log('OK: Microsoft redirect bridge and privacy/cache headers');

    const health = await get(new URL('/health', api));
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'ok');
    const protectedResponse = await get(new URL('/me', api), { headers: { Origin: frontend.origin } });
    assert.equal(protectedResponse.status, 401, 'The deployed API must require authentication.');
    console.log('OK: API health and rejection of unauthenticated profile access');

    const preflight = origin => get(new URL('/me', api), {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'authorization,content-type' },
    });
    const allowed = await preflight(frontend.origin);
    assert.ok(allowed.ok, 'Published frontend preflight must succeed.');
    assert.equal(allowed.headers.get('access-control-allow-origin'), frontend.origin);
    assert.match(allowed.headers.get('access-control-allow-headers'), /authorization/i);
    assert.match(allowed.headers.get('access-control-allow-headers'), /content-type/i);
    assert.match(allowed.headers.get('access-control-allow-methods'), /PATCH/);
    const denied = await preflight('https://untrusted.invalid');
    assert.equal(denied.headers.get('access-control-allow-origin'), null, 'Unknown origins must not receive CORS permission.');
    console.log('OK: exact production CORS origin; unknown origin is excluded');
    console.log('Browser sign-in and authenticated reservations still require the account-holder check.');
  }

  for (let attempt = 1; ; attempt++) {
    try { await verify(); break; }
    catch (error) {
      // A just-published HTML page and its hashed assets can briefly propagate separately.
      // Refetch the complete page/asset pair; keep every assertion and fail if it persists.
      const transientStatus = error.code === 'ERR_ASSERTION' && error.expected === 200 && [404, 502, 503, 504].includes(error.actual);
      if (!transientStatus || attempt === 6) throw error;
      console.log(`Waiting for published hosting to settle (${attempt}/6).`);
      await delay(3000);
    }
  }
}

const command = process.argv[2];
switch (command) {
  case 'config-azure':
  case 'config-aws':
  case 'config-frontend':
    configure(command.slice(7));
    break;
  case 'verify-oidc':
    await verifyOidc();
    break;
  case 'deploy':
    deployFrontend();
    break;
  case 'check-hosting':
    await checkHosting(process.argv[3]);
    break;
  default:
    throw new Error('Use cloud.mjs config-azure, config-aws, config-frontend, verify-oidc, deploy or check-hosting [frontend_url].');
}

import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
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

const mode = process.argv[2];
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
} else throw new Error('Use ci-config.mjs azure, aws or frontend.');
console.log(`Prepared public ${mode} configuration; no credentials written.`);

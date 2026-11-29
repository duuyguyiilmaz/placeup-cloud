param(
  [string]$TerraformExecutable = 'terraform',
  [string]$SwaExecutable = 'swa'
)

$ErrorActionPreference = 'Stop'
$placeupRepository = Split-Path -Parent $PSScriptRoot
$placeupPreviousToken = $env:SWA_CLI_DEPLOYMENT_TOKEN

Push-Location $placeupRepository
try {
  $placeupAzureJson = & $TerraformExecutable '-chdir=infra/azure' output -json
  if ($LASTEXITCODE -ne 0) { throw 'Could not read the Azure Terraform outputs.' }
  $placeupAzure = $placeupAzureJson | ConvertFrom-Json
  if (-not $placeupAzure.frontend_name.value -or -not $placeupAzure.frontend_resource_group.value) {
    throw 'Apply the Azure hosting stack before deploying the frontend.'
  }

  npm.cmd --prefix frontend run build
  if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
  foreach ($placeupFile in @('index.html', 'auth-redirect.html', 'staticwebapp.config.json')) {
    if (-not (Test-Path -LiteralPath (Join-Path 'frontend/dist' $placeupFile))) {
      throw "Required frontend build file is missing: $placeupFile"
    }
  }

  # Keep the deployment credential in this process only; never print it or pass
  # it as a command argument. The CLI must not save it to the system keychain.
  $placeupToken = az staticwebapp secrets list `
    --name $placeupAzure.frontend_name.value `
    --resource-group $placeupAzure.frontend_resource_group.value `
    --query properties.apiKey --output tsv --only-show-errors
  if ($LASTEXITCODE -ne 0 -or -not $placeupToken) { throw 'Could not obtain the Azure deployment token.' }
  $env:SWA_CLI_DEPLOYMENT_TOKEN = $placeupToken.Trim()
  $placeupToken = $null

  & $SwaExecutable deploy frontend/dist --env production --no-use-keychain
  if ($LASTEXITCODE -ne 0) { throw 'Azure frontend deployment failed.' }
  Write-Output "Frontend deployment finished: $($placeupAzure.frontend_url.value)"
}
finally {
  $env:SWA_CLI_DEPLOYMENT_TOKEN = $placeupPreviousToken
  $placeupToken = $null
  Pop-Location
}

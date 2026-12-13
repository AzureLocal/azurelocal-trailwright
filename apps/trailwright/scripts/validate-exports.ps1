#Requires -Version 7.0
<#
.SYNOPSIS
    Runs the Azure Local Toolkit's infrastructure.yml validator over every .yml file in a folder and writes the findings as JSON.

.DESCRIPTION
    Uses Test-AzlInfrastructure from the toolkit's AzlInfrastructure.psm1, the function behind Test-InfrastructureFile.ps1, in one
    process (loading the module for every file would take far longer). Needs the powershell-yaml module, as the toolkit does.
    Exits 0 when no file has an error finding, 1 when one has.

.PARAMETER ToolkitRoot
    An azurelocal-toolkit checkout.

.PARAMETER Folder
    The folder with the files to check.

.EXAMPLE
    ./scripts/validate-exports.ps1 -ToolkitRoot ../../../azurelocal-toolkit -Folder ./out
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$ToolkitRoot,
    [Parameter(Mandatory)][string]$Folder
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Import-Module (Join-Path $ToolkitRoot 'scripts' 'common' 'infrastructure' 'AzlInfrastructure.psm1') -Force
$result = foreach ($file in Get-ChildItem -LiteralPath $Folder -Filter '*.yml' | Sort-Object Name) {
    [pscustomobject]@{
        file     = $file.Name
        findings = @(Test-AzlInfrastructure -Path $file.FullName | ForEach-Object { [pscustomobject]@{ id = $_.Id; severity = $_.Severity; path = $_.Path; message = $_.Message } })
    }
}
ConvertTo-Json -InputObject @($result) -Depth 5 -Compress
exit ([int]@($result | Where-Object { @($_.findings | Where-Object severity -eq 'error').Count -gt 0 }).Count -gt 0)

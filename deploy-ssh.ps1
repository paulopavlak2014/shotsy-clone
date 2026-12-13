# Deploy via SSH (sem senha no código).
#
# A senha NUNCA fica no repositório. Defina antes de rodar:
#   $env:VPS_PASSWORD = "sua-senha"        (PowerShell)
#   export VPS_PASSWORD="sua-senha"        (bash)
#
# Prefira chave SSH: ssh-keygen; ssh-copy-id root@HOST — assim o script pede
# nada e a senha deixa de existir no processo.

param(
  [string]$Target = $env:VPS_HOST,
  [string]$User = $(if ($env:VPS_USER) { $env:VPS_USER } else { 'root' }),
  [string]$RemotePath = $(if ($env:VPS_PATH) { $env:VPS_PATH } else { '/root/shotsy-clone' })
)

if (-not $Target) {
  Write-Host "Defina o host: `$env:VPS_HOST = '179.188.57.50'" -ForegroundColor Yellow
  exit 1
}

$remote = @"
cd '$RemotePath' 2>/dev/null || { cd /root && git clone https://github.com/paulopavlak2014/shotsy-clone.git shotsy-clone && cd shotsy-clone; }
git fetch origin && git reset --hard origin/master
chmod +x deploy-vps.sh
bash deploy-vps.sh
"@

$ssh = New-Object System.Diagnostics.Process
$ssh.StartInfo.FileName = 'ssh'
$ssh.StartInfo.Arguments = "-o StrictHostKeyChecking=accept-new $User@$Target `"$($remote -replace '"','\"')`""
$ssh.StartInfo.UseShellExecute = $false
$ssh.StartInfo.RedirectStandardInput = $true
$ssh.StartInfo.RedirectStandardOutput = $true
$ssh.StartInfo.RedirectStandardError = $true

$ssh.Start() | Out-Null

if ($env:VPS_PASSWORD) {
  $ssh.StandardInput.WriteLine($env:VPS_PASSWORD)
}
$ssh.StandardInput.Close()

$out = $ssh.StandardOutput.ReadToEnd()
$err = $ssh.StandardError.ReadToEnd()
$ssh.WaitForExit()

Write-Host "EXIT: $($ssh.ExitCode)"
Write-Host $out
if ($err) { Write-Host $err -ForegroundColor Red }

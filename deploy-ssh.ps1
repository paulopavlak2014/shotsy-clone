$ssh = New-Object System.Diagnostics.Process
$ssh.StartInfo.FileName = 'ssh'
$ssh.StartInfo.Arguments = 'root@179.188.57.50 "cd /root && git clone https://github.com/paulopavlak2014/shotsy-clone.git 2>/dev/null; cd shotsy-clone; git pull; bash deploy-vps.sh"'
$ssh.StartInfo.UseShellExecute = $false
$ssh.StartInfo.RedirectStandardInput = $true
$ssh.StartInfo.RedirectStandardOutput = $true
$ssh.StartInfo.RedirectStandardError = $true
$ssh.Start() | Out-Null
$ssh.StandardInput.WriteLine('P@vlak2009')
$ssh.StandardInput.Close()
$out = $ssh.StandardOutput.ReadToEnd()
$err = $ssh.StandardError.ReadToEnd()
$ssh.WaitForExit()
Write-Host "EXIT: $($ssh.ExitCode)"
Write-Host "OUT: $out"
Write-Host "ERR: $err"
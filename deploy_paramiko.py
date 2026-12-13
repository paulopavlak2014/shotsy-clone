#!/usr/bin/env python3
"""Deploy automatizado do Shotsy Clone na VPS usando paramiko."""
import sys
import time
import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import os

VPS_IP = os.environ.get("VPS_HOST", "179.188.57.50")
VPS_USER = os.environ.get("VPS_USER", "root")
# A senha nunca fica no repositório. Use variável de ambiente ou chave SSH.
VPS_PASS = os.environ.get("VPS_PASSWORD")

DEPLOY_CMD = (
    "set -e; "
    "cd /root; "
    "if [ -d shotsy-clone/.git ]; then cd shotsy-clone && git fetch origin && git reset --hard origin/master; "
    "else git clone https://github.com/paulopavlak2014/shotsy-clone.git; cd shotsy-clone; fi; "
    "chmod +x deploy-vps.sh; "
    "bash deploy-vps.sh"
)

def log(msg):
    print(f"[deploy] {msg}", flush=True)

def main():
    log(f"Conectando em {VPS_IP}...")
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    if not VPS_PASS:
        # Sem VPS_PASSWORD tenta a chave SSH do usuário; se não houver, avisa.
        try:
            ssh.connect(VPS_IP, port=22, username=VPS_USER, timeout=30, look_for_keys=True)
        except Exception:
            raise SystemExit(
                "Defina VPS_PASSWORD (variável de ambiente) ou configure uma chave SSH."
            )
    else:
        ssh.connect(VPS_IP, port=22, username=VPS_USER, password=VPS_PASS, timeout=30)
    log("Conectado!")

    # Executar deploy com streaming de saida
    log("Iniciando deploy (pode levar 5-10 minutos)...")
    stdin, stdout, stderr = ssh.exec_command(DEPLOY_CMD, timeout=900)
    stdin.channel.shutdown_write()

    exit_code = stdout.channel.recv_exit_status()
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")

    print(out, flush=True)
    if err.strip():
        print("--- STDERR ---", flush=True)
        print(err, flush=True)

    if exit_code != 0:
        log(f"Deploy falhou (exit {exit_code})")
        ssh.close()
        sys.exit(1)

    # Health check
    log("Verificando health check...")
    time.sleep(3)
    _, hout, _ = ssh.exec_command("curl -sf http://localhost/api/health || curl -sf http://localhost:3000/api/health || echo FAIL", timeout=30)
    health = hout.read().decode().strip()
    log(f"Health: {health}")

    # Credenciais
    _, cout, _ = ssh.exec_command("cat /root/shotsy-credentials.txt 2>/dev/null || echo 'sem credenciais'", timeout=15)
    print("\n=== CREDENCIAIS ===", flush=True)
    print(cout.read().decode(), flush=True)

    ssh.close()
    log("Deploy concluído!")

if __name__ == "__main__":
    main()

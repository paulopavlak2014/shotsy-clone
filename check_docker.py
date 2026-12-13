import os
import paramiko

# Sem senha no código: defina VPS_PASSWORD ou use chave SSH.
HOST = os.environ.get("VPS_HOST", "179.188.57.50")
USER = os.environ.get("VPS_USER", "root")
PASSWORD = os.environ.get("VPS_PASSWORD")

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
if PASSWORD:
    ssh.connect(HOST, username=USER, password=PASSWORD, timeout=30)
else:
    ssh.connect(HOST, username=USER, timeout=30, look_for_keys=True)

cmds = [
    "docker --version",
    "docker compose version 2>&1 || true",

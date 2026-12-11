import sys, paramiko
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect("179.188.57.50", username="root", password="P@vlak2009", timeout=30)
cmds = [
    "docker --version",
    "docker compose version 2>&1 || true",
    "docker-compose --version 2>&1 || true",
    "which docker; type docker 2>&1 || true",
    "docker compose up -d --build 2>&1 | tail -30",
]
for c in cmds:
    print(f"$ {c}")
    _, out, err = ssh.exec_command(c, timeout=120)
    print(out.read().decode("utf-8", "replace"))
    e = err.read().decode("utf-8", "replace")
    if e.strip():
        print("ERR:", e)
    print("-" * 60)
ssh.close()

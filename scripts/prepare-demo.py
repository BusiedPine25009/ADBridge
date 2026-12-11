#!/usr/bin/env python3
"""Prepare local Docker Compose demo data without printing passwords."""

import fcntl
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / "DEMO-ACCOUNTS.local.md"
ACCOUNTS = (
    ("advertiser", "Рекламодатель", "User", "Своя заявка в /requests и опубликованные площадки второго пользователя в /catalog."),
    ("publisher", "Владелец площадки", "User", "Две свои площадки в /catalog?mine=true и своя заявка в /requests."),
    ("admin", "Администратор", "Admin", "Доступ к /admin. Личные заявки других аккаунтов остаются закрытыми."),
)
PASSWORD_PATTERN = re.compile(r"^- Пароль: `([A-Za-z0-9_-]{20,})`$", re.MULTILINE)


def write_credentials(file, passwords, emails=None):
    lines = ["# Локальные демо-аккаунты ADBridge", "", "Вход: <http://localhost:5173/login>.", ""]
    if emails is None:
        lines += ["Подготовка ещё не завершена. Запустите скрипт повторно для получения адресов.", ""]
    for (key, label, role, purpose), password in zip(ACCOUNTS, passwords):
        email = emails[key] if emails is not None else "Будет указан после подготовки"
        lines += [
            f"## {label}",
            "",
            f"- Роль: `{role}`",
            f"- Email: `{email}`",
            f"- Пароль: `{password}`",
            f"- Что проверить: {purpose}",
            "",
        ]
    file.seek(0)
    file.write("\n".join(lines))
    file.truncate()
    file.flush()
    os.fsync(file.fileno())


def prepare():
    ignored = subprocess.run(["git", "check-ignore", "-q", "--", FILE.name], cwd=ROOT, check=False)
    if ignored.returncode != 0:
        raise RuntimeError("DEMO-ACCOUNTS.local.md должен быть исключён из Git до записи паролей.")

    fd = os.open(FILE, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+", encoding="utf-8") as file:
        fcntl.flock(file, fcntl.LOCK_EX)
        os.fchmod(file.fileno(), 0o600)
        saved = file.read()
        passwords = PASSWORD_PATTERN.findall(saved)
        if not saved:
            passwords = ["Aa7_" + secrets.token_urlsafe(24) for _ in ACCOUNTS]
            write_credentials(file, passwords)
        if len(passwords) != len(ACCOUNTS) or len(set(passwords)) != len(ACCOUNTS):
            raise RuntimeError("В локальном файле ожидаются три разных пароля. Восстановите исходные записи перед повторным запуском.")

        result = subprocess.run(
            ["docker", "compose", "exec", "-T", "api", "dotnet", "ADBridge.Api.dll", "--seed-demo"],
            input=json.dumps(passwords),
            capture_output=True,
            text=True,
            cwd=ROOT,
            check=False,
        )
        if result.returncode != 0:
            raise RuntimeError(result.stderr.strip() or "Команда API завершилась ошибкой. Проверьте запущенный контейнер.")
        try:
            emails = json.loads(result.stdout)
        except json.JSONDecodeError:
            raise RuntimeError("API не вернул адреса демо-аккаунтов.") from None
        if not isinstance(emails, dict) or set(emails) != {account[0] for account in ACCOUNTS}:
            raise RuntimeError("API не вернул все адреса демо-аккаунтов.")
        write_credentials(file, passwords, emails)

    print(f"Демо-аккаунты и записи подготовлены. Данные для входа: {FILE}")


if __name__ == "__main__":
    try:
        prepare()
    except (RuntimeError, OSError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)

"""CLI администратора: безопасное создание первой учётной записи организатора.

Зачем: публичной регистрации нет, а первый организатор должен появиться без
захардкоженных паролей. Логин вводится открыто, пароль — скрыто и дважды. Пароль
не принимается аргументом командной строки и не пишется в логи.

Запуск: python -m app.cli create-organizer
"""

import argparse
import getpass
import sys

from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.db import SessionLocal
from app.security import create_organizer

DUPLICATE_MESSAGE = "Организатор с таким логином уже существует"


def build_parser() -> argparse.ArgumentParser:
    """Парсер CLI без параметров для пароля."""
    parser = argparse.ArgumentParser(
        prog="python -m app.cli",
        description="Административные команды приложения НЕвыезд.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)
    subparsers.add_parser(
        "create-organizer",
        help="интерактивно создать учётную запись организатора",
    )
    return parser


def read_credentials() -> tuple[str, str]:
    """Скрыто прочитать логин и дважды пароль; при расхождении — ValueError."""
    login = input("Логин организатора: ").strip()
    password = getpass.getpass("Пароль: ")
    confirmation = getpass.getpass("Повторите пароль: ")
    if password != confirmation:
        raise ValueError("Пароли не совпадают")
    return login, password


def main(argv: list[str] | None = None) -> int:
    """Точка входа CLI. Возвращает код выхода процесса."""
    args = build_parser().parse_args(argv)
    if args.command != "create-organizer":
        return 2

    try:
        login, password = read_credentials()
    except (EOFError, KeyboardInterrupt):
        print("Создание отменено.", file=sys.stderr)
        return 1
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    try:
        with SessionLocal() as db:
            organizer = create_organizer(db, login, password)
            db.commit()
            created_login = organizer.login
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except IntegrityError:
        # AI: дубликат мог появиться между проверкой и вставкой — UNIQUE решает гонку.
        print(DUPLICATE_MESSAGE, file=sys.stderr)
        return 1
    except SQLAlchemyError:
        print("Не удалось сохранить организатора: база недоступна.", file=sys.stderr)
        return 1

    print(f"Организатор {created_login} создан.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path
from typing import Sequence

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def build_command(args: Sequence[str], node: str) -> list[str]:
    return [node, "--experimental-strip-types", "core/application/cli.ts", *args]


def main(args: Sequence[str] | None = None, *, node: str | None = None) -> int:
    executable = node if node is not None else shutil.which("node")
    if not executable:
        print("HPCC requires Node.js 22 or newer on PATH.", file=sys.stderr)
        return 127
    command = build_command(list(sys.argv[1:] if args is None else args), executable)
    try:
        return subprocess.run(command, cwd=PROJECT_ROOT, check=False).returncode
    except OSError:
        print("HPCC could not start the Node.js runtime.", file=sys.stderr)
        return 127


if __name__ == "__main__":
    raise SystemExit(main())

import unittest
from unittest.mock import patch

from hpcc_cli import build_command, main


class CliTests(unittest.TestCase):
    def test_build_command_uses_canonical_typescript_runtime_and_forwards_arguments(self):
        command = build_command(["--check", "--config", "runtime.json"], node="/usr/bin/node")
        self.assertEqual(command, [
            "/usr/bin/node", "--experimental-strip-types", "core/application/cli.ts",
            "--check", "--config", "runtime.json",
        ])

    def test_main_returns_child_failure_code(self):
        with patch("hpcc_cli.subprocess.run", return_value=type("R", (), {"returncode": 7})()):
            self.assertEqual(main(["--check", "--config", "runtime.json"], node="/usr/bin/node"), 7)

    def test_missing_node_is_reported_without_launching(self):
        with patch("hpcc_cli.shutil.which", return_value=None):
            with patch("hpcc_cli.subprocess.run") as run:
                self.assertEqual(main(["--check"], node=None), 127)
                run.assert_not_called()


if __name__ == "__main__":
    unittest.main()

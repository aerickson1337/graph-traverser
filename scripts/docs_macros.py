"""What pages with `render_macros: true` can use: {{ version }}, the latest release, and its like."""

import os
import re
import subprocess
from pathlib import Path


def latest(root):
    """The newest release tag of this commit, such as v0.6.0. Pre-releases do not count."""
    if given := os.environ.get("DOCS_VERSION"):
        return given
    tags = subprocess.run(
        ["git", "tag", "--list", "v*", "--merged", "HEAD", "--sort=-v:refname"],
        cwd=root, capture_output=True, text=True, check=True,
    ).stdout.split()
    for tag in tags:
        if re.fullmatch(r"v\d+\.\d+\.\d+", tag):
            return tag
    raise RuntimeError("no release tag here: run `git fetch --tags --unshallow`, or set DOCS_VERSION=v1.2.3")


def go_of(root, version):
    """The Go version that built a release: main may have moved on to another since."""
    workflow = ".github/workflows/release.yml"
    at_tag = subprocess.run(["git", "show", f"{version}:{workflow}"], cwd=root, capture_output=True, text=True, check=False)
    text = at_tag.stdout if at_tag.returncode == 0 else Path(root, workflow).read_text(encoding="utf-8")
    if found := re.search(r"go-version: '(\d+\.\d+\.\d+)'", text):
        return found[1]
    raise RuntimeError(f"no go-version in {workflow} of {version}")


def define_env(env):
    version = latest(env.project_dir)
    number = version.removeprefix("v")
    env.variables["version"] = version  # v0.6.0, the tag and the files
    env.variables["number"] = number  # 0.6.0, the image
    env.variables["minor"] = number.rpartition(".")[0]  # 0.6, the image's tag that gets fixes
    env.variables["go_version"] = go_of(env.project_dir, version)  # 1.27.5

#!/usr/bin/env bash
# Sets up MIMo (https://github.com/trieschlab/MIMo, MIT licence) in motor-sim/vendor
# with its own Python environment in motor-sim/.venv. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d vendor/MIMo ]; then
  mkdir -p vendor
  git clone --depth 1 --branch v2/main https://github.com/trieschlab/MIMo.git vendor/MIMo
fi

# MIMo pins mujoco 3.3.0, torch 2.6 and numpy 2.0, which all support Python 3.11.
[ -d .venv ] || uv venv --python 3.11 .venv
uv pip install --python .venv/bin/python -r vendor/MIMo/requirements.txt
uv pip install --python .venv/bin/python "setuptools<81"  # MIMo's setup.py still imports pkg_resources
uv pip install --python .venv/bin/python --no-build-isolation -e vendor/MIMo

.venv/bin/python -c "import gymnasium, mimoEnv; print('MIMo ready:', [e for e in gymnasium.registry if e.startswith('MIMo')])"

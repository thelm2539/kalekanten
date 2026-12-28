# motor-sim

Runs [MIMo](https://github.com/trieschlab/MIMo), the Multimodal Infant Model, so `motor.html` can show
a physics-simulated baby next to its hand-posed animations. MIMo is an openAI gym style
(Gymnasium) environment on the MuJoCo physics engine, made for research on infant development.

MIMo has no recordings of real babies. Its baby learns movements by trial and error
(reinforcement learning), so the simulated clips show how a simulated body works out a movement,
not how a real child moves.

## Tasks

| page milestone | MIMo task | what happens |
|---|---|---|
| rolls tummy to back | `MIMoRollOver-v0` | starts on its tummy, learns to roll onto its back |
| stands holding on | `MIMoStandup-v0` | starts crouched holding cot bars, learns to pull up to stand |

## Setup (once)

Needs [uv](https://docs.astral.sh/uv/) and git. Downloads MIMo into `vendor/` and its packages
(MuJoCo, PyTorch, stable-baselines3; about 1 GB) into `.venv/`. Both folders are git-ignored.

```bash
./setup.sh
```

## Train, then export for the page

```bash
.venv/bin/python train.py --task rollover --steps 300000
.venv/bin/python export.py --task rollover --model models/rollover/final.zip
```

Training runs on the CPU and takes hours. `train.py` saves a checkpoint every 25,000 steps in
`models/<task>/`, so you can stop it and export any checkpoint. `export.py` writes
`../sim/<task>.json`. Commit that file, and the page shows a "MIMo simulation" option for that
milestone.

To check the pipeline without training, export with no agent. The body just settles under gravity:

```bash
.venv/bin/python export.py --task rollover --policy zero
```

## Credit

MIMo is MIT licensed, copyright (c) 2025 Francisco M. López, Dominik Mattern, Miles Lenz,
Pierre Schumacher, Marcel C. Raabe, Markus R. Ernst, Arthur Aubret, Jochen Triesch.
Mattern et al., "MIMo: A Multimodal Infant Model for Studying Cognitive Development", IEEE TCDS 2024;
López et al., "MIMo Grows!", ICDL 2025.

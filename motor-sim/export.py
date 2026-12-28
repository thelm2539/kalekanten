"""Run a MIMo task and save the motion as JSON for motor.html to play back.

    .venv/bin/python export.py --task rollover --model models/rollover/final.zip
    .venv/bin/python export.py --task rollover --policy zero     # no agent: the body just settles

Writes ../sim/<task>.json. For each frame it stores, per body, how far that body has
rotated from MIMo's rest pose (standing, arms down), converted from MuJoCo's axes
(x forward, y left, z up) to the page's (x left, y up, z forward). The page turns these
into joint rotations for its own baby, so MIMo's motion drives the page's figure.
"""
import argparse
import json
import os

import mujoco
import numpy as np

from tasks import TASKS, make

HERE = os.path.dirname(os.path.abspath(__file__))
# MIMo body -> the page's rig joint it drives
BODIES = ["hip", "lower_body", "chest", "head",
          "left_upper_arm", "left_lower_arm", "right_upper_arm", "right_lower_arm",
          "left_upper_leg", "left_lower_leg", "left_foot", "right_upper_leg", "right_lower_leg", "right_foot"]


def to_page(q):
    """MuJoCo quaternion (w,x,y,z) with x fwd / y left / z up -> page axes x left / y up / z fwd."""
    w, x, y, z = q
    return [w, y, z, x]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--task", required=True)
    ap.add_argument("--model", help="trained SAC model .zip (from train.py)")
    ap.add_argument("--policy", choices=["model", "zero", "random"], default=None,
                    help="default: 'model' if --model is given, else 'zero'")
    ap.add_argument("--seconds", type=float, default=6.0)
    ap.add_argument("--fps", type=int, default=25)
    ap.add_argument("--skip", type=float, default=0.5,
                    help="seconds to run before recording (roll-over drops MIMo into place at the start)")
    ap.add_argument("--seed", type=int, default=1)
    args = ap.parse_args()
    policy = args.policy or ("model" if args.model else "zero")
    if policy == "model" and not args.model:
        raise SystemExit("--policy model needs --model")

    env = make(args.task)
    base = env.unwrapped
    m, d = base.model, base.data
    obs, _ = env.reset(seed=args.seed)
    agent = None
    if policy == "model":
        from stable_baselines3 import SAC
        agent = SAC.load(args.model)

    ids = [mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_BODY, b) for b in BODIES]
    missing = [b for b, i in zip(BODIES, ids) if i < 0]
    if missing:
        raise SystemExit(f"bodies not in this MIMo model: {missing}")

    # rest orientation of every body: the model's default pose (qpos0, which keeps ball joints
    # as valid unit quaternions), with free roots upright
    rest = mujoco.MjData(m)
    rest.qpos[:] = m.qpos0
    for j in range(m.njnt):
        if m.jnt_type[j] == mujoco.mjtJoint.mjJNT_FREE:
            a = m.jnt_qposadr[j]
            rest.qpos[a + 3:a + 7] = [1, 0, 0, 0]
    mujoco.mj_kinematics(m, rest)
    # Some scenes (roll-over) place MIMo lying down at rest, so measure each body's rest orientation
    # relative to the hip and treat the hip frame itself as upright: R0 = R_hip_rest^T R_body_rest.
    hip_rest = rest.xmat[ids[0]].reshape(3, 3)
    R0 = [hip_rest.T @ rest.xmat[i].reshape(3, 3) for i in ids]

    every = max(1, round(1.0 / (args.fps * base.dt)))
    frames, skip = [], int(args.skip / base.dt)
    steps = skip + int(args.seconds / base.dt)
    q = np.zeros(4)
    for s in range(steps):
        if s >= skip and (s - skip) % every == 0:
            fr = []
            for i, r0 in zip(ids, R0):
                g = d.xmat[i].reshape(3, 3) @ r0.T
                mujoco.mju_mat2Quat(q, g.flatten())
                fr.append([round(float(v), 4) for v in to_page(q)])
            frames.append(fr)
        if policy == "model":
            action, _ = agent.predict(obs, deterministic=True)
        elif policy == "random":
            action = env.action_space.sample()
        else:
            action = np.zeros(env.action_space.shape)
        obs, _, terminated, truncated, _ = env.step(action)
        if terminated or truncated:
            break

    gym_id, milestone, what = TASKS[args.task]
    out = os.path.join(HERE, "..", "sim", f"{args.task}.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w") as f:
        json.dump({"task": args.task, "gym_id": gym_id, "milestone": milestone, "what": what,
                   "policy": policy, "model": os.path.basename(args.model) if args.model else None,
                   "fps": round(1.0 / (every * base.dt), 3), "bodies": BODIES, "frames": frames},
                  f, separators=(",", ":"))
    print(f"wrote {os.path.relpath(out)}: {len(frames)} frames, policy={policy}")


if __name__ == "__main__":
    main()

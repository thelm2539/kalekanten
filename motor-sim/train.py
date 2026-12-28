"""Train a MIMo agent on one task with stable-baselines3 (SAC).

    .venv/bin/python train.py --task rollover --steps 300000

Checkpoints go to models/<task>/ every 25,000 steps, so a long run can be stopped
and its latest checkpoint exported. Progress can be watched with:
    .venv/bin/tensorboard --logdir logs
"""
import argparse
import os

from stable_baselines3 import SAC
from stable_baselines3.common.callbacks import CheckpointCallback

from tasks import make

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--task", required=True)
    ap.add_argument("--steps", type=int, default=300_000)
    ap.add_argument("--resume", help="path to a saved model .zip to keep training")
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()

    env = make(args.task)
    out = os.path.join(HERE, "models", args.task)
    os.makedirs(out, exist_ok=True)
    if args.resume:
        model = SAC.load(args.resume, env=env)
    else:
        model = SAC("MultiInputPolicy", env, verbose=1, seed=args.seed,
                    tensorboard_log=os.path.join(HERE, "logs"))
    model.learn(total_timesteps=args.steps, reset_num_timesteps=not args.resume,
                callback=CheckpointCallback(25_000, out, name_prefix=args.task))
    model.save(os.path.join(out, "final"))
    print("saved", os.path.join(out, "final.zip"))


if __name__ == "__main__":
    main()

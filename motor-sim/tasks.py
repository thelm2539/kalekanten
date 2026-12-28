"""The MIMo gym tasks this project uses, and which page milestone each one illustrates."""
import gymnasium as gym
from gymnasium.envs.mujoco import MujocoEnv
import mimoEnv  # noqa: F401  (registers the MIMo environments with gymnasium)
from mimoEnv.envs.mimo_env import MIMoEnv

# Compatibility shim. MIMo's _initialize_simulation was written for gymnasium < 0.29, where the base
# class stored self.model/self.data itself; newer gymnasium (including the 1.2.3 MIMo pins) expects
# the method to return (model, data) and only assigns them afterwards.
_base_init, _mimo_init = MujocoEnv._initialize_simulation, MIMoEnv._initialize_simulation


def _base_compat(self):
    self.model, self.data = _base_init(self)
    return self.model, self.data


def _mimo_compat(self):
    _mimo_init(self)
    return self.model, self.data


MujocoEnv._initialize_simulation = _base_compat
MIMoEnv._initialize_simulation = _mimo_compat

TASKS = {
    # name on the page -> (gymnasium id, page milestone id, what it shows)
    "rollover": ("MIMoRollOver-v0", "roll", "MIMo starts on its tummy and learns to roll onto its back."),
    "standup": ("MIMoStandup-v0", "stasst", "MIMo starts crouched, holding the bars of a cot, and learns to pull up to standing."),
}


def make(task: str, **kwargs) -> gym.Env:
    if task not in TASKS:
        raise SystemExit(f"Unknown task {task!r}. Choose from: {', '.join(TASKS)}")
    return gym.make(TASKS[task][0], **kwargs)

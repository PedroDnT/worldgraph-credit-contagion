from typing import Annotated

import numpy as np
from pydantic import Field, model_validator

from app.db.models import Document, Kind, Name, Relation, Unit
from app.gdd.descriptors import Descriptors
from app.gdd.kernels import PERMUTATIONS, SCALES, kernel, permutation_test

HORIZONS = (1, 3, 6, 12)
MODELS = ("worldgraph", "static", "hazard")


class Endpoint(Document):
    source: int = Field(ge=0)
    target: int = Field(ge=0)
    type: Relation


class Frame(Document):
    z: list[Unit] = Field(max_length=250)
    weights: list[Annotated[float, Field(ge=0, le=100)]] = Field(max_length=1000)


Path = Annotated[list[Frame], Field(min_length=12, max_length=12)]
Panel = Annotated[list[Path], Field(min_length=2, max_length=100)]


class Observations(Document):
    source: Name
    reference: Panel
    calibration: Panel


class Evaluation(Document):
    types: list[Kind] = Field(min_length=2, max_length=250)
    links: list[Endpoint] = Field(min_length=1, max_length=1000)
    initial: Frame
    worldgraph: Panel
    static: Panel
    hazard: Panel
    observations: Observations | None = None
    seed: int = Field(default=42, ge=0, le=4294967295)

    @model_validator(mode="after")
    def check_dimensions(self):
        size = len(self.types)
        if any(e.source == e.target or max(e.source, e.target) >= size for e in self.links):
            raise ValueError("Invalid relation endpoints")
        if len({len(self.worldgraph), len(self.static), len(self.hazard)}) > 1:
            raise ValueError("Use matched model sample counts")
        panels = [self.worldgraph, self.static, self.hazard]
        if self.observations:
            panels.extend([self.observations.calibration, self.observations.reference])
        frames = [self.initial] + [f for panel in panels for path in panel for f in path]
        if any(len(f.z) != size or len(f.weights) != len(self.links) for f in frames):
            raise ValueError("Frame dimensions do not match the input graph")
        return self


def drift(scores):
    first = scores[0]
    if not first:
        return {"ratio": None, "passes": None}
    ratio = scores[-1] / first
    return {"ratio": ratio, "passes": ratio < 3}


def evaluate(job: Evaluation):
    obs = job.observations
    # No estimated bandwidth or historical claim is made for the frozen-state demo.
    n = len(job.worldgraph)
    reference = obs.reference if obs else [[job.initial] * 12] * n
    calibration = obs.calibration if obs else []
    paths = reference + job.worldgraph + job.static + job.hazard
    relations = {
        kind: Descriptors(job.types, job.links, kind) for kind in sorted({e.type for e in job.links})
    }
    scores = {m: [] for m in MODELS}
    pvalues = {m: [] for m in MODELS}
    scales = {}
    for k in HORIZONS:
        gram = np.zeros((len(paths), len(paths)))
        scales[k] = {}
        for name, descriptor in relations.items():
            samples = [descriptor.describe(p, k, job.initial.z) for p in paths]
            calib = [descriptor.describe(p, k, job.initial.z) for p in calibration]
            block, scales[k][name] = kernel(samples, calib)
            gram += block / len(relations)
        r = len(reference)
        for i, model in enumerate(MODELS):
            selected = np.r_[0:r, r + i * n : r + (i + 1) * n]
            score, p = permutation_test(gram[np.ix_(selected, selected)], r, job.seed + k)
            scores[model].append(score)
            pvalues[model].append(p)
    return {
        "horizons": HORIZONS,
        "rollout_count": n,
        "scores": scores,
        "p_values": pvalues,
        "drift": {m: drift(s) for m, s in scores.items()},
        "permutations": PERMUTATIONS,
        "reference": obs.source if obs else "Frozen starting graph",
        "empirical": bool(obs),
        "reference_count": len(reference),
        "calibration_count": len(calibration),
        "bandwidths": scales,
        "multipliers": SCALES.tolist(),
    }

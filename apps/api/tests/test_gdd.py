import numpy as np
import pytest
from pydantic import ValidationError
from scipy.stats import wasserstein_distance

from app.gdd.descriptors import histogram
from app.gdd.evaluate import Evaluation, drift, evaluate
from app.gdd.kernels import distances, permutation_test, radial


def panel(scrambled=False, n=12):
    group = []
    for i in range(n):
        # Equal numbers of distressed nodes. A connected triple vs three isolated defaults.
        affected = {0, 2, 4} if scrambled else {0, 1, 2}
        z = [0.95 if j in affected else 0.15 for j in range(8)]
        group.append([{"z": z, "weights": [(i + 1) / 12] + [0.4] * 6} for _ in range(12)])
    return group


def fixture():
    return {
        "types": ["issuer"] * 8,
        "links": [{"source": i, "target": i + 1, "type": "holds_debt"} for i in range(7)],
        "initial": {"z": [0.15] * 8, "weights": [0.4] * 7},
        "worldgraph": panel(),
        "static": panel(True),
        "hazard": panel(True),
        "observations": {"source": "Test fixture", "calibration": panel(n=8), "reference": panel()},
    }


def test_identical_and_scrambled_clusters():
    results = evaluate(Evaluation.model_validate(fixture()))
    assert results["permutations"] == 1000 and results["multipliers"] == [0.1, 0.5, 1, 2, 5]
    assert all(x < 1e-7 for x in results["scores"]["worldgraph"])
    assert min(results["p_values"]["worldgraph"]) > 0.5
    assert all(x > 0 for x in results["scores"]["static"])
    assert all(0 < p < 0.05 for p in results["p_values"]["static"])
    assert results["drift"]["worldgraph"] == {"ratio": None, "passes": None}
    assert results["drift"]["hazard"]["passes"]
    assert drift([0.1, 0.2, 0.3, 0.31])["passes"] is False


def test_never_fit_to_model_outputs():
    job = fixture()
    first = evaluate(Evaluation.model_validate(job))
    job["hazard"] = job["static"] = job["worldgraph"] = panel(True, n=8)
    second = evaluate(Evaluation.model_validate(job))
    assert first["bandwidths"] == second["bandwidths"]
    assert first["bandwidths"][1]["holds_debt"]["weighted_degree"] != 0.1
    job.pop("observations")
    demo = evaluate(Evaluation.model_validate(job))
    assert not demo["empirical"] and demo["calibration_count"] == 0
    assert all(x == 0.1 for x in demo["bandwidths"][1]["holds_debt"].values())


def test_emd_matches_scipy_and_kernel_is_psd():
    a, b, c = [0, 0.5, 0.25], [0.125, 0.25], [0, 0, 0]
    d = distances(np.stack([histogram(x) for x in (a, b, c)]))
    assert d[0, 1] == pytest.approx(wasserstein_distance(a, b))
    assert np.linalg.eigvalsh(radial(d, 0.2)).min() >= -1e-9
    assert permutation_test(np.eye(6), 3)[1] == 1


def test_unknown_endpoints_or_wrong_frame_width():
    job = fixture()
    job["links"][0]["source"] = 8
    with pytest.raises(ValidationError):
        Evaluation.model_validate(job)
    job = fixture()
    job["initial"]["z"] = []
    with pytest.raises(ValidationError):
        Evaluation.model_validate(job)


def test_distinct_relations_and_pruning():
    job = fixture()
    job["links"][1]["type"] = "provides_liquidity"
    for path in job["worldgraph"]:
        path[-1]["weights"][1] = 0
    result = evaluate(Evaluation.model_validate(job))
    assert set(result["bandwidths"][1]) == {"holds_debt", "provides_liquidity"}
    assert result["scores"]["worldgraph"][0] == 0
    assert result["scores"]["worldgraph"][-1] > 0

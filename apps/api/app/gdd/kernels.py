from collections.abc import Sequence

import numpy as np
from scipy.sparse import csr_matrix
from scipy.spatial.distance import pdist, squareform

SCALES = np.array([0.1, 0.5, 1.0, 2.0, 5.0])
PERMUTATIONS = 1000


def distances(values):
    # For same-grid histograms, integral |CDF1-CDF2| is exact 1-Wasserstein.
    # For scalars and aligned curves this is mean absolute difference.
    return squareform(pdist(values, metric="cityblock")) / values.shape[1]


def bandwidth(calibration):
    if len(calibration) < 2:
        return 0.1
    ds = pdist(calibration, metric="cityblock") / calibration.shape[1]
    median = float(np.median(ds))
    # A constant calibration feature cannot set a scale. Use a fixed normalized unit.
    return median if median > 1e-12 else 0.1


def radial(distance, scale):
    # Exponential radial kernel over W1 (L1 on CDFs). Squaring the L1 distance
    # inside a Gaussian can give an indefinite Gram matrix.
    return sum(np.exp(-distance / (factor * scale)) for factor in SCALES) / len(SCALES)


def subtree_kernel(counters: Sequence):
    vocab = {}
    indices = []
    values = []
    pointers = [0]
    for counter in counters:
        norm = np.sqrt(sum(v * v for v in counter.values()))
        for key, v in counter.items():
            indices.append(vocab.setdefault(key, len(vocab)))
            values.append(v / norm)
        pointers.append(len(indices))
    features = csr_matrix((values, indices, pointers), shape=(len(counters), len(vocab)))
    return (features @ features.T).toarray()


def kernel(samples, calibration):
    total = subtree_kernel([s[1] for s in samples])
    scales = {}
    for key in samples[0][0]:
        values = np.stack([s[0][key] for s in samples])
        scale = bandwidth(np.stack([s[0][key] for s in calibration])) if calibration else 0.1
        total += radial(distances(values), scale)
        scales[key] = scale
    return total / (1 + len(scales)), scales


def permutation_test(gram, n_ref, seed=42):
    n = len(gram)
    contrast = np.r_[np.full(n_ref, 1 / n_ref), np.full(n - n_ref, -1 / (n - n_ref))]
    rng = np.random.default_rng(seed)
    weights = np.tile(contrast, (PERMUTATIONS + 1, 1))
    rng.permuted(weights[1:], axis=1, out=weights[1:])
    squared = np.einsum("ij,ij->i", weights @ gram, weights)
    observed = max(0, float(squared[0]))
    extreme = int((squared[1:] >= observed - 1e-12).sum())
    return float(np.sqrt(observed)) if observed > 1e-12 else 0.0, (1 + extreme) / (1 + PERMUTATIONS)

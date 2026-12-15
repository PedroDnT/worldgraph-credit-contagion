"""Relation-specific features. Preserve direction in WL, project for Laplacian and LCC."""

from collections import Counter
from functools import lru_cache
from hashlib import blake2b

import networkx as nx
import numpy as np
from scipy.linalg import eigvalsh


def histogram(samples, bins=32):
    # Equal-width bins on [0,1], represented by their cumulative probabilities.
    idx = np.minimum(bins - 1, (np.clip(samples, 0, 1) * bins).astype(int))
    return np.bincount(idx, minlength=bins).cumsum() / max(len(idx), 1)


def wl(graph, labels):
    if not labels:
        return Counter({"empty": 1})
    result = Counter(labels.values())
    for _ in range(2):
        next_labels = {}
        for v, label in labels.items():
            neighbors = sorted(
                ["in:" + labels[u] for u in graph.predecessors(v)]
                + ["out:" + labels[u] for u in graph.successors(v)]
            )
            next_labels[v] = blake2b("|".join([label, *neighbors]).encode(), digest_size=12).hexdigest()
        result.update(next_labels.values())
        labels = next_labels
    return result


class Descriptors:
    def __init__(self, types, links, relation):
        self.types = types
        self.indices = [i for i, e in enumerate(links) if e.type == relation]
        self.endpoints = [(links[i].source, links[i].target) for i in self.indices]
        self.members = sorted({v for pair in self.endpoints for v in pair})
        # Per-request caches. Static runs frequently repeat the entire topology.
        self.topology = lru_cache(maxsize=256)(self._topology)
        self.distress = lru_cache(maxsize=1024)(self._distress)

    def _topology(self, weights):
        g = nx.Graph()
        g.add_nodes_from(self.members)
        for (a, b), w in zip(self.endpoints, weights):
            if w > 0:
                total = g.get_edge_data(a, b, default={}).get("weight", 0) + w
                g.add_edge(a, b, weight=total)
        degree = np.array([d for _, d in g.degree(weight="weight")])
        clustering = list(nx.clustering(g, weight="weight").values())
        lap = nx.normalized_laplacian_matrix(g, weight="weight").toarray()
        spectrum = eigvalsh(lap, check_finite=False)
        return {
            "weighted_degree": histogram(degree / (degree + 1)),
            "clustering": histogram(clustering),
            "spectrum": histogram(spectrum / 2),
        }

    def _distress(self, active, labels):
        g = nx.DiGraph()
        g.add_nodes_from(v for v, z in zip(self.members, labels) if z)
        for (a, b), live in zip(self.endpoints, active):
            if live and a in g and b in g:
                g.add_edge(a, b)
        statuses = dict(zip(self.members, labels))
        colors = {i: self.types[i] + str(statuses[i]) for i in g}
        lcc = max(map(len, nx.weakly_connected_components(g)), default=0)
        # Directed mixing matrix for the binary default attribute.
        mix = np.zeros((2, 2))
        for a, b in g.edges:
            mix[statuses[a] - 1, statuses[b] - 1] += 1
        mix /= max(1, g.number_of_edges())
        expected = float(mix.sum(0) @ mix.sum(1))
        assort = (float(np.trace(mix)) - expected) / (1 - expected) if expected < 1 and g.size() else 0
        return {
            "lcc": np.array([lcc / len(self.members)]),
            "density": np.array([nx.density(g)]),
            "assortativity": np.array([(assort + 1) / 2]),
        }, wl(g, colors)

    def describe(self, frames, k, initial):
        last = frames[k - 1]
        weights = tuple(last.weights[i] for i in self.indices)
        states = np.array(
            [[initial[i] for i in self.members]] + [[f.z[i] for i in self.members] for f in frames[:k]]
        )
        defaults = states >= 0.85
        statuses = tuple(map(int, (states[-1] >= 0.45).astype(int) + defaults[-1]))
        distress, subtree = self.distress(tuple(w > 0 for w in weights), statuses)
        cumulative = np.maximum.accumulate(defaults, axis=0)
        first = np.sort(defaults.argmax(0)[defaults.any(0)])
        gaps = np.diff(first) / k if len(first) > 1 else np.array([0.0])
        phantom = (defaults[:-1] & ~defaults[1:]).sum()
        entries = defaults[0].sum() + (~defaults[:-1] & defaults[1:]).sum()
        return {
            **self.topology(weights),
            **distress,
            "cumulative_default": cumulative[1:].mean(1),
            "inter_default_lag": histogram(gaps),
            "phantom_recovery": np.array([phantom / max(1, entries)]),
        }, subtree

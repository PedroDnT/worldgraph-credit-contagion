from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Year = Annotated[int, Field(ge=2022, le=2026)]
Rate = Annotated[float, Field(ge=0, le=50)]
Unit = Annotated[float, Field(ge=0, le=1)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Kind = Literal["issuer", "vehicle", "fund", "originator"]
Relation = Literal["holds_debt", "owes_receivable", "provides_liquidity", "co_holds_illiquid"]


class Document(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Node(Document):
    id: Name
    name: str = Field(min_length=1, max_length=180)
    type: Kind
    sector: Name
    core: bool
    baseLev: float = Field(ge=0)
    baseLiq: float = Field(ge=0)
    baseCov: float
    baseZ: Unit
    exposureWeight: float = Field(ge=0)
    amount: float | None = Field(default=None, ge=0)
    origin: str = "catalog"
    realized: bool = False
    h: Unit
    z: Unit
    ever: bool


class Link(Document):
    id: Name
    source: Name
    target: Name
    type: Relation
    weight: float = Field(ge=0)
    amount: float | None = Field(default=None, ge=0)
    pruned: bool
    firesale: bool
    origin: str = "catalog"


class Event(Document):
    step: int = Field(ge=1, le=120)
    type: Literal["default_node", "bailout_node", "rate_shock", "sector_stress", "cut_liquidity"]
    target: str = Field(max_length=120)
    value: float = Field(ge=-5000, le=5000)

    @model_validator(mode="after")
    def target_and_size(self):
        if self.type != "rate_shock" and not self.target.strip():
            raise ValueError("Action needs a target")
        if self.type == "sector_stress" and not 0 <= self.value <= 1:
            raise ValueError("Sector stress must be between 0 and 1")
        return self


class ModelParameters(Document):
    selic: Rate
    baseline: Rate
    leverage: float = Field(ge=0.1, le=5)
    liquidity: float = Field(ge=0.1, le=5)
    noise: Unit
    dynamic: bool
    absorbing: bool


class Replay(Document):
    seed: int = Field(ge=0, le=4294967295)
    step: int = Field(ge=0, le=120)
    defaultTransitions: int = Field(ge=0)
    recoveries: int = Field(ge=0)
    params: ModelParameters
    events: list[Event] = Field(max_length=120)


class Snapshot(Document):
    label: Name
    source: Literal["catalog", "silo_v2"]
    as_of_date: date
    backtest_year: Year
    selic_rate: Rate
    nodes_json: list[Node] = Field(min_length=1, max_length=250)
    edges_json: list[Link] = Field(max_length=1000)
    silo_provenance: dict = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_graph(self):
        if self.as_of_date.year != self.backtest_year:
            raise ValueError("Snapshot date and year do not match")
        if "replay" in self.silo_provenance:
            replay = Replay.model_validate(self.silo_provenance["replay"])
            if replay.params.selic != self.selic_rate or replay.recoveries > replay.defaultTransitions:
                raise ValueError("Inconsistent replay parameters")
            self.silo_provenance["replay"] = replay.model_dump(mode="json")
        ids = {n.id for n in self.nodes_json}
        if len(ids) != len(self.nodes_json) or len({e.id for e in self.edges_json}) != len(
            self.edges_json
        ):
            raise ValueError("Duplicate node or relation ID")
        if any(
            e.source not in ids or e.target not in ids or e.source == e.target for e in self.edges_json
        ):
            raise ValueError("Invalid edge endpoints")
        if any(n.z >= 0.85 and not n.ever for n in self.nodes_json):
            raise ValueError("Inconsistent default flags")
        return self


class Scenario(Document):
    name: Name
    description: str = Field(default="", max_length=2000)
    backtest_year: Year
    initial_selic: Rate
    parameters_json: dict
    events_json: list[Event] = Field(max_length=120)
    snapshot_id: UUID | None = None


class Benchmark(Document):
    snapshot_id: UUID | None = None
    scenario_id: UUID | None = None
    rollout_count: int = Field(ge=1, le=100)
    horizons: list[int]
    gdd_worldgraph: dict
    gdd_static: dict
    gdd_hazard: dict
    p_values: dict
    backtest_f1: Unit | None = None
    phantom_recovery_rate: Unit

    @model_validator(mode="after")
    def require_horizons(self):
        if self.horizons != [1, 3, 6, 12]:
            raise ValueError("Expected horizons 1, 3, 6 and 12")
        return self

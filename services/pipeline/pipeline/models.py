from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

PoiCategory = Literal[
    "waterfall",
    "viewpoint",
    "trail",
    "beach",
    "park",
    "museum",
    "restaurant",
    "cave",
    "glamping",
    "resort",
    "other",
]

PoiStatus = Literal["draft", "published", "archived"]

# Marker hierarchy - mirrors packages/domain poiTier (docs/design/02 section 4).
PoiTier = Literal["anchor", "standard", "gem"]

# Typed value union mirrors packages/domain factualAttrs; no dict[str, Any].
FactualValue = str | int | float | bool


class NewPoi(BaseModel):
    """Insert payload for a POI. Mirrors the TS `newPoiSchema` in packages/domain."""

    slug: str
    name: str
    category: PoiCategory
    lng: float = Field(ge=-180, le=180)
    lat: float = Field(ge=-90, le=90)
    elevation_m: float | None = None
    description: str | None = None
    factual_attrs: dict[str, FactualValue] = Field(default_factory=dict)
    tier: PoiTier = "standard"
    status: PoiStatus = "published"
    source: str = "seed"

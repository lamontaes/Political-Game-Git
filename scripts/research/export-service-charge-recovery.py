"""Export how much of each dollar a government spends on a service comes back
to it as charges for that service: the strength by which the world's own
spending moves a government's charges (src/core2/budgets-service-charges.ts).

Reads data/source/government-finances/census-tables/22statetypepu.txt (the
Census Bureau's 2022 state-by-level estimates, Census of Governments: Finance,
a full count; SHA-256 below) and writes
src/core2/data/budgets/service-charge-recovery.json: for state governments
and for local governments, nationally (the file's "00" rows), each charge's
dollars (its A item codes) over what the governments spent on the budget line
that pays for the service (current operations and construction, the E and F
item codes of the Census functions the line holds, as
src/core2/data/budgets/line-names.json names them). No state's figure is
kept: the game's governments charge in proportion to what they themselves
spend, line by line, and this file only says how strongly.

Run: python3 scripts/research/export-service-charge-recovery.py
"""

import hashlib
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
SOURCE = ROOT / "data/source/government-finances/census-tables/22statetypepu.txt"
EXPECTED_SHA256 = "c6b7e9dbbe6db22b946ee5d278d62e56950073856a550eb9b7f862f515cebd26"
OUT = ROOT / "src/core2/data/budgets/service-charge-recovery.json"

# The Census functions each budget line holds (technical documentation, "Item
# Codes and Short Descriptions"; line-names.json names the Table 1 rows).
# otherPrograms is Table 1's "Other and unallocable": the general functions no
# other line names (airports, ports, parking, sewerage, solid waste, libraries,
# protective inspection, other education, employment security administration,
# state veterans' services, miscellaneous commercial activities, general NEC).
LINE_FUNCTIONS = {
    "schools": ["12"],
    "higherEducation": ["16", "18"],
    "healthAndHospitals": ["32", "36"],
    "highways": ["44", "45"],
    "parks": ["61"],
    "housing": ["50"],
    "naturalResources": ["59"],
    "otherPrograms": [
        "01", "03", "21", "22", "52", "60", "66", "80", "81", "85", "87", "89",
    ],
}
# Each service a government charges for (the names the bill paper and the
# fee laws use, src/core2/fee-levels.ts), by the charge item codes and the
# budget line that pays for the service.
SERVICES = {
    "education": [
        {"line": "schools", "charges": ["A09", "A10", "A12"]},
        {"line": "higherEducation", "charges": ["A16", "A18"]},
        {"line": "otherPrograms", "charges": ["A21"]},
    ],
    "hospitals": [{"line": "healthAndHospitals", "charges": ["A36"]}],
    "highways-and-tolls": [{"line": "highways", "charges": ["A44", "A45"]}],
    "airports-ports-and-parking": [
        {"line": "otherPrograms", "charges": ["A01", "A60", "A87"]}
    ],
    "parks-and-recreation": [{"line": "parks", "charges": ["A61"]}],
    "sewerage-and-solid-waste": [
        {"line": "otherPrograms", "charges": ["A80", "A81"]}
    ],
    "housing-and-community-development": [
        {"line": "housing", "charges": ["A50"]}
    ],
    "natural-resources": [{"line": "naturalResources", "charges": ["A59"]}],
    "other-charges": [{"line": "otherPrograms", "charges": ["A03", "A89"]}],
}
LEVELS = {"2": "state", "3": "local"}


def main() -> None:
    raw = SOURCE.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == EXPECTED_SHA256, "source file changed"
    amounts: dict[str, dict[str, int]] = {}
    for line in raw.decode("ascii").splitlines():
        if len(line) < 20 or line[0:2] != "00":
            continue
        level, item, thousands = line[2], line[4:7], int(line[8:20])
        amounts.setdefault(level, {})[item] = thousands * 1000

    levels: dict[str, dict] = {}
    for code, level in LEVELS.items():
        items = amounts[code]
        spent = {
            line: sum(items.get(f"{kind}{fn}", 0) for fn in fns for kind in "EF")
            for line, fns in LINE_FUNCTIONS.items()
        }
        services = {}
        for service, parts in SERVICES.items():
            rows = []
            for part in parts:
                charged = sum(items.get(c, 0) for c in part["charges"])
                base = spent[part["line"]]
                rows.append(
                    {
                        "line": part["line"],
                        "charges": part["charges"],
                        "perDollar": round(charged / base, 6) if base else 0,
                    }
                )
            services[service] = rows
        levels[level] = services

    OUT.write_text(
        json.dumps(
            {
                "id": "service-charge-recovery",
                "about": "How much of each dollar a government spends on a budget line comes back to it as charges for the service the line pays for (tuition, hospital bills, tolls, park fees, sewer and trash bills), for state governments and for local governments. A government's mix of charges is its own spending on each line times these strengths (src/core2/budgets-service-charges.ts): a government that spends more on its parks charges more of its fees for parks. Nothing here is a level the world shows; each figure is the cited strength of the relationship.",
                "tag": "SOURCED",
                "unit": "dollars charged per dollar of the line's spending",
                "source": {
                    "title": "2022 State and Local Government Finances, state by level of estimate (public-use format file), United States rows",
                    "publisher": "U.S. Census Bureau, 2022 Census of Governments: Finance",
                    "url": "https://www2.census.gov/programs-surveys/gov-finances/tables/2022/2022_Individual_Unit_File.zip",
                    "file": "data/source/government-finances/census-tables/22statetypepu.txt",
                    "documentation": "data/source/government-finances/census-tables/2022-public-use-technical-documentation.pdf",
                    "sha256": EXPECTED_SHA256,
                },
                "lineFunctions": LINE_FUNCTIONS,
                "script": "scripts/research/export-service-charge-recovery.py",
                "levels": levels,
            },
            indent=2,
        )
        + "\n"
    )


if __name__ == "__main__":
    main()

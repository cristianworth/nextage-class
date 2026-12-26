#!/usr/bin/env python3
"""Reject missing, incomplete or unsuccessful HTTP regression results."""

from pathlib import Path
import sys
import xml.etree.ElementTree as ET


def main():
    files = list(Path("artifacts/test-results").glob("nextage-http*.trx"))
    if len(files) != 1:
        raise ValueError(f"Expected exactly one HTTP TRX file, found {len(files)}")

    root = ET.parse(files[0]).getroot()
    namespace = {"trx": "http://microsoft.com/schemas/VisualStudio/TeamTest/2010"}
    counters = root.find("trx:ResultSummary/trx:Counters", namespace)
    if counters is None:
        raise ValueError("TRX counters are missing")
    values = {name: int(counters.attrib[name]) for name in
              ("executed", "failed", "error", "notExecuted")}
    if values["executed"] < 45 or any(values[name] != 0 for name in
                                       ("failed", "error", "notExecuted")):
        raise ValueError(f"Unexpected HTTP test counters: {values}")
    results = root.findall(".//trx:UnitTestResult", namespace)
    if not any(result.get("testName", "").endswith(
            "ReadinessQueriesTheConfiguredPostgresDatabase") and
            result.get("outcome") == "Passed" for result in results):
        raise ValueError("PostgreSQL readiness test did not pass")
    print(f"HTTP regression results verified: {values}")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, ET.ParseError, OSError) as error:
        sys.exit(str(error))

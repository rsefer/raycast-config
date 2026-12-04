#!/usr/bin/env python3

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Inflation Calculator
# @raycast.mode fullOutput

# Optional parameters:
# @raycast.icon 💵
# @raycast.argument1 { "type": "text", "placeholder": "$" }
# @raycast.argument2 { "type": "text", "placeholder": "Starting Year" }
# @raycast.argument3 { "type": "text", "placeholder": "Ending Year", "optional": true }

# Documentation:
# @raycast.author rsefer
# @raycast.authorURL https://raycast.com/rsefer

from __future__ import annotations

import argparse
import csv
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen


def fail(message: str) -> None:
    print(message)
    raise SystemExit(1)


class Parser(argparse.ArgumentParser):
    # Raycast shows stdout, so report usage errors there instead of on stderr.
    def error(self, message: str) -> None:  # type: ignore[override]
        fail(f"Error: {message}\n{self.format_usage().strip()}")


def parse_args(argv: list[str]) -> tuple[int, int, float]:
    parser = Parser(prog="inflation-calculator", usage="%(prog)s <amount> <starting year> [ending year]")
    parser.add_argument("amount")
    parser.add_argument("start_year")
    # Raycast passes an empty string for an omitted optional argument, so treat "" like "not given".
    parser.add_argument("end_year", nargs="?", default="")
    args = parser.parse_args(argv)

    current_year = datetime.now().year
    amount = args.amount.strip().lstrip("$").replace(",", "")
    start_year = args.start_year.strip()
    end_year = args.end_year.strip() or str(current_year)

    if not re.fullmatch(r"\d{4}", start_year):
        fail("Error: starting year must be a 4-digit year.")

    if not re.fullmatch(r"\d{4}", end_year):
        fail("Error: ending year must be a 4-digit year.")

    if not re.fullmatch(r"-?\d+(\.\d+)?", amount):
        fail("Error: amount must be a valid number (e.g. 100 or 99.95).")

    start_year_i = int(start_year)
    end_year_i = int(end_year)
    amount_f = float(amount)

    if start_year_i > end_year_i:
        fail("Error: starting year must be less than or equal to ending year.")

    if start_year_i < 1913 or end_year_i > current_year:
        fail(f"Error: valid year range is 1913 to {current_year}.")

    return start_year_i, end_year_i, amount_f


CACHE_FILE = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "inflation-calculator" / "cpiaucns.csv"
CACHE_MAX_AGE_SECONDS = 24 * 60 * 60


def read_cache(max_age: float | None) -> str | None:
    """Cached CSV text, or None if missing or (when max_age is given) older than max_age seconds."""
    try:
        if max_age is not None and time.time() - CACHE_FILE.stat().st_mtime > max_age:
            return None
        return CACHE_FILE.read_text(encoding="utf-8") or None
    except OSError:
        return None


def write_cache(csv_text: str) -> None:
    try:
        CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = CACHE_FILE.with_suffix(".tmp")
        tmp.write_text(csv_text, encoding="utf-8")
        tmp.replace(CACHE_FILE)
    except OSError:
        pass  # The cache is only an optimization.


def fetch_cpi_csv() -> str:
    """FRED's CPI CSV: from the cache if it is under a day old, else downloaded (and cached)."""
    cached = read_cache(CACHE_MAX_AGE_SECONDS)
    if cached:
        return cached

    # Use FRED's public CPI CSV feed (no API key required).
    fred_csv_url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCNS"
    try:
        with urlopen(fred_csv_url, timeout=20) as resp:
            csv_text = resp.read().decode("utf-8")
    except (URLError, TimeoutError, ValueError):
        # Offline or FRED is down: stale data beats no data.
        stale = read_cache(None)
        if stale:
            return stale
        raise RuntimeError("Error: could not fetch CPI data from FRED. Try again later.")

    write_cache(csv_text)
    return csv_text


def fetch_monthly_cpi() -> dict[int, dict[int, float]]:
    """CPI series (cached for a day). Returns {year: {month: cpi}}."""
    csv_text = fetch_cpi_csv()

    monthly: dict[int, dict[int, float]] = {}
    reader = csv.DictReader(csv_text.splitlines())
    for row in reader:
        values = list(row.values())
        if len(values) < 2:
            continue

        date_value = (values[0] or "").strip()
        cpi_value = (values[1] or "").strip()
        if not date_value or not cpi_value or cpi_value == ".":
            continue

        parts = date_value.split("-")
        if len(parts) < 2 or not parts[0].isdigit() or not parts[1].isdigit():
            continue

        monthly.setdefault(int(parts[0]), {})[int(parts[1])] = float(cpi_value)

    return monthly


def cpi_for_year(monthly: dict[int, dict[int, float]], year: int) -> tuple[float, str | None]:
    """CPI for a year, plus a note if it isn't a plain annual average.

    A full year is the average of its 12 months. A year still in progress would average only
    the months so far (understating its price level), so use its latest month instead.
    """
    months = monthly.get(year)
    if not months:
        raise RuntimeError(f"Error: CPI data unavailable for year {year}.")

    if len(months) < 12:
        latest_month = max(months)
        return months[latest_month], f"{year} uses the latest available month ({year}-{latest_month:02d})"

    return sum(months.values()) / len(months), None


def main() -> None:
    start_year, end_year, amount = parse_args(sys.argv[1:])

    try:
        monthly = fetch_monthly_cpi()
        start_cpi, start_note = cpi_for_year(monthly, start_year)
        end_cpi, end_note = cpi_for_year(monthly, end_year)
    except RuntimeError as exc:
        fail(str(exc))

    adjusted = amount * (end_cpi / start_cpi)
    inflation_pct = ((end_cpi - start_cpi) / start_cpi) * 100

    green = "\033[92m"
    purple = "\033[95m"
    reset = "\033[0m"

    before_amount = f"${amount:,.2f}"
    after_amount = f"${adjusted:,.2f}"

    year_width = max(len("Year"), len(str(start_year)), len(str(end_year)))
    amount_width = max(len("Amount"), len(before_amount), len(after_amount))

    divider = f"+-{'-' * year_width}-+-{'-' * amount_width}-+"

    print(divider)
    print(f"| {'Year':<{year_width}} | {'Amount':>{amount_width}} |")
    print(divider)
    print(f"| {green}{str(start_year):<{year_width}}{reset} | {purple}{before_amount:>{amount_width}}{reset} |")
    print(f"| {green}{str(end_year):<{year_width}}{reset} | {purple}{after_amount:>{amount_width}}{reset} |")
    print(divider)
    print(f"\n{purple}{inflation_pct:.2f}%{reset} inflation")

    notes = [note for note in dict.fromkeys([start_note, end_note]) if note]
    for note in notes:
        print(f"Note: {note}.")


if __name__ == "__main__":
    main()

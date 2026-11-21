"""FAB prints each card's rows under a "Main Card :" / "Supplementary Card :" header, and repeats
the main card's number in every page's header. A supplementary card's section that runs onto
the next page stays on that card: only a "Main Card :" header goes back to the main card.
Fictional data only."""

from __future__ import annotations

from pathlib import Path

from ccs_parser.banks.fab import parse_fab_statement
from tests.synthetic_pdf import Line, write_pdf

_DEBIT_X, _CREDIT_X = 470, 530


def _row(day: str, description: str, original: str, aed: str) -> Line:
    return [(30, f"{day}-01-2026 {day}-01-2026 {description}"), (330, original), (_DEBIT_X, aed)]


def _page_header() -> list[Line]:
    return [
        "MS JANE Q SAMPLE Main Card Product Statement Date Payment Due Date",
        "12 SAMPLE TOWER SAMPLE CASHBACK CARD 01-02-2026 26-02-2026",
        "Main Card Number Current Balance Minimum Payment Due",
        "4000 12** **** 2468 1,000.00 100.00",
        [(30, "Date"), (80, "Date"), (330, "Amount"), (_DEBIT_X, "Debit"), (_CREDIT_X, "Credit")],
    ]


_PAGES: list[list[Line]] = [
    [
        *_page_header(),
        "Main Card : 4000 12** **** 2468 SAMPLE CASHBACK CARD",
        _row("03", "CORNER GROCERY Dubai ARE", "AED 100.00", "100.00"),
        "Supplementary Card : 4000 12** **** 1357 SAMPLE CASHBACK CARD",
        "JOHN R SAMPLE",
        _row("05", "FUEL STATION Sharjah SHJ", "AED 200.00", "200.00"),
    ],
    [
        # The next page repeats the main card's number; the supplementary section goes on.
        *_page_header(),
        _row("07", "BOOK SHOP Dubai ARE", "AED 300.00", "300.00"),
        "Supplementary Card : 4000 12** **** 8642 SAMPLE CASHBACK CARD",
        "JOE T SAMPLE",
        _row("09", "CAFE SAMPLE Dubai ARE", "AED 400.00", "400.00"),
    ],
    [
        *_page_header(),
        _row("11", "TAXI SAMPLE Dubai ARE", "AED 500.00", "500.00"),
        "Main Card : 4000 12** **** 2468 SAMPLE CASHBACK CARD",
        _row("13", "PHARMACY SAMPLE Dubai ARE", "AED 600.00", "600.00"),
    ],
]


def test_a_supplementary_section_continues_across_a_page_break(tmp_path: Path) -> None:
    result = parse_fab_statement(write_pdf(tmp_path / "fab.pdf", _PAGES))
    cards = {tx.merchant_raw.split()[0]: tx.card_last4 for tx in result.transactions}
    assert cards == {
        "CORNER": "2468",
        "FUEL": "1357",
        "BOOK": "1357",  # page 2, still the first supplementary card
        "CAFE": "8642",
        "TAXI": "8642",  # page 3, still the second supplementary card
        "PHARMACY": "2468",  # a "Main Card :" header goes back to the main card
    }

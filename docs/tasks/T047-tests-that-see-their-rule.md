# T047 · Tests that see their rule
After: T041. Piece: 1. Effect: heavy. Found by: review 1, code 5, general 3.

## Done when
Each rule that review 1 could break with every test green has a test that fails when it is broken: the list in `docs/review/1-code.md`, finding 5, and `1-general.md`, finding 3.

## Test
Break each one at a time, see its test fail, put it back.

## Built
`backend/tests/test_edges.py`: 18 tests, each limit written out and tried on both sides. The program was right at every one; nothing in it was changed.

Each rule was broken in the code, one fault at a time, and put back. Before: the 147 tests noticed none of these. After: each one makes at least one of the new tests fail.

| Rule | Broken so | Seen by `test_…` |
|---|---|---|
| R016 | Consumables taken out | `r016_consumables_are_planned_…` |
| R004 | Overdue deliveries by row, not by day | `r004_overdue_deliveries_…` |
| Page 10 | Usable on one day: by the day they arrive, not by row | `page_10_deliveries_usable_on_one_day_…` |
| R005 | A delivery in another unit counts | `r005_a_delivery_in_another_unit_…` |
| R008 | Whoever waits for an overdue one is left out: more deliveries; fewer | `r008_who_waits_for_an_overdue_delivery_…` |
| R008 | The tolerance 0.0011; 0.0009 | `r008_the_figures_may_differ_by_a_thousandth_…` |
| Page 13 | Two orders without a sales line are linked | `p13_two_orders_without_a_sales_line_…` |
| R019 | A line of zero waits, when its material has a fault | `r019_a_line_of_zero_does_not_wait_…` |
| R019 | A hold is offered from a stock below zero | `r019_a_stock_below_zero_…` |
| R002 | A hold of the whole stock is told as more than the stock | `a_hold_is_told_when_it_is_more_…` |
| Limit | 10¹² one higher; a thousand times higher; itself refused | `a_quantity_of_a_million_million_…` |
| Limit | The years from 1999; from 2001; to 2098; to 2100 | `a_day_is_read_from_2000_to_2099_…` |
| C18 | “MO/10” and “MO/10-000” are one number | `c18_a_number_without_a_suffix_…` |
| R012 | Usable on the Start itself is called late | `r012_a_delivery_usable_on_the_start_itself_…` |
| P3 | “Newly short” counts all that are short | `p3_newly_short_and_no_longer_short_…` |
| P3 | “No longer short” is always 0; is all that were short | the same |
| R015 | Excel: always whole; always with decimals; one decimal | `r015_the_excel_file_shows_two_decimals_…` |

Two faults change nothing that can happen, and have no test. The review does not say which two it meant; these were found here, in the same rules, and 4,000 made-up plans come out the same with either:

- `months.py`, `ledger`: `need.qty > 0 and` before `differs(pool, need)`. A line of zero takes no delivery and misses nothing, so `differs` is already false for it.
- `readiness.py`, `linked`: `parent is child`. An order that names itself as its source would be linked to itself, and `family_of` takes each order once.

Not here: twenty tries for an address (review 1, code 5, and general 3). Another task changes that rule, and its test belongs there.

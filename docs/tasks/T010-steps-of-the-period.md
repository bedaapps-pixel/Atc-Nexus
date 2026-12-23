# T010 · The steps under an action belong to the months on the page
After: T003, T007. Piece: 1.

## Why
“Bring forward 10” at three months can stand above deliveries that add up to 40, because the page counts every order of the material, also after the period.

## How
`store.material_detail` counts what a delivery gives to the orders of the shown months only.

## Done when
- For any period, the late quantities of the deliveries add up to the “Bring forward” of the action.
- For any period, what orders take from overdue deliveries adds up to “Confirm delivery”.
- A delivery that serves no order of the period says so.

## Test
`test_t010_…` in `test_server.py`

## Built
Before: at one month the action said nothing, and the delivery under it said 30 late. After: equal for 1, 2, 3, 5 and 12 months.

`test_t010_the_steps_belong_to_the_months_on_the_page` failed on be96a0d and passes now. All other tests as before.

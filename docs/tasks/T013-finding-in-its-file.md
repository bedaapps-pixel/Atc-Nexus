# T013 · A finding names the file and the order it stands in
After: T002, T008. Piece: 1.

## Why
Two orders with the same turn, or an order number that cannot be read, are faults of the orders file. The page sends the person to the stock file and names no order.

## How
The fault comes with the order it was found in.

## Done when
- Both faults name the orders file, the row and the number of the order.
- Faults of the stock still name the stock file.

## Test
`test_t013_…` in `test_acceptance.py`

## Built
Before: both faults named the stock file and no order. After: the orders file, the row and the number.

`test_t013_a_fault_of_the_orders_names_the_orders_file` failed before and passes now.

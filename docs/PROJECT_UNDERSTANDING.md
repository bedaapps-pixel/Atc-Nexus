# Project Understanding

ATC Nexus turns Odoo Excel exports into a material plan for the planning department of a manufacturer of transformers, substations and meter boxes. Odoo records transactions. Nexus only reads exports and never reserves, issues, purchases or reschedules anything in Odoo.

## Questions the platform answers
| Decision | What the user must be able to see |
|---|---|
| Is stock sufficient? | Signed On Hand, QC hold, usable opening and the orders that consumed it |
| What is late? | Overdue supplier promises versus dated receipts that arrive after the need |
| What should we buy? | Demand left after all eligible open supply, with uncertain coverage highlighted |
| Can we start? | Raw Material and Consumables readiness per manufacturing order, with source lines |

## Inputs (one batch with a manual Snapshot Date)
| Role | Odoo export | Notes |
|---|---|---|
| Manufacturing Orders | `mrp.production` | Parent row + component continuation rows. PCON orders are ordinary MOs |
| Inventory | `product.product` | Signed On Hand; `Incoming` is a reconciliation control only |
| QC Hold (HM01) | `product.product` | Same headers; identified as a strict subset of inventory codes |
| Incoming Transfers | `stock.picking` | Header + operation rows; `Operations/Quantity` is the open remainder |
| Classification (optional) | `Classification_Reference` | SEC Item and Main Product; never changes quantities |

## Observed in the 16 Dec 2026 export (private data, not in this repository)
- 121,729 MO rows, 9,322 orders, 9,231 eligible (Confirmed 9,114, To Close 97, In Progress 20).
- 1,669 material and unit pools; 2 with unknown stock (missing row or unit mismatch).
- Prefixes `SF01/MO`, `PF01/MO`, `RM01/PCON`, `PF02/MO`; every order number is numeric, no priority ties.
- Some units are long free-text variants of PC, M or KG; matching is exact text.
- 93 inventory rows and 367 transfer operations without a code (excluded and reported).
- 39 pools where inventory Incoming differs from eligible transfers. In every case inventory Incoming is higher.

## Sources and precedence
1. Owner decisions recorded in `BUSINESS_RULES.md` (latest first).
2. `MASTER_PROMPT.md` (greenfield build instructions).
3. Developer handover (C1–C47 rules, A1–A54 scenarios). The earlier pilot is used only as a numeric comparison.

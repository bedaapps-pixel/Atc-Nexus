# User Guide

Nexus reads Odoo Excel exports and answers four questions: what is in stock, what is missing, which orders can start, and what to buy or chase. It never changes anything in Odoo.

## Read this first
- **Snapshot Date** is the day the exports were taken. Every date and overdue calculation uses it, not today's date. It stands in the menu with its age; the age turns orange after 3 days, because deliveries and stock have moved on since.
- **Revision** goes up each time data is published or restored. When someone publishes, a banner asks you to refresh.
- **—** means unknown. It never means zero.
- A filter hides rows. It never moves stock from one order to another.
- Quantities show up to two decimals; calculations use the full precision.

## Screens
| Screen | Use it to |
|---|---|
| Overview | See what to do first: four steps, the one to start with marked. Then how many orders can start and what holds the others. Every number opens its list |
| Material Plan | See which materials are short, from which month, and what to do about them. Study one material: stock, hold, receipts, and which order took what |
| MO Readiness | See which orders can start and what blocks the others |
| Shortage Analysis | List materials that need action, with quantities per month |
| Procurement Follow-up | Work by supplier or by material: late, expedite, purchase, QC hold, verify. **Most waiting orders first** shows which supplier to call first |
| Team Tasks | Give a follow-up to a colleague and track who holds it and for how long |
| Reports | Choose columns, filters and grouping, preview, save your settings and export to Excel |
| Data Center | Upload exports, check data quality and see earlier snapshots |
| Settings | Your profile and photo, light or dark appearance, and the planning rules |

The menu has the day's work first and, below the line, the data and administration. An arrow beside an entry shows the pages that belong to it, for example Overlap Review under MO Readiness.

Where a table has many filters, they are behind **Filters**. The number on the button says how many are on.

`Ctrl+K` finds every page, materials, orders, purchase orders, SEC Items, suppliers and sales lines. Click any balance to see how it was calculated and from which Excel rows. On a wide screen the details stay beside the table; select another row to go on, or press Escape to close them.

## Material Plan
Short materials come first, by the first short month, then the ones that are not confirmed, then the unknown ones. Materials with more demand lines come before the others.

The counts above the table filter it, one at a time. They follow the period and the other filters, and one material can be in several counts:

| Count | Lists |
|---|---|
| Short | Short in at least one month of the period |
| Not confirmed | Enough, but only if overdue supply arrives |
| Due this week | A delivery is scheduled within seven days from the Snapshot Date |
| QC hold | Some stock is on hold |
| Unknown | The stock or the order of allocation cannot be worked out |

The counts, First short and Most short look at the end of each month, also when the table shows weeks. Globally excluded materials raise no alert, so they are not in Short or Not confirmed. Under Condition, **Uncovered in the period** lists the materials that no stock or receipt covers in the selected months, with the quantity in a column.

| Column | Meaning |
|---|---|
| First short | First month in the selected period with a shortage. "Earlier" means that it was already short before the period and nothing new runs short in it |
| Most short | The lowest balance below zero at the end of a month in the period |
| Action | The most urgent step for the period; +1 means there is one more. Select it to open the follow-up |
| Months | The balance at the end of each month |

A **red** balance is short. An **orange** balance is **not confirmed**: it is enough only if overdue supply without a delivery date arrives. The word is written in the first month and holds for the months after it in the same colour. Select any number to see its sum. The **Columns** menu adds stock, hold, demand, incoming and every other quantity.

Select a material code for its details: stock, projection, demand in allocation order, receipts, and which order took what. The arrow at the top of the details opens them on a page of their own.

**Stock only**, beside the search, lists materials in stock that no open order needs. They are not part of any planning total. The search finds a code, description, category, order or PO.

The **Excel** button offers two workbooks: Material Plan (first short month, action and balances) and Material Requirements (what open orders need). Under Stock only it exports that list. Material Explorer used to be a separate screen; its old links open here.

## Order readiness
| Status | Meaning |
|---|---|
| Ready now | All materials are in stock |
| Covered by incoming | Stock and confirmed receipts arrive in time |
| Late material | Everything is covered, but something arrives after the Start date |
| Uncovered shortage | Some quantity has no supply at all |
| Data issue | Something is unknown or not confirmed. The cause says what, see below |
| No material lines | The order has components, but none is a raw material or consumable |

"Data issue" seldom means a mistake in Odoo. Overview and MO Readiness split these orders by cause, and each order has one cause:

| Cause | What to do |
|---|---|
| Delivery date not confirmed | The order counts on an overdue delivery. Get a confirmed date from the supplier |
| Delivery date and another cause | Get the date, then clear the other reason shown in the order |
| Incoming quantity does not match | The incoming quantity of a material differs from its open receipts. Compare them in Odoo |
| No component lines | The order, or an order linked to it, has no components. Add them in Odoo |
| Incomplete or conflicting record | Stock, unit, date, code or quantity is missing or contradicts another record. Correct it in Odoo |

An order can also wait for material that is short or late. Select a cause in MO Readiness to see how many do: a confirmed date alone does not make those ready.

Readiness is about materials only. It says nothing about machines or people.

**Compare a transfer**, in the details of an order that lacks stock, shows what would change if an earlier order gave it some: for this order, for the one that gives, and for any other. It is advice only. Agree with the people involved, for example with the "Create task" button, and make the change in Odoo.

**Overlap Review** lists MO and PCON orders for the same sale line and product, which may ask for the same material twice. With the "Approve demand overlap" permission, choose the order that keeps the need, the shared quantity and the proof. The numbers update for everyone within about a minute.

## Actions
| Action | What to do |
|---|---|
| Purchase required | No open supply covers it. Buy it |
| Expedite delivery | It arrives after it is needed. Ask for the target date shown |
| Late delivery | Its date has passed. Ask the supplier for a new date and update Odoo |
| QC hold review | Held stock could reduce a shortage. Ask Quality |
| Verify supply | Transfers and the inventory report disagree. Correct Odoo before buying or chasing |

## Publish new data
You need the "Review and publish data" permission.
1. Export the four Odoo reports together: Manufacturing Orders, Product Variant (all stock), Product Variant (HM01), Transfers. Keep the column titles as exported.
2. Open **Data Center → Import**, choose the Snapshot Date and drop the files. The classification file is needed only when it changes. File names do not matter.
   The seven steps at the top show how far the import is.
3. Wait for the check. Critical errors stop the upload and name the row. Correct Odoo and export again.
4. Review the summary and the changes against the current data, then select **Publish**. A preview expires after one hour. The message under the steps always says whether this import is published and which snapshot everyone sees.

If an upload fails, everyone keeps working on the previous data.

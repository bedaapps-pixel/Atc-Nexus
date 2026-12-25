/**
 * What the server really finds, in one small made-up plan. Written by backend/tests/test_finder.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_finder.py -k built
 */
import type { Found } from "../api/find";

export const foundAnswers = {
  "12": {
    "revision": 1,
    "orders": {
      "total": 3,
      "rows": [{"ref": "P/MO/112", "sec": "TEST-01", "status": "covered"}, {"ref": "P/MO/12", "sec": "TEST-01", "status": "late"}, {"ref": "P/MO/120", "sec": "", "status": "short"}],
    },
    "salesLines": {
      "total": 3,
      "rows": [{"name": "S-112", "orders": 1, "later": 0, "months": 4}, {"name": "S-12", "orders": 1, "later": 0, "months": 1}, {"name": "S-120", "orders": 0, "later": 1, "months": null}],
    },
    "secs": {"total": 0, "rows": []},
    "purchaseOrders": {
      "total": 5,
      "rows": [
        {"po": "PO-12", "key": "supplier:Dune Wire 12", "supplier": "Dune Wire 12", "months": 1, "material": {"code": "RM-01", "uom": "KG", "asked": true}, "materials": 1},
        {"po": "PO-121", "key": "supplier:Dune Rope 12", "supplier": "Dune Rope 12", "months": null, "material": {"code": "WIRE-12", "uom": "KG", "asked": true}, "materials": 1},
        {"po": "PO-122", "key": "supplier:Dune Idle 12", "supplier": "Dune Idle 12", "months": null, "material": {"code": "IDLE-12", "uom": "KG", "asked": false}, "materials": 1},
        {"po": "PO-123", "key": "supplier:Dune Else 12", "supplier": "Dune Else 12", "months": null, "material": null, "materials": 1},
        {"po": "PO-124", "key": "po:PO-124", "supplier": "Supplier not named", "months": null, "material": null, "materials": 1},
      ],
    },
    "suppliers": {
      "total": 4,
      "rows": [
        {"key": "supplier:Dune Else 12", "supplier": "Dune Else 12", "months": null, "material": null, "materials": 1},
        {"key": "supplier:Dune Idle 12", "supplier": "Dune Idle 12", "months": null, "material": {"code": "IDLE-12", "uom": "KG", "asked": false}, "materials": 1},
        {"key": "supplier:Dune Rope 12", "supplier": "Dune Rope 12", "months": null, "material": {"code": "WIRE-12", "uom": "KG", "asked": true}, "materials": 1},
        {"key": "supplier:Dune Wire 12", "supplier": "Dune Wire 12", "months": 1, "material": {"code": "RM-01", "uom": "KG", "asked": true}, "materials": 1},
      ],
    },
    "idle": {
      "total": 2,
      "rows": [
        {"code": "ELSE-12", "uom": "KG", "name": "Test wire", "held": 0, "excluded": false, "onHand": 0},
        {"code": "IDLE-12", "uom": "KG", "name": "Test wire", "held": 1, "excluded": false, "onHand": 3},
      ],
    },
  },
  "p/mo/12": {
    "revision": 1,
    "orders": {"total": 2, "rows": [{"ref": "P/MO/12", "sec": "TEST-01", "status": "late"}, {"ref": "P/MO/120", "sec": "", "status": "short"}]},
    "salesLines": {"total": 0, "rows": []},
    "secs": {"total": 0, "rows": []},
    "purchaseOrders": {"total": 0, "rows": []},
    "suppliers": {"total": 0, "rows": []},
    "idle": {"total": 0, "rows": []},
  },
  "test-01": {
    "revision": 1,
    "orders": {"total": 0, "rows": []},
    "salesLines": {"total": 0, "rows": []},
    "secs": {"total": 1, "rows": [{"name": "TEST-01", "orders": 2, "later": 0, "months": 4}]},
    "purchaseOrders": {"total": 0, "rows": []},
    "suppliers": {"total": 0, "rows": []},
    "idle": {"total": 0, "rows": []},
  },
  "nothing at all": {
    "revision": 1,
    "orders": {"total": 0, "rows": []},
    "salesLines": {"total": 0, "rows": []},
    "secs": {"total": 0, "rows": []},
    "purchaseOrders": {"total": 0, "rows": []},
    "suppliers": {"total": 0, "rows": []},
    "idle": {"total": 0, "rows": []},
  },
} satisfies Record<string, Found>;

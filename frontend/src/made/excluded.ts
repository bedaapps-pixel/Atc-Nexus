/**
 * What the server really answers when materials are excluded, of one small made-up plan. Written by
 * backend/tests/test_left_out.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_left_out.py -k built
 *
 * `satisfies` holds it against the types of the pages: a field more, a field less or another name is a fault of `tsc`.
 */
import type { ExcludedAnswers } from "./shape";

export const excludedAnswers = {
  "empty": {"version": 0, "months": 6, "rows": [], "alike": [], "categories": []},
  "find": {
    "total": 3,
    "rows": [
      {"code": "FB-1700", "uom": "PC", "name": "Test wire", "category": "Raw Material / Wire", "orders": 5, "excluded": false},
      {"code": "FB-9", "uom": "PC", "name": "Test wire", "category": "", "orders": 0, "excluded": false},
      {"code": "FB-OLD", "uom": "PC", "name": "Test wire", "category": "", "orders": 0, "excluded": false},
    ],
  },
  "look": {
    "held": 6,
    "freed": 4,
    "moved": [
      {"n": 2, "ref": "P/MO/00001", "sec": "TEST-01", "start": "2026-12-07", "before": "data", "after": "ready"},
      {"n": 6, "ref": "P/MO/00003", "sec": "TEST-01", "start": "2026-12-09", "before": "short", "after": "none"},
      {"n": 10, "ref": "P/MO/00006", "sec": "TEST-01", "start": "2026-12-14", "before": "short", "after": "none"},
      {"n": 9, "ref": "P/MO/00005", "sec": "TEST-01", "start": "2026-12-20", "before": "short", "after": "none"},
    ],
    "months": 6,
  },
  "list": {
    "version": 2,
    "months": 6,
    "rows": [
      {"code": "FB-1700", "uom": "PC", "name": "Test wire", "category": "Raw Material / Wire", "why": "Bought by the workshop", "by": "Pat", "at": "2026-12-03T07:05:00Z", "there": "asked", "n": 2, "orders": 5},
      {"code": "FB-9", "uom": "PC", "name": "Test wire", "category": "", "why": "Left over from an old job", "by": "Pat", "at": "2026-12-03T07:05:00Z", "there": "idle", "n": null, "orders": 0},
      {"code": "FB-OLD", "uom": "PC", "name": "", "category": "", "why": "Bought by the workshop", "by": "Pat", "at": "2026-12-03T07:05:00Z", "there": "gone", "n": null, "orders": 0},
    ],
    "alike": [{"code": "FB-1800", "uom": "PC", "name": "Test wire"}],
    "categories": ["Raw Material / Wire"],
  },
  "orders": {
    "revision": 2,
    "months": ["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01"],
    "states": {"data": 2, "short": 0, "late": 0, "covered": 0, "ready": 1, "none": 3},
    "unconfirmed": 1,
    "notSearched": 0,
    "rows": [
      {"n": 2, "ref": "P/MO/00001", "start": "2026-12-07", "passed": null, "old": false, "product": "[FG-X] Test assembly", "sec": "TEST-01", "secFrom": "direct", "group": "TX", "qty": 1, "uom": "PC", "state": "Confirmed", "soLine": "S-A", "status": "ready", "unconfirmed": false, "why": "", "leftOut": 1, "ready": "2026-12-01", "lateDays": 0, "alone": "", "parentN": null, "held": [], "note": null},
      {
        "n": 4,
        "ref": "P/MO/00002",
        "start": "2026-12-08",
        "passed": null,
        "old": false,
        "product": "[FG-X] Test assembly",
        "sec": "TEST-01",
        "secFrom": "direct",
        "group": "TX",
        "qty": 1,
        "uom": "PC",
        "state": "Confirmed",
        "soLine": "S-A",
        "status": "data",
        "unconfirmed": true,
        "why": "incoming_differs",
        "leftOut": 1,
        "ready": null,
        "lateDays": null,
        "alone": "",
        "parentN": null,
        "held": [
          {"key": "data:incoming_differs:CORE-1|KG", "kind": "check", "cause": "incoming_differs", "row": 5, "material": "CORE-1", "name": "Test wire", "supplier": "", "qty": null, "uom": "KG", "due": null, "days": null},
          {"key": "supplier:Test Vendor", "kind": "confirm", "cause": "", "row": 5, "material": "CORE-1", "name": "Test wire", "supplier": "Test Vendor", "qty": 1, "uom": "KG", "due": "2026-11-20", "days": 11},
        ],
        "note": null,
      },
      {"n": 6, "ref": "P/MO/00003", "start": "2026-12-09", "passed": null, "old": false, "product": "[FG-X] Test assembly", "sec": "TEST-01", "secFrom": "direct", "group": "TX", "qty": 1, "uom": "PC", "state": "Confirmed", "soLine": "S-A", "status": "none", "unconfirmed": false, "why": "left_out", "leftOut": 1, "ready": null, "lateDays": null, "alone": "", "parentN": null, "held": [], "note": null},
      {
        "n": 7,
        "ref": "P/MO/00004",
        "start": "2026-12-10",
        "passed": null,
        "old": false,
        "product": "[FG-X] Test assembly",
        "sec": "TEST-01",
        "secFrom": "direct",
        "group": "TX",
        "qty": 1,
        "uom": "PC",
        "state": "Confirmed",
        "soLine": "S-A",
        "status": "data",
        "unconfirmed": false,
        "why": "line_unread",
        "leftOut": 1,
        "ready": null,
        "lateDays": null,
        "alone": "",
        "parentN": null,
        "held": [
          {"key": "data:line_unread:P/MO/00004", "kind": "check", "cause": "line_unread", "row": null, "material": "", "name": "", "supplier": "", "qty": null, "uom": "", "due": null, "days": null},
        ],
        "note": null,
      },
      {"n": 10, "ref": "P/MO/00006", "start": "2026-12-14", "passed": null, "old": false, "product": "[FR-1] Frame", "sec": "TEST-01", "secFrom": "sales_line", "group": "TX", "qty": 1, "uom": "PC", "state": "Confirmed", "soLine": "S-9", "status": "none", "unconfirmed": false, "why": "left_out", "leftOut": 1, "ready": null, "lateDays": null, "alone": "", "parentN": 9, "held": [], "note": null},
      {"n": 9, "ref": "P/MO/00005", "start": "2026-12-20", "passed": null, "old": false, "product": "[FG-X] Test assembly", "sec": "TEST-01", "secFrom": "direct", "group": "TX", "qty": 1, "uom": "PC", "state": "Confirmed", "soLine": "S-9", "status": "none", "unconfirmed": false, "why": "left_out", "leftOut": 1, "ready": null, "lateDays": null, "alone": "", "parentN": null, "held": [], "note": null},
    ],
  },
  "order": {
    "order": {"n": 2, "ref": "P/MO/00001", "start": "2026-12-07", "passed": null, "old": false, "product": "[FG-X] Test assembly", "sec": "TEST-01", "secFrom": "direct", "group": "TX", "qty": 1, "uom": "PC", "state": "Confirmed", "soLine": "S-A", "status": "ready", "unconfirmed": false, "why": "", "leftOut": 1, "ready": "2026-12-01", "lateDays": 0, "alone": ""},
    "todo": [],
    "lines": [
      {"row": 2, "code": "RM-01", "name": "Test wire", "uom": "KG", "via": "", "need": 5, "stock": 5, "overdue": 0, "dated": 0, "late": 0, "missing": 0, "last": null, "noDay": false, "holds": false, "check": null},
    ],
    "noStart": [],
    "parts": [],
    "partOf": null,
    "note": null,
    "revision": 2,
  },
  "supplier": {
    "message": "Dear Test Vendor,\n\nPlease give us a new delivery date for:\n- PO-01: CORE-1, Test wire, 1 KG, was due 20 Nov 2026\n\nThank you.",
    "deliveries": [
      {
        "transfer": "IN/2",
        "po": "PO-01",
        "row": 3,
        "material": "CORE-1",
        "name": "Test wire",
        "uom": "KG",
        "open": 1,
        "needed": 1,
        "due": "2026-11-20",
        "days": 11,
        "usable": null,
        "target": "2026-12-07",
        "daysEarlier": null,
        "kind": "date",
        "passed": false,
        "check": {"deliveries": 1, "stockReport": 0},
        "serves": [{"ref": "P/MO/00002", "sec": "TEST-01", "qty": 1, "waits": true}],
      },
    ],
    "orders": [{"n": 4, "ref": "P/MO/00002", "sec": "TEST-01", "start": "2026-12-08", "through": false, "also": [{"key": "data:incoming_differs:CORE-1|KG", "name": "CORE-1"}]}],
  },
  "refusals": {
    "changed": {
      "status": 409,
      "body": {
        "code": "changed",
        "message": "Somebody changed the list after this page read it, so nothing was done. Look at it as it is now.",
        "list": {
          "version": 2,
          "months": 6,
          "rows": [
            {"code": "FB-1700", "uom": "PC", "name": "Test wire", "category": "Raw Material / Wire", "why": "Bought by the workshop", "by": "Pat", "at": "2026-12-03T07:05:00Z", "there": "asked", "n": 2, "orders": 5},
            {"code": "FB-9", "uom": "PC", "name": "Test wire", "category": "", "why": "Left over from an old job", "by": "Pat", "at": "2026-12-03T07:05:00Z", "there": "idle", "n": null, "orders": 0},
            {"code": "FB-OLD", "uom": "PC", "name": "", "category": "", "why": "Bought by the workshop", "by": "Pat", "at": "2026-12-03T07:05:00Z", "there": "gone", "n": null, "orders": 0},
          ],
          "alike": [{"code": "FB-1800", "uom": "PC", "name": "Test wire"}],
          "categories": ["Raw Material / Wire"],
        },
      },
    },
    "gone": {"status": 404, "body": {"code": "gone", "message": "CORE-1 is not on the list, so nothing was changed."}},
    "text": {"status": 400, "body": {"code": "text", "message": "Type the beginning of a code, or choose a category."}},
    "why": {"status": 400, "body": {"code": "why", "message": "Say why, in 300 letters at most."}},
    "not_allowed": {"status": 403, "body": {"code": "not_allowed", "message": "Your account cannot change which materials are excluded."}},
  },
} satisfies ExcludedAnswers;

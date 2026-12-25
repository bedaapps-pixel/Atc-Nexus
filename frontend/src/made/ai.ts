/**
 * What the server really answers about the assistant. Written by backend/tests/test_ai_answers.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_ai_answers.py
 */
import type { AiAnswers } from "./shape";

export const aiAnswers = {
  "opening": {"why": "", "words": "", "talk": null},
  "answers": [
    {
      "key": "00000000-0000-4000-8000-000000000000",
      "question": "Why does P/MO/26013 wait?",
      "at": "2026-12-21T06:00:00Z",
      "state": "done",
      "doing": "",
      "answer": {
        "plan": {"cutoff": "2026-12-01", "revision": 1},
        "text": "It waits for two things, and no single answer frees it.\n\n- [[M2]] ([[M2.name]]): [[a14]] are missing, and nobody has ordered them.\n- [[M1]] comes from [[S1]]. The delivery of [[a6]] is [[a7]] late, and its new day is not known.\n\n**Buy [[M2]] first**, to have it by [[a9]].",
        "about": [{"page": "MO Readiness", "shown": "P/MO/26013", "start": "", "table": "order", "months": 6}],
        "places": {
          "M1": {"uom": "PC", "kind": "material", "name": "Name of BL-0010", "label": "BL-0010"},
          "M2": {"uom": "KG", "kind": "material", "name": "Name of PB-0030", "label": "PB-0030"},
          "S1": {"kind": "supplier", "label": "Norrvik Steel"},
          "a6": {"of": "due, BL-0010", "set": "O1", "kind": "date", "unit": "", "value": "2026-11-11"},
          "a7": {"of": "days, BL-0010", "set": "O1", "kind": "number", "unit": "days", "value": 20},
          "a9": {"of": "by, PB-0030", "set": "O1", "kind": "date", "unit": "", "value": "2026-12-09"},
          "a14": {"of": "missing, PB-0030", "set": "O1", "kind": "number", "unit": "KG", "value": 595},
        },
      },
      "why": "",
      "good": null,
      "did": {},
    },
    {
      "key": "00000000-0000-4000-8000-000000000001",
      "question": "ليه الأمر P/MO/26013 واقف؟",
      "at": "2026-12-21T06:01:00Z",
      "state": "done",
      "doing": "",
      "answer": {
        "plan": {"cutoff": "2026-12-01", "revision": 1},
        "text": "الأمر [[O1]] مستني حاجتين:\n\n- [[M2]] ناقص منه [[a14]] ومحدش طلبه.\n- [[M1]] جاي من [[S1]]، وميعاده [[a6]] عدّى.\n\n**ابدأ بشراء [[M2]].**",
        "about": [{"page": "MO Readiness", "shown": "P/MO/26013", "start": "", "table": "order", "months": 6}],
        "places": {
          "M1": {"uom": "PC", "kind": "material", "name": "Name of BL-0010", "label": "BL-0010"},
          "M2": {"uom": "KG", "kind": "material", "name": "Name of PB-0030", "label": "PB-0030"},
          "O1": {"kind": "order", "label": "P/MO/26013"},
          "S1": {"kind": "supplier", "label": "Norrvik Steel"},
          "a6": {"of": "due, BL-0010", "set": "O1", "kind": "date", "unit": "", "value": "2026-11-11"},
          "a14": {"of": "missing, PB-0030", "set": "O1", "kind": "number", "unit": "KG", "value": 595},
        },
      },
      "why": "",
      "good": null,
      "did": {},
    },
    {
      "key": "00000000-0000-4000-8000-000000000002",
      "question": "How does PB-0030 look over the next months?",
      "at": "2026-12-21T06:02:00Z",
      "state": "done",
      "doing": "",
      "answer": {
        "plan": {"cutoff": "2026-12-01", "revision": 1},
        "text": "[[M1]] stays below zero from the first month on.\n\n[[c1]]",
        "about": [{"page": "Material Explorer", "shown": "Material is PB-0030", "start": "", "table": "projection", "months": 6}],
        "places": {
          "M1": {"uom": "KG", "kind": "material", "name": "Name of PB-0030", "label": "PB-0030"},
          "c1": {
            "by": "month",
            "set": "d1",
            "kind": "bars",
            "unit": "KG",
            "about": "Material is PB-0030",
            "looks": null,
            "title": "Balance at the end of each month",
            "labels": ["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01"],
            "series": [{"id": "closing", "look": "rest", "name": "Closing", "values": [-595, -675, -675, -675, -675, -675]}],
            "labelKind": "month",
          },
        },
      },
      "why": "",
      "good": null,
      "did": {},
    },
  ],
  "waiting": {
    "key": "00000000-0000-4000-8000-000000000003",
    "asks": [
      {"key": "00000000-0000-4000-8000-000000000004", "question": "What needs me today?", "at": "2026-12-21T06:03:00Z", "state": "waiting", "doing": "", "answer": null, "why": "", "good": null, "did": {}},
    ],
  },
  "failed": {
    "key": "00000000-0000-4000-8000-000000000003",
    "asks": [
      {"key": "00000000-0000-4000-8000-000000000004", "question": "What needs me today?", "at": "2026-12-21T06:03:00Z", "state": "failed", "doing": "", "answer": null, "why": "away", "good": null, "did": {}},
    ],
  },
  "settings": {
    "version": 1,
    "month": {"spent": 0.03, "most": 50, "near": false, "asks": 4, "first": "2026-12-01"},
    "day": 20,
    "there": true,
    "trouble": "",
    "rated": {"good": 0, "wrong": 0},
    "people": [
      {"id": 1, "fullName": "Ann Planner", "photo": null, "role": "super_admin", "on": true, "byRole": true, "files": true, "asks": 4, "cost": 0.03},
      {"id": 2, "fullName": "Omar Planner", "photo": null, "role": "engineer", "on": true, "byRole": false, "files": true, "asks": 0, "cost": 0},
      {"id": 3, "fullName": "Rana Reader", "photo": null, "role": "viewer", "on": false, "byRole": false, "files": false, "asks": 0, "cost": 0},
    ],
  },
  "changed": {"status": 409, "body": {"code": "changed", "message": "Somebody else changed these settings meanwhile. Look at them as they are now."}},
  "day": {
    "why": "day",
    "words": "You have reached your limit for today. The assistant is back tomorrow.",
    "talk": {
      "key": "00000000-0000-4000-8000-000000000003",
      "asks": [
        {"key": "00000000-0000-4000-8000-000000000004", "question": "What needs me today?", "at": "2026-12-21T06:03:00Z", "state": "failed", "doing": "", "answer": null, "why": "away", "good": null, "did": {}},
      ],
    },
  },
  "off": {
    "why": "off",
    "words": "The assistant is not available just now. Everything else in Nexus works.",
    "talk": {
      "key": "00000000-0000-4000-8000-000000000003",
      "asks": [
        {"key": "00000000-0000-4000-8000-000000000004", "question": "What needs me today?", "at": "2026-12-21T06:03:00Z", "state": "failed", "doing": "", "answer": null, "why": "away", "good": null, "did": {}},
      ],
    },
  },
} satisfies AiAnswers;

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
  "makes": {
    "report": {
      "key": "00000000-0000-4000-8000-000000000003",
      "question": "Send me an Excel and a PDF of what is missing, and every day at seven",
      "at": "2026-12-21T06:03:00Z",
      "state": "done",
      "doing": "",
      "answer": {
        "plan": {"cutoff": "2026-12-01", "revision": 1},
        "text": "Both files are ready, with [[a1]] materials in them.\n\n[[f1]]\n\nAnd it can come every morning:\n\n[[p1]]",
        "about": [{"page": "Material Explorer", "shown": "", "start": "", "table": "materials", "months": 6}],
        "places": {
          "a1": {"of": "Number of materials", "set": "d1", "kind": "number", "unit": "", "value": 2},
          "f1": {"rows": 2, "what": "paper", "files": ["excel", "pdf"], "paper": "00000000-0000-4000-8000-000000000004", "parts": ["What is missing"], "title": "Missing materials"},
          "p1": {
            "act": "report",
            "says": [
              {"after": "Excel and PDF", "field": "Files"},
              {"after": "What is missing", "field": "In it"},
              {"after": "Every day at 07:00", "field": "When"},
              {"after": "In your notices in Nexus", "field": "Arrives"},
            ],
            "what": "proposal",
            "title": "Missing materials",
          },
        },
      },
      "why": "",
      "good": null,
      "did": {},
    },
    "alert": {
      "key": "00000000-0000-4000-8000-000000000005",
      "question": "Tell me when something new runs short",
      "at": "2026-12-21T06:05:00Z",
      "state": "done",
      "doing": "",
      "answer": {
        "plan": {"cutoff": "2026-12-01", "revision": 1},
        "text": "Nexus can look at every new plan:\n\n[[p1]]",
        "about": [],
        "places": {
          "p1": {
            "act": "alert",
            "says": [
              {"after": "Material Explorer: Shortage of the Period above 0", "field": "Tells you of"},
              {"after": "After every new plan", "field": "Looks"},
              {"after": "Only what was not there the time before", "field": "Tells"},
            ],
            "what": "proposal",
            "title": "Something new runs short",
          },
        },
      },
      "why": "",
      "good": null,
      "did": {},
    },
    "task": {
      "key": "00000000-0000-4000-8000-000000000006",
      "question": "Give me a task to call about P/MO/26013, and open what nothing covers",
      "at": "2026-12-21T06:06:00Z",
      "state": "done",
      "doing": "",
      "answer": {
        "plan": {"cutoff": "2026-12-01", "revision": 1},
        "text": "[[S1]] is late with [[M1]], so a call comes first.\n\n[[p1]]\n\n[[w1]]",
        "about": [],
        "places": {
          "M1": {"uom": "PC", "kind": "material", "name": "Name of BL-0010", "label": "BL-0010"},
          "S1": {"kind": "supplier", "label": "Norrvik Steel"},
          "p1": {
            "act": "task",
            "says": [{"after": "Ann Planner (you)", "field": "For"}, {"after": "P/MO/26013", "field": "About"}, {"after": "Ask for the new day.", "field": "Words"}],
            "what": "proposal",
            "title": "Call Norrvik Steel",
          },
          "w1": {
            "left": [],
            "page": "report-readiness",
            "what": "page",
            "state": {"at": {"state": "Uncovered Shortage"}, "heads": {}, "table": {"sort": [], "order": [], "hidden": {}, "widths": {}, "filters": {}}},
            "title": "Orders that nothing covers",
          },
        },
      },
      "why": "",
      "good": null,
      "did": {},
    },
    "message": {
      "key": "00000000-0000-4000-8000-000000000007",
      "question": "Write to Norrvik Steel in English",
      "at": "2026-12-21T06:07:00Z",
      "state": "done",
      "doing": "",
      "answer": {
        "plan": {"cutoff": "2026-12-01", "revision": 1},
        "text": "Here it is, to be copied.\n\n[[m1]]",
        "about": [],
        "places": {
          "m1": {"to": "Norrvik Steel", "text": "Dear Norrvik Steel,\n\n2 PC of BL-0010 were expected on 11 Nov 2026 and have not arrived. Please confirm the new delivery date.\n\nThank you.", "what": "message", "title": "Late delivery of BL-0010"},
        },
      },
      "why": "",
      "good": null,
      "did": {},
    },
    "exclude": {
      "key": "00000000-0000-4000-8000-000000000008",
      "question": "Exclude PB-0030, the workshop buys it itself",
      "at": "2026-12-21T06:08:00Z",
      "state": "done",
      "doing": "",
      "answer": {
        "plan": {"cutoff": "2026-12-01", "revision": 1},
        "text": "Nothing changes before you press. These orders stand otherwise without [[M1]]:\n\n[[p1]]",
        "about": [],
        "places": {
          "M1": {"uom": "KG", "kind": "material", "name": "Name of PB-0030", "label": "PB-0030"},
          "p1": {
            "act": "exclude",
            "says": [
              {"after": "PB-0030, Name of PB-0030, KG", "field": "Material"},
              {"after": "1: P/MO/26016", "field": "Become No material lines"},
              {"after": "1 order, by something else", "field": "Stay held"},
              {"after": "Gone from every page, report, file and count", "field": "For everybody"},
              {"after": "The workshop buys it itself", "field": "Why"},
            ],
            "what": "proposal",
            "title": "PB-0030",
          },
        },
      },
      "why": "",
      "good": null,
      "did": {},
    },
  },
  "did": [{"p1": {"at": "2026-12-21T06:09:00Z", "regular": 1}}, {"p1": {"at": "2026-12-21T06:10:00Z", "regular": 2}}, {"p1": {"at": "2026-12-21T06:11:00Z", "no": true}}],
  "mine": {
    "there": true,
    "regulars": [
      {"id": 2, "kind": "alert", "title": "Something new runs short", "days": [], "on": true, "version": 1, "hour": null, "next": null, "lastAt": null, "last": "", "asked": false, "making": false, "files": [], "what": "Material Explorer: Shortage of the Period above 0"},
      {
        "id": 1,
        "kind": "report",
        "title": "Missing materials",
        "days": [0, 1, 2, 3, 4, 5, 6],
        "on": true,
        "version": 1,
        "hour": "07:00",
        "next": "2026-12-02T04:00:00Z",
        "lastAt": null,
        "last": "",
        "asked": false,
        "making": false,
        "files": ["excel", "pdf"],
        "what": "What is missing",
      },
    ],
    "papers": [{"key": "00000000-0000-4000-8000-000000000004", "title": "Missing materials", "at": "2026-12-21T06:04:00Z", "cutoff": "2026-12-01", "rows": 2, "files": ["excel", "pdf"]}],
  },
  "waiting": {
    "key": "00000000-0000-4000-8000-000000000009",
    "asks": [
      {"key": "00000000-0000-4000-8000-000000000010", "question": "What needs me today?", "at": "2026-12-21T06:12:00Z", "state": "waiting", "doing": "", "answer": null, "why": "", "good": null, "did": {}},
    ],
  },
  "failed": {
    "key": "00000000-0000-4000-8000-000000000009",
    "asks": [
      {"key": "00000000-0000-4000-8000-000000000010", "question": "What needs me today?", "at": "2026-12-21T06:12:00Z", "state": "failed", "doing": "", "answer": null, "why": "away", "good": null, "did": {}},
    ],
  },
  "settings": {
    "version": 1,
    "month": {"spent": 0.08, "most": 50, "near": false, "asks": 9},
    "day": 20,
    "there": true,
    "trouble": "",
    "rated": {"good": 0, "wrong": 0},
    "people": [
      {"id": 1, "fullName": "Ann Planner", "photo": null, "role": "super_admin", "on": true, "byRole": true, "files": true, "asks": 9, "cost": 0.08},
      {"id": 2, "fullName": "Omar Planner", "photo": null, "role": "engineer", "on": true, "byRole": false, "files": true, "asks": 0, "cost": 0},
      {"id": 3, "fullName": "Rana Reader", "photo": null, "role": "viewer", "on": false, "byRole": false, "files": false, "asks": 0, "cost": 0},
    ],
  },
  "changed": {"status": 409, "body": {"code": "changed", "message": "Somebody else changed these settings meanwhile. Look at them as they are now."}},
  "day": {
    "why": "day",
    "words": "You have reached your limit for today. The assistant is back tomorrow.",
    "talk": {
      "key": "00000000-0000-4000-8000-000000000009",
      "asks": [
        {"key": "00000000-0000-4000-8000-000000000010", "question": "What needs me today?", "at": "2026-12-21T06:12:00Z", "state": "failed", "doing": "", "answer": null, "why": "away", "good": null, "did": {}},
      ],
    },
  },
  "off": {
    "why": "off",
    "words": "The assistant is not available just now. Everything else in Nexus works.",
    "talk": {
      "key": "00000000-0000-4000-8000-000000000009",
      "asks": [
        {"key": "00000000-0000-4000-8000-000000000010", "question": "What needs me today?", "at": "2026-12-21T06:12:00Z", "state": "failed", "doing": "", "answer": null, "why": "away", "good": null, "did": {}},
      ],
    },
  },
} satisfies AiAnswers;

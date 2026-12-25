/**
 * What the server really answers when material would change hands, of one small made-up plan. Written by
 * backend/tests/test_hands_answers.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_hands_answers.py -k built
 *
 * `satisfies` holds it against the types of the page: a field more, a field less or another name is a fault of `tsc`.
 */
import type { LetGo, Move } from "../api/hands";

export const handsAnswers = {
  "letGo": {
    "P/MO/1": {
      "revision": 1,
      "order": {
        "n": 2,
        "ref": "P/MO/1",
        "sec": "",
        "start": "2026-12-05",
        "before": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "confirm", "cause": "", "about": "", "material": "OLD", "name": "Test wire", "uom": "KG", "qty": 3},
            {"kind": "buy", "cause": "", "about": "", "material": "ST", "name": "Test wire", "uom": "KG", "qty": 5},
          ],
        },
        "after": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "confirm", "cause": "", "about": "", "material": "OLD", "name": "Test wire", "uom": "KG", "qty": 3},
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
            {"kind": "buy", "cause": "", "about": "", "material": "ST", "name": "Test wire", "uom": "KG", "qty": 5},
            {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
          ],
        },
      },
      "holds": [{"code": "RM-01", "uom": "KG", "name": "Test wire", "qty": 10, "excluded": false}],
      "starts": [
        {
          "n": 5,
          "ref": "P/MO/2",
          "sec": "TEST-01",
          "start": "2026-12-09",
          "before": {
            "status": "short",
            "ready": null,
            "lateDays": null,
            "held": [
              {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
              {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
            ],
          },
          "after": {"status": "ready", "ready": "2026-12-01", "lateDays": 0, "held": []},
        },
      ],
      "others": [],
      "takes": [
        {"n": 2, "ref": "P/MO/1", "sec": "", "code": "OLD", "uom": "KG", "name": "Test wire", "lacks": 3, "givers": []},
        {"n": 2, "ref": "P/MO/1", "sec": "", "code": "ST", "uom": "KG", "name": "Test wire", "lacks": 5, "givers": []},
      ],
    },
    "P/MO/2": {
      "revision": 1,
      "order": {
        "n": 5,
        "ref": "P/MO/2",
        "sec": "TEST-01",
        "start": "2026-12-09",
        "before": {
          "status": "short",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
            {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
          ],
        },
        "after": {
          "status": "short",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
            {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
          ],
        },
      },
      "holds": [],
      "starts": [],
      "others": [],
      "takes": [
        {
          "n": 5,
          "ref": "P/MO/2",
          "sec": "TEST-01",
          "code": "RM-01",
          "uom": "KG",
          "name": "Test wire",
          "lacks": 10,
          "givers": [{"n": 2, "ref": "P/MO/1", "sec": "", "start": "2026-12-05", "holds": 10, "could": 10}],
        },
      ],
    },
    "P/MO/3": {
      "revision": 1,
      "order": {
        "n": 6,
        "ref": "P/MO/3",
        "sec": "TEST-01",
        "start": "2026-12-10",
        "before": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "check", "cause": "no_stock", "about": "", "material": "NONE", "name": "Test wire", "uom": "KG", "qty": null},
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 3},
          ],
        },
        "after": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "check", "cause": "no_stock", "about": "", "material": "NONE", "name": "Test wire", "uom": "KG", "qty": null},
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 3},
          ],
        },
      },
      "holds": [],
      "starts": [],
      "others": [],
      "takes": [
        {
          "n": 6,
          "ref": "P/MO/3",
          "sec": "TEST-01",
          "code": "RM-01",
          "uom": "KG",
          "name": "Test wire",
          "lacks": 3,
          "givers": [{"n": 2, "ref": "P/MO/1", "sec": "", "start": "2026-12-05", "holds": 10, "could": 3}],
        },
      ],
    },
    "P/MO/4": {
      "revision": 1,
      "order": {
        "n": 8,
        "ref": "P/MO/4",
        "sec": "TEST-01",
        "start": "2026-12-20",
        "before": {
          "status": "short",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 4},
            {"kind": "start", "cause": "start", "about": "P/MO/5", "material": "", "name": "", "uom": "", "qty": null},
          ],
        },
        "after": {
          "status": "short",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 4},
            {"kind": "start", "cause": "start", "about": "P/MO/5", "material": "", "name": "", "uom": "", "qty": null},
          ],
        },
      },
      "holds": [],
      "starts": [],
      "others": [],
      "takes": [
        {
          "n": 9,
          "ref": "P/MO/5",
          "sec": "TEST-01",
          "code": "RM-01",
          "uom": "KG",
          "name": "Test wire",
          "lacks": 4,
          "givers": [{"n": 2, "ref": "P/MO/1", "sec": "", "start": "2026-12-05", "holds": 10, "could": 4}],
        },
      ],
    },
    "P/MO/5": {
      "revision": 1,
      "order": {
        "n": 9,
        "ref": "P/MO/5",
        "sec": "TEST-01",
        "start": "2026-12-22",
        "before": {"status": "short", "ready": null, "lateDays": null, "held": [{"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 4}]},
        "after": {"status": "short", "ready": null, "lateDays": null, "held": [{"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 4}]},
      },
      "holds": [],
      "starts": [],
      "others": [],
      "takes": [
        {
          "n": 9,
          "ref": "P/MO/5",
          "sec": "TEST-01",
          "code": "RM-01",
          "uom": "KG",
          "name": "Test wire",
          "lacks": 4,
          "givers": [{"n": 2, "ref": "P/MO/1", "sec": "", "start": "2026-12-05", "holds": 10, "could": 4}],
        },
      ],
    },
    "P/MO/6": {
      "revision": 1,
      "order": {
        "n": 10,
        "ref": "P/MO/6",
        "sec": "TEST-01",
        "start": "2026-12-27",
        "before": {
          "status": "short",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 1},
            {"kind": "advance", "cause": "", "about": "", "material": "SOON", "name": "Test wire", "uom": "KG", "qty": 6},
          ],
        },
        "after": {
          "status": "short",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 1},
            {"kind": "advance", "cause": "", "about": "", "material": "SOON", "name": "Test wire", "uom": "KG", "qty": 6},
          ],
        },
      },
      "holds": [],
      "starts": [],
      "others": [],
      "takes": [
        {
          "n": 10,
          "ref": "P/MO/6",
          "sec": "TEST-01",
          "code": "RM-01",
          "uom": "KG",
          "name": "Test wire",
          "lacks": 1,
          "givers": [{"n": 2, "ref": "P/MO/1", "sec": "", "start": "2026-12-05", "holds": 10, "could": 1}],
        },
        {"n": 10, "ref": "P/MO/6", "sec": "TEST-01", "code": "SOON", "uom": "KG", "name": "Test wire", "lacks": 6, "givers": []},
      ],
    },
    "P/MO/7": {
      "revision": 1,
      "order": {
        "n": 12,
        "ref": "P/MO/7",
        "sec": "TEST-01",
        "start": "2026-12-06",
        "before": {
          "status": "late",
          "ready": "2026-12-10",
          "lateDays": 4,
          "held": [{"kind": "advance", "cause": "", "about": "", "material": "LATE", "name": "Test wire", "uom": "KG", "qty": 2}],
        },
        "after": {
          "status": "late",
          "ready": "2026-12-10",
          "lateDays": 4,
          "held": [{"kind": "advance", "cause": "", "about": "", "material": "LATE", "name": "Test wire", "uom": "KG", "qty": 2}],
        },
      },
      "holds": [],
      "starts": [],
      "others": [],
      "takes": [{"n": 12, "ref": "P/MO/7", "sec": "TEST-01", "code": "LATE", "uom": "KG", "name": "Test wire", "lacks": 2, "givers": []}],
    },
    "P/MO/8": {
      "revision": 1,
      "order": {
        "n": 13,
        "ref": "P/MO/8",
        "sec": "TEST-01",
        "start": "2026-12-28",
        "before": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [{"kind": "check", "cause": "no_components", "about": "P/MO/8", "material": "", "name": "", "uom": "", "qty": null}],
        },
        "after": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [{"kind": "check", "cause": "no_components", "about": "P/MO/8", "material": "", "name": "", "uom": "", "qty": null}],
        },
      },
      "holds": [],
      "starts": [],
      "others": [],
      "takes": [],
    },
    "P/MO/9": {
      "revision": 1,
      "order": {
        "n": 14,
        "ref": "P/MO/9",
        "sec": "TEST-01",
        "start": null,
        "before": {"status": "data", "ready": null, "lateDays": null, "held": [{"kind": "check", "cause": "no_start", "about": "P/MO/9", "material": "", "name": "", "uom": "", "qty": null}]},
        "after": {"status": "data", "ready": null, "lateDays": null, "held": [{"kind": "check", "cause": "no_start", "about": "P/MO/9", "material": "", "name": "", "uom": "", "qty": null}]},
      },
      "holds": [],
      "starts": [],
      "others": [],
      "takes": [],
    },
  },
  "from": {
    "P/MO/2": {
      "revision": 1,
      "code": "RM-01",
      "uom": "KG",
      "name": "Test wire",
      "qty": 10,
      "receiver": {
        "n": 5,
        "ref": "P/MO/2",
        "sec": "TEST-01",
        "start": "2026-12-09",
        "before": {
          "status": "short",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
            {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
          ],
        },
        "after": {"status": "ready", "ready": "2026-12-01", "lateDays": 0, "held": []},
      },
      "giver": {
        "n": 2,
        "ref": "P/MO/1",
        "sec": "",
        "start": "2026-12-05",
        "before": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "confirm", "cause": "", "about": "", "material": "OLD", "name": "Test wire", "uom": "KG", "qty": 3},
            {"kind": "buy", "cause": "", "about": "", "material": "ST", "name": "Test wire", "uom": "KG", "qty": 5},
          ],
        },
        "after": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "confirm", "cause": "", "about": "", "material": "OLD", "name": "Test wire", "uom": "KG", "qty": 3},
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
            {"kind": "buy", "cause": "", "about": "", "material": "ST", "name": "Test wire", "uom": "KG", "qty": 5},
            {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
          ],
        },
      },
      "others": [],
    },
    "P/MO/3": {
      "revision": 1,
      "code": "RM-01",
      "uom": "KG",
      "name": "Test wire",
      "qty": 3,
      "receiver": {
        "n": 6,
        "ref": "P/MO/3",
        "sec": "TEST-01",
        "start": "2026-12-10",
        "before": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "check", "cause": "no_stock", "about": "", "material": "NONE", "name": "Test wire", "uom": "KG", "qty": null},
            {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 3},
          ],
        },
        "after": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [{"kind": "check", "cause": "no_stock", "about": "", "material": "NONE", "name": "Test wire", "uom": "KG", "qty": null}],
        },
      },
      "giver": {
        "n": 2,
        "ref": "P/MO/1",
        "sec": "",
        "start": "2026-12-05",
        "before": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "confirm", "cause": "", "about": "", "material": "OLD", "name": "Test wire", "uom": "KG", "qty": 3},
            {"kind": "buy", "cause": "", "about": "", "material": "ST", "name": "Test wire", "uom": "KG", "qty": 5},
          ],
        },
        "after": {
          "status": "data",
          "ready": null,
          "lateDays": null,
          "held": [
            {"kind": "confirm", "cause": "", "about": "", "material": "OLD", "name": "Test wire", "uom": "KG", "qty": 3},
            {"kind": "buy", "cause": "", "about": "", "material": "ST", "name": "Test wire", "uom": "KG", "qty": 5},
            {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 3},
          ],
        },
      },
      "others": [
        {
          "n": 5,
          "ref": "P/MO/2",
          "sec": "TEST-01",
          "start": "2026-12-09",
          "before": {
            "status": "short",
            "ready": null,
            "lateDays": null,
            "held": [
              {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
              {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 5},
            ],
          },
          "after": {
            "status": "short",
            "ready": null,
            "lateDays": null,
            "held": [
              {"kind": "buy", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 8},
              {"kind": "advance", "cause": "", "about": "", "material": "RM-01", "name": "Test wire", "uom": "KG", "qty": 2},
            ],
          },
        },
      ],
    },
  },
  "refused": {"code": "holds", "message": "That is more than the other order has from stock. At most 10 KG can change hands."},
} satisfies { letGo: Record<string, LetGo>; from: Record<string, Move>; refused: object };

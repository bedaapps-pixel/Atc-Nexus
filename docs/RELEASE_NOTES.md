# Release Notes

## 1.0.0 — 22 December 2026
First complete version: Data Center, planning engine, planning screens, procurement follow-up, team tasks, thirteen Excel reports, Overview, search, notifications, accounts and activity log, encrypted backups.

New in the final review:
- The application is called Nexus.
- Data Quality lists orders whose Bill of Material names another material or none (C44).
- Settings shows the profile, the version, the state of the services and the last backup, and explains more planning rules.
- An approved overlap can no longer count more than the quantity of the line that supports it (C7).

Rule version `2026.12.1` is unchanged: no published number changes.

## Known limitations
- Data arrives only through Odoo exports; there is no live connection and nothing is written to Odoo.
- Orders of the same sale that appear both as MO and PCON are flagged, but there is no screen to approve a reduction. The engine supports it (C7).
- The advisory comparison "what if this order gave its material to that one" (C35, scenario A43) is not included.
- Profile photos are not included.
- Errors are written to the server logs; there is no separate error-monitoring service.
- Reports were opened in LibreOffice and openpyxl. Microsoft Excel itself has not been tried.
- Changing an exclusion on plant-size data re-assesses every order in the background, which takes several seconds.

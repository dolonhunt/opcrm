#!/usr/bin/env python3
"""Extract the 'Leads from Online' sheet of the BD team tracker workbook
into scripts/tracker-data/online-leads.json for the CRM import script."""
import json
import re
from pathlib import Path

import openpyxl

SRC = Path('/home/z/my-project/upload/Cha_Town_BD_Team_Lead_Tracker.xlsx')
OUT = Path('/home/z/my-project/scripts/tracker-data')
OUT.mkdir(exist_ok=True, parents=True)

wb = openpyxl.load_workbook(SRC, data_only=True)
ws = wb['Leads from Online']

HEADERS = {
    'date': 'Date',
    'name': 'Full Name',
    'phone': 'Phone Number',
    'source': 'Lead Source',
    'occupation': 'Occupation',
    'location': 'Interested Location',
    'remarks': 'Remarks (OP)',
    'status': 'Status',
    'assignedTo': 'Assigned To',
    'rejectionReason': 'Rejection Reason',
    'clientHandling': 'Client Handling',
    'assignedComment': 'Assigned Person (Comment)',
    'clientComment': 'Client Comment',
    'nextFollowUpDate': 'Next Follow-up Date',
    'followUpAlert': 'Follow-up Alert',
    'category': 'Category',
}


def cell_value(row, col_idx):
    v = ws.cell(row, col_idx).value
    if v is None:
        return None
    if isinstance(v, str):
        v = v.strip()
        return v if v not in ('', '*', 'Select', 'Select reason', 'Select Name') else None
    if isinstance(v, (int, float)):
        # phone numbers can arrive as numbers
        return str(int(v))
    return str(v)


# header row = row 3
header_row = 3
colmap = {}
for c in range(1, ws.max_column + 1):
    title = ws.cell(header_row, c).value
    if title is None:
        continue
    t = str(title).strip()
    for key, want in HEADERS.items():
        if t.lower().rstrip(' ').startswith(want.lower().rstrip(' ')) and key not in colmap:
            colmap[key] = c
print('column map:', colmap)

rows = []
for r in range(header_row + 1, ws.max_row + 1):
    row = {}
    for key, c in colmap.items():
        row[key] = cell_value(r, c)
    if not row.get('name') and not row.get('phone'):
        continue  # empty row
    # normalise dates: cell may be datetime or string
    dt = ws.cell(r, colmap['date']).value
    if hasattr(dt, 'strftime'):
        row['date'] = dt.strftime('%Y-%m-%d')
    rows.append(row)

# dedupe by phone, keep the LAST occurrence (newest data)
seen = {}
for row in rows:
    ph = (row.get('phone') or '').strip()
    if ph:
        seen[ph] = row
    else:
        seen[f"__nophone_{len(seen)}"] = row

out_rows = list(seen.values())
print('raw rows:', len(rows), '-> deduped:', len(out_rows))

# quick sanity: stage values distribution
from collections import Counter
print('statuses:', Counter(r.get('status') or '<blank>' for r in out_rows))
print('assigned:', Counter((r.get('assignedTo') or '').lower() for r in out_rows))
print('categories:', Counter(r.get('category') or '<blank>' for r in out_rows))

(OUT / 'online-leads.json').write_text(
    json.dumps(out_rows, ensure_ascii=False, indent=1), encoding='utf-8')
print('written:', OUT / 'online-leads.json')

"""Remove only the tracked FMS browser fixtures; run with the dev server stopped."""
import json
import re
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[2]
manifest = root / 'output/fms/test-fixtures.json'
if not manifest.exists():
    raise SystemExit('No tracked browser fixtures to remove.')
entry = json.loads(manifest.read_text())
entries = []
while entry:
    if not re.fullmatch(r'E2E\d{13}', entry['code']):
        raise RuntimeError('Refusing an unrecognized fixture prefix.')
    entries.append(entry)
    entry = entry.get('previous')

db = sqlite3.connect(root / 'storage/database.sqlite')
db.row_factory = sqlite3.Row
db.execute('PRAGMA foreign_keys=ON')
files = []
persons = set()
counts = {'owners': 0, 'drivers': 0, 'vehicles': 0, 'files': 0}
try:
    db.execute('BEGIN IMMEDIATE')
    for fixture in entries:
        code = fixture['code']
        for table, field, suffix in [('vehicles', 'vehicle_code', 'V'), ('drivers', 'driver_code', 'D'), ('owners', 'owner_code', 'O')]:
            record_id = fixture.get(table)
            if record_id is None:
                continue
            row = db.execute(f'SELECT * FROM {table} WHERE id=?', (record_id,)).fetchone()
            if row is None:
                continue
            if row[field] != f'{code}-{suffix}':
                raise RuntimeError('Fixture ID no longer matches its synthetic business code.')
            links = db.execute('SELECT * FROM fms_attachments WHERE entity=? AND record_id=?', (table, record_id)).fetchall()
            for link in links:
                file = db.execute('SELECT * FROM fms_files WHERE id=?', (link['file_id'],)).fetchone()
                if file['filename'] != 'FMS-E2E.txt' or file['disk'] != 'local':
                    raise RuntimeError('Unrecognized attachment: leave the fixture for manual review.')
                path = (root / 'storage' / file['key']).resolve()
                if not path.is_relative_to((root / 'storage/fms').resolve()):
                    raise RuntimeError('Attachment path is outside the FMS test directory.')
                files.append(path)
                db.execute('DELETE FROM fms_attachments WHERE id=?', (link['id'],))
                db.execute('DELETE FROM fms_files WHERE id=?', (file['id'],))
                counts['files'] += 1
            if table == 'vehicles':
                badges = db.execute('SELECT * FROM vehicle_badges WHERE vehicle_id=?', (record_id,)).fetchall()
                if any(b['badge_number'] != code + '-PH' for b in badges):
                    raise RuntimeError('Additional badge data exists on a synthetic vehicle; refusing cleanup.')
                assignments = db.execute('SELECT * FROM driver_assignments WHERE vehicle_id=?', (record_id,)).fetchall()
                if any(a['driver_id'] != fixture.get('drivers') for a in assignments):
                    raise RuntimeError('Additional driver data exists on a synthetic vehicle; refusing cleanup.')
                db.execute('DELETE FROM notification_logs WHERE vehicle_id=?', (record_id,))
                db.execute('UPDATE vehicle_badges SET previous_badge_id=NULL WHERE vehicle_id=?', (record_id,))
                db.execute('DELETE FROM vehicle_badges WHERE vehicle_id=?', (record_id,))
                db.execute('DELETE FROM driver_assignments WHERE vehicle_id=?', (record_id,))
            else:
                persons.add(row['person_id'])
            db.execute(f'DELETE FROM {table} WHERE id=?', (record_id,))
            counts[table] += 1
    for person in persons:
        references = db.execute('SELECT id FROM owners WHERE person_id=? UNION ALL SELECT id FROM drivers WHERE person_id=?', (person, person)).fetchall()
        if not references:
            db.execute('DELETE FROM persons WHERE id=?', (person,))
    if db.execute('PRAGMA foreign_key_check').fetchall():
        raise RuntimeError('Foreign-key verification failed; cleanup rolled back.')
    db.commit()
finally:
    db.close()
for file in files:
    file.unlink(missing_ok=True)
(root / 'output/fms/cleanup-result.json').write_text(json.dumps(counts, indent=2))
print('Tracked synthetic FMS browser records removed:', counts)

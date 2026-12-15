// Verify a real cron firing, then restore the user's settings even if an assertion fails.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const origin = 'http://127.0.0.1:13000';
const base = origin + '/main/api';
const block = fs
  .readFileSync('config.yml', 'utf8')
  .split('initialAdmin:')[1]
  .split('\n\n')[0];
const value = (key) =>
  block.match(new RegExp('^\\s+' + key + ':\\s*([^#\\n]+)', 'm'))[1].trim();
const login = await fetch(base + '/auth/sign-in/username', {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: value('username'),
    password: value('password'),
  }),
});
assert.equal(login.status, 200);
const cookie = login.headers
  .getSetCookie()
  .map((c) => c.split(';')[0])
  .join('; ');
const headers = {
  Cookie: cookie,
  Origin: origin,
  'Content-Type': 'application/json',
};
async function get(path) {
  const r = await fetch(base + path, { headers });
  assert.equal(r.status, 200, path);
  return r.json();
}
async function save(settings) {
  const r = await fetch(base + '/fms/settings', {
    method: 'PUT',
    headers: { ...headers, 'Idempotency-Key': `${Date.now()}.${randomUUID()}` },
    body: JSON.stringify(settings),
  });
  assert.equal(r.status, 200);
}
const { key: _key, ...original } = (await get('/fms/settings')).data;
const startedAt = new Date().toISOString();
const nextTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
}).format(new Date(Date.now() + 65000));
fs.writeFileSync(
  'output/fms/settings-before-schedule-test.json',
  JSON.stringify(original),
);
try {
  await save({ ...original, daily_check_time: nextTime + ':00' });
  console.log(
    'Waiting for the next real scheduler firing at',
    nextTime,
    'Asia/Ho_Chi_Minh',
  );
  let found;
  for (let attempt = 0; attempt < 24; attempt++) {
    const rows = (await get('/fms/checks')).data;
    found = rows.find(
      (r) =>
        r.source === 'scheduled' &&
        r.startedAt >= startedAt &&
        r.status !== 'running',
    );
    if (found) break;
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  assert.ok(found, 'A real scheduled check completed');
  assert.equal(found.status, 'succeeded');
  assert.equal(
    found.submitted,
    0,
    'Already notified badges are not sent twice',
  );
  const code = JSON.parse(
    fs.readFileSync('output/fms/test-fixtures.json', 'utf8'),
  ).code;
  const inbox = (await get('/notificationInApp/messages?pageSize=100')).data;
  const messages = inbox.filter((item) => JSON.stringify(item).includes(code));
  assert.equal(
    messages.length,
    1,
    'One durable inbox notification reached the administrator',
  );
  const schedules = (await get('/scheduler/schedules')).data;
  const task = schedules.find((s) => s.key === 'fms.badge-expiry');
  assert.ok(task);
  const occurrences = (
    await get(`/scheduler/schedules/${task.id}/occurrences?pageSize=20`)
  ).data;
  fs.writeFileSync(
    'output/fms/schedule-result.json',
    JSON.stringify(
      {
        check: found,
        scheduleKey: task.key,
        occurrenceStatuses: occurrences.map((o) => o.status),
        inboxCount: messages.length,
      },
      null,
      2,
    ),
  );
  console.log(
    'Real scheduled check succeeded; one durable inbox notification; duplicate suppressed',
  );
  // Delete only this synthetic test message from the confirmed administrator's inbox.
  for (const item of messages) {
    const r = await fetch(base + `/notificationInApp/messages/${item.id}`, {
      method: 'DELETE',
      headers,
    });
    assert.equal(r.status, 204);
  }
} finally {
  await save(original);
  await fetch(base + '/auth/sign-out', { method: 'POST', headers, body: '{}' });
  console.log('Original daily check time and recipients restored');
}

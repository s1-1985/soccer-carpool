// 添付ファイルの古いものの自動削除（eventfiles.js の cleanupOldFiles）が、予定のフォルダの一覧を読めるか（storage.rules）。
// ブラウザは使わない（REST）。2026-12-13
import { wipe, makeUser, chk, summary } from './lib.mjs';
const BUCKET = 'fc-ojimajr-hub.firebasestorage.app';
const ST = `http://127.0.0.1:9199/v0/b/${BUCKET}/o`;
async function token(email, name) {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=k', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postBody: 'id_token=' + encodeURIComponent(JSON.stringify({ sub: 'sub-' + email, email, email_verified: true, name })) + '&providerId=google.com', requestUri: 'http://127.0.0.1', returnSecureToken: true }) });
  return (await r.json()).idToken;
}
const upload = (tok, path) => fetch(`${ST}?name=${encodeURIComponent(path)}`, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'text/plain' }, body: 'x' }).then(r => r.status);
const listing = (tok, prefix) => fetch(`${ST}?prefix=${encodeURIComponent(prefix)}&delimiter=%2F`, { headers: tok ? { Authorization: 'Bearer ' + tok } : {} });

await wipe();
await makeUser('ok@x.jp', '承認済み', 'father');
await makeUser('wait@x.jp', '承認待ち', 'father', { status: 'pending' });
const ok = await token('ok@x.jp', '承認済み');
const wait = await token('wait@x.jp', '承認待ち');
chk('承認済みは予定のフォルダにファイルを置ける', (await upload(ok, 'teams/fc-ojima/events/111/a.txt')) === 200);
const r1 = await listing(ok, 'teams/fc-ojima/events/');
const j1 = r1.ok ? await r1.json() : {};
chk('承認済みは予定のフォルダの一覧（events の下）を読める（古い添付の自動削除が使う）', r1.ok && (j1.prefixes || []).some(p => /111/.test(p)), r1.status + ' ' + JSON.stringify(j1.prefixes || []));
const r2 = await listing(ok, 'teams/fc-ojima/events/111/');
chk('承認済みは1つの予定のファイルの一覧を読める', r2.ok, r2.status);
chk('承認待ちは一覧を読めない', !(await listing(wait, 'teams/fc-ojima/events/')).ok);
chk('ログインしていない人は一覧を読めない', !(await listing(null, 'teams/fc-ojima/events/')).ok);
chk('承認済みでも予定のフォルダの外の一覧は読めない', !(await listing(ok, 'teams/fc-ojima/')).ok);
process.exit(summary() ? 1 : 0);

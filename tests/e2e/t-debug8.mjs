// 2026-12-04 ユーザー指示:
//  1) 帯同指導者が未定の予定では、ランダムに割り当てで監督・コーチを座席に入れない（出欠で本人が「参加」の人だけ入れる）
//  2) 参加の調整で選手を別の予定へ移したら、移動元の車の座席から自動で外す（取り消せば空いていれば戻る）
//  3) 会場登録は管理タブの中へ（上のタブから外し、管理の「会場」から開く）
import { put, get, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors } from './lib.mjs';
await wipe();
const jst = new Date(Date.now() + 9 * 3600e3);
const day = n => { const d = new Date(jst); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const M = [['p1', '小川 悠真', 'player', '3'], ['p2', '加藤 樹', 'player', '3'], ['p3', '新井 翼', 'player', '4'],
  ['f2', '加藤 健一', 'father', null, ['p2']], ['c1', '佐藤 監督', 'coach'], ['c2', '鈴木 コーチ', 'assist'], ['c3', '田中 コーチ', 'assist']];
for (const [id, name, role, grade, kids] of M) await put(`${T}/members/${id}`, Object.assign({ name, role }, grade ? { grade } : {}, kids ? { childrenIds: kids } : {}));
await put(`${T}/venues/v1`, { name: '笠懸球技場', address: '' });
await makeUser('a@example.com', '管理 太郎', 'admin');
const EA = '1900000710001', EB = '1900000710002';
await put(`${T}/events/${EA}`, { title: '岩松', date: day(2), type: 'game', target: ['3'] });
await put(`${T}/events/${EB}`, { title: '笠懸', date: day(2), type: 'game', target: ['4'] });
await put(`${T}/eventData/${EA}`, {
  attendance: [{ name: '小川 悠真', status: 'present', notes: '' }, { name: '加藤 樹', status: 'present', notes: '' }, { name: '田中 コーチ', status: 'present', notes: '' }],
  carRegistrations: [{ parent: '加藤 健一', canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 3, notes: '', extraPassengers: [] }] });

const ctx = await context({ email: 'a@example.com', name: '管理 太郎' });
const page = await ctx.newPage(); const errs = watchErrors(page); page.on('dialog', d => d.accept());

// 1) 帯同指導者が未定: ランダムに割り当てで監督・コーチを入れない（出欠で「参加」の田中 コーチだけ入る）
await page.goto(BASE + `/carpool/assignments.html?event=${EA}`);
await page.waitForSelector('.car-top-view', { timeout: 30000 });
await page.waitForTimeout(1200);
await page.evaluate(() => FCOjima.Carpool.Assignment.generateRandomAssignments());
await page.waitForTimeout(1500);
let seated = ((await get(`${T}/eventData/${EA}`)).assignments || []).flatMap(x => Object.values(x.seats || {}).flatMap(o => Object.values(o)));
chk('帯同指導者が未定: ランダムに割り当てで監督・コーチは座席に入れない（出欠で「参加」の指導者だけ入る）',
  !seated.includes('佐藤 監督') && !seated.includes('鈴木 コーチ') && seated.includes('田中 コーチ') && seated.includes('小川 悠真') && seated.includes('加藤 樹'), JSON.stringify(seated));
const waiting = await page.evaluate(() => [...document.querySelectorAll('#members-container .member-item')].map(e => e.innerText.replace(/\s+/g, '')));
chk('入れなかった監督・コーチは配置待ちに出る（手で座席に置ける）', waiting.some(t => t.includes('佐藤監督')) && waiting.some(t => t.includes('鈴木コーチ')), JSON.stringify(waiting));
// 帯同指導者が決まっていれば、その人は入る（従来どおり）
await put(`${T}/coachAssignments/${EA}`, { memberIds: ['c2'] });
await page.reload(); await page.waitForSelector('.car-top-view', { timeout: 30000 }); await page.waitForTimeout(1200);
await page.evaluate(() => FCOjima.Carpool.Assignment.generateRandomAssignments());
await page.waitForTimeout(1500);
seated = ((await get(`${T}/eventData/${EA}`)).assignments || []).flatMap(x => Object.values(x.seats || {}).flatMap(o => Object.values(o)));
chk('帯同指導者が決まっていれば、その人は座席に入る（担当でない監督は入らない）', seated.includes('鈴木 コーチ') && !seated.includes('佐藤 監督'), JSON.stringify(seated));

// 2) 参加の調整: 小川 悠真 を「岩松」→「笠懸」へ。移動元の座席から外れ、取り消すと戻る
await page.goto(BASE + '/hub/index.html');
await page.waitForFunction(() => window.FCOjima && FCOjima.Hub && FCOjima.Hub._eventsUnsub && (FCOjima.Hub.events || []).length >= 2, null, { timeout: 30000 });
await page.waitForTimeout(800);
const before = JSON.stringify((await get(`${T}/eventData/${EA}`)).assignments);
const rec = await page.evaluate(async ([ea, eb]) => {
  const H = FCOjima.Hub, m = H.members.find(x => x.name === '小川 悠真');
  const from = H.events.find(e => String(e.id) === ea), to = H.events.find(e => String(e.id) === eb);
  const r = await FCOjima.PlayerMove.move(m, from, to);
  window.__rec = r;
  return { seats: r.fromSeats };
}, [EA, EB]);
let dA = await get(`${T}/eventData/${EA}`);
seated = (dA.assignments || []).flatMap(x => Object.values(x.seats || {}).flatMap(o => Object.values(o)));
const st = (dA.attendance || []).find(a => a.name === '小川 悠真');
chk('参加の調整で別の予定へ移すと、移動元の車の座席から外れる（出欠は不参加）', !seated.includes('小川 悠真') && st && st.status === 'absent' && rec.seats.length === 1, JSON.stringify({ seated, st, rec }));
chk('ほかの人の座席はそのまま', seated.includes('加藤 樹') && seated.includes('鈴木 コーチ'), JSON.stringify(seated));
await page.evaluate(() => FCOjima.PlayerMove.undo(window.__rec));
await page.waitForTimeout(500);
dA = await get(`${T}/eventData/${EA}`);
chk('取り消すと、空いていれば元の座席に戻る', JSON.stringify(dA.assignments) === before, JSON.stringify(dA.assignments));

// 3) 会場登録は管理タブの中
const tabs = await page.evaluate(() => [...document.querySelectorAll('.tablinks')].map(b => b.textContent.trim()));
chk('上のタブに「会場登録」がない', !tabs.some(t => t.includes('会場登録')), JSON.stringify(tabs));
await page.evaluate(() => document.querySelector('.tablinks[onclick*="admin"]').click());
await page.waitForTimeout(600);
await page.click('#btn-venues');
await page.waitForTimeout(600);
const v = await page.evaluate(() => ({ open: getComputedStyle(document.getElementById('venues-modal')).display !== 'none',
  items: document.querySelectorAll('#venues-list .venue-item, #venues-list > *').length, list: document.getElementById('venues-list').innerText }));
chk('管理タブの「会場」で会場の一覧が開く', v.open && /笠懸球技場/.test(v.list), JSON.stringify(v));
await page.click('#add-venue');
await page.waitForTimeout(500);
const onTop = await page.evaluate(() => {
  const m = document.getElementById('venue-modal'); if (getComputedStyle(m).display === 'none') return 'closed';
  const c = m.querySelector('.modal-content').getBoundingClientRect();
  const el = document.elementFromPoint(c.x + c.width / 2, c.y + 30);
  return !!(el && el.closest('#venue-modal'));
});
chk('「会場を追加」の画面が会場の一覧より手前に開く', onTop === true, String(onTop));
await page.fill('#venue-name', '新しい会場');
await page.evaluate(() => { const f = document.getElementById('venue-form'); if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true })); });
await page.waitForTimeout(1500);
const after = await page.evaluate(() => ({ list: document.getElementById('venues-list').innerText, listOpen: getComputedStyle(document.getElementById('venues-modal')).display !== 'none' }));
chk('追加した会場が一覧に出る（一覧は開いたまま）', /新しい会場/.test(after.list) && after.listOpen, JSON.stringify(after));
await page.setViewportSize({ width: 360, height: 760 });
await page.waitForTimeout(500);
const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
chk('360px で会場の一覧に横はみ出しがない', ov.sw <= ov.cw + 1, JSON.stringify(ov));
chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404/.test(e)).length === 0, errs.join(' | ').slice(0, 300));
await ctx.close();
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

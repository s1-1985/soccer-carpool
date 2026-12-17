// 予定を消すと帯同指導者・当番の割り当ても消える／壊れた座席の保存データで割り当ての画面が止まらない／
// 名簿にない名前が座席に残っていたら「対象外」と知らせる（2026-12-17）
import { put, get, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors, fakeToday } from './lib.mjs';
fakeToday('2026-12-17');
await wipe();
const EV = '1900000171001';
const EB = '1900000171002';
await put(`${T}/members/c1`, { name: '佐藤 監督', role: 'coach', abbr: '佐藤' });
await put(`${T}/members/p1`, { name: '選手 一', role: 'player', grade: '3' });
await put(`${T}/members/p2`, { name: '選手 二', role: 'player', grade: '3' });
await put(`${T}/members/f1`, { name: '保護者 一', role: 'mother', childrenIds: ['p1'] });
await put(`${T}/events/${EV}`, { title: '消す予定', date: '2026-12-20', type: 'game', target: ['3'] });
await put(`${T}/events/${EB}`, { title: '壊れた座席', date: '2026-12-21', type: 'game', target: ['3'] });
await put(`${T}/eventData/${EV}`, { attendance: [{ name: '選手 一', status: 'present', notes: '' }] });
await put(`${T}/coachAssignments/${EV}`, { memberIds: ['c1'] });
await put(`${T}/dutyAssignments/${EV}`, { eventId: EV, groupId: 'g1', groupName: 'A班' });
await put(`${T}/eventData/${EB}`, {
  attendance: [{ name: '選手 一', status: 'present', notes: '' }, { name: '選手 二', status: 'present', notes: '' }],
  carRegistrations: [{ parent: '保護者 一', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '',
    extraPassengers: [{ name: '妹', seatType: '後"]列', seatIndex: 0 }] }],
  assignments: [{ carIndex: 0, driver: '保護者 一', seats: { '中列': { 0: '選手 一', 'x"]': '選手 二' }, '後"]列': { 0: '選手 二' } } }]
});
// 名簿にない名前（消したメンバー）・兄弟児・車提供で名前を入れた運転手（名簿にない）
const EC = '1900000171003';
await put(`${T}/events/${EC}`, { title: '名簿にない名前', date: '2026-12-22', type: 'game', target: ['3'] });
await put(`${T}/eventData/${EC}`, {
  attendance: [{ name: '選手 一', status: 'present', notes: '' }],
  carRegistrations: [
    { parent: '保護者 一', canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0, notes: '', extraPassengers: [{ name: '妹', seatType: '中列', seatIndex: 2 }] },
    { parent: '近所 さん', canDrive: 'both', frontSeat: 1, middleSeat: 1, backSeat: 0, notes: '', extraPassengers: [] }
  ],
  manualDriverNames: ['近所 さん'],
  assignments: [{ carIndex: 0, driver: '保護者 一', seats: { '助手席': { 0: '荷物' }, '中列': { 0: '選手 一', 1: '消した 人', 2: '妹' } } }]
});
await makeUser('adm@example.com', '管理 太郎', 'admin');
const ctx = await context({ email: 'adm@example.com', name: '管理 太郎' });
const page = await ctx.newPage();
const errs = watchErrors(page);
page.on('dialog', d => d.accept());

// 壊れた座席の保存データ
await page.goto(BASE + `/carpool/assignments.html?event=${EB}`);
await page.waitForFunction(() => document.querySelectorAll('.car-layout').length === 1 && document.querySelector('#members-container .member-item'), null, { timeout: 30000 });
await page.waitForTimeout(600);
const st = await page.evaluate(() => ({
  seated: [...document.querySelectorAll('.car-layout .seat.filled[data-person]')].map(s => s.dataset.person),
  dock: [...document.querySelectorAll('#members-container .member-item')].map(m => m.dataset.name)
}));
chk('知らない座席の種類・番号が保存されていても画面は止まらず、正しい席の人は座り、ほかは配置待ちに出る', st.seated.includes('選手 一') && st.dock.includes('選手 二'), JSON.stringify(st));

await page.goto(BASE + `/carpool/assignments.html?event=${EC}`);
await page.waitForFunction(() => document.querySelectorAll('.car-layout').length === 2 && document.querySelector('#members-container .member-item'), null, { timeout: 30000 });
await page.waitForTimeout(800);
const oc = await page.evaluate(() => ({
  outside: [...document.querySelectorAll('.seat.seat-outside')].map(s => s.dataset.person),
  warn: (document.getElementById('seat-outside-warning') || {}).textContent || ''
}));
chk('名簿にない名前が座席に残っていれば「対象外」と出て上部で知らせる（荷物・兄弟児・選手は対象外にしない）',
  JSON.stringify(oc.outside) === JSON.stringify(['消した 人']) && /名簿から消した人/.test(oc.warn) && /消した 人/.test(oc.warn), JSON.stringify(oc));
await page.tap('#seat-outside-warning .seat-absent-clear-btn');
await page.waitForTimeout(300);
await page.evaluate(() => FCOjima.Carpool.whenSaved());
const dc = await get(`${T}/eventData/${EC}`);
chk('「座席から外す」で名簿にない名前を外せる（ほかの席はそのまま）', !JSON.stringify(dc.assignments).includes('消した 人') && JSON.stringify(dc.assignments).includes('選手 一') && JSON.stringify(dc.assignments).includes('妹'), JSON.stringify(dc.assignments));
// 車提供で名前を入れた運転手（名簿にない）が座席に乗っても対象外にしない
await page.evaluate(() => {
  const A = FCOjima.Carpool.Assignment;
  A._setCarDriver && A._setCarDriver(1, '');
  const seat = document.querySelector('.car-layout[data-car-index="0"] .seat[data-seat-type="中列"][data-seat-index="1"]');
  A.setSeatOccupant(seat, '近所 さん');
});
const md = await page.evaluate(() => [...document.querySelectorAll('.seat.seat-outside')].map(s => s.dataset.person));
chk('車提供で名前を入れた運転手（名簿にない）が座席にいても対象外にしない', !md.includes('近所 さん'), JSON.stringify(md));

// 予定を消す
await page.goto(BASE + '/hub/index.html');
await page.waitForFunction(() => window.FCOjima && FCOjima.Hub && FCOjima.Hub.Calendar && (FCOjima.Hub.events || []).some(e => String(e.id) === '1900000171001'), null, { timeout: 30000 });
await page.waitForTimeout(800);
await page.evaluate(() => FCOjima.Hub.Calendar.deleteEvent('1900000171001'));
await page.waitForTimeout(2500);
const ev = await get(`${T}/events/${EV}`);
const ca = await get(`${T}/coachAssignments/${EV}`);
const da = await get(`${T}/dutyAssignments/${EV}`);
const ed = await get(`${T}/eventData/${EV}`);
chk('予定を消すと、出欠・配車に加えて帯同指導者・当番の割り当ても消える', !ev && !ed && !ca && !da, JSON.stringify({ ev: !!ev, ed: !!ed, ca, da }));
chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404|open-meteo|gsi|storage/i.test(e)).length === 0, errs.join(' | ').slice(0, 300));
await ctx.close();
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

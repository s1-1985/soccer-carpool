// 予定を消すと帯同指導者・当番の割り当ても消える／壊れた座席の保存データで割り当ての画面が止まらない（2026-12-17）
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

// 行きのみ・帰りのみの車の席を、行きと帰りに分けて数える（2026-12-17 ユーザーの判断「向きごとに数える」）
// 以前は往復の車と同じに数え、帰りの席が足りなくても「足りている」と出ていた
import { put, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors, fakeToday } from './lib.mjs';
fakeToday('2026-12-17');
await wipe();
const EV = '1900000170001';
const E2 = '1900000170002';
for (let i = 1; i <= 5; i++) await put(`${T}/members/p${i}`, { name: `選手 ${i}`, role: 'player', grade: '3' });
await put(`${T}/members/f1`, { name: '保護者 一', role: 'mother', childrenIds: ['p1'] });
await put(`${T}/members/f2`, { name: '保護者 二', role: 'father', childrenIds: ['p2'] });
await put(`${T}/members/o1`, { name: '役員 花子', role: 'officer' });
// 運転しない保護者（子供は参加）。出欠で答えていないので割り当ての「参加人数」には数えない（2026-12-17「保護者を外す」）
await put(`${T}/members/f3`, { name: '保護者 三', role: 'mother', childrenIds: ['p3'] });
await put(`${T}/events/${EV}`, { title: '片道あり', date: '2026-12-19', type: 'game', target: ['3'] });
await put(`${T}/events/${E2}`, { title: '往復だけ', date: '2026-12-20', type: 'game', target: ['3'] });
const att = [1, 2, 3, 4, 5].map(i => ({ name: `選手 ${i}`, status: 'present', notes: '' }));
// 往復 3席・行きのみ 3席 → 行き 6・帰り 3（必要 5）
await put(`${T}/eventData/${EV}`, {
  attendance: att,
  carRegistrations: [
    { parent: '保護者 一', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] },
    { parent: '保護者 二', canDrive: 'to', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] }
  ],
  assignments: []
});
// 往復だけ 6席 → 今までどおり「6」
await put(`${T}/eventData/${E2}`, {
  attendance: att,
  carRegistrations: [
    { parent: '保護者 一', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] },
    { parent: '保護者 二', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] }
  ],
  assignments: []
});
await makeUser('off@example.com', '役員 花子', 'officer');
const ctx = await context({ email: 'off@example.com', name: '役員 花子' });
const page = await ctx.newPage();
const errs = watchErrors(page);
page.on('dialog', d => d.accept());

// 共通の数え方
await page.goto(BASE + '/hub/index.html');
await page.waitForFunction(() => window.FCOjima && FCOjima.Utils && FCOjima.Utils.directionSeats, null, { timeout: 30000 });
const u = await page.evaluate(() => {
  const U = FCOjima.Utils;
  const c = (canDrive, n) => ({ canDrive, frontSeat: 1, middleSeat: n - 1, backSeat: 0, extraPassengers: [] });
  return {
    mix: U.directionSeats([c('both', 3), c('to', 3), c('from', 2), c('no', 4)]),
    both: U.directionSeats([c('both', 3), c('both', 4)]),
    txt1: U.directionSeatsText(U.directionSeats([c('both', 3), c('to', 3)])),
    txt2: U.directionSeatsText(U.directionSeats([c('both', 3)]))
  };
});
chk('行きのみは帰りに、帰りのみは行きに数えない（行き 6・帰り 5・少ない方 5）', u.mix.to === 6 && u.mix.from === 5 && u.mix.seats === 5 && u.mix.oneWay, JSON.stringify(u.mix));
chk('往復の車だけなら今までどおり（7・片道なし）', u.both.to === 7 && u.both.from === 7 && u.both.seats === 7 && !u.both.oneWay, JSON.stringify(u.both));
chk('表示の文: 片道ありは「行き 6・帰り 3」、往復だけは「3」', u.txt1 === '行き 6・帰り 3' && u.txt2 === '3', JSON.stringify(u));

// 名前を変えると帰りの表（assignmentsFrom）の名前も変わる
await page.waitForFunction(() => FCOjima.Hub && FCOjima.Hub.Members && FCOjima.Hub.Members._renameInEventData, null, { timeout: 30000 });
const rn = await page.evaluate(() => FCOjima.Hub.Members._renameInEventData({
  assignments: [{ carIndex: 0, driver: '保護者 一', seats: { '中列': { 0: '選手 1' } } }],
  assignmentsFrom: [{ carIndex: 0, driver: '保護者 一', seats: { '中列': { 1: '選手 1' } } }]
}, '選手 1', '選手 いち'));
chk('名前を変えると、行き・帰りの両方の表の名前が変わる', JSON.stringify(rn.assignments).includes('選手 いち') && JSON.stringify(rn.assignmentsFrom).includes('選手 いち'), JSON.stringify(rn));

// HUB の今週の予定の状況
await page.waitForSelector('.hh-week-row .hh-chip', { timeout: 30000 });
await page.waitForTimeout(1200);
const rows = await page.evaluate(() => [...document.querySelectorAll('.hh-week-row')].map(r => ({
  t: r.innerText.replace(/\s+/g, ''),
  chips: [...r.querySelectorAll('.hh-chip')].map(c => c.textContent.replace(/\s+/g, '') + ':' + c.className)
})));
const r1 = rows.find(r => r.t.includes('片道あり')) || { chips: [] };
const r2 = rows.find(r => r.t.includes('往復だけ')) || { chips: [] };
chk('HUB: 片道の車がある予定は「行きの席 6/5」（足りる）と「帰りの席 3/5」（足りない）に分けて出す',
  r1.chips.some(c => /^行きの席6\/5:.*is-ok/.test(c)) && r1.chips.some(c => /^帰りの席3\/5:.*is-warn/.test(c)) && !r1.chips.some(c => /^車の席/.test(c)), JSON.stringify(r1));
chk('HUB: 往復だけの予定は今までどおり「車の席 6/5」', r2.chips.some(c => /^車の席6\/5:.*is-ok/.test(c)) && !r2.chips.some(c => /行きの席/.test(c)), JSON.stringify(r2));

// 配車の概要
await page.goto(BASE + `/carpool/index.html?event=${EV}`);
await page.waitForSelector('#status-summary .ov-card', { timeout: 30000 });
await page.waitForTimeout(1200);
const card = await page.evaluate(() => {
  const c = document.querySelector('#status-summary a[href="cars.html"]');
  return c ? c.innerText.replace(/\s+/g, '') + '|' + c.className : '';
});
chk('配車の概要: 「乗車可能 行き 6・帰り 3席」で、帰りが足りないので「済み」にしない', /乗車可能行き6・帰り3席/.test(card) && !/\bok\b/.test(card.split('|')[1] || ''), card);

// 車提供
await page.goto(BASE + `/carpool/cars.html?event=${EV}`);
await page.waitForFunction(() => document.getElementById('car-stats') && /必要/.test(document.getElementById('car-stats').textContent), null, { timeout: 30000 });
const stats = await page.evaluate(() => document.getElementById('car-stats').textContent.replace(/\s+/g, ''));
chk('車提供: 「乗車可能 行き 6・帰り 3席 / 必要 5席」', /乗車可能行き6・帰り3席\/必要5席/.test(stats), stats);

// 割り当て
await page.goto(BASE + `/carpool/assignments.html?event=${EV}`);
await page.waitForFunction(() => document.querySelectorAll('.car-layout').length === 2, null, { timeout: 30000 });
await page.waitForTimeout(800);
const bar = await page.evaluate(() => (document.getElementById('assignment-stats-bar-nav') || document.getElementById('assignment-stats-bar-fs')).innerText.replace(/\s+/g, ''));
// 割り当ても行き・帰りに分けたので、集計はいまの向き（はじめは行き）の車と席だけ
chk('割り当て: 集計は「行き｜車両2…座席数6」（いまの向きの車と席）', /^行き｜車両2｜参加人数5\/座席数6｜配置済0｜空席6/.test(bar), bar);
await page.goto(BASE + `/carpool/assignments.html?event=${E2}`);
await page.waitForFunction(() => document.querySelectorAll('.car-layout').length === 2, null, { timeout: 30000 });
await page.waitForTimeout(800);
const bar2 = await page.evaluate(() => (document.getElementById('assignment-stats-bar-nav') || document.getElementById('assignment-stats-bar-fs')).innerText.replace(/\s+/g, ''));
chk('割り当て: 往復だけなら今までどおり「座席数 6」。参加人数は座席が要る人（選手5。答えていない保護者は数えない）', /参加人数5\/座席数6/.test(bar2) && !/行き/.test(bar2), bar2);


// ---- 座席の割り当ても行き・帰りに分ける（2026-12-17「割り当ても分ける。行き帰りが同じ場合はひとつで」） ----
const { get } = await import('./lib.mjs');
const dirInfo = () => page.evaluate(() => ({
  toggle: !!document.querySelector('#direction-toggle') && document.querySelector('#direction-toggle').style.display !== 'none',
  active: (document.querySelector('#direction-toggle .direction-btn.active') || {}).textContent || '',
  cars: [...document.querySelectorAll('.car-layout')].map(l => (l.querySelector('.seat.driver-seat') || {}).dataset.person || ''),
  seated: [...document.querySelectorAll('.car-layout .seat.filled[data-person]')].map(s => s.dataset.person),
  dock: [...document.querySelectorAll('#members-container .member-item')].map(m => m.dataset.name)
}));
await page.goto(BASE + `/carpool/assignments.html?event=${E2}`);
await page.waitForFunction(() => document.querySelectorAll('.car-layout').length === 2, null, { timeout: 30000 });
await page.waitForTimeout(500);
let di = await dirInfo();
chk('往復の車だけの予定は、行き・帰りの切り替えを出さない（1つの表）', !di.toggle && di.cars.length === 2, JSON.stringify(di));

await page.goto(BASE + `/carpool/assignments.html?event=${EV}`);
await page.waitForFunction(() => document.querySelector('#direction-toggle .direction-btn.active'), null, { timeout: 30000 });
await page.waitForTimeout(500);
di = await dirInfo();
chk('片道の車がある予定は「行き」「帰り」を切り替えられ、はじめは行き（行きのみの車も出る）', di.toggle && di.active === '行き' && di.cars.length === 2, JSON.stringify(di));
// 行き: 保護者 一 の車に 選手1・2、保護者 二（行きのみ）の車に 選手3
await page.evaluate(() => {
  const A = FCOjima.Carpool.Assignment;
  const seat = (ci, t, i) => document.querySelector(`.car-layout[data-car-index="${ci}"] .seat[data-seat-type="${t}"][data-seat-index="${i}"]`);
  A.setSeatOccupant(seat(0, '中列', 0), '選手 1');
  A.setSeatOccupant(seat(0, '中列', 1), '選手 2');
  A.setSeatOccupant(seat(1, '中列', 0), '選手 3');
  A.saveAssignments(); A.updateMembersList();
});
let d = await (async () => { await page.evaluate(() => FCOjima.Carpool.whenSaved()); return get(`${T}/eventData/${EV}`); })();
chk('行きの割り当ては assignments に保存（帰りの表はまだない）', JSON.stringify(d.assignments).includes('選手 3') && !(d.assignmentsFrom && d.assignmentsFrom.length), JSON.stringify({ a: d.assignments, f: d.assignmentsFrom }));

await page.tap('#direction-toggle .direction-btn[data-dir="from"]');
await page.waitForTimeout(400);
di = await dirInfo();
const note = await page.evaluate(() => document.querySelector('#direction-toggle .direction-note').textContent);
chk('帰り: 行きのみの車は出ず、まだ帰りを決めていなければ行きと同じ並び。行きのみの車の人（選手3・保護者 二）は配置待ちに出る',
  di.active === '帰り' && di.cars.length === 1 && di.cars[0] === '保護者 一' && di.seated.includes('選手 1') && di.seated.includes('選手 2') &&
  di.dock.includes('選手 3') && di.dock.includes('保護者 二') && /行きと同じ/.test(note), JSON.stringify({ di, note }));
const barFrom = await page.evaluate(() => document.getElementById('assignment-stats-bar-nav').innerText.replace(/\s+/g, ''));
chk('帰りの集計は「帰り｜車両1｜参加人数6（選手5＋行きのみの車の運転手）｜座席数3」', /^帰り｜車両1｜参加人数6\/座席数3/.test(barFrom), barFrom);
// 帰り: 選手2 を外して 選手3 を乗せる
await page.evaluate(() => {
  const A = FCOjima.Carpool.Assignment;
  const seat = (t, i) => document.querySelector(`.car-layout[data-car-index="0"] .seat[data-seat-type="${t}"][data-seat-index="${i}"]`);
  A.clearSeat(seat('中列', 1));
  A.setSeatOccupant(seat('中列', 1), '選手 3');
  A.saveAssignments(); A.updateMembersList();
});
await page.evaluate(() => FCOjima.Carpool.whenSaved());
d = await get(`${T}/eventData/${EV}`);
const fromTxt = JSON.stringify(d.assignmentsFrom || []);
chk('帰りの割り当ては assignmentsFrom に保存し、行きは変わらない', fromTxt.includes('選手 3') && !fromTxt.includes('選手 2') && JSON.stringify(d.assignments).includes('選手 2'), JSON.stringify({ a: d.assignments, f: d.assignmentsFrom }));
await page.tap('#direction-toggle .direction-btn[data-dir="to"]');
await page.waitForTimeout(400);
di = await dirInfo();
chk('行きに戻すと行きの並び（選手1・2・3）', ['選手 1', '選手 2', '選手 3'].every(n => di.seated.includes(n)) && di.cars.length === 2, JSON.stringify(di));

// 概要の「割り当て」: 行き・帰りの両方で席がある人だけ（選手1・3 = 2人）
await page.goto(BASE + `/carpool/index.html?event=${EV}`);
await page.waitForSelector('#status-summary .ov-card', { timeout: 30000 });
await page.waitForTimeout(1200);
const card2 = await page.evaluate(() => document.getElementById('status-summary').innerText.replace(/\s+/g, ''));
chk('配車の概要の割り当ては、行きと帰りの両方で席がある人を数える（選手1・3 → 2/5）', /2人割り当て済み|割り当て2\/5|2\/5/.test(card2), card2);
// 乗る車の表示（Utils.carOf）
const cars2 = await page.evaluate(() => {
  const ed = FCOjima.Carpool.appData;
  const t = n => FCOjima.Hub && FCOjima.Hub.MyEvents ? '' : n;
  return ['選手 1', '選手 2', '選手 3'].map(n => FCOjima.Utils.carOf(ed, n));
});
chk('乗る車: 行き帰り同じなら1つ、違えば行き・帰りを分けて返す',
  !cars2[0].split && cars2[0].driver === '保護者 一' &&
  cars2[1].split && cars2[1].go.driver === '保護者 一' && cars2[1].back === null &&
  cars2[2].split && cars2[2].go.driver === '保護者 二' && cars2[2].back.driver === '保護者 一', JSON.stringify(cars2));

chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404|open-meteo|gsi|storage/i.test(e)).length === 0, errs.join(' | ').slice(0, 200));
await ctx.close();
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

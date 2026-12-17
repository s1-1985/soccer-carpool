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
chk('割り当て: 座席数を「行き 6 帰り 3」と出す（空席は配置表の席で 6）', /座席数行き6帰り3/.test(bar) && /空席6/.test(bar), bar);
await page.goto(BASE + `/carpool/assignments.html?event=${E2}`);
await page.waitForFunction(() => document.querySelectorAll('.car-layout').length === 2, null, { timeout: 30000 });
await page.waitForTimeout(800);
const bar2 = await page.evaluate(() => (document.getElementById('assignment-stats-bar-nav') || document.getElementById('assignment-stats-bar-fs')).innerText.replace(/\s+/g, ''));
chk('割り当て: 往復だけなら今までどおり「座席数 6」', /座席数6/.test(bar2) && !/行き/.test(bar2), bar2);

chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404|open-meteo|gsi|storage/i.test(e)).length === 0, errs.join(' | ').slice(0, 200));
await ctx.close();
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

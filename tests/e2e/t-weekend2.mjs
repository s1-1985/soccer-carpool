// 週末の段取りの見直し（2026-12-04 ユーザー「監督はざっくりした指示だけ、細かいところは役員・コーチ」）:
// 監督の LINE のノートを貼ると予定の下書きになる（W.parseNote）・いちばん上の「監督の確認」・⑥ 帯同指導者を選ぶ
import { put, list, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors } from './lib.mjs';
await wipe();
const jstNow = new Date(Date.now() + 9 * 3600e3);
const iso = d => d.toISOString().slice(0, 10);
const tue = new Date(jstNow); tue.setUTCDate(tue.getUTCDate() - ((tue.getUTCDay() + 5) % 7));
const plus = n => { const d = new Date(tue); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const SAT = plus(4), SUN = plus(5);
const PL = [['k1', '年長 一', '年長'], ['p11', '一年 太', '1'], ['p21', '二年 太', '2'], ['p31', '三年 太', '3'], ['p41', '四年 太', '4'], ['p51', '五年 太', '5'], ['p52', '五年 次', '5'], ['p61', '六年 太', '6']];
for (const [id, name, grade] of PL) await put(`${T}/members/${id}`, { name, role: 'player', grade });
await put(`${T}/members/c1`, { name: '佐藤 監督', role: 'coach' });
await put(`${T}/members/c2`, { name: '鈴木 コーチ', role: 'assist' });
const E5 = '1900000991005';
await put(`${T}/events/${E5}`, { title: '渡良瀬', date: SAT, type: 'game', target: ['5'], minPlayers: 8 });
await put(`${T}/eventData/${E5}`, { attendance: [{ name: '五年 太', status: 'present' }, { name: '五年 次', status: 'present' }] });
await makeUser('officer@example.com', '役員 一郎', 'officer');

const ctx = await context({ email: 'officer@example.com', name: '役員 一郎' });
const page = await ctx.newPage();
const errs = watchErrors(page);
page.on('dialog', d => d.accept());
await page.goto(BASE + '/hub/index.html');
await page.waitForFunction(() => window.FCOjima && FCOjima.Hub && FCOjima.Hub._eventsUnsub, null, { timeout: 30000 });
await page.waitForTimeout(900);
await page.evaluate(() => FCOjima.Hub.Weekend.open());
await page.waitForSelector('#weekend-modal .wk-step', { timeout: 10000 });
await page.waitForTimeout(500);

// 監督の確認
const sum = await page.evaluate(() => { const s = document.querySelector('#weekend-modal .wk-summary'); return s ? s.innerText.replace(/\s+/g, ' ') : ''; });
chk('いちばん上の「監督の確認」に 参加/必要 と ⚠、帯同指導者の未定が出る', /監督の確認/.test(sum) && /参加 2\/8 ⚠/.test(sum) && /🧢 未定/.test(sum), sum);

// ⑥ 帯同指導者を選ぶ
chk('⑥ 帯同指導者の段階がある（未定 1件）', await page.evaluate(() => [...document.querySelectorAll('#weekend-modal .wk-step h3')].some(h => /帯同指導者/.test(h.textContent) && /未定 1件/.test(h.textContent))));
await page.click(`.wk-coach[data-event="${E5}"]`);
await page.waitForSelector('#coach-assign-modal .co-pick', { timeout: 10000 });
await page.evaluate(() => { const b = [...document.querySelectorAll('#coach-assign-modal .co-pick')].find(x => /鈴木 コーチ/.test(x.textContent)); b.click(); });
await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelector('#coach-assign-modal .close').click());
await page.waitForTimeout(1500);
const ca = (await list(`${T}/coachAssignments`)).find(d => d.id === E5);
chk('「指導者を選ぶ」で担当を保存できる（役員も選べる＝権限「指導者の予定・担当」）', ca && JSON.stringify(ca.memberIds) === '["c2"]', JSON.stringify(ca));
const sum2 = await page.evaluate(() => document.querySelector('#weekend-modal .wk-summary').innerText.replace(/\s+/g, ' '));
chk('閉じると段取りが読み直され「監督の確認」に 🧢 鈴木 コーチ', /🧢 鈴木 コーチ/.test(sum2), sum2);

// ノートから読み取る
await page.click('.wk-bulk');
await page.waitForSelector('.wk-note-text');
const NOTE = '現在インフル流行している学級ラインお願いします。\n土曜日5年チーム7時出発渡良瀬　韮スポ7時半出発\nほか全員岩松\n' +
  '日曜日5年チーム結果次第　韮スポ7時半出発　4年3年岩松7時半　ほか2年以下みどり市人工芝　7時半出発\n6年生両日佐野市へ';
await page.fill('.wk-note-text', NOTE);
await page.click('.wk-note-read');
await page.waitForTimeout(400);
const rows = await page.evaluate(() => [...document.querySelectorAll('.wk-brow')].map(r => ({
  d: r.querySelector('.b-date').value, t: r.querySelector('.b-title').value, g: [...r.querySelectorAll('.b-grades input:checked')].map(c => c.value).join(','),
  v: r.querySelector('.b-venue').value, dep: r.querySelector('.b-dep').value, memo: r.querySelector('.b-memo').value, check: !!r.querySelector('.b-check') })));
const find = (d, g) => rows.find(r => r.d === d && r.g === g);
chk('ノートから7件の下書き（空の行は残さない）', rows.length === 7, JSON.stringify(rows));
chk('土曜 5年 渡良瀬 7:00出発', (r => r && r.v === '渡良瀬' && r.dep === '07:00')(find(SAT, '5')), JSON.stringify(find(SAT, '5')));
chk('土曜「ほか全員岩松」= その日に出ていない学年（年長・1〜4年）', (r => r && r.v === '岩松')(find(SAT, '年長,1,2,3,4')), JSON.stringify(rows.filter(r => r.d === SAT)));
chk('日曜 5年「結果次第」はメモ。会場・時刻が無いので ⚠ 確かめる', (r => r && r.memo === '結果次第' && r.check && r.v === '')(find(SUN, '5')), JSON.stringify(find(SUN, '5')));
chk('日曜 4年3年 岩松 7:30', (r => r && r.v === '岩松' && r.dep === '07:30')(find(SUN, '3,4')), JSON.stringify(rows.filter(r => r.d === SUN)));
chk('日曜「ほか2年以下みどり市人工芝　7時半出発」= 年長・1・2年、7:30（時刻だけの区切りは前の予定へ）', (r => r && r.v === 'みどり市人工芝' && r.dep === '07:30')(find(SUN, '年長,1,2')), JSON.stringify(rows.filter(r => r.d === SUN)));
chk('「6年生両日佐野市へ」= 土曜と日曜の2件', !!(find(SAT, '6') && find(SUN, '6') && find(SAT, '6').v === '佐野市'));
const left = await page.evaluate(() => { const l = document.querySelector('.wk-leftover'); return l ? l.innerText : ''; });
chk('どの予定か決められない「韮スポ7時半出発」は「読み取れなかった部分」に出る（挨拶の行は出ない）', (left.match(/韮スポ7時半出発/g) || []).length === 2 && !/インフル/.test(left), left);
// 保存
await page.click('.wk-save');
await page.waitForSelector('#weekend-modal .wk-step', { timeout: 10000 });
await page.waitForTimeout(2000);
const evs = await list(`${T}/events`);
const e5sun = evs.find(e => e.date === SUN && JSON.stringify(e.target) === '["5"]');
chk('予定ができる（メモは予定の備考に入る）', evs.length === 8 && e5sun && e5sun.notes === '結果次第', JSON.stringify(evs.map(e => [e.date, e.title, e.target, e.notes])));
chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404/.test(e)).length === 0, errs.join(' | ').slice(0, 200));
await ctx.close();
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

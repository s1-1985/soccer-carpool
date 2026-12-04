// デバッグ7巡目（2026-12-04）: 配車を徹底的に・帯同指導者との関係
//  - 運転手の名前の書き方が名簿と違う（「小川恵」と「小川 恵」）と、運転する人を「席が要る人」に数え、
//    配車の概要・HUB の「割り当て」がいつまでも終わらない表示になっていた（Utils.seatNeeders）
//  - 参加の調整で選手を別の予定へ入れるとき、移動元に保護者の車があるという知らせが、書き方の違い・運転を替わった車で出なかった
//  - 帯同指導者: 運転する指導者・欠席の指導者・担当でない指導者は席が要る人に入らず、配置待ちにも出ない
import { put, get, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors } from './lib.mjs';
await wipe();
const jst = new Date(Date.now() + 9 * 3600e3);
const day = n => { const d = new Date(jst); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const M = [['p1', '小川 悠真', 'player', '3'], ['p2', '加藤 樹', 'player', '3'], ['p3', '新井 翼', 'player', '3'],
  ['f1', '小川 恵', 'mother', null, ['p1']], ['f2', '加藤 健一', 'father', null, ['p2']],
  ['c1', '佐藤 監督', 'coach'], ['c2', '鈴木 コーチ', 'assist'], ['c3', '田中 コーチ', 'assist'], ['c4', '山本 コーチ', 'assist']];
for (const [id, name, role, grade, kids] of M) await put(`${T}/members/${id}`, Object.assign({ name, role }, grade ? { grade } : {}, kids ? { childrenIds: kids } : {}));
await makeUser('a@example.com', '管理 太郎', 'admin');
const EA = '1900000700001', EB = '1900000700002';
await put(`${T}/events/${EA}`, { title: '岩松', date: day(2), type: 'game', target: ['3'] });
await put(`${T}/events/${EB}`, { title: '笠懸', date: day(2), type: 'game', target: ['4'] });
await put(`${T}/eventData/${EA}`, { attendance: [{ name: '小川 悠真', status: 'present', notes: '' }, { name: '小川 恵', status: 'present', notes: '' }, { name: '加藤 樹', status: 'present', notes: '' }, { name: '鈴木 コーチ', status: 'absent', notes: '' }],
  carRegistrations: [{ parent: '小川恵', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] },
                     { parent: '佐藤 監督', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] },
                     { parent: '山本 コーチ', owner: '加藤 健一', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] }],
  assignments: [] });
// 帯同指導者: 佐藤 監督（運転）・鈴木 コーチ（欠席）・山本 コーチ（加藤さんの車を運転）。田中 コーチは担当外
await put(`${T}/coachAssignments/${EA}`, { memberIds: ['c1', 'c2', 'c4'] });

const ctx = await context({ email: 'a@example.com', name: '管理 太郎' });
const page = await ctx.newPage(); const errs = watchErrors(page); page.on('dialog', d => d.accept());
await page.goto(BASE + `/carpool/index.html?event=${EA}`);
await page.waitForSelector('#status-summary .ov-card', { timeout: 30000 });
await page.waitForTimeout(1500);
const need = await page.evaluate(() => FCOjima.Carpool.seatNeeders());
// 席が要る人: 小川 悠真・加藤 樹・加藤 健一（車の持ち主。運転を替わった）。小川 恵（運転）・帯同指導者はみな運転か欠席
chk('席が要る人に、名簿と違う書き方で登録した運転手（小川恵＝小川 恵）を入れない', !need.some(n => n.replace(/\s/g, '') === '小川恵'), JSON.stringify(need));
chk('席が要る人: 運転する帯同指導者・欠席の帯同指導者・担当でない指導者は入らない（選手2人と車の持ち主だけ）',
  JSON.stringify(need.slice().sort()) === JSON.stringify(['加藤 健一', '加藤 樹', '小川 悠真'].sort()), JSON.stringify(need));

await page.goto(BASE + `/carpool/assignments.html?event=${EA}`);
await page.waitForSelector('.car-top-view', { timeout: 30000 });
await page.waitForTimeout(1500);
const waiting = await page.evaluate(() => [...document.querySelectorAll('#members-container .member-item')].map(e => e.innerText.replace(/\s+/g, '')));
chk('配置待ち: 運転していない帯同指導者・担当外の指導者・欠席の指導者は出ない／選手と車の持ち主は出る',
  !waiting.some(t => /佐藤|鈴木|田中|山本/.test(t)) && waiting.some(t => t.includes('小川悠真')) && waiting.some(t => t.includes('加藤健一')), JSON.stringify(waiting));
// 画像の書き出し: 「参加指導者」に不参加の帯同指導者（鈴木 コーチ）を載せない
const coachLine = await page.evaluate(() => {
  const A = FCOjima.Carpool.Assignment;
  let seen = null;
  const orig = document.body.appendChild.bind(document.body);
  document.body.appendChild = function(n) { const r = orig(n); if (n.style && n.style.left === '-9999px') seen = n; return r; };
  A._downloadImage = () => {};
  A.exportAssignmentsAsImage();
  document.body.appendChild = orig;
  const cell = seen && [...seen.querySelectorAll('div')].find(d => /^参加指導者:/.test(d.innerText.trim()));
  return cell ? cell.innerText.replace(/\s+/g, '') : null;
});
chk('画像の書き出し: 参加指導者に、出欠で不参加の帯同指導者を載せない', coachLine && /佐藤監督/.test(coachLine) && /山本コーチ/.test(coachLine) && !/鈴木/.test(coachLine), coachLine);
// 3人を座らせると「割り当て」が全員済みになる
await page.evaluate(() => {
  const A = FCOjima.Carpool.Assignment;
  const seats = [...document.querySelectorAll('.car-layout[data-car-index="0"] .seat:not(.driver-seat)')];
  ['小川 悠真', '加藤 樹', '加藤 健一'].forEach((n, i) => A.setSeatOccupant(seats[i], n));
  A.saveAssignments();
});
await page.waitForTimeout(1500);
await page.goto(BASE + `/carpool/index.html?event=${EA}`);
await page.waitForSelector('#status-summary .ov-card', { timeout: 30000 });
await page.waitForTimeout(1500);
const card = await page.evaluate(() => document.getElementById('status-summary').innerText.replace(/\s+/g, ''));
chk('配車の概要: 席が要る人を全員座らせると「割り当て 3/3」', /割り当て3\/3/.test(card), card);

// HUB: 今週の予定の状況でも同じ
await page.goto(BASE + '/hub/index.html');
await page.waitForSelector('.hh-week-row .hh-chip', { timeout: 30000 });
await page.waitForTimeout(1200);
const chips = await page.evaluate(() => [...document.querySelectorAll('.hh-week-row')].map(r => r.innerText.replace(/\s+/g, '')).join(' | '));
chk('HUB の今週の予定の状況でも「割り当て 3/3」', /割り当て3\/3/.test(chips), chips);

// 参加の調整: 移動元の予定に保護者の車がある知らせ（書き方の違い・運転を替わった車も）
const drivers = await page.evaluate(([ea]) => {
  const PM = FCOjima.PlayerMove, ms = FCOjima.Hub.members;
  return FCOjima.DB.loadEventData(ea).then(d => ({
    ogawa: PM.guardianDrivers(ms, ms.find(m => m.name === '小川 悠真'), d),
    kato: PM.guardianDrivers(ms, ms.find(m => m.name === '加藤 樹'), d) }));
}, [EA]);
chk('参加の調整: 移動元に保護者の車があれば知らせる（「小川恵」で登録した車・ほかの人が運転する加藤さんの車も）',
  drivers.ogawa.length === 1 && drivers.kato.length === 1 && drivers.kato[0] === '加藤 健一', JSON.stringify(drivers));
chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404/.test(e)).length === 0, errs.join(' | ').slice(0, 200));
await ctx.close();
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

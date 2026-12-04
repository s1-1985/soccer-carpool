// 帯同指導者を、座席の割り当てを保存したあとで決めた場合（2026-12-04 ユーザーの確認）:
// 決めた指導者が配置待ちに🧢付きで出て、席が要る人（割り当て x/y）にも入る
import { put, get, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors } from './lib.mjs';
await wipe();
const jst = new Date(Date.now() + 9 * 3600e3);
const day = n => { const d = new Date(jst); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const M = [['p1', '小川 悠真', 'player', '3'], ['p2', '加藤 樹', 'player', '3'], ['f2', '加藤 健一', 'father', null, ['p2']],
  ['c1', '佐藤 監督', 'coach'], ['c2', '鈴木 コーチ', 'assist']];
for (const [id, name, role, grade, kids] of M) await put(`${T}/members/${id}`, Object.assign({ name, role }, grade ? { grade } : {}, kids ? { childrenIds: kids } : {}));
await makeUser('a@example.com', '管理 太郎', 'admin');
const E = '1900000720001';
await put(`${T}/events/${E}`, { title: '岩松', date: day(2), type: 'game', target: ['3'] });
await put(`${T}/eventData/${E}`, {
  attendance: [{ name: '小川 悠真', status: 'present', notes: '' }, { name: '加藤 樹', status: 'present', notes: '' }],
  carRegistrations: [{ parent: '加藤 健一', canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0, notes: '', extraPassengers: [] }] });

const ctx = await context({ email: 'a@example.com', name: '管理 太郎' });
const page = await ctx.newPage(); const errs = watchErrors(page); page.on('dialog', d => d.accept());
const waiting = () => page.evaluate(() => [...document.querySelectorAll('#members-container .member-item')].map(e => e.innerText.replace(/\s+/g, '')));
// 帯同指導者が未定のうちに割り当てて保存
await page.goto(BASE + `/carpool/assignments.html?event=${E}`);
await page.waitForSelector('.car-top-view', { timeout: 30000 });
await page.waitForTimeout(1200);
await page.evaluate(() => FCOjima.Carpool.Assignment.generateRandomAssignments());
await page.waitForTimeout(1500);
const w0 = await waiting();

// あとから監督が帯同指導者（鈴木 コーチ）を決める（HUB の「指導者の予定・担当」と同じデータ）
await put(`${T}/coachAssignments/${E}`, { memberIds: ['c2'] });
// 開いたままの画面
await page.waitForTimeout(3000);
const wOpen = await waiting();
// 開き直す
await page.reload();
await page.waitForSelector('.car-top-view', { timeout: 30000 });
await page.waitForTimeout(1500);
const w1 = await waiting();
const heads = await page.evaluate(() => document.getElementById('members-container').innerText.replace(/\s+/g, ' '));
chk('割り当てを保存したあとで帯同指導者を決めると、開き直した座席の割り当てで配置待ちに🧢付きで出る（担当でない監督は出ない）',
  w1.some(t => t === '🧢鈴木コーチ') && !w1.some(t => t.includes('佐藤')), JSON.stringify({ before: w0, open: wOpen, after: w1 }));
console.log('見出し:', heads.slice(0, 200));
const seats = await page.evaluate(() => [...document.querySelectorAll('.seat[data-person]')].map(s => s.dataset.person));
chk('それまでの座席の割り当てはそのまま', seats.includes('小川 悠真') && seats.includes('加藤 樹') && seats.includes('加藤 健一'), JSON.stringify(seats));
await page.goto(BASE + `/carpool/index.html?event=${E}`);
await page.waitForSelector('#status-summary .ov-card', { timeout: 30000 });
await page.waitForTimeout(1500);
const card = await page.evaluate(() => document.getElementById('status-summary').innerText.replace(/\s+/g, ''));
chk('配車の概要の「割り当て」に、席がまだの帯同指導者が数えられる（2/3）', /割り当て2\/3/.test(card), card);
await page.goto(BASE + '/hub/index.html');
await page.waitForSelector('.hh-week-row .hh-chip', { timeout: 30000 });
await page.waitForTimeout(1200);
const chips = await page.evaluate(() => [...document.querySelectorAll('.hh-week-row')].map(r => r.innerText.replace(/\s+/g, '')).join(' | '));
chk('HUB の今週の予定の状況にも「帯同 鈴木コーチ」「割り当て 2/3」', /帯同鈴木コーチ/.test(chips) && /割り当て2\/3/.test(chips), chips);
chk('開いたままの座席の割り当ての画面にも、決めた帯同指導者がその場で配置待ちに🧢付きで出る（開き直さなくてよい）',
  wOpen.some(t => t === '🧢鈴木コーチ') && !wOpen.some(t => t.includes('佐藤')), JSON.stringify({ before: w0, open: wOpen }));
chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404/.test(e)).length === 0, errs.join(' | ').slice(0, 200));
await ctx.close();
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

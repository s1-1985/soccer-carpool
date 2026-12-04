// デバッグ6巡目（2026-12-04）: 座席割り当て「ランダムに割り当て」・配車の連絡事項・指導者の都合
import { put, get, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors } from './lib.mjs';
await wipe();
const jst = new Date(Date.now() + 9 * 3600e3);
const day = n => { const d = new Date(jst); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
await put(`${T}/members/p1`, { name: '小川 悠真', role: 'player', grade: '3' });
await put(`${T}/members/p2`, { name: '加藤 樹', role: 'player', grade: '3' });
await put(`${T}/members/f1`, { name: '小川 恵', role: 'mother', childrenIds: ['p1'] });
await put(`${T}/members/f2`, { name: '加藤 健一', role: 'father', childrenIds: ['p2'] });
const E = '1900000680001';
await put(`${T}/events/${E}`, { title: '岩松', date: day(2), type: 'game', target: ['3'] });
await makeUser('a@example.com', '管理 太郎', 'admin');

// ① ランダムに割り当て: 名簿と違う書き方で登録された車の運転手（「小川恵」）を、同じ人の「小川 恵」として別の席に乗せない
await put(`${T}/eventData/${E}`, {
  attendance: [{ name: '小川 悠真', status: 'present', notes: '' }, { name: '加藤 樹', status: 'present', notes: '' }, { name: '加藤 健一', status: 'present', notes: '' }],
  carRegistrations: [{ parent: '小川恵', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 3, notes: '', extraPassengers: [] }] });
{
  const ctx = await context({ email: 'a@example.com', name: '管理 太郎' });
  const page = await ctx.newPage(); const errs = watchErrors(page); page.on('dialog', d => d.accept());
  await page.goto(BASE + `/carpool/assignments.html?event=${E}`);
  await page.waitForSelector('.car-top-view', { timeout: 30000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => FCOjima.Carpool.Assignment.generateRandomAssignments());
  await page.waitForTimeout(1500);
  const a = (await get(`${T}/eventData/${E}`)).assignments || [];
  const seated = a.flatMap(x => Object.values(x.seats || {}).flatMap(o => Object.values(o)));
  chk('ランダムに割り当て: 運転手（小川恵）を同じ人の「小川 恵」として席に乗せない', !seated.includes('小川 恵') && seated.includes('小川 悠真') && seated.includes('加藤 健一'), JSON.stringify(seated));
  chk('ページエラーなし（座席割り当て）', errs.filter(e => !/favicon|manifest|net::ERR|404/.test(e)).length === 0, errs.join(' | ').slice(0, 200));
  await ctx.close();
}
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

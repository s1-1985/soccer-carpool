// デバッグ5巡目（2026-12-04）: 車の提供で運転者の名前を名簿と違う書き方（スペースなし など）で登録すると、
// 座席割り当ての配置待ちに同じ人が2人出ていた（名簿の「小川 恵」と、車の持ち主の「小川恵」）
import { put, get, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors } from './lib.mjs';
await wipe();
const jst = new Date(Date.now() + 9 * 3600e3);
const day = n => { const d = new Date(jst); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
await put(`${T}/members/p1`, { name: '小川 悠真', role: 'player', grade: '3' });
await put(`${T}/members/f1`, { name: '小川 恵', role: 'mother', childrenIds: ['p1'] });
const E = '1900000670001';
await put(`${T}/events/${E}`, { title: '岩松', date: day(2), type: 'game', target: ['3'] });
// 古いデータ: 名簿と違う書き方で登録された車
await put(`${T}/eventData/${E}`, { attendance: [{ name: '小川 悠真', status: 'present', notes: '' }],
  carRegistrations: [{ parent: '小川恵', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] }] });
await makeUser('a@example.com', '管理 太郎', 'admin');
{
  const ctx = await context({ email: 'a@example.com', name: '管理 太郎' });
  const page = await ctx.newPage(); const errs = watchErrors(page); page.on('dialog', d => d.accept());
  await page.goto(BASE + `/carpool/assignments.html?event=${E}`);
  await page.waitForSelector('.car-top-view', { timeout: 30000 });
  await page.waitForTimeout(1000);
  const names = await page.evaluate(() => FCOjima.Carpool.Assignment.getEventFilteredMembers().map(m => m.name));
  chk('名簿と違う書き方で登録された車の持ち主が、配置待ちに2人出ない', names.filter(n => n.replace(/\s/g, '') === '小川恵').length === 1, JSON.stringify(names));
  const view = await page.evaluate(() => ({ driver: document.querySelector('.seat.driver-seat') && document.querySelector('.seat.driver-seat').dataset.person,
    waiting: [...document.querySelectorAll('#members-container .member-item')].map(e => e.innerText.replace(/\s+/g, '')) }));
  chk('運転席に「小川恵」がいるとき、配置待ちに名簿の「小川 恵」は出ない（同じ人）',
    view.driver === '小川恵' && !view.waiting.some(t => t.includes('小川恵')), JSON.stringify(view));

  // 車の提供でスペースなしで入力しても、名簿の書き方で登録される
  await put(`${T}/eventData/${E}`, { attendance: [{ name: '小川 悠真', status: 'present', notes: '' }], carRegistrations: [] });
  await page.goto(BASE + `/carpool/cars.html?event=${E}`);
  await page.waitForSelector('#parentName', { timeout: 30000 });
  await page.waitForTimeout(1000);
  await page.fill('#parentName', '小川恵');
  await page.evaluate(() => FCOjima.Carpool.CarProvision.registerCar());
  await page.waitForTimeout(1500);
  const regs = (await get(`${T}/eventData/${E}`)).carRegistrations || [];
  chk('車の提供: 名簿にいる人は名簿の書き方で登録される（小川 恵）', regs.length === 1 && regs[0].parent === '小川 恵', JSON.stringify(regs.map(r => r.parent)));
  chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404/.test(e)).length === 0, errs.join(' | ').slice(0, 200));
  await ctx.close();
}
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

// デバッグ3巡目（2026-12-03）: 名前の空白の違い（名簿「小川 恵」・ログイン「小川　恵」）で、
// 参加予定の「車の提供」が答えていないことになり、「出せる」で車が2台になっていた。週末の段取りの「答えていない保護者」も同じ
import { put, get, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T } from './lib.mjs';
await wipe();
const jst = new Date(Date.now() + 9 * 3600e3);
const day = n => { const d = new Date(jst); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
await put(`${T}/members/p1`, { name: '小川 悠真', role: 'player', grade: '3' });
await put(`${T}/members/p2`, { name: '加藤 樹', role: 'player', grade: '3' });
await put(`${T}/members/f1`, { name: '小川 恵', role: 'mother', childrenIds: ['p1'] });
await put(`${T}/members/f2`, { name: '加藤 健一', role: 'father', childrenIds: ['p2'] });
const E = '1900000770001', E2 = '1900000770002';
await put(`${T}/events/${E}`, { title: '岩松', date: day(3), type: 'game', target: ['3'] });
await put(`${T}/events/${E2}`, { title: '笠懸', date: day(0), type: 'game', target: ['3'] });
// 車提供のページで名簿の表記で登録済み
await put(`${T}/eventData/${E}`, { attendance: [{ name: '小川 悠真', status: 'present' }], carRegistrations: [{ parent: '小川 恵', canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0, extraPassengers: [] }] });
await put(`${T}/eventData/${E2}`, { attendance: [{ name: '小川 悠真', status: 'present' }, { name: '加藤 樹', status: 'present' }] });
await makeUser('p@example.com', '小川　恵', 'parent', { childrenIds: ['p1'] });
await makeUser('k@example.com', '佐藤 監督', 'coach');

{
  const ctx = await context({ email: 'p@example.com', name: '小川　恵' });
  const page = await ctx.newPage(); page.on('dialog', x => x.accept());
  await page.goto(BASE + '/hub/index.html?tab=my-events');
  await page.waitForSelector('#my-events-list .me-card .me-car-state', { timeout: 30000 });
  await page.waitForTimeout(800);
  const st = await page.evaluate(() => [...document.querySelectorAll('#my-events-list .me-card')].map(c => c.querySelector('.me-title').textContent + '|' + c.querySelector('.me-car-state').textContent));
  chk('名簿の表記（小川 恵）で登録した車が、ログインの名前（小川　恵）の参加予定で「出せる」と出る', st.includes('岩松|出せる（往復・空き4席）'), JSON.stringify(st));
  await page.locator('#my-events-list .me-card', { hasText: '岩松' }).locator('.me-car-btns [data-car="no"]').tap();
  await page.waitForTimeout(2000);
  const r1 = (await get(`${T}/eventData/${E}`)).carRegistrations;
  chk('「出せない」で自分の登録が変わる（車が増えない）', r1.length === 1 && r1[0].parent === '小川 恵' && r1[0].canDrive === 'no', JSON.stringify(r1));
  await page.locator('#my-events-list .me-card', { hasText: '笠懸' }).locator('.me-car-btns [data-car="yes"]').tap();
  await page.waitForTimeout(2000);
  const r2 = (await get(`${T}/eventData/${E2}`)).carRegistrations;
  chk('新しく「出せる」と答えると、名簿の表記（小川 恵）で登録する', r2.length === 1 && r2[0].parent === '小川 恵' && r2[0].canDrive === 'both', JSON.stringify(r2));
  await ctx.close();
}
// （笠懸は今日。週末の段取りの週（火曜〜月曜）は今日を必ず含む）
// ログインの表記で登録されていても、週末の段取りで「答えていない」にしない
await put(`${T}/eventData/${E2}`, { attendance: [{ name: '小川 悠真', status: 'present' }, { name: '加藤 樹', status: 'present' }], carRegistrations: [{ parent: '小川　恵', canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0, extraPassengers: [] }] });
{
  const ctx = await context({ email: 'k@example.com', name: '佐藤 監督' });
  const page = await ctx.newPage(); page.on('dialog', x => x.accept());
  await page.goto(BASE + '/hub/index.html');
  await page.waitForFunction(() => window.FCOjima && FCOjima.Hub && FCOjima.Hub._eventsUnsub, null, { timeout: 30000 });
  await page.waitForTimeout(1000);
  const un = await page.evaluate(async (id) => { const W = FCOjima.Hub.Weekend; W._from = W.defaultFrom(); await W.open(W._from); const ev = FCOjima.Hub.events.find(e => String(e.id) === id); return W.carUnanswered(ev); }, E2);
  chk('週末の段取り: ログインの表記（小川　恵）で答えた人は「答えていない保護者」に出ない（加藤 健一だけ）', JSON.stringify(un) === '["加藤 健一"]', JSON.stringify(un));
  await ctx.close();
}
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

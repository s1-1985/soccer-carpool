// デバッグ4巡目（2026-12-04）: 予定の対象学年をあとから変えると、前の学年の子の「未回答」の行が出欠表に残り、
// その子の保護者は参加予定で答えられないのに、HUB の「今週の予定の状況」・出欠ページで「未回答」と数え続けていた
// （予定の詳細・週末の段取りは数えない＝画面によって数が違った）。管理タブのボタンはどれもエラーなく開く
import { put, get, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors } from './lib.mjs';
await wipe();
const jst = new Date(Date.now() + 9 * 3600e3);
const day = n => { const d = new Date(jst); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
await put(`${T}/members/p1`, { name: '三年 一', role: 'player', grade: '3' });
await put(`${T}/members/p2`, { name: '四年 二', role: 'player', grade: '4' });
await put(`${T}/members/p3`, { name: '四年 三', role: 'player', grade: '4' });
await put(`${T}/members/c1`, { name: '佐藤 コーチ', role: 'coach' });
const E = '1900000660001';
// 対象を 4年 → 3年 に変えた予定。4年の子の行が残っている（四年 二は未回答、四年 三は「参加」と答えてある）。佐藤 コーチは手で足した
await put(`${T}/events/${E}`, { title: '岩松', date: day(1), type: 'game', target: ['3'] });
const att0 = [{ name: '三年 一', status: 'present' }, { name: '四年 二', status: 'unknown', notes: '' }, { name: '四年 三', status: 'present', notes: '' }, { name: '佐藤 コーチ', status: 'unknown', notes: '' }];
await put(`${T}/eventData/${E}`, { attendance: att0 });
await makeUser('a@example.com', '管理 太郎', 'admin');

{
  const ctx = await context({ email: 'a@example.com', name: '管理 太郎' });
  const page = await ctx.newPage(); const errs = watchErrors(page); page.on('dialog', d => d.dismiss());
  await page.goto(BASE + '/hub/index.html');
  await page.waitForSelector('.hh-week-row .hh-chip', { timeout: 30000 });
  await page.waitForTimeout(800);
  const chip = await page.evaluate(() => document.querySelector('.hh-week-row .hh-chip').textContent);
  // 対象: 三年 一（参加）・四年 三（答えた）・佐藤 コーチ（手で足した。未回答）。四年 二は数えない
  chk('今週の予定の状況: 対象から外れた選手の未回答の行は数えない（出欠 2/3 未1）', chip === '出欠 2/3未1', chip);

  // 管理タブのボタンはどれもエラーなく開く
  await page.evaluate(() => document.querySelector('.tablinks[onclick*="admin"]').click());
  await page.waitForTimeout(1000);
  const ids = await page.evaluate(() => [...document.querySelectorAll('#admin button')].filter(b => b.offsetParent && b.id).map(b => b.id));
  const bad = [];
  for (const id of ids) {
    const before = errs.length;
    await page.evaluate(id => document.getElementById(id).click(), id);
    await page.waitForTimeout(1500);
    const open = await page.evaluate(() => [...document.querySelectorAll('.modal')].some(m => getComputedStyle(m).display !== 'none'));
    if (!open || errs.length > before) bad.push(id + ':' + errs.slice(before).join('|').slice(0, 120));
    await page.evaluate(() => document.querySelectorAll('.modal').forEach(m => m.style.display = 'none'));
  }
  chk('管理タブのボタン（' + ids.length + '個）がどれもエラーなく開く', ids.length >= 10 && bad.length === 0, bad.join(' / '));
  await ctx.close();
}
{
  const ctx = await context({ email: 'a@example.com', name: '管理 太郎' });
  const page = await ctx.newPage();
  await page.goto(BASE + `/carpool/attendance.html?event=${E}`);
  await page.waitForSelector('#attendance-stats .stat-item', { timeout: 30000 });
  await page.waitForTimeout(2500);
  const stats = await page.evaluate(() => document.getElementById('attendance-stats').innerText.replace(/\s+/g, ''));
  const db = (await get(`${T}/eventData/${E}`)).attendance.map(a => a.name + ':' + a.status);
  chk('出欠ページを開くと、対象から外れた選手の未回答の行は出欠表から消える（答えた行・手で足した人は残る）',
    JSON.stringify(db) === JSON.stringify(['三年 一:present', '四年 三:present', '佐藤 コーチ:unknown']), JSON.stringify(db));
  chk('出欠ページの集計も HUB と同じ（合計3・参加2・未回答1）', /合計3人/.test(stats) && /参加2人/.test(stats) && /未回答1人/.test(stats), stats);
  await ctx.close();
}
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

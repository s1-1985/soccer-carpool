// 予定をまとめて追加（js/hub/bulkadd.js。カレンダーの「まとめて追加」）。2026-12-04 「週末の段取り」の画面をやめて、ここだけ残した:
// 日付は日付の入力（どの日でも）・タイトル・学年・会場・出発・メモ。開始・必要な人数・種類の選択はない。保存でカレンダーに入る → 「LINEで知らせる」
// 週末の段取りの入り口（管理タブ・HUB のホーム）がない、予定の編集に「必要な人数」がない、参加予定へのリンク（?tab=my-events）
import { put, list, wipe, makeUser, context, chk, summary, closeBrowser, BASE, T, watchErrors } from './lib.mjs';
await wipe();
const jstNow = new Date(Date.now() + 9 * 3600e3);
const day = n => { const d = new Date(jstNow); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const D1 = day(3), D2 = day(40); // 40日先（週で区切らない）
for (const [id, name, grade] of [['k1', '年長 一', '年長'], ['p31', '三年 太', '3'], ['p51', '五年 太', '5'], ['p61', '六年 太', '6']]) await put(`${T}/members/${id}`, { name, role: 'player', grade });
const E0 = '1900000992001';
await put(`${T}/events/${E0}`, { title: '岩松', date: day(2), type: 'game', target: ['3'] });
await put(`${T}/venues/v1`, { name: '岩松グラウンド', address: '群馬県太田市' });
await put(`${T}/venues/v2`, { name: 'みどり市人工芝', address: '群馬県みどり市' });
await makeUser('officer@example.com', '役員 一郎', 'officer');
await makeUser('ogawa@example.com', '小川 恵', 'parent', { childrenIds: ['p31'] });

const dialogs = [];
let dismissDup = false;
async function openHub(email, name, url = '/hub/index.html') {
  const ctx = await context({ email, name });
  const page = await ctx.newPage();
  const errs = watchErrors(page);
  page.on('dialog', d => { dialogs.push(d.message()); return /同じ日に同じタイトル/.test(d.message()) && dismissDup ? d.dismiss() : d.accept(); });
  await page.goto(BASE + url);
  await page.waitForFunction(() => window.FCOjima && FCOjima.Hub && FCOjima.Hub._eventsUnsub, null, { timeout: 30000 });
  await page.waitForTimeout(900);
  return { ctx, page, errs };
}

{
  const { ctx, page, errs } = await openHub('officer@example.com', '役員 一郎');
  const gone = await page.evaluate(() => ({ tile: !!document.getElementById('btn-weekend'), home: !!document.querySelector('.hh-weekend'), mod: !!(FCOjima.Hub.Weekend), min: !!document.getElementById('event-min-players') }));
  chk('「週末の段取り」の入り口（管理タブ・HUB のホーム）と予定の編集の「必要な人数」がない', !gone.tile && !gone.home && !gone.mod && !gone.min, JSON.stringify(gone));
  await page.evaluate(() => document.querySelector('.tablinks[onclick*="calendar"]').click());
  await page.waitForTimeout(300);
  chk('カレンダーに「まとめて追加」がある', await page.evaluate(() => { const b = document.getElementById('bulk-add-events'); return !!b && b.offsetParent !== null; }));
  await page.click('#bulk-add-events');
  await page.waitForSelector('#bulk-add-modal .ba-row');
  const form = await page.evaluate(() => {
    const r = document.querySelector('#bulk-add-modal .ba-row');
    return { date: r.querySelector('.b-date').type, start: !!r.querySelector('.b-start'), min: !!r.querySelector('.b-min'), type: !!r.querySelector('.b-type'),
      grades: [...r.querySelectorAll('.b-grades label')].map(l => l.textContent).join(','), week: !!document.querySelector('#bulk-add-modal .wk-nav, #bulk-add-modal .wk-range'),
      note: !!document.querySelector('#bulk-add-modal .wk-note, #bulk-add-modal .wk-leftover') };
  });
  chk('行は 日付（日付の入力）・タイトル・学年・会場・出発・メモ。開始・必要な人数・種類の選択・週の切り替え・ノートの読み取りはない',
    form.date === 'date' && !form.start && !form.min && !form.type && !form.week && !form.note && form.grades === '年長,3年,5年,6年', JSON.stringify(form));
  const r1 = page.locator('.ba-row').first();
  await r1.locator('.b-date').fill(D1);
  await r1.locator('.b-title').fill('渡良瀬');
  await r1.locator('.b-grades input[value="5"]').check();
  // 会場は登録済みの一覧から選べる（予定の編集と同じ「会場を選択」）
  await r1.locator('.b-venue-pick').click();
  await page.waitForSelector('#venue-select-modal .list-item', { timeout: 5000 });
  const pick = await page.evaluate(() => {
    const m = document.getElementById('venue-select-modal'), b = document.getElementById('bulk-add-modal');
    return { items: [...m.querySelectorAll('.list-item')].map(i => i.textContent), onTop: parseInt(getComputedStyle(m).zIndex, 10) > parseInt(getComputedStyle(b).zIndex, 10) };
  });
  chk('「登録から選ぶ」で登録済みの会場の一覧が、まとめて追加の画面より上に出る', pick.items.join(',') === 'みどり市人工芝,岩松グラウンド' && pick.onTop, JSON.stringify(pick));
  await page.click('#venue-select-modal .list-item:has-text("岩松グラウンド")');
  await page.waitForTimeout(200);
  chk('選んだ会場がその行の会場に入り、一覧は閉じる', (await r1.locator('.b-venue').inputValue()) === '岩松グラウンド' && await page.evaluate(() => getComputedStyle(document.getElementById('venue-select-modal')).display === 'none'));
  await r1.locator('.b-venue').fill('渡良瀬');
  await r1.locator('.b-dep').fill('07:00');
  await page.click('.ba-addrow');
  const r2 = page.locator('.ba-row').nth(1);
  chk('「行を足す」の新しい行は前の行の日付', (await r2.locator('.b-date').inputValue()) === D1);
  await r2.locator('.b-date').fill(D2);
  await r2.locator('.b-title').fill('佐野市');
  await r2.locator('.b-grades input[value="6"]').check();
  await r2.locator('.b-grades input[value="年長"]').check();
  await r2.locator('.b-memo').fill('結果次第');
  await page.click('.ba-save');
  await page.waitForSelector('#bulk-add-modal .ba-done', { timeout: 10000 });
  await page.waitForTimeout(1500);
  const evs = await list(`${T}/events`);
  const a = evs.find(e => e.title === '渡良瀬'), b = evs.find(e => e.title === '佐野市');
  chk('保存するとカレンダーの予定になる（日付・学年・会場・出発・メモは備考。種類は試合）',
    a && a.date === D1 && JSON.stringify(a.target) === '["5"]' && a.venue === '渡良瀬' && a.departureTime === '07:00' && a.type === 'game' &&
    b && b.date === D2 && JSON.stringify(b.target) === '["年長","6"]' && b.notes === '結果次第' && !('minPlayers' in b), JSON.stringify({ a, b }));
  chk('作った予定がアプリのカレンダーのデータにも入る', await page.evaluate(() => FCOjima.Hub.events.filter(e => e.title === '渡良瀬' || e.title === '佐野市').length === 2));
  // LINEで知らせる（PC ではコピー）
  await page.click('.ba-line');
  await page.waitForTimeout(300);
  const text = await page.evaluate(() => document.querySelector('.ba-share-text').value);
  chk('「LINEで知らせる」: 作った予定の一覧と、参加予定で答えるリンク（?tab=my-events）', /渡良瀬/.test(text) && /07:00出発/.test(text) && /佐野市/.test(text) && /結果次第/.test(text) && /参加予定/.test(text) && /\/hub\/index\.html\?tab=my-events/.test(text) && !/岩松/.test(text), text);
  await page.click('.ba-close');
  chk('「閉じる」で閉じる', await page.evaluate(() => document.getElementById('bulk-add-modal').style.display === 'none'));
  // 日付のない行・タイトルのない行
  await page.click('#bulk-add-events');
  await page.waitForSelector('#bulk-add-modal .ba-row');
  await page.locator('.ba-row').first().locator('.b-date').fill('');
  await page.locator('.ba-row').first().locator('.b-title').fill('日付なし');
  await page.click('.ba-save');
  await page.waitForTimeout(800);
  chk('日付のない行があると作らない', !(await list(`${T}/events`)).some(e => e.title === '日付なし'));
  // 同じ日・同じタイトルの予定がもうあれば確かめる（2回保存して二重にしない）
  const r0 = page.locator('.ba-row').first();
  await r0.locator('.b-date').fill(D1);
  await r0.locator('.b-title').fill('渡良瀬 ');
  await r0.locator('.b-grades input[value="5"]').check();
  dialogs.length = 0; dismissDup = true;
  await page.click('.ba-save');
  await page.waitForTimeout(800);
  const n1 = (await list(`${T}/events`)).filter(e => e.title.trim() === '渡良瀬' && e.date === D1).length;
  chk('同じ日に同じタイトルの予定があると確かめ、やめれば作らない', dialogs.some(m => /同じ日に同じタイトル/.test(m) && /渡良瀬/.test(m)) && n1 === 1, JSON.stringify({ dialogs, n1 }));
  dismissDup = false;
  await page.click('.ba-save');
  await page.waitForSelector('#bulk-add-modal .ba-done', { timeout: 10000 });
  await page.waitForTimeout(1000);
  const all = await list(`${T}/events`);
  const n2 = all.filter(e => e.title.trim() === '渡良瀬' && e.date === D1).length;
  chk('確かめて「はい」なら作る（ID はほかの予定と重ならない）', n2 === 2 && new Set(all.map(e => e.id)).size === all.length, JSON.stringify({ n2, ids: all.map(e => e.id) }));
  chk('ページエラーなし', errs.filter(e => !/favicon|manifest|net::ERR|404/.test(e)).length === 0, errs.join(' | ').slice(0, 200));
  await ctx.close();
}
{
  const { ctx, page } = await openHub('ogawa@example.com', '小川 恵', '/hub/index.html?tab=my-events');
  await page.waitForTimeout(1200);
  chk('LINE のリンク（?tab=my-events）から開くと参加予定のタブが開く', await page.evaluate(() => document.getElementById('my-events').style.display !== 'none'));
  await ctx.close();
}
await closeBrowser();
process.exitCode = summary() ? 1 : 0;

// デバッグ9巡目（2026-12-13）の回帰テスト。ブラウザを使わず、画面の JS を Node の vm に読み込んで関数を直接確かめる
// （この回のクラウドの環境ではブラウザを入れられなかったため。エミュレータも不要）
import fs from 'fs';
import vm from 'vm';
import { createRequire } from 'module';
import { chk, summary } from './lib.mjs';
const ROOT = new URL('../../', import.meta.url).pathname;
const read = f => fs.readFileSync(ROOT + f, 'utf8');

function ctxWith(files, setup) {
  const ctx = { console: { log() {}, warn() {}, error() {} }, navigator: { userAgent: 'node' }, setTimeout, clearTimeout };
  ctx.window = ctx;
  ctx.document = { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, addEventListener() {} };
  vm.createContext(ctx);
  vm.runInContext('var FCOjima = window.FCOjima = window.FCOjima || {};', ctx);
  if (setup) setup(ctx);
  files.forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  return ctx;
}
const clone = x => JSON.parse(JSON.stringify(x));

// ── 1. ランダムに割り当て: 保護者で席が埋まり選手が乗れない ──
function assignmentCtx(members, appData, event) {
  const alerts = [];
  const ctx = ctxWith(['js/common/utils.js'], null);
  const FC = ctx.FCOjima;
  FC.UI = { showAlert: m => alerts.push(m), showConfirm: () => true, escapeHTML: s => String(s) };
  FC.Storage = { getSelectedEvent: () => event };
  FC.Carpool = {
    members, appData: Object.assign({ attendance: [], carRegistrations: [], assignments: [], driverPeople: [], manualDriverNames: [] }, appData), coachIds: [],
    saveData() {},
    driverPool() { return FC.Utils.driverPool(this.appData); },
    carOwners() { return (this.appData.carRegistrations || []).filter(c => c && c.canDrive !== 'no').map(c => FC.Utils.carOwner(c)).filter(Boolean); },
    eventCoaches() { return []; }, hasEventCoaches() { return false; },
  };
  vm.runInContext(read('js/carpool/assignment.js'), ctx, { filename: 'assignment.js' });
  const A = FC.Carpool.Assignment;
  A.updateAssignments = function () {};
  return { A, FC, alerts };
}
{
  const members = [];
  for (let i = 1; i <= 6; i++) {
    members.push({ id: 'k' + i, name: '選手' + i, role: 'player', grade: '5' });
    members.push({ id: 'f' + i, name: '父' + i, role: 'father', childrenIds: ['k' + i] });
    members.push({ id: 'm' + i, name: '母' + i, role: 'mother', childrenIds: ['k' + i] });
  }
  const attendance = members.filter(m => m.role === 'player').map(m => ({ name: m.name, status: 'present' }));
  const car = p => ({ parent: p, canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0, extraPassengers: [] });
  for (let trial = 0; trial < 20; trial++) {
    const { A, FC, alerts } = assignmentCtx(members, { attendance, carRegistrations: [car('父1'), car('父2')] }, { id: 'e1', target: ['5'] });
    A.generateRandomAssignments();
    const seated = FC.Carpool.appData.assignments.flatMap(a => Object.values(a.seats).flatMap(o => Object.values(o)));
    const kids = seated.filter(n => n.startsWith('選手')).length;
    if (trial === 0 || kids !== 6 || new Set(seated).size !== seated.length || seated.length !== 8) {
      chk('ランダム: 8席・選手6人・保護者多数で選手が全員乗る（重複なし）', kids === 6 && new Set(seated).size === seated.length && seated.length === 8, JSON.stringify(seated));
      chk('ランダム: 乗れない大人だけのときは「選手は全員」と知らせる', /選手は全員/.test(alerts[0] || ''), alerts[0]);
      if (trial !== 0) break;
    }
  }
  // 席に余裕があれば保護者も全員乗る
  const { A, FC } = assignmentCtx(members, { attendance, carRegistrations: [car('父1'), { ...car('父2'), middleSeat: 5, backSeat: 8 }] }, { id: 'e1', target: ['5'] });
  A.generateRandomAssignments();
  const seated = FC.Carpool.appData.assignments.flatMap(a => Object.values(a.seats).flatMap(o => Object.values(o)));
  chk('ランダム: 席に余裕があれば保護者も乗る（選手6・保護者10・重複なし）', seated.length === 16 && new Set(seated).size === 16, seated.length);
}


// ── 2. 出欠・車・連絡の3方向マージ（overview.js の中の関数を取り出して試す） ──
{
  const src = read('js/carpool/overview.js');
  const body = src.slice(src.indexOf('    var EVENT_DATA_FIELDS'), src.indexOf('    /** 保存済みの座席割り当てを'));
  const M = new Function(body + '\nreturn { mergeField };')();
  const sorted = o => JSON.parse(JSON.stringify(Object.keys(o).sort().reduce((r, k) => (r[k] = o[k], r), {})));
  // サーバーは map の項目を名前順で返す。同じ訪問のうちに登録した車を消して登録し直しても二重にならない
  const A = sorted({ parent: 'A', canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0, notes: '' });
  let server = [A], base = [A], local = [A];
  const save = () => { server = M.mergeField('carRegistrations', base, local, server).map(sorted); base = clone(local); };
  local = [A, { parent: 'C', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0, notes: '', extraPassengers: [] }]; save();
  local = [A]; save();
  chk('マージ: 同じ訪問で登録した車を消すとサーバーからも消える', server.length === 1, JSON.stringify(server.map(c => c.parent)));
  local = [A, { parent: 'C', canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0, notes: '', extraPassengers: [] }]; save();
  chk('マージ: 登録し直しても車が二重にならない', server.length === 2 && server.filter(c => c.parent === 'C').length === 1, JSON.stringify(server.map(c => c.parent + ':' + c.middleSeat)));
  // 出欠: 双方で新しく出た行。相手は未回答、こちらは回答済み → こちらの答えを残す
  const att = M.mergeField('attendance', [], [{ name: '母1', status: 'present', notes: '' }], [{ name: '母1', status: 'unknown', notes: '' }]);
  chk('マージ: 相手の未回答の行でこちらの答えを消さない', att.length === 1 && att[0].status === 'present', JSON.stringify(att));
}

// ── 3. 保存済みの割り当てと車の対応づけ（運転手が未定の車は車の持ち主で合わせる） ──
{
  const ctx = ctxWith(['js/common/utils.js']);
  const U = ctx.FCOjima.Utils;
  const asg = [
    { carIndex: 0, driver: 'X', owner: 'X', seats: { '助手席': { 0: 'KidA' } } },
    { carIndex: 1, driver: '', owner: 'Y', seats: { '助手席': { 0: 'KidB' } } },
  ];
  const r1 = clone(U.matchAssignmentsToCars([{ parent: '', owner: 'Y', canDrive: 'both', frontSeat: 1 }], asg));
  const got1 = JSON.stringify(r1);
  chk('対応づけ: 前の車が抜けても、運転手未定の車にはその車の持ち主の割り当てが付く', /KidB/.test(got1) && !/KidA/.test(got1), got1);
  const r2 = clone(U.matchAssignmentsToCars([{ parent: '', owner: 'Z', canDrive: 'both', frontSeat: 1 }], [{ carIndex: 0, driver: '', owner: 'Y', seats: { '助手席': { 0: 'KidB' } } }]));
  chk('対応づけ: 持ち主が違う車には位置が同じでも付けない', !/KidB/.test(JSON.stringify(r2)), JSON.stringify(r2));

  // 対象外になった保護者の未回答の行は「古い行」として数えない
  const members = [{ id: '1', name: '山田 太郎', role: 'player', grade: '5' }, { id: '2', name: '山田 花子', role: 'mother', childrenIds: ['1'] }];
  const targets = U.attendanceTargetNames({ id: 'e', type: 'game', target: ['5'] }, members, {});
  chk('出欠: 対象外の保護者の未回答・メモなしの行は古い行', U.isStaleAttendanceRow({ name: '山田 花子', status: 'unknown', notes: '' }, targets, members) === true, targets);
  chk('出欠: 答えのある保護者の行は残す', U.isStaleAttendanceRow({ name: '山田 花子', status: 'present', notes: '' }, targets, members) === false);
}

// ── 4. 参加予定の「出せない」→「出せる」 ──
await (async () => {
  const store = {};
  const ctx = ctxWith(['js/common/utils.js'], c => {
    const FC = c.FCOjima;
    FC.UI = { showAlert() {} };
    FC.Hub = { members: [{ id: '2', name: '山田 花子', role: 'mother', childrenIds: ['1'] }], events: [] };
    FC.DB = {
      updateEventData: async (id, fn) => { const p = fn(store[id] ? clone(store[id]) : null); store[id] = Object.assign(store[id] || {}, clone(p)); return p; },
      loadEventData: async id => store[id] || null,
    };
  });
  vm.runInContext(read('js/hub/myevents.js'), ctx, { filename: 'myevents.js' });
  const ME = ctx.FCOjima.Hub.MyEvents;
  ME.refresh = async () => {};
  await ME.init({ uid: 'u', name: '山田　花子', childrenIds: [] });
  store.E = { carRegistrations: [] };
  await ME.answerCar('E', 'no');
  await ME.answerCar('E', 'yes');
  const regs = store.E.carRegistrations;
  chk('参加予定: 「出せない」の後に「出せる」で席4の車1台になる', regs.length === 1 && regs[0].canDrive === 'both' && ME.myCarText(ME.findMyCar(store.E)) === '出せる（往復・空き4席）', JSON.stringify(regs));
  // 出せない登録と出せる車の両方があるとき、出せる方を見せ、「出せない」は全部を出せないにする
  store.F = { carRegistrations: [{ parent: '山田 花子', canDrive: 'no', frontSeat: 0, middleSeat: 0, backSeat: 0 }, { parent: '山田 花子', canDrive: 'both', frontSeat: 1, middleSeat: 2, backSeat: 0 }] };
  chk('参加予定: 出せる車の方を見せる', ME.findMyCar(store.F).canDrive === 'both');
  await ME.answerCar('F', 'no');
  chk('参加予定: 「出せない」は自分の登録すべてに付く', store.F.carRegistrations.every(c => c.canDrive === 'no'), JSON.stringify(store.F.carRegistrations));
})();

// ── 5. 選手の移動を取り消すと、出欠表から外していた記録も戻る ──
await (async () => {
  const store = {};
  const ctx = ctxWith(['js/common/utils.js'], c => {
    const FC = c.FCOjima;
    FC.Auth = { can: () => true, getDisplayName: () => 'coach' };
    FC.DB = {
      updateEventData: async (id, fn) => { const p = fn(store[id] ? clone(store[id]) : null); store[id] = Object.assign(store[id] || {}, clone(p)); return p; },
      addEventExtraPlayer: async () => {}, removeEventExtraPlayer: async () => {},
      putNotification: async () => {}, deleteNotification: async () => {},
    };
    FC.Storage = null;
  });
  vm.runInContext(read('js/common/playermove.js'), ctx, { filename: 'playermove.js' });
  const PM = ctx.FCOjima.PlayerMove, U = ctx.FCOjima.Utils;
  const kid = { id: '7', name: '田中 次郎', role: 'player', grade: '4' };
  const toEv = { id: 'A', date: '2026-12-20', type: 'game', title: '4年試合', target: ['4'] };
  store.A = { attendance: [], attendanceRemoved: ['田中 次郎'] };
  const rec = await PM.move(kid, null, toEv);
  await PM.undo(rec);
  chk('移動の取り消し: 出欠表から外していた選手は外れたままに戻る', U.isRemovedFromEvent(kid, store.A) === true, JSON.stringify(store.A));
})();

// ── 6. 欠席の人は運転手の候補に出さない（いま運転席にいる人は別） ──
{
  const members = [
    { id: 'k1', name: 'Kid1', role: 'player', grade: '5' },
    { id: 'f1', name: 'Father1', role: 'father', childrenIds: ['k1'] },
    { id: 'm1', name: 'Mother1', role: 'mother', childrenIds: ['k1'] },
    { id: 'o1', name: 'Officer1', role: 'officer', childrenIds: [] },
  ];
  const attendance = [{ name: 'Kid1', status: 'present' }, { name: 'Officer1', status: 'absent' }];
  const cars = [{ parent: 'Mother1', owner: 'Father1', canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0 }];
  const { A } = assignmentCtx(members, { attendance, carRegistrations: cars, driverPeople: ['Officer1'] }, { id: 'e1', target: ['5'] });
  const names = A.getEventFilteredMembers().map(m => m.name);
  chk('配置待ち: 欠席と答えた運転手候補は出さない', names.indexOf('Officer1') === -1, JSON.stringify(names));
  chk('配置待ち: いま運転している人は出す', names.indexOf('Mother1') !== -1, JSON.stringify(names));
}

// ── 7. まとめて追加: 保存に失敗したら完了画面を出さず、作った予定を手元からも外す ──
await (async () => {
  for (const ok of [false, true]) {
    const alerts = [];
    const ctx = ctxWith(['js/common/utils.js'], c => {
      const FC = c.FCOjima;
      FC.UI = { showAlert: (m, t) => alerts.push(t + ':' + m), showConfirm: () => true, escapeHTML: s => String(s) };
      FC.Auth = { can: () => true };
      FC.Hub = { events: [], logs: [], members: [] };
      FC.Storage = { saveEvents: () => Promise.resolve(ok), addLog: (a, b, c2, logs) => logs.concat([b]) };
    });
    vm.runInContext(read('js/hub/bulkadd.js'), ctx, { filename: 'bulkadd.js' });
    const FC = ctx.FCOjima, B = FC.Hub.BulkAdd;
    B.render = () => {};
    B._rows = [{ date: '2026-12-19', title: '練習試合', target: ['5'], venue: '', departureTime: '', memo: '' }];
    await B.save();
    if (!ok) {
      chk('まとめて追加: 保存に失敗したら「作りました」と出さない', !alerts.some(a => /作りました/.test(a)) && !B._created, JSON.stringify(alerts));
      chk('まとめて追加: 保存に失敗した予定は手元からも外し、入力は残す', FC.Hub.events.length === 0 && B._rows && B._rows.length === 1 && FC.Hub.logs.length === 0);
    } else {
      chk('まとめて追加: 保存できたら完了画面と記録', B._created && B._created.length === 1 && FC.Hub.events.length === 1 && FC.Hub.logs.length === 1, JSON.stringify(alerts));
    }
  }
})();

console.log('');
process.exit(summary() ? 1 : 0);

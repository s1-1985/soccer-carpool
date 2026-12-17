/**
 * FC尾島ジュニア - 参加予定タブ
 * 自分の子供（兄弟姉妹含む）が参加対象のイベント一覧と、
 * 前回閲覧時からの変化通知・参加イベント変更ダイアログを提供する
 */

window.FCOjima = window.FCOjima || {};
FCOjima.Hub = FCOjima.Hub || {};
FCOjima.Hub.MyEvents = FCOjima.Hub.MyEvents || {};

(function(app) {
    var MyEvents = app.Hub.MyEvents;
    var UI = app.UI;
    var Utils = app.Utils;

    var _profile = null;   // ログインユーザーのプロフィール
    var _items = null;     // 計算済みの参加予定 [{eventId,date,title,startTime,venue,kids:[{name,status}]}]
    var _changes = [];     // 前回スナップショットとの差分

    function uid() { return _profile ? _profile.uid : 'anon'; }
    // 前回見たときの参加予定。v2 から不参加と答えた予定も入れる（toSnapshot）。以前の形は oldSnapKey
    function snapKey() { return 'fcojima_myevents_snap2_' + uid(); }
    function oldSnapKey() { return 'fcojima_myevents_snap_' + uid(); }
    function moveAckKey() { return 'fcojima_move_ack_' + uid(); }
    function todayISO() {
        var d = new Date();
        return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
    function fmtDate(iso) {
        if (!iso) return '';
        var d = new Date(iso + 'T00:00:00');
        var dow = ['日', '月', '火', '水', '木', '金', '土'][d.getDay()];
        return (d.getMonth() + 1) + '/' + d.getDate() + '(' + dow + ')';
    }

    /**
     * 初期化（hub/index.html の DOMContentLoaded から呼ばれる）
     * 子供が登録されているユーザー（保護者）と、監督・コーチにタブを出す。どちらでもなければ何もしない
     *  - 監督・コーチ: 上に「指導の予定」（土日の都合の回答と担当。js/hub/coaching.js）
     *  - 保護者: お子さんの参加予定（監督・コーチが保護者を兼ねる場合は両方）
     */
    MyEvents.init = async function(profile) {
        _profile = profile;
        var hasKids = !!(profile && profile.childrenIds && profile.childrenIds.length > 0);
        var Coaching = app.Hub.Coaching;
        var coach = Coaching ? Coaching.myCoach(profile) : null;
        var showCoach = !!Coaching && (!!coach || !!(profile && (profile.role === 'coach' || profile.role === 'assist')));
        if (!hasKids && !showCoach) return;

        var kidsEl = document.getElementById('my-events-kids');
        if (kidsEl && !hasKids) kidsEl.style.display = 'none';
        var tabBtn = document.getElementById('my-events-tab');
        if (tabBtn) {
            tabBtn.style.display = '';
            tabBtn.addEventListener('click', function() {
                if (showCoach) Coaching.renderMine(document.getElementById('my-coaching'), Coaching.myCoach(_profile));
                if (hasKids) MyEvents.renderList(true);
            });
            // LINE に流したリンク（?tab=my-events）から開いたときは、参加予定のタブを開く
            try {
                if (new URLSearchParams(location.search).get('tab') === 'my-events') setTimeout(function() { tabBtn.click(); }, 0);
            } catch (e) { /* 古いブラウザ */ }
        }
        if (!hasKids) return;

        var okBtn = document.getElementById('move-notice-ok');
        if (okBtn) {
            okBtn.addEventListener('click', function() {
                try { localStorage.setItem(moveAckKey(), String(Date.now())); } catch (e) {}
                UI.closeModal('move-notice-modal');
                MyEvents.updateBadge();
            });
        }

        try {
            await MyEvents.refresh();
            MyEvents.checkMoveNotices();
        } catch (e) {
            console.warn('参加予定の初期化に失敗:', e);
        }
    };

    /** childrenIds に対応するメンバー（選手）を返す */
    MyEvents.getChildren = function() {
        // _profile 未設定（init前・子なしユーザー）でも安全に空配列を返す。
        // イベントのリアルタイム同期は全ユーザーで refresh を呼ぶため、ここでのnull安全が必要
        if (!_profile) return [];
        var ids = (_profile.childrenIds || []).map(String);
        // 子供は選手。過去のID採番バグで選手以外と同じIDが重複している場合に、
        // 保護者などが「子供」として参加予定に出ないよう選手に限定する
        return (app.Hub.members || []).filter(function(m) {
            return m.role === 'player' && ids.includes(String(m.id));
        });
    };

    /**
     * 参加予定を計算する
     * 参加 = 対象学年に含まれる or 学年外追加選手（extraPlayers）で、出欠が「不参加」でない
     */
    MyEvents.computeItems = async function() {
        var children = MyEvents.getChildren();
        if (children.length === 0) return [];

        var today = todayISO();
        var events = (app.Hub.events || []).filter(function(ev) {
            return ev.date && ev.date >= today && ev.type !== 'nighter';
        }).slice().sort(Utils.compareEvents);

        // 各イベントの出欠を並列取得（不参加の子を除くため）
        var dataArr = await Promise.all(events.map(function(ev) {
            return FCOjima.DB.loadEventData(ev.id).catch(function() { return null; });
        }));

        var items = [];
        events.forEach(function(ev, i) {
            var att = (dataArr[i] && dataArr[i].attendance) ? dataArr[i].attendance : [];
            var targets = (ev.target && ev.target.length > 0) ? ev.target : null;
            var extras = ev.extraPlayers || [];

            var kids = [];
            children.forEach(function(child) {
                var isTarget = !targets
                    || (child.grade && targets.some(function(g) { return String(g) === String(child.grade); }))
                    || extras.includes(child.name);
                if (!isTarget) return;
                // 出欠ページで参加者から外された（その予定には出ない）
                if (Utils.isRemovedFromEvent(child, dataArr[i])) return;

                var item = att.find(function(a) {
                    return (a.memberId && String(a.memberId) === String(child.id)) || a.name === child.name;
                });
                // 回答の無い行（status 未設定）は未回答として扱う（カレンダーの表示と揃える）
                var status = (item && item.status) ? item.status : 'unknown';
                // 不参加の子も残す（このタブ・やることで答えるので、答え直せるように）。
                // 以前は不参加にすると予定ごと消えていた
                kids.push({
                    name: child.name,
                    status: status,
                    // 乗る車（座席の割り当てで決まっていれば）
                    car: status === 'present' ? Utils.carOf(dataArr[i], child.name) : null
                });
            });

            if (kids.length > 0) {
                var dutyAssignment = app.Hub.getDutyAssignment ? app.Hub.getDutyAssignment(ev.id) : null;
                items.push({
                    eventId: String(ev.id),
                    date: ev.date,
                    title: ev.title || Utils.getEventTypeLabel(ev.type),
                    startTime: ev.startTime || '',
                    venue: ev.venue || '',
                    type: ev.type,
                    checklistExtra: ev.checklistExtra,
                    checklist: ev.checklist,
                    dutyGroupName: dutyAssignment ? dutyAssignment.groupName : null,
                    deadline: ev.attendanceDeadline || '',
                    // 自分（保護者）の車の提供（車提供の登録。なければ null＝未回答）
                    myCar: MyEvents.findMyCar(dataArr[i]),
                    // この予定の連絡（配車の「連絡」）
                    notes: ((dataArr[i] && dataArr[i].notifications) || []).filter(function(n) { return n && n.text; }),
                    kids: kids
                });
            }
        });
        return items;
    };

    function myName() { return String((_profile && _profile.name) || '').trim(); }
    // 車提供の登録の名前と自分（ログインの名前）を比べる。空白の全角・半角や有無の違いは同じ人とみなす
    // （車提供のページと同じ Utils.normalizeName。以前は完全一致で、名簿の名前「小川 恵」で登録済みでも
    //   ログインの名前が「小川　恵」だと「まだ答えていません」と出て、「出せる」を押すと車が2台になっていた）
    function isMe(c) { var k = Utils.normalizeName(myName()); return !!k && Utils.normalizeName(Utils.carOwner(c)) === k; }
    /** 新しく登録するときの名前: 名簿に同じ人（父・母など選手以外）がいれば名簿の表記（配車のほかの画面と揃える） */
    function myCarName() {
        var k = Utils.normalizeName(myName());
        var m = (app.Hub.members || []).filter(function(x) { return x && x.role !== 'player' && Utils.normalizeName(x.name) === k; })[0];
        return m ? String(m.name).trim() : myName();
    }

    /** この予定の車提供の登録のうち、自分の分（なければ null） */
    MyEvents.findMyCar = function(eventData) {
        var me = myName();
        if (!me) return null;
        var regs = (eventData && Array.isArray(eventData.carRegistrations)) ? eventData.carRegistrations : [];
        var mine = regs.filter(function(c) { return c && isMe(c); });
        // 「出せない」の登録と、あとで車提供のページで登録した車の両方があれば、出せる方を見せる
        return mine.filter(function(c) { return c.canDrive !== 'no'; })[0] || mine[0] || null;
    };

    /** 車の提供の表示（「🚗 出せる（往復・空き4席）」「出せない」「まだ答えていません」） */
    MyEvents.myCarText = function(car) {
        if (!car) return 'まだ答えていません';
        if (car.canDrive === 'no') return '出せない';
        var label = { both: '往復', to: '行きのみ', from: '帰りのみ' }[car.canDrive] || '往復';
        var extra = (car.extraPassengers || []).length;
        var seats = (parseInt(car.frontSeat, 10) || 0) + (parseInt(car.middleSeat, 10) || 0) + (parseInt(car.backSeat, 10) || 0) - extra;
        return '出せる（' + label + '・空き' + Math.max(0, seats) + '席）';
    };

    /**
     * 自分の車の提供を「出せる／出せない」で答える（車提供の登録を、最新の内容に対してトランザクションで書き換える）。
     * すでに登録があれば座席などは残し、出せる＝「出せない」だったものを往復に戻す。なければ標準の席（助手席1・中列3）で登録する。
     * 行きだけ・席の数・兄弟児などは「くわしく設定」（車提供のページ）で
     * @param {string} eventId
     * @param {string} status - 'yes' | 'no'
     */
    MyEvents.answerCar = async function(eventId, status) {
        var me = myName();
        if (!me) throw new Error('ログインの名前がありません');
        await FCOjima.DB.updateEventData(eventId, function(cur) {
            var regs = (cur && Array.isArray(cur.carRegistrations)) ? cur.carRegistrations.map(function(c) { return Object.assign({}, c); }) : [];
            var mineAll = regs.filter(function(c) { return c && isMe(c); });
            var mine = mineAll.filter(function(c) { return c.canDrive !== 'no'; })[0] || mineAll[0];
            var name = myCarName();
            var seatSum = function(c) { return (parseInt(c.frontSeat, 10) || 0) + (parseInt(c.middleSeat, 10) || 0) + (parseInt(c.backSeat, 10) || 0); };
            if (status === 'no') {
                if (mine) mineAll.forEach(function(c) { c.canDrive = 'no'; });
                else regs.push({ parent: name, canDrive: 'no', frontSeat: 0, middleSeat: 0, backSeat: 0, notes: '', extraPassengers: [] });
            } else if (mine) {
                if (mine.canDrive === 'no') {
                    mine.canDrive = 'both';
                    // 先に「出せない」を押してできた席0の登録なら標準の席にする（以前は「空き0席」の車になり、席が増えなかった。2026-12-13）
                    if (seatSum(mine) === 0) { mine.frontSeat = 1; mine.middleSeat = 3; mine.backSeat = 0; }
                }
            } else {
                regs.push({ parent: name, canDrive: 'both', frontSeat: 1, middleSeat: 3, backSeat: 0, notes: '', extraPassengers: [] });
            }
            return { carRegistrations: regs };
        });
        UI.showAlert('車の提供：「' + (status === 'no' ? '出せない' : '出せる') + '」で保存しました', 'success');
        await MyEvents.refresh();
        var tab = document.getElementById('my-events');
        if (tab && tab.style.display !== 'none') MyEvents.renderList(false);
    };

    /**
     * 参加予定を再計算し、前回スナップショットとの差分とバッジを更新する
     * （スナップショット自体はタブを開くまで更新しない）
     */
    var _refreshSeq = 0;
    var _refreshPromise = null;
    MyEvents.refresh = function() {
        // 予定の変更が続けて届くと再計算が並行して走る。先に始めた（古い予定一覧で計算した）方が
        // 後から終わって新しい結果を上書きしないよう、最後に始めた計算の結果だけを使う
        // （古い方の呼び出し元には、最後の計算が終わるまで待ってから返す）
        var seq = ++_refreshSeq;
        var p = MyEvents.computeItems().then(function(items) {
            if (seq !== _refreshSeq) return _refreshPromise;
            _items = items;
            _changes = MyEvents.diffSnapshot(_items);
            MyEvents.updateBadge();
            if (app.Hub.Home && app.Hub.Home.update) app.Hub.Home.update();
        });
        _refreshPromise = p;
        return p;
    };

    /**
     * 現在の参加予定をスナップショット形式に変換。
     * 出欠の答え（参加・不参加）は「前回から変わった点」にしないため、不参加と答えた予定も入れる（a: 1）。
     * 以前は不参加の予定を入れておらず、配車の出欠ページ（LINE の共有リンク）から自分で「不参加」にすると、
     * 次に HUB を開いたときに「〇〇の参加がなくなりました」と出てタブに赤丸が付いていた
     */
    function toSnapshot(items) {
        var snap = {};
        items.forEach(function(it) {
            it.kids.forEach(function(k) {
                var v = { d: it.date, t: it.title, s: it.startTime };
                if (k.status === 'absent') v.a = 1;
                snap[k.name + '|' + it.eventId] = v;
            });
        });
        return snap;
    }

    /**
     * 前回見たときのスナップショット（なければ null）。
     * 以前の形（不参加の予定が入っていない）しかなければ引き継ぎ、いま不参加と答えてある予定は
     * 変わっていないものとして足す（足さないと、不参加の予定がすべて「追加されました」になる）
     */
    function loadPrevSnapshot(items) {
        var raw = null, old = null;
        try {
            raw = localStorage.getItem(snapKey());
            if (!raw) old = localStorage.getItem(oldSnapKey());
        } catch (e) { return null; }
        var prev;
        try { prev = JSON.parse(raw || old || 'null'); } catch (e) { return null; }
        if (!prev || typeof prev !== 'object') return null;
        if (!raw) {
            (items || []).forEach(function(it) {
                it.kids.forEach(function(k) {
                    var key = k.name + '|' + it.eventId;
                    if (k.status === 'absent' && !prev[key]) prev[key] = { d: it.date, t: it.title, s: it.startTime, a: 1 };
                });
            });
        }
        return prev;
    }

    /** 計算済みの参加予定（まだなら null） */
    MyEvents.items = function() { return _items; };

    /** まだ答えていない（未回答の）子と予定 [{ item, kid }]（日付順） */
    MyEvents.unanswered = function() {
        var list = [];
        (_items || []).forEach(function(it) {
            it.kids.forEach(function(k) { if (k.status === 'unknown') list.push({ item: it, kid: k }); });
        });
        return list;
    };

    var STATUS_LABEL = { present: '参加', absent: '不参加', unknown: '未回答' };

    /**
     * 子供の出欠を答える（参加予定のカード・予定の詳細・カレンダーの「やること」から）。
     * 出欠表（eventData.attendance）のその子の行だけを、最新の内容に対してトランザクションで書き換える
     * （同じ予定にほかの保護者が同時に答えても消し合わない）。まだ出欠表に行がなければ足す
     * @param {string} eventId
     * @param {string} name - 子供（選手）の名前
     * @param {string} status - 'present' | 'absent'
     */
    MyEvents.answer = async function(eventId, name, status) {
        await FCOjima.DB.updateEventData(eventId, function(cur) {
            var att = (cur && Array.isArray(cur.attendance)) ? cur.attendance.map(function(a) { return Object.assign({}, a); }) : [];
            var row = att.find(function(a) { return a && a.name === name; });
            if (row) row.status = status;
            else att.push({ name: name, status: status, notes: '' });
            return { attendance: att };
        });
        // 自分で答えた分は「前回から変わった点」に出さない（答えはスナップショットの差に入らない。
        // 以前の形の記録しかない端末でも、答えた予定をいまの形で入れておく）
        try {
            var snap = loadPrevSnapshot(_items);
            var it = (_items || []).find(function(x) { return x.eventId === String(eventId); });
            if (snap && it) {
                var v = { d: it.date, t: it.title, s: it.startTime };
                if (status === 'absent') v.a = 1;
                snap[name + '|' + String(eventId)] = v;
                localStorage.setItem(snapKey(), JSON.stringify(snap));
            }
        } catch (e) {}
        UI.showAlert(name + '：「' + STATUS_LABEL[status] + '」で保存しました', 'success');
        await MyEvents.refresh();
        var tab = document.getElementById('my-events');
        if (tab && tab.style.display !== 'none') MyEvents.renderList(false);
    };

    /**
     * 子供1人分の「参加／不参加」ボタン（押すとすぐ保存）
     * @param {string} eventId
     * @param {string} name
     * @param {string} status - いまの回答
     * @param {Function} [onDone] - 保存したあとに呼ぶ
     */
    MyEvents.answerButtons = function(eventId, name, status, onDone) {
        var wrap = document.createElement('div');
        wrap.className = 'me-ans';
        wrap.setAttribute('role', 'group');
        wrap.setAttribute('aria-label', name + 'の出欠');
        [['present', '参加'], ['absent', '不参加']].forEach(function(o) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'me-ans-btn me-ans-' + o[0] + (status === o[0] ? ' is-on' : '');
            b.dataset.status = o[0];
            b.textContent = o[1];
            b.setAttribute('aria-pressed', String(status === o[0]));
            b.addEventListener('click', async function(e) {
                e.stopPropagation();
                if (status === o[0]) return;
                wrap.querySelectorAll('button').forEach(function(x) { x.disabled = true; });
                try {
                    await MyEvents.answer(eventId, name, o[0]);
                    if (onDone) onDone();
                } catch (err) {
                    console.warn('出欠を保存できませんでした:', err);
                    UI.showAlert('保存できませんでした。通信環境を確認してください', 'error', 6000);
                    wrap.querySelectorAll('button').forEach(function(x) { x.disabled = false; });
                }
            });
            wrap.appendChild(b);
        });
        return wrap;
    };

    /** 乗る車の表示（「🚗 加藤さんの車」）。決まっていなければ空 */
    MyEvents.carText = function(car) {
        if (!car) return '';
        // 行きと帰りで車が違う（行きのみ・帰りのみの車がある予定。Utils.carOf）
        if (car.split) {
            var one = function(c) { return c ? (c.driver ? c.driver + 'さんの車' : (c.carIndex + 1) + '台目の車（運転手未定）') : '未定'; };
            return '🚗 行き ' + one(car.go) + '・帰り ' + one(car.back);
        }
        return car.driver ? '🚗 ' + car.driver + 'さんの車' : '🚗 ' + (car.carIndex + 1) + '台目の車（運転手未定）';
    };

    /**
     * 前回スナップショットとの差分を計算
     * 初回（スナップショット未保存）は差分なし扱い
     */
    MyEvents.diffSnapshot = function(items) {
        var prev = loadPrevSnapshot(items);
        if (!prev) return [];

        var cur = toSnapshot(items);
        var changes = [];
        var today = todayISO();

        Object.keys(cur).forEach(function(key) {
            var name = key.split('|')[0];
            if (!prev[key]) {
                changes.push({ type: 'added', key: key, name: name,
                    msg: fmtDate(cur[key].d) + '「' + cur[key].t + '」に ' + name + ' が参加予定に追加されました' });
            } else if (prev[key].d !== cur[key].d || prev[key].s !== cur[key].s || prev[key].t !== cur[key].t) {
                changes.push({ type: 'changed', key: key, name: name,
                    msg: '「' + cur[key].t + '」（' + name + '）の日時が変わりました: ' + fmtDate(cur[key].d) + ' ' + (cur[key].s || '') });
            }
        });
        Object.keys(prev).forEach(function(key) {
            // 不参加と答えてあった予定がなくなっても「参加がなくなりました」とは知らせない
            if (!cur[key] && prev[key] && !prev[key].a && prev[key].d >= today) {
                var name = key.split('|')[0];
                changes.push({ type: 'removed', key: key, name: name,
                    msg: fmtDate(prev[key].d) + '「' + prev[key].t + '」の ' + name + ' の参加がなくなりました' });
            }
        });
        return changes;
    };

    /** 参加イベント変更の内容（移動元がない＝その日に予定のなかった子を入れた場合は「〇〇に参加」） */
    function moveText(n) {
        return n.fromEventTitle
            ? '「' + n.fromEventTitle + '」→「' + (n.toEventTitle || '') + '」へ変更'
            : '「' + (n.toEventTitle || '') + '」に参加することになりました';
    }

    /** 未読の参加イベント変更通知（type:'move'）を返す */
    MyEvents.unseenMoves = function() {
        if (!_profile) return [];
        var ack = parseInt(localStorage.getItem(moveAckKey()) || '0', 10);
        var childIds = (_profile.childrenIds || []).map(String);
        var childNames = MyEvents.getChildren().map(function(m) { return m.name; });
        return (app.Hub.notifications || []).filter(function(n) {
            if (n.type !== 'move') return false;
            if (!n.ts || n.ts <= ack) return false;
            return (n.memberId && childIds.includes(String(n.memberId)))
                || (n.memberName && childNames.includes(n.memberName));
        });
    };

    /** 前回見たときから変わった点があるか */
    MyEvents.hasChanges = function() {
        return (_changes && _changes.length > 0) || MyEvents.unseenMoves().length > 0;
    };

    /** 参加予定タブのバッジを更新（未回答があれば件数、変わった点だけなら赤丸。件数は js/hub/home.js） */
    MyEvents.updateBadge = function() {
        if (app.Hub.Home && app.Hub.Home.renderBadges) { app.Hub.Home.renderBadges(); return; }
        var badge = document.getElementById('my-events-badge');
        if (!badge) return;
        badge.classList.toggle('on', MyEvents.hasChanges());
    };

    /**
     * 参加イベント変更ダイアログ（保護者向け）
     * 未読の move 通知があればモーダルで表示する
     */
    MyEvents.checkMoveNotices = function() {
        var moves = MyEvents.unseenMoves();
        if (moves.length === 0) return;

        var body = document.getElementById('move-notice-body');
        if (!body) return;
        body.innerHTML = '';

        var intro = document.createElement('p');
        intro.style.cssText = 'margin:0 0 10px;color:#555;font-size:13px;';
        intro.textContent = 'お子さんの参加イベントが変更されました。ご確認ください。';
        body.appendChild(intro);

        moves.forEach(function(n) {
            var div = document.createElement('div');
            div.style.cssText = 'background:#fff8e6;border:1px solid #E8A200;border-radius:8px;padding:10px 12px;margin-bottom:8px;';
            var strong = document.createElement('div');
            strong.style.cssText = 'font-weight:bold;margin-bottom:4px;';
            strong.textContent = fmtDate(n.eventDate) + '　' + (n.memberName || '');
            var detail = document.createElement('div');
            detail.style.cssText = 'font-size:13px;';
            detail.textContent = moveText(n);
            div.appendChild(strong);
            div.appendChild(detail);
            body.appendChild(div);
        });

        UI.openModal('move-notice-modal');
    };

    /**
     * 参加予定リストを描画
     * @param {boolean} markSeen - trueならスナップショットを更新して既読化（タブを開いたとき）
     */
    MyEvents.renderList = async function(markSeen) {
        var listEl = document.getElementById('my-events-list');
        if (!listEl) return;

        if (!_items) {
            listEl.innerHTML = '<p class="loading">読み込み中...</p>';
            try { await MyEvents.refresh(); } catch (e) {
                listEl.innerHTML = '<p style="color:#c00;">読み込みエラー: ' + UI.escapeHTML(e.message) + '</p>';
                return;
            }
        }

        // 変化バナー
        var changesEl = document.getElementById('my-events-changes');
        if (changesEl) {
            var moveMsgs = MyEvents.unseenMoves().map(function(n) {
                return fmtDate(n.eventDate) + ' ' + (n.memberName || '') + '：' + moveText(n);
            });
            var allMsgs = moveMsgs.concat(_changes.map(function(c) { return c.msg; }));
            if (allMsgs.length > 0) {
                changesEl.innerHTML = '';
                var box = document.createElement('div');
                box.className = 'me-changes';
                var head = document.createElement('div');
                head.style.fontWeight = 'bold';
                head.textContent = '🔔 前回から変わった点';
                box.appendChild(head);
                var ul = document.createElement('ul');
                allMsgs.forEach(function(m) {
                    var li = document.createElement('li');
                    li.textContent = m;
                    ul.appendChild(li);
                });
                box.appendChild(ul);
                changesEl.appendChild(box);
            } else {
                changesEl.innerHTML = '';
            }
        }

        // 変化のあったイベントIDセット（ハイライト用）
        var changedKeys = new Set(_changes.map(function(c) { return c.key; }));
        var movedEventIds = new Set();
        MyEvents.unseenMoves().forEach(function(n) {
            if (n.toEventId) movedEventIds.add(String(n.toEventId));
        });

        // リスト本体
        listEl.innerHTML = '';
        if (_items.length === 0) {
            listEl.innerHTML = UI.createAlert('info', '今後の参加予定イベントはありません。');
        } else {
            _items.forEach(function(it) {
                var isChanged = movedEventIds.has(it.eventId) || it.kids.some(function(k) {
                    return changedKeys.has(k.name + '|' + it.eventId);
                });
                var card = document.createElement('div');
                card.className = 'me-card' + (isChanged ? ' me-changed' : '');

                var dateDiv = document.createElement('div');
                dateDiv.className = 'me-date';
                dateDiv.textContent = fmtDate(it.date) + (it.startTime ? '　' + it.startTime : '');
                var titleDiv = document.createElement('div');
                titleDiv.className = 'me-title';
                titleDiv.textContent = (isChanged ? '🔔 ' : '') + it.title;
                card.appendChild(dateDiv);
                card.appendChild(titleDiv);

                if (it.venue) {
                    var meta = document.createElement('div');
                    meta.className = 'me-meta';
                    meta.textContent = '会場: ' + it.venue;
                    card.appendChild(meta);
                }

                // 持ち物は1行で（どの予定もほぼ同じなので、チップで並べると出欠のボタンより目立っていた）
                if (app.Checklist) {
                    var items = app.Checklist.getItems(it.type, it.checklistExtra, it.checklist);
                    if (items.length) {
                        var bring = document.createElement('div');
                        bring.className = 'me-meta me-bring';
                        bring.textContent = '🎒 ' + items.join('・');
                        card.appendChild(bring);
                    }
                }

                // カードタップでカレンダーのイベント詳細モーダルを開く
                card.style.cursor = 'pointer';
                card.addEventListener('click', function() {
                    if (app.Hub.Calendar && app.Hub.Calendar.showEventDetails) {
                        app.Hub.Calendar.showEventDetails(it.eventId);
                    }
                });

                if (it.dutyGroupName) {
                    var dutyMeta = document.createElement('div');
                    dutyMeta.className = 'me-meta';
                    dutyMeta.textContent = '🔔 当番: ' + it.dutyGroupName;
                    card.appendChild(dutyMeta);
                }

                // 子供ごとに出欠をその場で答えられる（以前は 予定の詳細 →「配車管理へ」→ 出欠確認 と進んで答えていた）
                var kidsDiv = document.createElement('div');
                kidsDiv.className = 'me-kids';
                it.kids.forEach(function(k) {
                    var row = document.createElement('div');
                    row.className = 'me-kid-row me-st-' + k.status;
                    var info = document.createElement('div');
                    info.className = 'me-kid-info';
                    var nm = document.createElement('span');
                    nm.className = 'me-kid me-kid-name' + (k.status === 'unknown' ? ' unknown' : '');
                    nm.textContent = k.name;
                    if (k.status === 'unknown') {
                        var tag = document.createElement('small');
                        tag.className = 'me-kid-tag';
                        tag.textContent = '未回答';
                        nm.appendChild(tag);
                    }
                    info.appendChild(nm);
                    var carText = MyEvents.carText(k.car);
                    if (carText) {
                        var car = document.createElement('span');
                        car.className = 'me-kid-car';
                        car.textContent = carText;
                        info.appendChild(car);
                    }
                    row.appendChild(info);
                    row.appendChild(MyEvents.answerButtons(it.eventId, k.name, k.status));
                    kidsDiv.appendChild(row);
                });
                card.appendChild(kidsDiv);
                // 親の車の提供（以前は車提供のページに行かないと答えられなかった）。全員不参加の予定には出さない
                if (!it.kids.every(function(k) { return k.status === 'absent'; })) {
                    var carRow = document.createElement('div');
                    carRow.className = 'me-car-row me-car-' + (!it.myCar ? 'unknown' : (it.myCar.canDrive === 'no' ? 'no' : 'yes'));
                    var carInfo = document.createElement('div');
                    carInfo.className = 'me-car-info';
                    var carLabel = document.createElement('span');
                    carLabel.className = 'me-car-label';
                    carLabel.textContent = '🚗 車の提供';
                    var carState = document.createElement('span');
                    carState.className = 'me-car-state';
                    carState.textContent = MyEvents.myCarText(it.myCar);
                    carInfo.appendChild(carLabel);
                    carInfo.appendChild(carState);
                    carRow.appendChild(carInfo);
                    var carBtns = document.createElement('div');
                    carBtns.className = 'me-ans me-car-btns';
                    carBtns.setAttribute('role', 'group');
                    carBtns.setAttribute('aria-label', '車の提供');
                    var curCar = !it.myCar ? '' : (it.myCar.canDrive === 'no' ? 'no' : 'yes');
                    [['yes', '出せる'], ['no', '出せない']].forEach(function(o) {
                        var b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'me-ans-btn me-ans-' + (o[0] === 'yes' ? 'present' : 'absent') + (curCar === o[0] ? ' is-on' : '');
                        b.dataset.car = o[0];
                        b.textContent = o[1];
                        b.setAttribute('aria-pressed', String(curCar === o[0]));
                        b.addEventListener('click', async function(e) {
                            e.stopPropagation();
                            if (curCar === o[0]) return;
                            if (o[0] === 'no' && it.myCar && !UI.showConfirm('登録済みの車を「出せない」にします。座席割り当てで運転手になっている場合は外れます。よろしいですか？')) return;
                            carBtns.querySelectorAll('button').forEach(function(x) { x.disabled = true; });
                            try {
                                await MyEvents.answerCar(it.eventId, o[0]);
                            } catch (err) {
                                console.warn('車の提供を保存できませんでした:', err);
                                UI.showAlert('保存できませんでした。通信環境を確認してください', 'error', 6000);
                                carBtns.querySelectorAll('button').forEach(function(x) { x.disabled = false; });
                            }
                        });
                        carBtns.appendChild(b);
                    });
                    carRow.appendChild(carBtns);
                    var carLink = document.createElement('a');
                    carLink.className = 'me-car-link';
                    carLink.href = '../carpool/cars.html?event=' + encodeURIComponent(it.eventId);
                    carLink.textContent = '行きだけ・席の数など、くわしく設定 ›';
                    carLink.addEventListener('click', function(e) { e.stopPropagation(); });
                    carRow.appendChild(carLink);
                    card.appendChild(carRow);
                }
                // この予定の連絡（新着があれば件数）。押すとその予定の連絡のページ
                if (it.notes && it.notes.length) {
                    var unread = app.Inbox ? app.Inbox.eventUnread(it.eventId, it.notes).length : 0;
                    var notesLink = document.createElement('a');
                    notesLink.className = 'me-notes' + (unread ? ' has-new' : '');
                    notesLink.href = '../carpool/notifications.html?event=' + encodeURIComponent(it.eventId);
                    notesLink.textContent = '📣 この予定の連絡 ' + it.notes.length + '件' + (unread ? '（新着 ' + unread + '）' : '') + ' ›';
                    notesLink.addEventListener('click', function(e) { e.stopPropagation(); });
                    card.appendChild(notesLink);
                }
                if (it.kids.every(function(k) { return k.status === 'absent'; })) card.classList.add('me-all-absent');
                listEl.appendChild(card);
            });
        }

        // 既読化：スナップショット更新＋バッジ消灯（バナーは今回表示分を維持）
        if (markSeen && _items) {
            // 端末の保存領域がいっぱいでも画面の処理は止めない
            try {
                localStorage.setItem(snapKey(), JSON.stringify(toSnapshot(_items)));
                localStorage.removeItem(oldSnapKey());
                localStorage.setItem(moveAckKey(), String(Date.now()));
            } catch (e) { console.warn('参加予定の既読状態を保存できませんでした:', e); }
            // 見たので変わった点は消す（バナーは今回表示した分を残す）。未回答の件数は残る
            _changes = [];
            MyEvents.updateBadge();
        }
    };

})(window.FCOjima);

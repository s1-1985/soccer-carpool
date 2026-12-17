/**
 * FC尾島ジュニア - 予定をまとめて追加（カレンダーの「まとめて追加」）
 *
 * 監督が LINE のノートに書いた週末の予定（「土曜 5年 渡良瀬 7時出発」「ほか全員 岩松」…）を、役員・コーチが1行ずつ入れる。
 * 1行が1つの予定: 日付（押すとカレンダーで選べる。週で区切らない）・タイトル・学年・会場（「登録から選ぶ」で登録済みの会場の一覧）・出発の時刻・メモ。
 * 種類は「試合」、持ち物は種類の標準。保存するとそのままカレンダーに入る。
 * 保存のあとに「LINEで知らせる」で、作った予定の一覧と「参加予定」で答えるリンクの文を出せる（押さなければ何もしない）。
 * 2026-12-04: 「週末の段取り」の画面をやめて、予定を入れる部分だけをカレンダーに残した（handover.md）
 */

window.FCOjima = window.FCOjima || {};
FCOjima.Hub = FCOjima.Hub || {};
FCOjima.Hub.BulkAdd = FCOjima.Hub.BulkAdd || {};

(function(app) {
    var B = app.Hub.BulkAdd;
    var WD = ['日', '月', '火', '水', '木', '金', '土'];

    function U() { return app.Utils; }
    function esc(s) { return app.UI.escapeHTML(String(s == null ? '' : s)); }
    function can(f) { return !!(app.Auth && app.Auth.can && app.Auth.can(f)); }
    function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
    function md(isoDate) { var d = new Date(isoDate + 'T00:00:00'); return (d.getMonth() + 1) + '/' + d.getDate() + '(' + WD[d.getDay()] + ')'; }
    function gradeLabel(g) { return U().getGradeLabel ? U().getGradeLabel(g) : g + '年'; }

    /** 新しい行の日付: 次の土曜（今日が土曜なら今日） */
    B.nextSaturday = function() {
        var d = new Date();
        d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
        return iso(d);
    };
    function blankRow(date) { return { date: date || B.nextSaturday(), title: '', target: [], venue: '', departureTime: '', memo: '' }; }

    /** 名簿の選手の学年（年少・年中・年長 → 1年 → … の順）。名簿が空なら 1〜6年 */
    B.grades = function() {
        var gs = [];
        (app.Hub.members || []).forEach(function(m) { if (m.role === 'player' && m.grade && gs.indexOf(String(m.grade)) === -1) gs.push(String(m.grade)); });
        if (!gs.length) gs = ['1', '2', '3', '4', '5', '6'];
        var pre = { '年少': -3, '年中': -2, '年長': -1 };
        var key = function(g) { return pre[g] !== undefined ? pre[g] : (parseInt(g, 10) || 99); };
        return gs.sort(function(a, b) { return key(a) - key(b); });
    };

    B._rows = null;
    B._created = null;

    function ensureModal() {
        var m = document.getElementById('bulk-add-modal');
        if (m) return m;
        m = document.createElement('div');
        m.id = 'bulk-add-modal';
        m.className = 'modal';
        m.innerHTML = '<div class="modal-content ba-content"><span class="close" aria-label="閉じる">&times;</span>' +
            '<h2 class="ba-title">予定をまとめて追加</h2><div class="ba-body"></div></div>';
        document.body.appendChild(m);
        var close = function() {
            if (B._saving) return; // 保存中は閉じない（結果の表示先がなくなるため）
            // 入力途中の行があるときは、うっかり外側をタップして消えないよう確認する
            // （B._rows は保存や行の追加の時にしか更新されないので、画面の入力欄を直接見る）
            var typed = !B._created && Array.prototype.some.call(m.querySelectorAll('.b-title, .b-venue, .b-memo'), function(el) { return el.value.trim(); });
            if (typed && !app.UI.showConfirm('入力中の予定は保存されずに消えます。閉じますか？')) return;
            m.style.display = 'none';
        };
        m.querySelector('.close').addEventListener('click', close);
        m.addEventListener('click', function(e) { if (e.target === m) close(); });
        return m;
    }

    B.open = function() {
        if (!can('events')) { app.UI.showAlert('予定を作る権限がありません', 'warning'); return; }
        B._rows = [blankRow()];
        B._created = null;
        var m = ensureModal();
        m.style.display = 'flex';
        B.render();
    };

    B.render = function() {
        var body = document.querySelector('#bulk-add-modal .ba-body');
        if (!body) return;
        if (B._created) { B.renderDone(body); return; }
        var gs = B.grades();
        var venues = (app.Hub.venues || []).map(function(v) { return v.name; }).filter(Boolean);
        var html = '<p class="ba-hint">1行が1つの予定です。カテゴリー（学年）ごとに行を作ります。保存するとカレンダーに入ります。</p>' +
            '<datalist id="ba-venues">' + venues.map(function(v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>';
        html += B._rows.map(function(r, idx) {
            return '<div class="ba-row" data-i="' + idx + '">' +
                '<div class="ba-line"><input type="date" class="b-date" value="' + esc(isDate(r.date) ? r.date : '') + '" aria-label="日付">' +
                '<button type="button" class="b-del" aria-label="この行を消す">×</button></div>' +
                '<input type="text" class="b-title" placeholder="タイトル（例: スポアカ・岩松）" maxlength="60" value="' + esc(r.title) + '">' +
                '<div class="b-grades">' + gs.map(function(g) {
                    return '<label><input type="checkbox" value="' + esc(g) + '"' + (r.target.indexOf(g) !== -1 ? ' checked' : '') + '>' + esc(gradeLabel(g)) + '</label>';
                }).join('') + '</div>' +
                '<div class="ba-line"><input type="text" class="b-venue" list="ba-venues" placeholder="会場" value="' + esc(r.venue) + '">' +
                (venues.length ? '<button type="button" class="b-venue-pick secondary-button">登録から選ぶ</button>' : '') +
                '<label class="b-sm">出発<input type="time" class="b-dep" value="' + esc(r.departureTime) + '"></label></div>' +
                '<input type="text" class="b-memo" placeholder="メモ（例: 結果次第）" maxlength="200" value="' + esc(r.memo) + '"></div>';
        }).join('');
        html += '<div class="ba-btns"><button type="button" class="ba-addrow secondary-button">＋ 行を足す</button></div>' +
            '<div class="ba-btns"><button type="button" class="ba-save">この内容で予定を作る</button></div>';
        body.innerHTML = html;

        var read = function() {
            B._rows = Array.prototype.map.call(body.querySelectorAll('.ba-row'), function(el) {
                return { date: el.querySelector('.b-date').value, title: el.querySelector('.b-title').value.trim(),
                    target: Array.prototype.map.call(el.querySelectorAll('.b-grades input:checked'), function(c) { return c.value; }),
                    venue: el.querySelector('.b-venue').value.trim(), departureTime: el.querySelector('.b-dep').value,
                    memo: el.querySelector('.b-memo').value.trim() };
            });
        };
        body.querySelector('.ba-addrow').addEventListener('click', function() {
            read();
            var last = B._rows[B._rows.length - 1];
            B._rows.push(blankRow(last && isDate(last.date) ? last.date : null));
            B.render();
        });
        body.querySelectorAll('.b-del').forEach(function(b) {
            b.addEventListener('click', function() {
                read();
                B._rows.splice(parseInt(b.closest('.ba-row').dataset.i, 10), 1);
                if (!B._rows.length) B._rows = [blankRow()];
                B.render();
            });
        });
        body.querySelectorAll('.b-venue-pick').forEach(function(b) {
            b.addEventListener('click', function() {
                var input = b.closest('.ba-line').querySelector('.b-venue');
                if (!(app.Hub.Venues && app.Hub.Venues.openVenueSelect)) return;
                app.Hub.Venues.openVenueSelect(function(name) { input.value = name; });
            });
        });
        body.querySelector('.ba-save').addEventListener('click', function() { read(); B.save(); });
    };

    /** タイトルのある行を予定にする */
    B.save = function() {
        if (!can('events')) { app.UI.showAlert('予定を作る権限がありません', 'warning'); return; }
        var rows = (B._rows || []).filter(function(r) { return r.title; });
        if (!rows.length) { app.UI.showAlert('タイトルを入れた行がありません', 'warning'); return; }
        if (rows.some(function(r) { return !isDate(r.date); })) { app.UI.showAlert('日付を選んでいない行があります', 'warning'); return; }
        var noGrade = rows.filter(function(r) { return !r.target.length; });
        if (noGrade.length && !app.UI.showConfirm('学年を選んでいない予定が ' + noGrade.length + '件あります（全員が対象になります）。このまま作りますか？')) return;
        if (B._saving) return; // 二度押しで同じ予定が二重にできないように
        // 同じ日・同じタイトルの予定（もうカレンダーにある・この画面で2行入れた）は確かめる（2回保存して二重になるのを防ぐ）
        var key = function(date, title) { return date + '|' + (U().normalizeName ? U().normalizeName(title) : String(title).replace(/\s+/g, '')); };
        var have = {};
        (app.Hub.events || []).forEach(function(ev) { if (ev && isDate(ev.date)) have[key(ev.date, ev.title || '')] = true; });
        var seen = {};
        var dups = [];
        rows.forEach(function(r) {
            var k = key(r.date, r.title);
            if (have[k] || seen[k]) dups.push(md(r.date) + ' ' + r.title);
            seen[k] = true;
        });
        if (dups.length && !app.UI.showConfirm('同じ日に同じタイトルの予定があります。\n' + dups.join('\n') + '\nこのまま作りますか？')) return;
        // ID はほかの予定と重ならないように（数ミリ秒のうちに続けて保存したとき）
        var used = {};
        (app.Hub.events || []).forEach(function(ev) { if (ev) used[String(ev.id)] = true; });
        var base = Date.now();
        while (rows.some(function(r, i) { return used[String(base + i)]; })) base += rows.length;
        var created = [];
        rows.forEach(function(r, i) {
            var id = base + i;
            var ev = {
                id: id, date: r.date, type: 'game', title: r.title, target: r.target, extraPlayers: [], targetNotes: '',
                attendanceDeadline: null, departureTime: r.departureTime, meetingPlace: '', venue: r.venue, startTime: '', endTime: '', notes: r.memo,
                checklist: (app.Checklist && app.Checklist.getItems) ? app.Checklist.getItems('game') : [], luggage: []
            };
            app.Hub.events.push(ev);
            created.push(ev);
        });
        B._saving = true;
        var btn = document.querySelector('#bulk-add-modal .ba-save');
        if (btn) { btn.disabled = true; btn.textContent = '保存しています…'; }
        // サーバーへの保存が終わってから「作りました」とLINE用の文を出す。
        // 以前は保存を待たずに完了画面を出していたため、保存に失敗しても（電波が悪い等）
        // 作れたように見え、存在しない予定をLINEで知らせてしまうことがあった
        return Promise.resolve(app.Storage.saveEvents(app.Hub.events)).then(function(ok) {
            B._saving = false;
            if (ok === false) {
                // 保存できなかった予定は手元からも外し、入力した行はそのまま残してやり直せるようにする
                var ids = created.map(function(ev) { return String(ev.id); });
                app.Hub.events = app.Hub.events.filter(function(ev) { return ids.indexOf(String(ev.id)) === -1; });
                if (app.Hub.Calendar) { app.Hub.Calendar.renderCalendar(); app.Hub.Calendar.renderEventsList(); }
                B.render();
                return false;
            }
            created.forEach(function(ev) {
                app.Hub.logs = app.Storage.addLog('calendar', 'イベント追加', '「' + ev.title + '」（' + ev.date + '）', app.Hub.logs, { eventId: ev.id });
            });
            if (app.Hub.Calendar) { app.Hub.Calendar.renderCalendar(); app.Hub.Calendar.renderEventsList(); }
            app.UI.showAlert(created.length + '件の予定を作りました', 'success');
            B._rows = null;
            B._created = created.slice().sort(U().compareEvents);
            B.render();
            return true;
        });
    };

    /** 作った予定を保護者に知らせる文（予定の一覧と「参加予定」で答えるリンク） */
    B.shareText = function(evs) {
        var lines = ['【予定のお知らせ】'];
        evs.forEach(function(ev) {
            var t = ev.target && ev.target.length ? ev.target.map(gradeLabel).join('・') : '全員';
            lines.push('・' + md(ev.date) + ' ' + t + ' ' + ev.title + (ev.venue && ev.venue !== ev.title ? ' ' + ev.venue : '') +
                (ev.departureTime ? ' ' + ev.departureTime + '出発' : '') + (ev.notes ? '（' + ev.notes + '）' : ''));
        });
        lines.push('', '出欠と車の提供（出せる・出せない）は、アプリの「参加予定」から答えてください。');
        var url = location.origin + '/hub/index.html?tab=my-events';
        lines.push(U().lineSafeUrl ? U().lineSafeUrl(url) : url);
        return lines.join('\n');
    };

    B.renderDone = function(body) {
        var evs = B._created || [];
        body.innerHTML = '<p class="ba-done">✓ ' + evs.length + '件の予定をカレンダーに入れました</p>' +
            '<ul class="ba-list">' + evs.map(function(ev) {
                return '<li><b>' + esc(md(ev.date)) + '</b> ' + esc(ev.title) + (ev.departureTime ? ' <span class="ba-sub">' + esc(ev.departureTime) + '出発</span>' : '') + '</li>';
            }).join('') + '</ul>' +
            '<p class="ba-hint">保護者に知らせるなら「LINEで知らせる」。予定の一覧と、出欠・車の提供を「参加予定」で答えるリンクの文になります（そのまま閉じても大丈夫です）。</p>' +
            '<div class="ba-share" hidden><textarea class="ba-share-text" rows="8"></textarea></div>' +
            '<div class="ba-btns"><button type="button" class="ba-line">LINEで知らせる</button><button type="button" class="ba-close secondary-button">閉じる</button></div>';
        var box = body.querySelector('.ba-share');
        body.querySelector('.ba-line').addEventListener('click', function() {
            var t = B.shareText(evs);
            box.querySelector('textarea').value = t;
            box.hidden = false;
            if (!U().shareViaLINE(t)) { U().copyToClipboard(t); app.UI.showAlert('コピーしました。LINE に貼り付けてください', 'success'); }
        });
        body.querySelector('.ba-close').addEventListener('click', function() { document.getElementById('bulk-add-modal').style.display = 'none'; });
    };
})(window.FCOjima);

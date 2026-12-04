/**
 * FC尾島ジュニア - 出欠確認タブの機能（続き）
 * 出欠管理に関する機能を提供
 */

// 名前空間の確保
window.FCOjima = window.FCOjima || {};
FCOjima.Carpool = FCOjima.Carpool || {};
FCOjima.Carpool.Attendance = FCOjima.Carpool.Attendance || {};

// 出欠確認モジュール
(function() {
    // 名前空間のショートカット
    const Attendance = FCOjima.Carpool.Attendance;
    const UI = FCOjima.UI;

    /**
     * 出欠確認機能の初期化
     */
    Attendance.init = async function() {
        console.log('出欠確認機能を初期化しています...');

        // メンバーをロード（Firestore優先 → localStorageフォールバック）
        if (window.FCOjima && FCOjima.DB && FCOjima.DB.loadMembers) {
            try {
                FCOjima.Carpool.members = await FCOjima.DB.loadMembers();
                console.log('メンバーをFirestoreからロードしました: ' + FCOjima.Carpool.members.length + '人');
            } catch (e) {
                console.warn('Firestoreメンバーロード失敗、localStorageにフォールバック:', e);
                FCOjima.Carpool.loadMembers();
            }
        } else {
            FCOjima.Carpool.loadMembers();
        }

        // イベントデータをロード（Firestore優先 → localStorageフォールバック）
        const event = FCOjima.Storage.getSelectedEvent();
        if (event) {
            await FCOjima.Carpool.loadEventDataForSelected();
        }

        // イベント情報を表示
        this.updateEventInfo();

        // 対象者のうち出欠表にまだいない人を追加（後から入部した選手・後から変えた対象学年や
        // 学年外追加選手も反映する）
        if (event) {
            this.syncTargets(event);
        }

        // テーブルと統計を更新
        this.updateAttendance();
        this.updateStats();

        console.log('出欠確認機能の初期化が完了しました');
    };

    /**
     * イベント情報を表示
     */
    Attendance.updateEventInfo = function() {
        const event = FCOjima.Storage.getSelectedEvent();
        const header = document.getElementById('event-header');
        if (header && event) {
            header.textContent = FCOjima.Utils.formatDateForDisplay(event.date) + ' ' + event.title;
        }

        const eventInfo = document.getElementById('attendance-event-info');
        if (eventInfo && event) {
            eventInfo.className = 'event-summary ' + (event.type || 'other');
            eventInfo.innerHTML = '<strong>' + UI.escapeHTML(event.title) + '</strong>' +
                ' (' + FCOjima.Utils.formatDateForDisplay(event.date) + ')';
        } else if (eventInfo) {
            eventInfo.innerHTML = UI.createAlert('info', 'イベントが選択されていません。');
        }

        const deadlineEl = document.getElementById('attendance-deadline');
        if (deadlineEl) {
            if (event && event.attendanceDeadline) {
                const d = new Date(event.attendanceDeadline);
                const expired = d < new Date();
                deadlineEl.innerHTML = '<span class="deadline-icon">⏰</span> 出欠回答期限: ' +
                    d.toLocaleString('ja-JP') + (expired ? ' <strong>（期限切れ）</strong>' : '');
                deadlineEl.className = 'attendance-deadline' + (expired ? ' expired' : '');
                deadlineEl.style.display = '';
            } else {
                deadlineEl.innerHTML = '';
                deadlineEl.style.display = 'none';
            }
        }
    };

    /**
     * イベントの対象者のうち、出欠表にまだいない人を「未回答」で追加する。
     * 対象者 = 対象学年の選手（学年指定なしなら全選手）＋学年外追加選手
     *          ＋（イベント種別「イベント」なら）父・母・役員
     *
     * 以前は出欠表が空のときにだけ作成していたため、出欠表を一度開いた後に入部した選手や、
     * 後からイベントの対象学年・学年外追加選手を変えた分の選手が出欠表に出てこず、
     * 保護者が回答できなかった（カレンダー・参加予定タブには「未回答」で出るのに食い違っていた）。
     * 「参加者を削除」で手動で外した人（attendanceRemoved）は戻さない。
     * @param {Object} event - イベントオブジェクト
     * @returns {number} 追加した人数
     */
    Attendance.syncTargets = function(event) {
        if (!event) return 0;
        const appData = FCOjima.Carpool.appData;
        const members = FCOjima.Carpool.members || [];
        if (!Array.isArray(appData.attendance)) appData.attendance = [];
        const attendance = appData.attendance;
        const removed = new Set(appData.attendanceRemoved || []);
        const existing = new Set(attendance.map(function(a) { return a.name; }));
        // 対象者の決め方は概要・HUB の集計と共通（Utils.attendanceTargetNames）
        const names = FCOjima.Utils.attendanceTargetNames(event, members, appData);

        // 対象から外れた選手の未回答の行（予定の対象学年をあとから変えたときに残る）は消す。
        // 残すと、その子の保護者は参加予定で答えられないのに、出欠表と集計で「未回答」のままになっていた
        let dropped = 0;
        for (let i = attendance.length - 1; i >= 0; i--) {
            if (FCOjima.Utils.isStaleAttendanceRow(attendance[i], names, members)) { attendance.splice(i, 1); dropped++; }
        }

        let added = 0;
        names.forEach(function(name) {
            if (!name || existing.has(name) || removed.has(name)) return;
            attendance.push({ name: name, status: 'unknown', notes: '' });
            existing.add(name);
            added++;
        });
        if (added > 0 || dropped > 0) {
            FCOjima.Carpool.saveData();
            console.log(added + ' 人を出欠リストに追加しました');
        }
        return added;
    };

    /** 旧名（互換） */
    Attendance.autoPopulateFromTargetGrades = function(event) {
        return Attendance.syncTargets(event);
    };

    /**
     * 出欠テーブルを更新
     */
    Attendance.updateAttendance = function() {
        const tbody = document.querySelector('#attendance-table tbody');
        if (!tbody) return;

        const attendance = FCOjima.Carpool.appData.attendance || [];
        const members = FCOjima.Carpool.members;

        if (attendance.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="empty-row">出欠データがありません。「参加者を追加」ボタンからメンバーを追加してください。</td></tr>';
            return;
        }

        // ログインしている保護者のお子さんを一番上に出す（以前は学年順の一覧に埋もれ、自分の子を探す必要があった）
        var mine = Attendance.myChildNames(members);
        // 高学年→低学年の降順ソート。同学年内はメンバー一覧の並び順を優先
        var gradeOrderDesc = { '6': 0, '5': 1, '4': 2, '3': 3, '2': 4, '1': 5, '年長': 6, '年中': 7, '年少': 8 };
        var sortedIndices = attendance.map(function(_, i) { return i; }).sort(function(ia, ib) {
            var a = attendance[ia], b = attendance[ib];
            var myA = mine.indexOf(a.name) !== -1, myB = mine.indexOf(b.name) !== -1;
            if (myA !== myB) return myA ? -1 : 1;
            var mA = members.find(function(m) { return m.name === a.name; });
            var mB = members.find(function(m) { return m.name === b.name; });
            var isPlayerA = mA && mA.role === 'player';
            var isPlayerB = mB && mB.role === 'player';
            // 選手を先、それ以外（コーチ・保護者）を後
            if (isPlayerA && !isPlayerB) return -1;
            if (!isPlayerA && isPlayerB) return 1;
            if (!isPlayerA && !isPlayerB) return 0;
            // 両方選手: 高学年→低学年
            var grA = mA && gradeOrderDesc[mA.grade] !== undefined ? gradeOrderDesc[mA.grade] : 99;
            var grB = mB && gradeOrderDesc[mB.grade] !== undefined ? gradeOrderDesc[mB.grade] : 99;
            if (grA !== grB) return grA - grB;
            // 同学年: メンバー一覧の並び順
            return members.indexOf(mA) - members.indexOf(mB);
        });

        tbody.innerHTML = '';
        sortedIndices.forEach(function(index) {
            var item = attendance[index];
            const member = members.find(function(m) { return m.name === item.name; });
            const grade = member && member.grade ? FCOjima.Utils.getGradeLabel(member.grade) : '-';

            const row = document.createElement('tr');
            const isMine = mine.indexOf(item.name) !== -1;
            if (isMine) row.className = 'att-mine';
            // 出欠ステータスはクラス名に使うため既知の値に限定する
            if (['present', 'absent', 'unknown'].indexOf(item.status) === -1) item.status = 'unknown';
            row.innerHTML =
                '<td>' + UI.escapeHTML(item.name) + (isMine ? '<span class="att-mine-tag">お子さん</span>' : '') + '</td>' +
                '<td>' + UI.escapeHTML(grade) + '</td>' +
                '<td><select class="attendance-select ' + item.status + '" data-index="' + index + '">' +
                    '<option value="unknown"' + (item.status === 'unknown' ? ' selected' : '') + '>未回答</option>' +
                    '<option value="present"' + (item.status === 'present' ? ' selected' : '') + '>参加</option>' +
                    '<option value="absent"' + (item.status === 'absent'  ? ' selected' : '') + '>不参加</option>' +
                '</select></td>' +
                '<td><input type="text" class="attendance-notes" data-index="' + index + '" value="' + UI.escapeHTML(item.notes || '') + '" placeholder="備考（任意）" aria-label="' + UI.escapeHTML(item.name) + 'の備考"></td>';

            tbody.appendChild(row);

            // 選んだ時点で保存する。以前は「出欠を保存」を押さないと保存されず、選んだだけで
            // ページを移動した保護者の回答が黙って消えていた（押し忘れが起きやすい）
            row.querySelector('.attendance-select').addEventListener('change', function() {
                this.className = 'attendance-select ' + this.value;
                Attendance._saveRow(index, { status: this.value });
            });
            row.querySelector('.attendance-notes').addEventListener('change', function() {
                Attendance._saveRow(index, { notes: this.value });
            });
        });
    };

    /**
     * ログインしている人のお子さん（選手）の名前。子供の紐づけはメンバー側を正とする（Utils.resolveChildrenIds）
     * @param {Array} members
     * @returns {Array<string>}
     */
    Attendance.myChildNames = function(members) {
        const profile = FCOjima.Auth && FCOjima.Auth.currentUserProfile;
        if (!profile) return [];
        const ids = FCOjima.Utils.resolveChildrenIds(profile, members || []).map(String);
        return (members || []).filter(function(m) { return m.role === 'player' && ids.indexOf(String(m.id)) !== -1; })
            .map(function(m) { return m.name; });
    };

    /**
     * 出欠表の1行分の変更をすぐ保存する
     * @param {number} index - attendance 配列のインデックス
     * @param {Object} changes - { status } または { notes }
     */
    Attendance._saveRow = function(index, changes) {
        const attendance = FCOjima.Carpool.appData.attendance || [];
        const item = attendance[index];
        if (!item) return;
        Object.assign(item, changes);
        FCOjima.Carpool.saveData();
        this.updateStats();
        if (changes.status) {
            const label = { present: '参加', absent: '不参加', unknown: '未回答' }[changes.status] || changes.status;
            UI.showAlert(item.name + '：「' + label + '」で保存しました', 'success');
        }
    };

    /**
     * 統計情報を更新
     */
    Attendance.updateStats = function() {
        const statsDiv = document.getElementById('attendance-stats');
        if (!statsDiv) return;

        const attendance = FCOjima.Carpool.appData.attendance || [];
        const total   = attendance.length;
        const present = attendance.filter(function(a) { return a.status === 'present'; }).length;
        const absent  = attendance.filter(function(a) { return a.status === 'absent';  }).length;
        const unknown = attendance.filter(function(a) { return a.status === 'unknown'; }).length;

        statsDiv.innerHTML =
            '<div class="stat-item"><span class="stat-label">合計</span><span class="stat-value">' + total   + '人</span></div>' +
            '<div class="stat-item"><span class="stat-label">参加</span><span class="stat-value present">' + present + '人</span></div>' +
            '<div class="stat-item"><span class="stat-label">不参加</span><span class="stat-value absent">' + absent  + '人</span></div>' +
            '<div class="stat-item"><span class="stat-label">未回答</span><span class="stat-value unknown">' + unknown + '人</span></div>';
    };

    /**
     * 出欠を保存
     */
    Attendance.saveAttendance = function() {
        const attendance = FCOjima.Carpool.appData.attendance || [];

        document.querySelectorAll('.attendance-select').forEach(function(select) {
            const idx = parseInt(select.dataset.index);
            if (attendance[idx]) attendance[idx].status = select.value;
        });

        document.querySelectorAll('.attendance-notes').forEach(function(input) {
            const idx = parseInt(input.dataset.index);
            if (attendance[idx]) attendance[idx].notes = input.value;
        });

        FCOjima.Carpool.appData.attendance = attendance;
        FCOjima.Carpool.saveData();
        this.updateStats();
        UI.showAlert('出欠を保存しました');
    };

    /**
     * 未回答者へのリマインドメッセージを生成
     */
    Attendance.reminderAttendance = function() {
        const attendance = FCOjima.Carpool.appData.attendance || [];
        const unknown = attendance.filter(function(a) { return a.status === 'unknown'; });

        if (unknown.length === 0) {
            UI.showAlert('未回答者はいません');
            return;
        }

        const event = FCOjima.Storage.getSelectedEvent();
        const names = unknown.map(function(a) { return a.name; }).join('、');

        // イベント情報を組み立て
        let eventInfo = '';
        if (event) {
            eventInfo += '📅 日付: ' + FCOjima.Utils.formatDateForDisplay(event.date) + '\n';
            eventInfo += '📌 イベント: ' + event.title + '\n';
            if (event.target && event.target.length > 0) {
                const grades = event.target.map(function(g) { return FCOjima.Utils.getGradeLabel(g); }).join('・');
                eventInfo += '🎯 対象: ' + grades + '\n';
            }
            if (event.attendanceDeadline) {
                const d = new Date(event.attendanceDeadline);
                eventInfo += '⏰ 回答期限: ' + d.toLocaleString('ja-JP') + '\n';
            }
        }

        // 出欠確認ページへの直リンクURL（イベントID付き）
        const attendanceUrl = FCOjima.Carpool.pageUrl('attendance.html');

        const message =
            '【出欠リマインド】\n' +
            eventInfo +
            '未回答 ' + unknown.length + '名: ' + names + '\n\n' +
            'ご回答はこちらから:\n' + attendanceUrl;

        if (FCOjima.Utils.copyToClipboard(message)) {
            UI.showAlert('リマインドメッセージをクリップボードにコピーしました。LINEなどに貼り付けて共有できます。');
        } else {
            UI.showAlert('クリップボードへのコピーに失敗しました');
        }
    };

    /**
     * 参加者削除モーダルを開く（リストから選んで削除）
     */
    Attendance.openRemoveAttendeeModal = function() {
        const removeList = document.getElementById('remove-attendee-list');
        if (!removeList) return;

        removeList.innerHTML = '';
        const attendance = FCOjima.Carpool.appData.attendance || [];

        if (attendance.length === 0) {
            removeList.innerHTML = UI.createAlert('info', '削除できる参加者がいません');
            UI.openModal('remove-attendee-modal');
            return;
        }

        attendance.forEach(function(item) {
            const el = document.createElement('div');
            el.className = 'list-item';
            el.style.display = 'flex';
            el.style.justifyContent = 'space-between';
            el.style.alignItems = 'center';

            const nameSpan = document.createElement('span');
            nameSpan.textContent = item.name;

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'delete-button small-button';
            delBtn.textContent = '削除';
            delBtn.addEventListener('click', function() {
                Attendance.removeMemberFromAttendance(item.name);
                UI.closeModal('remove-attendee-modal');
            });

            el.appendChild(nameSpan);
            el.appendChild(delBtn);
            removeList.appendChild(el);
        });

        UI.openModal('remove-attendee-modal');
    };

    /**
     * メンバー選択モーダルを開く
     */
    Attendance.openMemberSelectModal = function() {
        console.log('メンバー選択モーダルを開きます...');
        
        const selectList = document.getElementById('member-select-list');
        if (!selectList) {
            console.log('メンバー選択リスト要素が見つかりません');
            return;
        }
        
        selectList.innerHTML = '';
        
        // 現在の出欠データを取得
        const attendance = FCOjima.Carpool.appData.attendance || [];
        const attendanceNames = attendance.map(item => item.name);
        
        // イベント種別が「イベント」の場合は保護者も対象
        const selectedEvent = FCOjima.Storage.getSelectedEvent();
        const isEventType = selectedEvent && selectedEvent.type === 'event';

        const players = FCOjima.Carpool.members.filter(member => {
            if (attendanceNames.includes(member.name)) return false;
            if (member.role === 'player') return true;
            if (isEventType && FCOjima.Utils.isGuardian(member)) return true;
            return false;
        });
        
        if (players.length === 0) {
            selectList.innerHTML = UI.createAlert('info', '追加できるメンバーがいません');
            UI.openModal('member-select-modal');
            return;
        }
        
        // グレードでソート
        const playersByGrade = {};
        players.forEach(player => {
            const grade = player.grade || '未設定';
            if (!playersByGrade[grade]) {
                playersByGrade[grade] = [];
            }
            playersByGrade[grade].push(player);
        });
        
        // グレード順にソート（年少→年長→1年→6年）
        const sortedGrades = Object.keys(playersByGrade).sort((a, b) => {
            const gradeOrder = {
                '年少': -3,
                '年中': -2,
                '年長': -1,
                '未設定': 99
            };
            
            const valA = gradeOrder[a] !== undefined ? gradeOrder[a] : (parseInt(a, 10) || 99);
            const valB = gradeOrder[b] !== undefined ? gradeOrder[b] : (parseInt(b, 10) || 99);
            
            return valA - valB;
        });
        
        // 学年ごとにメンバーを表示
        sortedGrades.forEach(grade => {
            const gradeHeader = document.createElement('div');
            gradeHeader.className = 'grade-header';
            gradeHeader.textContent = FCOjima.Utils.getGradeLabel(grade);
            selectList.appendChild(gradeHeader);
            
            playersByGrade[grade].forEach(player => {
                const item = document.createElement('div');
                item.className = 'list-item';
                item.textContent = player.name;
                
                item.addEventListener('click', () => {
                    Attendance.addMemberToAttendance(player);
                    UI.closeModal('member-select-modal');
                });
                
                selectList.appendChild(item);
            });
        });
        
        UI.openModal('member-select-modal');
        console.log('メンバー選択モーダルを開きました');
    };
    
    /**
     * メンバーを出欠リストに追加
     * @param {Object} member - メンバーオブジェクト
     */
    Attendance.addMemberToAttendance = function(member) {
        console.log(`メンバーを出欠リストに追加します: ${member.name}`);
        
        // 既存の出欠データを取得
        const attendance = FCOjima.Carpool.appData.attendance || [];
        
        // 既に存在するかチェック
        const exists = attendance.some(item => item.name === member.name);
        if (exists) {
            UI.showAlert(`${member.name}は既に出欠リストに存在します`);
            return;
        }
        
        // 新しい出欠データを追加
        attendance.push({
            name: member.name,
            status: 'unknown',
            notes: ''
        });
        // 以前に手動で外した人なら、その記録を消す（次回から対象者として扱う）
        FCOjima.Carpool.appData.attendanceRemoved = (FCOjima.Carpool.appData.attendanceRemoved || [])
            .filter(function(n) { return n !== member.name; });
        // 対象学年外の選手なら、予定の「学年外追加」にも入れる。以前は出欠表にだけ加わり、HUBの
        // 参加予定・予定の詳細・出欠状況の表では対象にならず、保護者の参加予定にも出なかった
        Attendance._addAsExtraPlayer(member);
        
        // データを保存
        FCOjima.Carpool.appData.attendance = attendance;
        FCOjima.Carpool.saveData();
        
        // 画面を更新
        this.updateAttendance();
        this.updateStats();
        
        UI.showAlert(`${member.name}を出欠リストに追加しました`);
        console.log(`メンバーを出欠リストに追加しました: ${member.name}`);
    };
    
    /**
     * 対象学年外の選手を、選択中の予定の学年外追加選手（extraPlayers）に加える
     * @param {Object} member
     */
    Attendance._addAsExtraPlayer = function(member) {
        const event = FCOjima.Storage.getSelectedEvent();
        if (!event || !member || member.role !== 'player') return;
        const extras = Array.isArray(event.extraPlayers) ? event.extraPlayers : [];
        if (FCOjima.Utils.isTargetFor(member, event) || extras.includes(member.name)) return;
        event.extraPlayers = extras.concat([member.name]);
        FCOjima.Storage.setSelectedEvent(event);
        if (window.FCOjima && FCOjima.DB && FCOjima.DB.addEventExtraPlayer) {
            FCOjima.DB.addEventExtraPlayer(event.id, member.name).catch(function(e) {
                console.warn('学年外追加選手の保存に失敗:', e);
                UI.showAlert(member.name + 'を予定の学年外追加に保存できませんでした（出欠表には追加済み）。通信環境を確認してください', 'error', 6000);
            });
        }
    };

    /**
     * 出欠リストからメンバーを削除
     * @param {string} name - メンバー名
     */
    Attendance.removeMemberFromAttendance = function(name) {
        console.log(`メンバーを出欠リストから削除します: ${name}`);
        
        // 既存の出欠データを取得
        const attendance = FCOjima.Carpool.appData.attendance || [];
        
        // 指定したメンバーを除外
        const newAttendance = attendance.filter(item => item.name !== name);
        
        // データが変更されなかった場合
        if (newAttendance.length === attendance.length) {
            UI.showAlert(`${name}は出欠リストに存在しません`);
            return;
        }
        
        // 手動で外したことを記録（対象学年の選手でも、次に開いたとき自動で戻さない）
        const removedList = FCOjima.Carpool.appData.attendanceRemoved || [];
        if (removedList.indexOf(name) === -1) removedList.push(name);
        FCOjima.Carpool.appData.attendanceRemoved = removedList;

        // データを保存
        FCOjima.Carpool.appData.attendance = newAttendance;
        FCOjima.Carpool.saveData();
        
        // 画面を更新
        this.updateAttendance();
        this.updateStats();
        
        UI.showAlert(`${name}を出欠リストから削除しました`);
        console.log(`メンバーを出欠リストから削除しました: ${name}`);
    };
    
    /**
     * 出欠をCSV形式でエクスポート
     */
    Attendance.exportAttendanceCSV = function() {
        console.log('出欠データをCSVでエクスポートします...');
        
        const attendance = FCOjima.Carpool.appData.attendance || [];
        const event = FCOjima.Storage.getSelectedEvent();
        
        if (!event) {
            UI.showAlert('イベント情報が見つかりません');
            return;
        }
        
        // CSVヘッダー
        let csv = '名前,ステータス,備考\n';
        
        // 出欠データを追加
        attendance.forEach(item => {
            const status = item.status === 'present' ? '参加' : 
                          item.status === 'absent' ? '不参加' : '未回答';
            
            // CSVエスケープ処理
            const escapedName = item.name.replace(/"/g, '""');
            const escapedNotes = (item.notes || '').replace(/"/g, '""');
            
            csv += `"${escapedName}","${status}","${escapedNotes}"\n`;
        });
        
        // CSVをダウンロード
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `出欠_${event.date}_${event.title}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        UI.showAlert('出欠データをCSVでエクスポートしました');
        console.log('出欠データをCSVでエクスポートしました');
    };
    
    /**
     * 全メンバーの状態を一括設定
     * @param {string} status - 設定するステータス（'present', 'absent', 'unknown'）
     */
    Attendance.setAllMembersStatus = function(status) {
        console.log(`全メンバーのステータスを設定します: ${status}`);
        
        if (!['present', 'absent', 'unknown'].includes(status)) {
            console.error('無効なステータスです');
            return;
        }
        
        // 全ての選択要素を更新
        document.querySelectorAll('.attendance-select').forEach(select => {
            select.value = status;
            select.className = 'attendance-select ' + status;
        });
        
        UI.showAlert(`全メンバーのステータスを「${
            status === 'present' ? '参加' : 
            status === 'absent' ? '不参加' : '未回答'
        }」に設定しました`);
        console.log(`全メンバーのステータスを「${status}」に設定しました`);
    };
    
    /**
     * 出欠状況を共有
     */
    Attendance.shareAttendanceStatus = function() {
        console.log('出欠状況を共有します...');
        
        const attendance = FCOjima.Carpool.appData.attendance || [];
        const event = FCOjima.Storage.getSelectedEvent();
        
        if (!event) {
            UI.showAlert('イベント情報が見つかりません');
            return;
        }
        
        // 統計情報の計算
        const stats = {
            total: 0,
            present: 0,
            absent: 0,
            unknown: 0
        };
        
        // 対象学年のメンバー数をカウント（学年外追加選手も含む。autoPopulateFromTargetGradesと揃える）
        const members = FCOjima.Carpool.members;
        let targetPlayers;
        if (event.target && event.target.length > 0) {
            targetPlayers = members.filter(member =>
                member.role === 'player' &&
                member.grade &&
                event.target.some(g => String(g) === String(member.grade))
            );
        } else {
            targetPlayers = members.filter(member => member.role === 'player');
        }
        if (event.extraPlayers && event.extraPlayers.length > 0) {
            const existingNames = new Set(targetPlayers.map(m => m.name));
            event.extraPlayers.forEach(name => {
                if (!existingNames.has(name)) {
                    const m = members.find(m => m.name === name);
                    if (m) { targetPlayers.push(m); existingNames.add(name); }
                }
            });
        }
        stats.total = targetPlayers.length;
        
        // 参加状況をカウント
        attendance.forEach(item => {
            if (item.status === 'present') {
                stats.present++;
            } else if (item.status === 'absent') {
                stats.absent++;
            } else {
                stats.unknown++;
            }
        });
        
        // 未回答者数を調整
        stats.unknown = stats.total - stats.present - stats.absent;
        if (stats.unknown < 0) stats.unknown = 0;
        
        // 参加メンバーを抽出
        const presentMembers = attendance
            .filter(item => item.status === 'present')
            .map(item => {
                const member = members.find(m => m.name === item.name);
                return {
                    name: item.name,
                    grade: member ? member.grade : null,
                    notes: item.notes
                };
            });
        
        // グレードでグループ化
        const presentByGrade = {};
        presentMembers.forEach(member => {
            const grade = member.grade || '未設定';
            if (!presentByGrade[grade]) {
                presentByGrade[grade] = [];
            }
            presentByGrade[grade].push(member);
        });
        
        // メッセージを生成
        let message = '【出欠状況】\n';
        message += FCOjima.Utils.formatDateForDisplay(event.date) + ' ' + event.title + '\n\n';
        
        message += `参加: ${stats.present}名\n`;
        message += `不参加: ${stats.absent}名\n`;
        
        if (stats.unknown > 0) {
            message += `未回答: ${stats.unknown}名\n`;
        }
        
        message += '\n【参加者一覧】\n';
        
        // グレード順にソート（年少→年長→1年→6年）
        const sortedGrades = Object.keys(presentByGrade).sort((a, b) => {
            const gradeOrder = {
                '年少': -3,
                '年中': -2,
                '年長': -1,
                '未設定': 99
            };
            
            const valA = gradeOrder[a] !== undefined ? gradeOrder[a] : (parseInt(a, 10) || 99);
            const valB = gradeOrder[b] !== undefined ? gradeOrder[b] : (parseInt(b, 10) || 99);
            
            return valA - valB;
        });
        
        // 学年ごとに参加者を表示
        sortedGrades.forEach(grade => {
            message += `\n◆${FCOjima.Utils.getGradeLabel(grade)}\n`;
            
            presentByGrade[grade].forEach(member => {
                message += `・${member.name}`;
                if (member.notes) {
                    message += ` (${member.notes})`;
                }
                message += '\n';
            });
        });
        
        // テキストをクリップボードにコピー
        if (FCOjima.Utils.copyToClipboard(message)) {
            UI.showAlert('出欠状況をクリップボードにコピーしました。LINEなどに貼り付けて共有できます。');
            
            // LINEでの共有（モバイルのみ）
            if (FCOjima.Utils.shareViaLINE(message)) {
                UI.showAlert('LINEでの共有を開始しました');
            }
        } else {
            UI.showAlert('クリップボードへのコピーに失敗しました');
        }
        
        console.log('出欠状況の共有メッセージを作成しました');
    };
})();
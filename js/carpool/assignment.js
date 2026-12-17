/**
 * FC尾島ジュニア - 座席割り振り補助関数
 * ※ このブロックは下部の Assignment IIFE と同じオブジェクトを操作する
 */
FCOjima.Carpool = FCOjima.Carpool || {};
FCOjima.Carpool.Assignment = FCOjima.Carpool.Assignment || {};

(function(app) {
    var Assignment = app.Carpool.Assignment;
    var UI = app.UI;
    var Utils = app.Utils;
    var Storage = app.Storage;

    /**
     * 座席をクリア
     * @param {HTMLElement} seat - 座席要素
     */
    Assignment.clearSeat = function(seat) {
        // 運転席を空ける（運転手は配置待ちに戻り、車は「運転手未定」になる）
        if (seat && seat.classList.contains('driver-seat')) {
            Assignment._setCarDriver(parseInt(seat.dataset.carIndex, 10), '');
            return;
        }
        seat.classList.remove('filled');
        delete seat.dataset.person;
        delete seat.dataset.gradeColor;
        // メンバー外乗員の印は「座席」ではなく「乗っている人」に付くもの。
        // 残したままだと、空いた座席をタップしても配置画面ではなくメンバー外乗員の
        // 編集画面が開き、その座席にメンバーを置けなくなっていた
        delete seat.dataset.isExtraPassenger;
        seat.classList.remove('seat-extra');
        seat.classList.remove('seat-coach');
        seat.style.background = '';

        // 追加した要素をすべて削除
        ['member-icon', 'seat-name-tag', 'seat-clear-btn', 'seat-absent-label', 'seat-outside-label'].forEach(function(cls) {
            var el = seat.querySelector('.' + cls);
            if (el) el.remove();
        });
        seat.classList.remove('seat-absent');
        seat.classList.remove('seat-outside');

        // ラベルが消えていたら復元
        var label = seat.querySelector('.seat-label');
        if (!label) {
            label = document.createElement('div');
            label.className = 'seat-label';
            label.textContent = (seat.dataset.seatType || '') + ' ' + (parseInt(seat.dataset.seatIndex || 0) + 1);
            seat.appendChild(label);
        }
    };
    
    /**
     * 座席編集モーダルを開く
     * @param {HTMLElement} seat - 座席要素
     */
    Assignment.openSeatEditModal = function(seat) {
        console.log('座席編集モーダルを開きます...');

        const seatEditModal = document.getElementById('seat-edit-modal');
        if (!seatEditModal) return;

        const seatEditForm = document.getElementById('seat-edit-form');
        if (!seatEditForm) return;
        seatEditForm.dataset.carIndex = seat.dataset.carIndex;
        seatEditForm.dataset.seatType = seat.dataset.seatType;
        seatEditForm.dataset.seatIndex = seat.dataset.seatIndex;

        // 現在の配置状況を表示
        const currentInfo = document.getElementById('seat-current-info');
        const currentPerson = seat.dataset.person;
        if (currentInfo) {
            currentInfo.textContent = currentPerson
                ? '現在: ' + currentPerson + '（別の名前をタップで変更）'
                : '空席 — 配置するメンバーをタップしてください';
        }

        // メンバーリストを生成（イベント対象者 + 荷物、割り当て済みを除く）
        const memberList = document.getElementById('seat-member-list');
        if (memberList) {
            memberList.innerHTML = '';

            const assignedPeople = [];
            // filledクラスを持つ通常座席 + ドライバー座席（filledクラスなし）の両方を除外
            document.querySelectorAll('.seat.filled, .seat.driver-seat').forEach(function(s) {
                if (s !== seat && s.dataset.person) assignedPeople.push(s.dataset.person);
            });

            // イベント対象者でフィルタリング（欠席者はgetEventFilteredMembers内で除外済み）
            const assignedKeys = assignedPeople.map(app.Utils.normalizeName);
            const available = Assignment.getEventFilteredMembers().filter(function(m) {
                return !assignedKeys.includes(app.Utils.normalizeName(m.name));
            });
            available.push({ id: 'luggage', name: '荷物', role: 'other' });

            const roleOrder = { coach: 1, assist: 2, player: 3, father: 4, mother: 4, other: 5 };
            available.sort(function(a, b) {
                return (roleOrder[a.role] || 5) - (roleOrder[b.role] || 5);
            });

            if (available.length === 0) {
                memberList.innerHTML = '<p style="padding:10px;color:#999;">配置できるメンバーがいません</p>';
            } else {
                available.forEach(function(member) {
                    var item = document.createElement('div');
                    item.style.cssText = 'padding:10px 14px;border-bottom:1px solid #eee;cursor:pointer;display:flex;align-items:center;gap:8px;';
                    if (currentPerson === member.name) item.style.background = '#fff3cd';

                    // 学年バッジ（選手のみ）
                    var gc = Assignment.getGradeColor(member.grade);
                    if (gc && member.role === 'player') {
                        var badge = document.createElement('span');
                        badge.style.cssText = 'min-width:22px;height:18px;border-radius:9px;background:' + gc + ';color:#fff;font-size:10px;font-weight:bold;display:flex;align-items:center;justify-content:center;padding:0 4px;flex-shrink:0;';
                        badge.textContent = ['年少', '年中', '年長'].includes(member.grade) ? member.grade : member.grade + '年';
                        item.appendChild(badge);
                    }

                    var nameSpan = document.createElement('span');
                    nameSpan.textContent = (Assignment._isEventCoach(member) ? '🧢 ' : '') +
                        ((member.abbr != null && member.abbr !== '') ? member.abbr : member.name);
                    nameSpan.style.fontSize = '14px';
                    item.appendChild(nameSpan);

                    item.addEventListener('click', function() {
                        Assignment.setSeatOccupant(seat, member.name);
                        UI.closeModal('seat-edit-modal');
                        Assignment.saveAssignments();
                        Assignment.updateMembersList();
                    });

                    memberList.appendChild(item);
                });
            }
        }

        UI.openModal('seat-edit-modal');
    };
    
    /**
     * 座席編集を保存
     */
    Assignment.saveSeatEdit = function() {
        console.log('座席編集を保存します...');

        const seatEditForm = document.getElementById('seat-edit-form');
        if (!seatEditForm) return;
        const carIndex = seatEditForm.dataset.carIndex;
        const seatType = seatEditForm.dataset.seatType;
        const seatIndex = seatEditForm.dataset.seatIndex;
        
        const person = document.getElementById('seat-person').value;
        
        // 対象の座席要素を取得
        const seat = document.querySelector(`.seat[data-car-index="${carIndex}"][data-seat-type="${seatType}"][data-seat-index="${seatIndex}"]`);
        
        if (seat) {
            if (person) {
                // 乗車メンバーを設定
                this.setSeatOccupant(seat, person);
                console.log(`座席に乗車メンバーを設定しました: ${person}`);
            } else {
                // 座席をクリア
                this.clearSeat(seat);
                console.log('座席をクリアしました');
            }
        } else {
            console.log('対象の座席要素が見つかりません');
        }
        
        // モーダルを閉じる
        UI.closeModal('seat-edit-modal');
        
        // 配置データを保存
        this.saveAssignments();
        
        // メンバーリストを更新
        this.updateMembersList();
        
        console.log('座席編集を保存しました');
    };
    
    /**
     * 選択した座席をクリア
     */
    Assignment.clearSelectedSeat = function() {
        console.log('選択した座席をクリアします...');

        const seatEditForm = document.getElementById('seat-edit-form');
        if (!seatEditForm) return;
        const carIndex = seatEditForm.dataset.carIndex;
        const seatType = seatEditForm.dataset.seatType;
        const seatIndex = seatEditForm.dataset.seatIndex;
        
        // 対象の座席要素を取得
        const seat = document.querySelector(`.seat[data-car-index="${carIndex}"][data-seat-type="${seatType}"][data-seat-index="${seatIndex}"]`);
        
        if (seat) {
            // 座席をクリア
            this.clearSeat(seat);
            console.log('座席をクリアしました');
        } else {
            console.log('対象の座席要素が見つかりません');
        }
        
        // モーダルを閉じる
        UI.closeModal('seat-edit-modal');
        
        // 配置データを保存
        this.saveAssignments();
        
        // メンバーリストを更新
        this.updateMembersList();
        
        console.log('選択した座席のクリアが完了しました');
    };

    /**
     * イベント対象者でフィルタリングされたメンバーリストを返す。
     * 配車割り当て画面（メンバードック・統計バー・ランダム配置・座席編集モーダル・
     * 共有カード生成）が参照する唯一の対象者算出ロジック。
     *
     * かつてはこの関数と各呼び出し箇所（updateMembersList/updateStatsBar/
     * generateRandomAssignments）がそれぞれ独自に対象者を再計算しており、
     * 互いの条件が少しずつズレていた（例: 自分自身が出欠で参加表明した保護者が
     * ドック一覧には出ないのに統計バーの人数には数えられる、指導者の欠席が
     * 一部の画面でしか反映されない、等）。ここに一本化し、全呼び出し箇所は
     * この関数の結果を加工するだけにする。
     *
     * 対象の定義:
     *  - 監督・コーチ: HUBの「指導者の予定・担当」で帯同指導者を決めていればその人だけ（まだ決めていなければ全員）。
     *    担当でなくても本人が出欠で「参加」なら対象、本人が「欠席」登録していれば除外
     *    （保護者を兼ねる監督・コーチは、子供が参加なら下の保護者として対象）
     *  - 選手: 対象学年（event.target）または学年外追加選手（event.extraPlayers）のうち、
     *    出欠で「参加」と回答済みの選手のみ（2026-07-20ユーザー指示:
     *    「出欠の確認がとれた選手しか割り当てには表示されない」。未回答・欠席は出さない）
     *  - 保護者（父・母・役員など選手と指導者以外）: 本人が「参加」登録している、または子供が
     *    上記の対象選手として「参加」登録している場合に対象。本人が「欠席」登録していれば除外
     *  - 運転手として加わる人（提供できる車の持ち主と、いま運転席にいる人。Carpool.driverPool）。
     *    運転席から外すと配置待ちに出る。車提供で名前を直接入力した人（メンバーでない人）も、この予定の中だけの参加者
     *    （以前は父・母だけで、役員として登録された保護者は「参加」と答えても、子供が参加しても
     *    座席の候補に出ず、乗せられなかった。出欠表には「イベント」種別で役員も載る）
     */
    Assignment.getEventFilteredMembers = function() {
        var event = Storage.getSelectedEvent();
        var members = app.Carpool.members || [];
        var attendance = (app.Carpool.appData && app.Carpool.appData.attendance) || [];
        var targetGrades = (event && event.target && event.target.length > 0) ? event.target : [];

        var absentNames = new Set(
            attendance.filter(function(a) { return a.status === 'absent'; }).map(function(a) { return a.name; })
        );
        var presentNames = new Set(
            attendance.filter(function(a) { return a.status === 'present'; }).map(function(a) { return a.name; })
        );

        // スタッフ（監督・コーチ）：帯同指導者が決まっていればその人（と出欠で「参加」の人）だけ。欠席登録していれば除外
        var filtered = members.filter(function(m) {
            if (absentNames.has(m.name)) return false;
            if (Assignment._isEventCoach(m)) return true;
            return Assignment._isCoachRole(m.role) && presentNames.has(m.name);
        });

        // 対象学年の選手
        var players;
        if (targetGrades.length > 0) {
            players = members.filter(function(m) {
                return m.role === 'player' && m.grade && targetGrades.some(function(g) { return String(g) === String(m.grade); });
            });
        } else {
            players = members.filter(function(m) { return m.role === 'player'; });
        }
        // 学年外追加選手
        var existingNames = new Set(players.map(function(m) { return m.name; }));
        if (event && event.extraPlayers && event.extraPlayers.length > 0) {
            event.extraPlayers.forEach(function(name) {
                if (!existingNames.has(name)) {
                    var m = members.find(function(x) { return x.name === name; });
                    if (m) { players.push(m); existingNames.add(name); }
                }
            });
        }
        // 出欠ページの「参加者を追加」で出欠表に加えた選手（対象学年外でも）。以前は出欠で「参加」に
        // しても座席の候補に出ず、その子の保護者だけが候補に出ていた
        members.forEach(function(m) {
            if (m.role === 'player' && !existingNames.has(m.name) && presentNames.has(m.name)) {
                players.push(m);
                existingNames.add(m.name);
            }
        });
        // 出欠「参加」と回答済みの選手のみ残す（未回答・欠席は割り当てに出さない）
        players = players.filter(function(m) { return presentNames.has(m.name); });
        filtered = filtered.concat(players);

        // 参加確定保護者（自分自身が出欠で参加表明 OR 子供が参加確定）。本人が欠席登録していれば除外
        var presentPlayerIds = new Set(
            members
                .filter(function(p) { return p.role === 'player' && presentNames.has(p.name); })
                .map(function(p) { return String(p.id); })
        );
        var existingNames2 = new Set(filtered.map(function(m) { return m.name; }));
        filtered = filtered.concat(members.filter(function(m) {
            // 帯同指導者でない監督・コーチも、保護者を兼ねていれば（子供が参加なら）保護者として出す
            var coachParent = Assignment._isCoachRole(m.role) && m.childrenIds && m.childrenIds.length > 0;
            if (!Assignment._isGuardianRole(m.role) && !coachParent) return false;
            if (existingNames2.has(m.name)) return false;
            if (absentNames.has(m.name)) return false;
            // 自分自身が参加表明している
            if (presentNames.has(m.name)) return true;
            // 子供が参加確定している
            if (m.childrenIds && m.childrenIds.length > 0) {
                return m.childrenIds.some(function(cid) { return presentPlayerIds.has(String(cid)); });
            }
            return false;
        }));

        // 運転手として加わる人（選手は運転しないので除く。古いデータで選手名が運転者になっている場合）。
        // 車の持ち主・いまの運転手でなく、座席の割り当てで運転手にしたことだけで加わっている人は、
        // 配置待ちから外せるようにする（選び間違えた人が残り続けないように）
        // 名前は空白・全角半角などの違いを無視して照合する（車の提供で「小川恵」と登録された車の持ち主と、
        // 名簿の「小川 恵」が配置待ちに2人出ていた。2026-12-04）
        var N = app.Utils.normalizeName;
        var existingNames3 = new Set(filtered.map(function(m) { return N(m.name); }));
        var keep = new Set(app.Carpool.carOwners().concat(Assignment._availableCars().map(function(c) { return c.parent; })));
        Assignment._removableDrivers = new Set();
        // いまどの車も運転していない人で、出欠で「不参加」の人は出さない（車をほかの人に運転を任せた持ち主・
        // 前に運転手にした役員などが、不参加でも候補に出てランダムに割り当てで座席に入っていた。2026-12-13）
        var drivingNow = new Set(Assignment._availableCars().map(function(c) { return N(c.parent); }));
        var absentKeys = new Set(Array.from(absentNames).map(N));
        app.Carpool.driverPool().forEach(function(name) {
            if (existingNames3.has(N(name))) return;
            if (absentKeys.has(N(name)) && !drivingNow.has(N(name))) return;
            var dm = members.find(function(x) { return x.name === name; }) ||
                members.find(function(x) { return x.role !== 'player' && N(x.name) === N(name); });
            if (dm && dm.role === 'player') return;
            filtered.push(dm || Assignment._manualPerson(name));
            existingNames3.add(N(name));
            if (!keep.has(name)) Assignment._removableDrivers.add(name);
        });

        // 重複排除
        var seen = new Set();
        return filtered.filter(function(m) {
            var key = String(m.id || m.name);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    };

    /** 保護者として扱う役割か（選手・監督・コーチ以外。父・母・役員など） */
    Assignment._isGuardianRole = function(role) {
        return role !== 'player' && role !== 'coach' && role !== 'assist';
    };

    Assignment._isCoachRole = function(role) {
        return role === 'coach' || role === 'assist';
    };

    /**
     * この予定に指導者として付く監督・コーチか（🧢の印・「帯同指導者」の欄）。
     * 帯同指導者が決まっていれば担当の人だけ、まだ決まっていなければ監督・コーチ全員
     */
    Assignment._isEventCoach = function(member) {
        if (!member) return false;
        // 担当が決まっていれば担当の人（あとで役割を変えたメンバーも、監督が決めた担当として扱う）
        if (!(app.Carpool.hasEventCoaches && app.Carpool.hasEventCoaches())) return Assignment._isCoachRole(member.role);
        return app.Carpool.coachIds.some(function(id) { return String(id) === String(member.id); });
    };

    // =============================================
    // 運転手（運転席）
    //  - 運転席に座れるのは監督・コーチ・保護者（役員を含む）と、車提供で名前を直接入力した運転手（この予定の中だけ）。
    //    選手・兄弟児など・荷物は座れない
    //  - 運転手はドラッグでほかの席・別の車の運転席・配置待ちへ移せる。運転席が空くと車は「運転手未定」
    //  - car.parent はいま運転している人（車の名前）。車提供で登録した人は car.owner に残す（Carpool.carOwner）
    // =============================================

    /** 提供できる車（表示順。座席の割り当ての carIndex はこの並び） */
    Assignment._availableCars = function() {
        return (app.Carpool.appData.carRegistrations || []).filter(function(c) { return c.canDrive !== 'no'; });
    };

    // ---- 行き・帰り（2026-12-17 ユーザーの判断「割り当ても分ける。行き帰りが同じ場合はひとつで」） ----
    // 行きのみ・帰りのみの車があるときだけ、行き（assignments）と帰り（assignmentsFrom）の座席表を切り替える。
    // ない予定は今までどおり1つの表（_dir = ''）。carIndex は向きに関係なく _availableCars() の並びのまま
    Assignment._dir = '';
    /** その向きで表示する車か（行きでは帰りのみの車を、帰りでは行きのみの車を出さない） */
    Assignment._shownCar = function(car) {
        var d = Assignment._dir;
        return !d || !car || !((d === 'to' && car.canDrive === 'from') || (d === 'from' && car.canDrive === 'to'));
    };
    /** いまの向きの保存先 */
    Assignment._asgKey = function() { return Assignment._dir === 'from' ? 'assignmentsFrom' : 'assignments'; };
    /** 行き・帰りを切り替える（保存は座席を動かしたときと同じく、操作したときだけ） */
    Assignment.setDirection = function(dir) {
        if (dir === Assignment._dir) return;
        Assignment._dir = dir;
        Assignment.updateAssignments();
    };
    /** 行き・帰りの切り替えボタン（片道の車があるときだけ出す） */
    Assignment._renderDirectionToggle = function() {
        var box = document.getElementById('direction-toggle');
        var carsContainer = document.getElementById('cars-container');
        if (!Assignment._dir) { if (box) box.style.display = 'none'; return; }
        if (!box) {
            if (!carsContainer || !carsContainer.parentNode) return;
            box = document.createElement('div');
            box.id = 'direction-toggle';
            box.className = 'direction-toggle';
            carsContainer.parentNode.insertBefore(box, carsContainer);
        }
        box.style.display = '';
        box.innerHTML = '';
        [['to', '行き'], ['from', '帰り']].forEach(function(d) {
            var b = document.createElement('button');
            b.type = 'button';
            b.dataset.dir = d[0];
            b.className = 'direction-btn' + (Assignment._dir === d[0] ? ' active' : '');
            b.textContent = d[1];
            b.addEventListener('click', function() { Assignment.setDirection(d[0]); });
            box.appendChild(b);
        });
        var note = document.createElement('span');
        note.className = 'direction-note';
        var a = app.Carpool.appData;
        note.textContent = Assignment._dir === 'from' && !(a.assignmentsFrom && a.assignmentsFrom.length)
            ? '帰りはまだ行きと同じ並びです（動かすと帰りだけ変わります）'
            : '行きのみ・帰りのみの車があるので、行きと帰りを分けて決めます';
        box.appendChild(note);
    };

    /** メンバーでない運転手（車提供で名前を直接入力した人）を、メンバー帯などで扱う形にする */
    Assignment._manualPerson = function(name) {
        return { id: 'driver:' + name, name: name, role: 'manual', _manual: true };
    };

    Assignment._memberByName = function(name) {
        return (app.Carpool.members || []).find(function(m) { return m.name === name; }) || null;
    };

    /** 運転席に座れる人か */
    Assignment._canDrive = function(name) {
        if (!name || name === '荷物') return false;
        var m = Assignment._memberByName(name);
        if (m) return m.role !== 'player';
        if (Assignment._isExtraPassengerName(name)) return false;
        return app.Carpool.driverPool().indexOf(name) !== -1 ||
            (app.Carpool.appData.manualDriverNames || []).indexOf(name) !== -1;
    };

    Assignment._cannotDriveMessage = function(name) {
        if (name === '荷物') return '荷物は運転席に置けません';
        var m = Assignment._memberByName(name);
        if (m && m.role === 'player') return name + 'さんは選手なので運転席に座れません';
        if (Assignment._isExtraPassengerName(name)) return name + 'さん（兄弟児など）は運転席に座れません';
        return name + 'さんは運転席に座れません（運転できるのは監督・コーチ・保護者です）';
    };

    Assignment._driverSeat = function(carIndex) {
        return document.querySelector('.car-layout[data-car-index="' + carIndex + '"] .seat.driver-seat');
    };

    /** 車の名前（運転手の略称。決まっていなければ「運転手未定」） */
    Assignment._renderCarTitle = function(el, car) {
        var name = (car && car.parent) || '';
        var m = name ? Assignment._memberByName(name) : null;
        var owner = app.Carpool.carOwner(car);
        el.textContent = name ? ((m && m.abbr) ? m.abbr : name) : '運転手未定';
        el.title = name ? name + (owner && owner !== name ? '（' + owner + 'さんの車）' : '') : (owner ? owner + 'さんの車' : '');
        el.classList.toggle('is-empty', !name);
    };

    /** 運転席の表示（名前・学年色・帯同指導者の🧢・空いているとき） */
    Assignment._fillDriverSeat = function(seat, name) {
        ['seat-name-tag', 'seat-label'].forEach(function(cls) {
            var el = seat.querySelector('.' + cls);
            if (el) el.remove();
        });
        name = name || '';
        var member = name ? Assignment._memberByName(name) : null;
        var displayName = member ? ((member.abbr != null && member.abbr !== '') ? member.abbr : member.name) : (name.length > 4 ? name.substring(0, 4) : name);
        var gc = (member && member.role === 'player') ? Assignment.getGradeColor(member.grade) : null;
        seat.style.background = gc ? Assignment._hexToRgba(gc, 0.12) : '';
        if (name) seat.dataset.person = name; else delete seat.dataset.person;
        seat.classList.toggle('driver-empty', !name);
        seat.classList.toggle('seat-coach', !!name && Assignment._isEventCoach(member));
        seat.title = name ? 'タップで運転手を変更（ドラッグでほかの席・配置待ちへ移せます）' : 'タップで運転手を選ぶ';

        var nameTag = document.createElement('div');
        nameTag.className = 'seat-name-tag';
        nameTag.textContent = name ? displayName : '未定';
        nameTag.title = name;
        if (gc) nameTag.style.color = gc;
        var label = document.createElement('div');
        label.className = 'seat-label';
        label.textContent = '運転手';
        seat.appendChild(nameTag);
        seat.appendChild(label);
    };

    /**
     * 車の運転手を替える（name が空なら運転席を空ける）。保存はしない（呼び出し側で saveAssignments）
     */
    Assignment._setCarDriver = function(carIndex, name) {
        var car = Assignment._availableCars()[carIndex];
        if (!car) return false;
        name = name || '';
        var old = car.parent || '';
        if (old !== name) {
            // 車提供で登録した人を覚えておく（運転を替わっても配置待ちに出す）
            if (!car.owner && old) car.owner = old;
            car.parent = name;
            // メンバーでない運転手は、運転手を選ぶ画面の候補に残す
            if (old && !Assignment._memberByName(old)) {
                if (!app.Carpool.appData.manualDriverNames) app.Carpool.appData.manualDriverNames = [];
                if (app.Carpool.appData.manualDriverNames.indexOf(old) === -1) app.Carpool.appData.manualDriverNames.push(old);
            }
            // 運転手になった人は、運転席から外しても配置待ちに出す（ほかには対象にならない役員なども）
            if (name) {
                if (!app.Carpool.appData.driverPeople) app.Carpool.appData.driverPeople = [];
                if (app.Carpool.appData.driverPeople.indexOf(name) === -1) app.Carpool.appData.driverPeople.push(name);
            }
        }
        var seat = Assignment._driverSeat(carIndex);
        if (seat) Assignment._fillDriverSeat(seat, name);
        var title = document.querySelector('.car-layout[data-car-index="' + carIndex + '"] .car-header-name');
        if (title) Assignment._renderCarTitle(title, car);
        return true;
    };

    /** いま席にいる人 { 名前: { carIndex, driver } } */
    Assignment._seatMap = function() {
        var map = {};
        document.querySelectorAll('.car-layout .seat[data-person]').forEach(function(s) {
            if (!s.dataset.person) return;
            map[s.dataset.person] = { carIndex: parseInt(s.dataset.carIndex, 10), driver: s.classList.contains('driver-seat') };
        });
        return map;
    };

    /** その人をいまいる席から外す（同じ人が2か所に出ないように）。keepDriverCarIndex の車の運転席はそのまま */
    Assignment._removeFromSeats = function(name, keepDriverCarIndex) {
        document.querySelectorAll('.car-layout .seat[data-person]').forEach(function(s) {
            if (s.dataset.person !== name) return;
            if (s.classList.contains('driver-seat')) {
                var ci = parseInt(s.dataset.carIndex, 10);
                if (ci === keepDriverCarIndex) return;
                Assignment._setCarDriver(ci, '');
                UI.showAlert(name + 'さんが運転していた車は「運転手未定」になりました。運転席に人を入れてください', 'warning', 6000);
            } else {
                Assignment.clearSeat(s);
            }
        });
    };

    /**
     * 運転席に人を置く（メンバー帯から・運転手を選ぶ画面・キャンバスモードのタップ）。
     * 元の運転手は配置待ちへ。ほかの席にいた人はそこから外す
     * @returns {boolean} 置いたか（保存は呼び出し側）
     */
    Assignment._placeOnDriverSeat = function(carIndex, name) {
        if (!Assignment._canDrive(name)) {
            UI.showAlert(Assignment._cannotDriveMessage(name), 'warning');
            return false;
        }
        var car = Assignment._availableCars()[carIndex];
        if (!car) return false;
        var prev = car.parent || '';
        if (prev === name) return false;
        Assignment._removeFromSeats(name, carIndex);
        Assignment._setCarDriver(carIndex, name);
        if (prev) UI.showAlert(prev + 'さんを運転席から外し、' + name + 'さんを運転手にしました（' + prev + 'さんは配置待ちに戻ります）');
        return true;
    };

    /**
     * 運転席がからむ移動・入れ替え（運転席⇔座席、運転席⇔別の車の運転席）。
     * 運転席に入る人は運転できる人だけ。兄弟児などの席には入れない
     */
    Assignment._exchangeWithDriver = function(fromSeat, toSeat) {
        if (!fromSeat || !toSeat || fromSeat === toSeat) return false;
        var fromPerson = fromSeat.dataset.person || '';
        var toPerson = toSeat.dataset.person || '';
        if (!fromPerson) return false;
        var fromDriver = fromSeat.classList.contains('driver-seat');
        var toDriver = toSeat.classList.contains('driver-seat');
        var fromCi = parseInt(fromSeat.dataset.carIndex, 10);
        var toCi = parseInt(toSeat.dataset.carIndex, 10);
        if (!toDriver && toPerson && toSeat.dataset.isExtraPassenger === 'true') {
            Assignment._blockedByExtraPassenger(toSeat, fromPerson);
            return false;
        }
        if (toDriver && !Assignment._canDrive(fromPerson)) {
            UI.showAlert(Assignment._cannotDriveMessage(fromPerson), 'warning');
            return false;
        }
        if (fromDriver && toPerson && !Assignment._canDrive(toPerson)) {
            UI.showAlert(Assignment._cannotDriveMessage(toPerson) + '。入れ替えできません', 'warning');
            return false;
        }
        if (!fromDriver) Assignment.clearSeat(fromSeat);
        if (!toDriver && toPerson) Assignment.clearSeat(toSeat);
        if (toDriver) Assignment._setCarDriver(toCi, fromPerson);
        else Assignment.setSeatOccupant(toSeat, fromPerson);
        if (fromDriver) Assignment._setCarDriver(fromCi, toPerson);
        else if (toPerson) Assignment.setSeatOccupant(fromSeat, toPerson);
        if (fromDriver && !toPerson) {
            UI.showAlert(fromPerson + 'さんが運転していた車は「運転手未定」になりました。運転席に人を入れてください', 'warning', 6000);
        }
        Assignment.saveAssignments();
        return true;
    };

    /** 運転席へのドロップ（PCのドラッグ・スマホのタッチ） */
    Assignment._dropOnDriverSeat = function(seat, data) {
        if (!data) return;
        if (data.type === 'seat') {
            Assignment.handleSeatExchange(data.fromCarIndex, data.fromSeatType, data.fromSeatIndex, seat.dataset.carIndex, 'driver', '0');
        } else {
            if (!Assignment._placeOnDriverSeat(parseInt(seat.dataset.carIndex, 10), data.name)) return;
            Assignment.saveAssignments();
        }
        Assignment.updateMembersList();
    };

    /** 座席の割り当てで運転手にしたことだけで加わっている人を、この予定の配置待ちから外す */
    Assignment.removeDriverPerson = function(name) {
        if (!UI.showConfirm(name + 'さんをこの予定の配置待ちから外しますか？\n（運転手として加えた人です。もう一度運転手にすると戻ります）')) return;
        var list = app.Carpool.appData.driverPeople || [];
        app.Carpool.appData.driverPeople = list.filter(function(n) { return n !== name; });
        app.Carpool.saveData();
        Assignment.updateMembersList();
    };

    /** 対象でなくなったメンバーが座席に残っていれば上部に知らせて外せるようにする */
    Assignment._updateOutsideWarning = function() {
        var names = [];
        document.querySelectorAll('.car-layout .seat.seat-outside[data-person]').forEach(function(seat) {
            if (names.indexOf(seat.dataset.person) === -1) names.push(seat.dataset.person);
        });
        var box = document.getElementById('seat-outside-warning');
        if (names.length === 0) {
            if (box) box.style.display = 'none';
            return;
        }
        if (!box) {
            box = document.createElement('div');
            box.id = 'seat-outside-warning';
            box.className = 'seat-absent-warning seat-outside-warning';
            var area = document.getElementById('assignment-work-area');
            if (area && area.parentNode) area.parentNode.insertBefore(box, area);
            else return;
        }
        box.innerHTML = '';
        var msg = document.createElement('span');
        msg.textContent = '⚠ 割り当てた後にこの予定の対象でなくなった人が座席に残っています（帯同指導者から外れた監督・コーチ、出欠が未回答に戻った選手、名簿から消した人など）: ' + names.join('、');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'seat-absent-clear-btn';
        btn.textContent = '座席から外す';
        btn.addEventListener('click', function() {
            document.querySelectorAll('.car-layout .seat.seat-outside[data-person]').forEach(function(seat) {
                Assignment.clearSeat(seat);
            });
            Assignment.saveAssignments();
            Assignment.updateMembersList();
            UI.showAlert(names.join('、') + 'さんを座席から外しました', 'success');
        });
        box.appendChild(msg);
        box.appendChild(btn);
        box.style.display = '';
    };

    /** 運転手が決まっていない車があれば上部に知らせる */
    Assignment.updateDriverWarning = function() {
        var empty = 0;
        document.querySelectorAll('.car-layout .seat.driver-seat').forEach(function(s) {
            if (!s.dataset.person) empty++;
        });
        var box = document.getElementById('driver-empty-warning');
        if (empty === 0) {
            if (box) box.style.display = 'none';
            return;
        }
        if (!box) {
            box = document.createElement('div');
            box.id = 'driver-empty-warning';
            box.className = 'seat-absent-warning driver-empty-warning';
            var area = document.getElementById('assignment-work-area');
            if (area && area.parentNode) area.parentNode.insertBefore(box, area);
            else return;
        }
        box.textContent = '⚠ 運転手が決まっていない車が' + empty + '台あります。運転席をタップするか、運転する人を運転席へドラッグしてください';
        box.style.display = '';
    };

    /**
     * 全座席割り当てをリセット
     */
    Assignment.resetAllAssignments = function() {
        if (!confirm('すべての座席割り当てをリセットしますか？')) return;
        document.querySelectorAll('.seat:not(.driver-seat)').forEach(function(seat) {
            Assignment.clearSeat(seat);
        });
        // 帰りは空の表として残す（消すと「まだ行きと同じ」に戻り、行きの並びが出てしまう）
        if (Assignment._dir === 'from') Assignment.saveAssignments();
        else {
            app.Carpool.appData.assignments = [];
            app.Carpool.saveData();
        }
        // 座席も描き直す（メンバー外の人＝兄弟児などの席が、リセット直後だけ画面から消えていた）
        Assignment.updateAssignments();
        UI.showAlert('座席割り当てをリセットしました。');
    };

    /**
     * 車の座席数を増減する
     * @param {number} carIndex - 車インデックス（availableCars内）
     * @param {string} seatKey - 'frontSeat'|'middleSeat'|'backSeat'
     * @param {number} delta - +1 or -1
     */
    Assignment.adjustCarSeat = function(carIndex, seatKey, delta) {
        var availableCars = (app.Carpool.appData.carRegistrations || []).filter(function(c) {
            return c.canDrive !== 'no';
        });
        var car = availableCars[carIndex];
        if (!car) return;
        var maxSeats = { frontSeat: 2, middleSeat: 4, backSeat: 4 };
        // 旧データでは座席数が文字列（"2"）のことがあり、"2"+1="21" で最大値に飛んでいた
        var current = parseInt(car[seatKey], 10) || 0;
        var next = Math.max(0, Math.min(maxSeats[seatKey] || 4, current + delta));
        if (next === current) return;
        car[seatKey] = next;
        this.updateAssignments();
        // なくなった席にいた人は配置待ちに戻る（保存にも反映。残すと概要で割り当て済みに数えられていた）
        this.saveAssignments();
    };

    /**
     * 座席数変更モーダルを開く
     * @param {number} carIndex - 車両インデックス
     */
    Assignment.openSeatCountModal = function(carIndex) {
        var availableCars = (app.Carpool.appData.carRegistrations || []).filter(function(c) {
            return c.canDrive !== 'no';
        });
        var car = availableCars[carIndex];
        if (!car) return;

        var modal = document.getElementById('seat-count-modal');
        if (!modal) return;

        var carNameEl = document.getElementById('seat-count-car-name');
        if (carNameEl) {
            Assignment._renderCarTitle(carNameEl, car);
            carNameEl.textContent += '（座席数変更）';
        }

        var formRows = document.getElementById('seat-count-form-rows');
        if (!formRows) return;
        formRows.innerHTML = '';

        var seatDefs = [
            { label: '助手席', key: 'frontSeat', max: 2 },
            { label: '中列',   key: 'middleSeat', max: 4 },
            { label: '後列',   key: 'backSeat',   max: 4 }
        ];

        seatDefs.forEach(function(def) {
            var current = car[def.key] || 0;
            var row = document.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:16px;';

            var lbl = document.createElement('span');
            lbl.style.cssText = 'min-width:4em;font-size:14px;font-weight:bold;color:#444;';
            lbl.textContent = def.label;

            var minusBtn = document.createElement('button');
            minusBtn.type = 'button';
            minusBtn.className = 'seat-count-btn';
            minusBtn.textContent = '−';

            var countSpan = document.createElement('span');
            countSpan.style.cssText = 'min-width:2em;text-align:center;font-size:20px;font-weight:bold;';
            countSpan.textContent = current;
            countSpan.dataset.key = def.key;
            countSpan.dataset.value = String(current);

            var plusBtn = document.createElement('button');
            plusBtn.type = 'button';
            plusBtn.className = 'seat-count-btn';
            plusBtn.textContent = '+';

            var maxLbl = document.createElement('span');
            maxLbl.style.cssText = 'font-size:11px;color:#999;';
            maxLbl.textContent = '(最大' + def.max + ')';

            minusBtn.addEventListener('click', function() {
                var v = parseInt(countSpan.dataset.value, 10);
                if (v > 0) { v--; countSpan.textContent = v; countSpan.dataset.value = v; }
            });
            plusBtn.addEventListener('click', function() {
                var v = parseInt(countSpan.dataset.value, 10);
                if (v < def.max) { v++; countSpan.textContent = v; countSpan.dataset.value = v; }
            });

            row.appendChild(lbl);
            row.appendChild(minusBtn);
            row.appendChild(countSpan);
            row.appendChild(plusBtn);
            row.appendChild(maxLbl);
            formRows.appendChild(row);
        });

        modal.dataset.carIndex = carIndex;
        UI.openModal('seat-count-modal');
    };

    /**
     * 運転手を選ぶ画面（運転席をタップ）。運転できる人（監督・コーチ・保護者、車提供で名前を入力した人）から選ぶ。
     * いま別の席・別の車の運転席にいる人を選ぶと、そこから外して運転席に移す
     * @param {number} carIndex - 車両インデックス
     */
    Assignment.editCarDriver = function(carIndex) {
        var car = Assignment._availableCars()[carIndex];
        if (!car) return;
        var modal = document.getElementById('driver-edit-modal');
        var list = document.getElementById('driver-modal-list');
        if (!modal || !list) return;

        var carInfo = document.getElementById('driver-modal-car-info');
        if (carInfo) carInfo.textContent = car.parent ? '現在: ' + car.parent + ' — 運転する人をタップ' : '運転手が決まっていません — 運転する人をタップ';

        list.innerHTML = '';
        if (car.parent) {
            var clearBtn = document.createElement('button');
            clearBtn.type = 'button';
            clearBtn.className = 'secondary-button driver-clear-btn';
            clearBtn.textContent = '運転席を空ける（' + car.parent + 'さんは配置待ちへ）';
            clearBtn.addEventListener('click', function() {
                Assignment._setCarDriver(carIndex, '');
                Assignment.saveAssignments();
                Assignment.updateMembersList();
                UI.closeModal('driver-edit-modal');
            });
            list.appendChild(clearBtn);
        }

        // 候補: 選手以外のメンバー＋メンバーでない運転手（この予定の車の持ち主・運転手、以前の運転手）。
        // 出欠を「不参加」にしている人は新しく選べない（いまの運転手はそのまま出す）
        var absentNow = Assignment._absentNameSet();
        var candidates = (app.Carpool.members || []).filter(function(m) { return m.role !== 'player' && (!absentNow.has(m.name) || m.name === car.parent); });
        var memberNames = new Set(candidates.map(function(m) { return m.name; }));
        (app.Carpool.members || []).forEach(function(m) { memberNames.add(m.name); });
        app.Carpool.driverPool().concat(app.Carpool.appData.manualDriverNames || []).forEach(function(n) {
            if (!n || memberNames.has(n) || Assignment._isExtraPassengerName(n)) return;
            memberNames.add(n);
            candidates.push(Assignment._manualPerson(n));
        });
        if (candidates.length === 0) {
            var none = document.createElement('p');
            none.style.cssText = 'padding:10px;color:#999;';
            none.textContent = '候補メンバーがいません';
            list.appendChild(none);
        }
        var where = Assignment._seatMap();
        var roleLabels = { coach: '監督', assist: 'コーチ', father: '父', mother: '母', officer: '役員', manual: '手入力', other: 'その他' };
        candidates.forEach(function(member) {
            var item = document.createElement('div');
            item.className = 'driver-candidate';
            item.style.cssText = 'padding:12px 16px;border-bottom:1px solid #eee;cursor:pointer;display:flex;align-items:center;gap:8px;';
            if (car.parent === member.name) item.style.background = '#fff3cd';

            var rl = roleLabels[member.role] || '';
            if (rl) {
                var badge = document.createElement('span');
                badge.style.cssText = 'font-size:10px;background:#6c757d;color:#fff;border-radius:4px;padding:1px 6px;flex-shrink:0;';
                badge.textContent = rl;
                item.appendChild(badge);
            }
            var nameSpan = document.createElement('span');
            nameSpan.textContent = (Assignment._isEventCoach(member) && member.role !== 'manual' ? '🧢 ' : '') + member.name;
            nameSpan.style.fontSize = '15px';
            item.appendChild(nameSpan);
            // いまどこにいるか（選ぶとそこから外れる）
            var w = where[member.name];
            if (w && !(w.driver && w.carIndex === carIndex)) {
                var at = document.createElement('span');
                at.className = 'driver-candidate-at';
                at.style.cssText = 'margin-left:auto;font-size:11px;color:#8a5a00;flex-shrink:0;';
                at.textContent = w.driver ? '別の車を運転中' : '座席に配置済み';
                item.appendChild(at);
            }
            item.addEventListener('click', function() {
                Assignment._applyDriverChange(carIndex, member.name);
                UI.closeModal('driver-edit-modal');
            });
            list.appendChild(item);
        });
        UI.openModal('driver-edit-modal');
    };

    /**
     * 運転手を替えて保存する（元の運転手は配置待ちへ。選んだ人がほかの席にいればそこから外す）
     */
    Assignment._applyDriverChange = function(carIndex, newDriver) {
        if (!Assignment._placeOnDriverSeat(carIndex, newDriver)) return;
        Assignment.saveAssignments();
        Assignment.updateMembersList();
    };

    /**
     * ランダム割り当て生成
     */
    Assignment.generateRandomAssignments = function() {
        console.log('ランダム割り当てを生成します...');
        
        const carRegistrations = app.Carpool.appData.carRegistrations;
        
        if (!carRegistrations || carRegistrations.length === 0) {
            UI.showAlert('この予定には車両登録がありません');
            console.log('車両登録がありません');
            return;
        }
        
        // 運転可能な保護者リスト（並びは carIndex のまま。行き・帰りに分けているときは、いまの向きで走らない車の席は使わない）
        const drivers = carRegistrations.filter(reg => reg.canDrive !== 'no');
        const shownCars = drivers.filter(function(d) { return Assignment._shownCar(d); });
        
        if (drivers.length === 0) {
            UI.showAlert('運転可能な保護者がいません');
            console.log('運転可能な保護者がいません');
            return;
        }
        
        // 手で決めた座席が消えるので確かめる（以前は押した瞬間に入れ替わり、元に戻せなかった）
        var filledNow = document.querySelectorAll('.car-layout .seat.filled[data-person]:not([data-is-extra-passenger="true"])').length;
        if (filledNow > 0 && !UI.showConfirm('いまの座席の割り当て（' + filledNow + '席）を消して、ランダムに割り当て直しますか？\n（運転手と兄弟児などの席はそのままです）')) return;

        // 対象者算出はgetEventFilteredMembersに一本化（欠席確定者は除外済み）
        var eligibleForRandom = Assignment.getEventFilteredMembers();
        // 帯同指導者がまだ決まっていない予定では、監督・コーチは座席に入れない（出欠で本人が「参加」と答えた人だけ入れる）。
        // 以前は未定なら全員を入れ、行けない指導者の分まで席を使っていた（2026-12-04 ユーザー指示「未定の時は全員入れない」）。
        // 配置待ちには出るので、乗る指導者は手で座席に置ける
        if (!(app.Carpool.hasEventCoaches && app.Carpool.hasEventCoaches())) {
            var presentForRandom = new Set(((app.Carpool.appData && app.Carpool.appData.attendance) || [])
                .filter(function(a) { return a && a.status === 'present'; }).map(function(a) { return a.name; }));
            eligibleForRandom = eligibleForRandom.filter(function(m) {
                return !Assignment._isCoachRole(m.role) || presentForRandom.has(m.name);
            });
        }

        let targetPlayers = eligibleForRandom
            .filter(function(m) { return m.role === 'player'; })
            .map(function(m) { return m.name; });
        console.log(`ランダム配置対象選手数: ${targetPlayers.length}人`);

        // ドライバー名セット
        // 名前の書き方の違い（空白など）は同じ人とみなす（運転手「小川恵」を、名簿の「小川 恵」として別の席にも乗せていた。2026-12-04）
        var NN = app.Utils.normalizeName;
        var driverNameSet = new Set(shownCars.map(function(d) { return NN(d.parent); }));

        // 非ドライバーのスタッフ（重複排除）
        var seenStaff = new Set();
        var uniqueStaff = eligibleForRandom
            .filter(function(m) { return Assignment._isEventCoach(m) && !driverNameSet.has(NN(m.name)); })
            .map(function(m) { return m.name; })
            .filter(function(n) { if (seenStaff.has(n)) return false; seenStaff.add(n); return true; });
        console.log(`非ドライバーのスタッフ: ${uniqueStaff.length}人`);

        // 非ドライバーの参加確定保護者（役員など父・母以外の保護者も含む）
        var seenParent = new Set();
        var uniqueParents = eligibleForRandom
            .filter(function(m) { return !Assignment._isEventCoach(m) && m.role !== 'player' && !driverNameSet.has(NN(m.name)); })
            .map(function(m) { return m.name; })
            .filter(function(n) { if (seenParent.has(n)) return false; seenParent.add(n); return true; });
        console.log(`非ドライバーの参加確定保護者: ${uniqueParents.length}人`);

        // 割り当てリセット
        var asgKey = Assignment._asgKey();
        app.Carpool.appData[asgKey] = [];

        // ── Step1: 選手を「女子→男子」「学年順」でソート ──
        var gradeOrder = { '年少': 0, '年中': 1, '年長': 2, '1': 3, '2': 4, '3': 5, '4': 6, '5': 7, '6': 8 };
        var sortedPlayers = [...targetPlayers].sort(function(a, b) {
            var mA = app.Carpool.members.find(function(m) { return m.name === a; });
            var mB = app.Carpool.members.find(function(m) { return m.name === b; });
            var gA = (mA && mA.gender === 'female') ? 0 : 1;
            var gB = (mB && mB.gender === 'female') ? 0 : 1;
            if (gA !== gB) return gA - gB;
            var grA = mA ? (gradeOrder[mA.grade] !== undefined ? gradeOrder[mA.grade] : 99) : 99;
            var grB = mB ? (gradeOrder[mB.grade] !== undefined ? gradeOrder[mB.grade] : 99) : 99;
            return grA - grB;
        });

        // ── Step2: 各車の座席プールを構築 ──
        var carSeatPools = drivers.map(function(driver) {
            var front = [], middle = [], back = [];
            if (!Assignment._shownCar(driver)) return { front: front, middle: middle, back: back };
            for (var i = 0; i < (driver.frontSeat || 0); i++) front.push({ type: '助手席', index: i });
            for (var i = 0; i < (driver.middleSeat || 0); i++) middle.push({ type: '中列', index: i });
            for (var i = 0; i < (driver.backSeat || 0); i++) back.push({ type: '後列', index: i });
            return { front: front, middle: middle, back: back };
        });
        var carSeatsAssigned = drivers.map(function() { return { '助手席': {}, '中列': {}, '後列': {} }; });

        // 指定の座席タイプ優先順で1席割り当てる
        function assignOneSeat(personName, carIdx, typeOrder) {
            for (var t = 0; t < typeOrder.length; t++) {
                var pool = carSeatPools[carIdx][typeOrder[t]];
                if (pool.length > 0) {
                    var slot = pool.splice(0, 1)[0];
                    carSeatsAssigned[carIdx][slot.type][slot.index] = personName;
                    return true;
                }
            }
            return false;
        }

        // ── Step2b: 車提供で登録したメンバー外乗員（兄弟など）はその車に先に座らせる ──
        // 以前は選手で座席を埋めてしまい、メンバー外乗員が車から押し出されて
        // （画面にも割り当てにも出ず）乗れないことになっていた。配置順は画面の自動配置と同じ後列→中列→助手席
        // 車提供で席を決めた人はその席に（決めていない人・その席がない人は空いている席）
        var POOL_OF = { '助手席': 'front', '中列': 'middle', '後列': 'back' };
        drivers.forEach(function(driver, ci) {
            var rest = [];
            (driver.extraPassengers || []).forEach(function(ep) {
                if (!ep || !ep.name) return;
                var pool = ep.seatType && carSeatPools[ci][POOL_OF[ep.seatType]];
                var idx = parseInt(ep.seatIndex, 10) || 0;
                var at = pool ? pool.findIndex(function(slot) { return slot.index === idx; }) : -1;
                if (at >= 0) {
                    pool.splice(at, 1);
                    carSeatsAssigned[ci][ep.seatType][idx] = ep.name;
                } else {
                    rest.push(ep);
                }
            });
            rest.forEach(function(ep) { assignOneSeat(ep.name, ci, ['back', 'middle', 'front']); });
        });

        // ── Step3: スタッフを各車1名まで助手席優先で配置 ──
        var staffIdx = 0;
        for (var ci3 = 0; ci3 < drivers.length && staffIdx < uniqueStaff.length; ci3++) {
            if (assignOneSeat(uniqueStaff[staffIdx], ci3, ['front', 'middle', 'back'])) staffIdx++;
        }
        // 残りのスタッフを前から詰めて配置
        for (var ci3 = 0; ci3 < drivers.length && staffIdx < uniqueStaff.length; ci3++) {
            while (staffIdx < uniqueStaff.length) {
                if (!assignOneSeat(uniqueStaff[staffIdx], ci3, ['front', 'middle', 'back'])) break;
                staffIdx++;
            }
        }

        // ── Step3b: 参加確定保護者を各車1名まで助手席優先で配置 ──
        // 選手の席が足りなくならない範囲だけ（以前は保護者を先に満席まで入れてから選手を置いたため、
        // 子の参加で数えられる保護者が多いと、席が全部保護者で埋まり選手が1人も乗れなかった。2026-12-13）
        // 残りの保護者は選手のあと（Step4c）で空いた席に入れる
        function freeSeatCount() {
            return carSeatPools.reduce(function(sum, p) { return sum + p.front.length + p.middle.length + p.back.length; }, 0);
        }
        var parentIdx = 0;
        for (var ci3b = 0; ci3b < drivers.length && parentIdx < uniqueParents.length; ci3b++) {
            if (freeSeatCount() - 1 < sortedPlayers.length) break;
            if (assignOneSeat(uniqueParents[parentIdx], ci3b, ['front', 'middle', 'back'])) parentIdx++;
        }

        // ── Step4: 選手を後列→中列→助手席の順（各車の学年グループまとめ配置）──
        // 選手用の座席リスト（後列→中列→助手席の順）
        var carSeatsList = carSeatPools.map(function(p) {
            return [...p.back, ...p.middle, ...p.front];
        });

        var gradeOrder2 = { '年少': 0, '年中': 1, '年長': 2, '1': 3, '2': 4, '3': 5, '4': 6, '5': 7, '6': 8 };
        var gradeGroups = {};
        sortedPlayers.forEach(function(name) {
            var m = app.Carpool.members.find(function(x) { return x.name === name; });
            var grade = m ? (m.grade || '_') : '_';
            if (!gradeGroups[grade]) gradeGroups[grade] = [];
            gradeGroups[grade].push(name);
        });
        var sortedGrades = Object.keys(gradeGroups).sort(function(a, b) {
            return (gradeOrder2[a] !== undefined ? gradeOrder2[a] : 99) -
                   (gradeOrder2[b] !== undefined ? gradeOrder2[b] : 99);
        });

        var carIdx = 0;
        var unassigned = [];
        if (carSeatsList.every(function(l) { return l.length === 0; })) {
            console.log('空き座席がありません。選手の割り当てをスキップします');
            unassigned = sortedPlayers.slice();
        } else {
            sortedGrades.forEach(function(grade) {
                var players = gradeGroups[grade];
                if (carIdx < carSeatsList.length - 1) {
                    var remaining = carSeatsList[carIdx].length;
                    var nextRemaining = carSeatsList[carIdx + 1].length;
                    if (remaining < players.length && nextRemaining >= players.length) carIdx++;
                }
                players.forEach(function(playerName) {
                    var placed = false;
                    while (carIdx < carSeatsList.length && !placed) {
                        if (carSeatsList[carIdx].length > 0) {
                            var ri = Math.floor(Math.random() * carSeatsList[carIdx].length);
                            var slot = carSeatsList[carIdx].splice(ri, 1)[0];
                            carSeatsAssigned[carIdx][slot.type][slot.index] = playerName;
                            placed = true;
                        } else {
                            carIdx++;
                        }
                    }
                    if (!placed) unassigned.push(playerName);
                });
            });
        }

        // ── Step4b: スキップ空席に未割り当て選手を埋める ──
        if (unassigned.length > 0) {
            var allEmptySlots = [];
            for (var ci2 = 0; ci2 < carSeatsList.length; ci2++) {
                carSeatsList[ci2].forEach(function(slot) { allEmptySlots.push({ carIdx: ci2, slot: slot }); });
            }
            while (unassigned.length > 0 && allEmptySlots.length > 0) {
                var playerName2 = unassigned.shift();
                var ri2 = Math.floor(Math.random() * allEmptySlots.length);
                var target = allEmptySlots.splice(ri2, 1)[0];
                carSeatsAssigned[target.carIdx][target.slot.type][target.slot.index] = playerName2;
                // 使った席を車の空き席の一覧からも外す（このあと残りの保護者を空き席に入れるため）
                var usedAt = carSeatsList[target.carIdx].indexOf(target.slot);
                if (usedAt >= 0) carSeatsList[target.carIdx].splice(usedAt, 1);
            }
        }

        // ── Step4c: 残りの保護者を空いている席に（助手席→中列→後列）──
        var parentSeatOrder = { '助手席': 0, '中列': 1, '後列': 2 };
        for (var ci4c = 0; ci4c < carSeatsList.length && parentIdx < uniqueParents.length; ci4c++) {
            carSeatsList[ci4c].sort(function(a, b) { return parentSeatOrder[a.type] - parentSeatOrder[b.type] || a.index - b.index; });
            while (parentIdx < uniqueParents.length && carSeatsList[ci4c].length > 0) {
                var pslot = carSeatsList[ci4c].shift();
                carSeatsAssigned[ci4c][pslot.type][pslot.index] = uniqueParents[parentIdx];
                parentIdx++;
            }
        }

        // ── Step5: 結果を保存 ──
        drivers.forEach(function(driver, ci) {
            if (!Assignment._shownCar(driver)) return;
            var entry = { carIndex: ci, driver: driver.parent, seats: carSeatsAssigned[ci] };
            var owner = app.Utils.carOwner(driver);
            if (owner) entry.owner = owner;
            app.Carpool.appData[asgKey].push(entry);
        });

        // targetPlayers を残り分に更新（通知用）。乗れなかった指導者・保護者も数える
        // （以前は選手だけを数え、席が足りずに乗れなかった大人は何も知らせずに外れていた）
        targetPlayers = unassigned.concat(uniqueStaff.slice(staffIdx), uniqueParents.slice(parentIdx));
        
        // データ保存とUI更新
        app.Carpool.saveData();
        this.updateAssignments();
        
        // 割り当てられなかった選手がいれば通知（選手と大人を分けて数える。選手が全員乗れていれば、そう分かるように）
        var leftAdults = targetPlayers.length - unassigned.length;
        if (unassigned.length > 0) {
            UI.showAlert(`注意: 選手${unassigned.length}名${leftAdults > 0 ? '・大人' + leftAdults + '名' : ''}に乗車スペースがありません。必要に応じて手動で調整してください。`);
            console.log(`未割り当てのメンバー: ${targetPlayers.length}人`);
        } else if (targetPlayers.length > 0) {
            UI.showAlert(`選手は全員割り当てました。大人${leftAdults}名は席が足りず配置待ちに残っています。乗る人は手で座席に置いてください。`);
            console.log(`未割り当てのメンバー: ${targetPlayers.length}人`);
        } else {
            UI.showAlert('乗車割り当てが完了しました！');
            console.log('すべてのメンバーの割り当てが完了しました');
        }
    };
    
    /**
     * 割り当て結果の保存
     */
    Assignment.saveAssignments = function() {
        console.log('割り当て結果を保存します...');
        
        // 現在の割り当て状態を取得
        const carLayouts = document.querySelectorAll('.car-layout');
        const assignments = [];
        
        carLayouts.forEach(carLayout => {
            const carIndex = parseInt(carLayout.dataset.carIndex);
            const seats = {
                '助手席': {},
                '中列': {},
                '後列': {}
            };
            
            // 各座席の情報を取得
            const seatElements = carLayout.querySelectorAll('.seat:not(.driver-seat)');
            seatElements.forEach(seat => {
                const seatType = seat.dataset.seatType;
                const seatIndex = seat.dataset.seatIndex;
                const person = seat.dataset.person;
                
                if (person) {
                    seats[seatType][seatIndex] = person;
                }
            });
            
            // 運転手を取得
            const driverSeat = carLayout.querySelector('.seat.driver-seat');
            const driver = driverSeat ? (driverSeat.dataset.person || '') : '';
            
            // 車の持ち主も残す（運転手が未定の車と、提供をやめた車の割り当てを取り違えないように。Utils.matchAssignmentsToCars）
            const carData = Assignment._availableCars()[carIndex];
            const entry = { carIndex, driver, seats };
            const owner = carData ? app.Utils.carOwner(carData) : '';
            if (owner) entry.owner = owner;
            assignments.push(entry);
        });
        
        // 割り当て結果を保存（行き・帰りに分けているときは、いまの向きの表へ）
        app.Carpool.appData[Assignment._asgKey()] = assignments;
        
        // データ保存
        app.Carpool.saveData();
        
        console.log(`割り当て結果を保存しました: ${assignments.length}台`);
    };
    
    /**
     * コメントを投稿して履歴に追加
     */
    Assignment.saveComment = function() {
        var textarea = document.getElementById('assignment-comment');
        if (!textarea) return;
        var text = textarea.value.trim();
        if (!text) return;

        // 投稿者名（ログインユーザー）
        var author = (app.Auth && app.Auth.getDisplayName) ? app.Auth.getDisplayName() : 'ユーザー';

        // 履歴配列に追加
        if (!Array.isArray(app.Carpool.appData.comments)) {
            app.Carpool.appData.comments = [];
        }
        var entry = { text: text, author: author, timestamp: Date.now() };
        app.Carpool.appData.comments.unshift(entry); // 最新を先頭に

        // 後方互換: 最新コメントを単一フィールドにもセット（LINEシェア・画像出力用）
        app.Carpool.appData.comment = text;

        app.Carpool.saveData();

        // テキストエリアをクリア
        textarea.value = '';

        // 履歴を再描画
        Assignment.renderCommentHistory();

        // バッジ更新
        Assignment.updateCommentBadge();

        console.log('コメントを投稿しました');
    };

    /**
     * コメント履歴をモーダル内に描画
     */
    Assignment.renderCommentHistory = function() {
        var container = document.getElementById('comment-history');
        if (!container) return;

        var comments = app.Carpool.appData.comments || [];
        if (comments.length === 0) {
            container.innerHTML = '<p style="color:#999;font-size:13px;text-align:center;padding:12px 0;">コメントはまだありません</p>';
            return;
        }

        container.innerHTML = '';
        comments.forEach(function(c) {
            var item = document.createElement('div');
            item.className = 'comment-history-item';

            var meta = document.createElement('div');
            meta.className = 'comment-history-meta';
            var d = new Date(c.timestamp);
            var dateStr = (d.getMonth()+1) + '/' + d.getDate() + ' ' +
                          ('0'+d.getHours()).slice(-2) + ':' + ('0'+d.getMinutes()).slice(-2);
            meta.textContent = (c.author || '') + '　' + dateStr;

            var textEl = document.createElement('div');
            textEl.className = 'comment-history-text';
            textEl.textContent = c.text;

            item.appendChild(meta);
            item.appendChild(textEl);
            container.appendChild(item);
        });
    };

    /**
     * コメントボタンの赤丸バッジを更新
     */
    Assignment.updateCommentBadge = function() {
        var btn = document.getElementById('open-comment-btn');
        if (!btn) return;

        var comments = app.Carpool.appData.comments || [];
        // 既存の単一コメントも考慮
        var hasComment = comments.length > 0 || !!(app.Carpool.appData.comment);

        var badge = btn.querySelector('.comment-badge');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'comment-badge';
            btn.appendChild(badge);
        }
        badge.classList.toggle('has-comment', hasComment);
    };

    /**
     * コメントモーダルを開く
     */
    Assignment.openCommentModal = function() {
        Assignment.renderCommentHistory();
        UI.openModal('comment-modal');
    };

    /**
     * 割り当て結果の共有
     */
    Assignment.shareAssignments = function() {
        console.log('割り当て結果を共有します...');
        
        // 割り当て結果をテキスト形式で生成
        let message = '【乗車割り当て' + (Assignment._dir === 'from' ? '（帰り）' : Assignment._dir === 'to' ? '（行き）' : '') + '】\n';
        
        // イベント情報を取得
        const event = Storage.getSelectedEvent();
        if (event) {
            message += `${Utils.formatDateForDisplay(event.date)} ${event.title}\n\n`;
        }
        
        // 画面に表示している車と座席から作る（保存データをそのまま使うと、削除した車・提供不可にした車の
        // 古い割り当てまで載っていた）。
        // 割り当てた後に「不参加」になった人は（不参加）と添える
        const absent = Assignment._absentNameSet();
        const cars = [];
        document.querySelectorAll('.car-layout').forEach(function(carLayout) {
            const driverSeat = carLayout.querySelector('.seat.driver-seat');
            const rows = [];
            ['助手席', '中列', '後列'].forEach(function(seatType) {
                const people = [];
                carLayout.querySelectorAll('.seat[data-seat-type="' + seatType + '"]').forEach(function(seat) {
                    const p = seat.dataset.person;
                    if (p) people.push(absent.has(p) ? p + '（不参加）' : p);
                });
                if (people.length > 0) rows.push('  ' + seatType + ': ' + people.join(', '));
            });
            cars.push({ driver: driverSeat ? (driverSeat.dataset.person || '') : '', rows: rows });
        });
        if (cars.some(function(c) { return c.rows.length > 0; })) {
            cars.forEach(function(c) {
                message += `■ ${c.driver || '運転手未定'}の車\n`;
                if (c.rows.length > 0) message += c.rows.join('\n') + '\n';
                message += '\n';
            });
        } else {
            message += '配車割り当てが設定されていません。';
        }
        
        // コメントを追加
        var comment = app.Carpool.appData.comment || '';
        if (!comment) {
            var commentTextarea = document.getElementById('assignment-comment');
            if (commentTextarea) comment = commentTextarea.value || '';
        }
        if (comment) {
            message += '\n【コメント】\n' + comment + '\n';
        }

        // 出欠確認・割り当てページのURLを追加（イベントID付き。IDがないと別の端末で開いたときにイベントが特定できない）
        message += '\n\n▼ 出欠確認:\n' + app.Carpool.pageUrl('attendance.html');
        message += '\n▼ 座席割り当て:\n' + app.Carpool.pageUrl('assignments.html');

        // テキストをクリップボードにコピー
        if (Utils.copyToClipboard(message)) {
            UI.showAlert('配車情報をクリップボードにコピーしました。LINEなどに貼り付けて共有できます。');

            // LINEでの共有（モバイルのみ）
            if (/Android|iPhone|iPad/i.test(navigator.userAgent)) {
                var lineUrl = 'https://line.me/R/msg/text/?' + encodeURIComponent(message);
                // このページから LINE へ移るので、保存中の割り当てが書き終わってから移る（移動で通信が切られないように）
                app.Carpool.whenSaved().then(function() { window.location.href = lineUrl; });
            }
        } else {
            UI.showAlert('クリップボードへのコピーに失敗しました');
        }
        
        console.log('割り当て結果の共有が完了しました');
    };
    
})(window.FCOjima);/**
 * FC尾島ジュニア - 割り当てタブの機能
 * 乗車割り当てに関する機能を提供
 */

FCOjima.Carpool = FCOjima.Carpool || {};
FCOjima.Carpool.Assignment = FCOjima.Carpool.Assignment || {};

(function(app) {
    // 名前空間のショートカット
    var Assignment = app.Carpool.Assignment;
    var UI = app.UI;
    var Utils = app.Utils;
    var Storage = app.Storage;

    // タッチドラッグ内部状態
    var _td = { el: null, ghost: null, data: null, x: 0, y: 0, on: false };

    /**
     * タッチドラッグ&ドロップ初期化
     * @param {HTMLElement} el - ドラッグ元要素
     * @param {Function|Object} dataFn - ドラッグデータ（関数の場合は呼び出し時に評価）
     */
    Assignment.initTouchDrag = function(el, dataFn) {
        el.addEventListener('touchstart', function(e) {
            // キャンバスモード中：座席からのドラッグはパン操作と衝突するため無効。
            // メンバー帯（下部ドック＝パン領域外）からのドラッグは許可
            if (Assignment._canvas && Assignment._canvas.active && !el.classList.contains('member-item')) return;
            var d = typeof dataFn === 'function' ? dataFn() : dataFn;
            if (!d) return;
            var scrollParent = el.closest('.members-scroll-area');
            var isHorizontalScrollable = !!(scrollParent && scrollParent.scrollWidth > scrollParent.clientWidth);
            _td = {
                el: el, ghost: null, data: d,
                x: e.touches[0].clientX, y: e.touches[0].clientY,
                on: false,
                isHorizontalScrollable: isHorizontalScrollable,
                // 横スクロール可能な帯の中では、指を少し止めてから動かした場合だけ
                // ドラッグ操作とみなす（armed）。素早い横フリックはスクロールとして
                // ブラウザに委ねるため、armedになるまでは一切ドラッグを開始しない。
                armed: !isHorizontalScrollable,
                armTimer: null
            };
            if (isHorizontalScrollable) {
                _td.armTimer = setTimeout(function() {
                    if (_td.el === el) _td.armed = true;
                }, 150);
            }
        }, { passive: true });

        el.addEventListener('touchmove', function(e) {
            if (_td.el !== el) return;
            var t = e.touches[0], dx = t.clientX - _td.x, dy = t.clientY - _td.y;
            if (!_td.on) {
                if (Math.sqrt(dx * dx + dy * dy) < 8) return;
                // 横スクロール可能な帯（キャンバスモードの下部メンバードック）の中では、
                // 「armed（指を少し止めてから動かした）」でない限りドラッグを一切開始
                // しない。指の動き出し数px時点のdx/dy比較は実機ではノイズが大きく、
                // 縦方向優位に見えても実際は横スクロールの意図であることが多いため、
                // 方向だけでの即時判定はせず、必ず時間（150ms静止）で判定する。
                // そうしないと、帯を横スクロールしようとした指の動きが
                // すべて「配置ドラッグ」として吸収され、preventDefault()で
                // 本来のスクロールができなくなっていた。
                if (_td.isHorizontalScrollable && !_td.armed) {
                    if (_td.armTimer) clearTimeout(_td.armTimer);
                    _td = { el: null, ghost: null, data: null, x: 0, y: 0, on: false };
                    return;
                }
                if (_td.armTimer) clearTimeout(_td.armTimer);
                _td.on = true;
                var g = el.cloneNode(true);
                g.style.cssText = 'position:fixed;opacity:0.75;pointer-events:none;z-index:9999;transition:none;';
                g.style.width = el.offsetWidth + 'px';
                document.body.appendChild(g);
                _td.ghost = g;
                el.classList.add('dragging');
            }
            e.preventDefault();
            var g = _td.ghost;
            g.style.left = (t.clientX - g.offsetWidth / 2) + 'px';
            g.style.top = (t.clientY - g.offsetHeight / 2) + 'px';
            g.style.display = 'none';
            var below = document.elementFromPoint(t.clientX, t.clientY);
            g.style.display = '';
            document.querySelectorAll('.seat.dragover').forEach(function(s) { s.classList.remove('dragover'); });
            var dropSeat = below && below.closest && below.closest('.seat');
            if (dropSeat) dropSeat.classList.add('dragover');
        }, { passive: false });

        el.addEventListener('touchend', function(e) {
            if (_td.el !== el) return;
            if (_td.armTimer) clearTimeout(_td.armTimer);
            document.querySelectorAll('.seat.dragover').forEach(function(s) { s.classList.remove('dragover'); });
            if (!_td.on) { _td = { el: null, ghost: null, data: null, x: 0, y: 0, on: false }; return; }
            var t = e.changedTouches[0];
            if (_td.ghost) _td.ghost.style.display = 'none';
            var below = document.elementFromPoint(t.clientX, t.clientY);
            if (_td.ghost) { _td.ghost.remove(); _td.ghost = null; }
            el.classList.remove('dragging');
            var dropSeat = below && below.closest && below.closest('.seat');
            var backToList = below && below.closest && below.closest('#members-container');
            var d = _td.data;
            _td = { el: null, ghost: null, data: null, x: 0, y: 0, on: false };
            if (dropSeat && d && dropSeat.classList.contains('driver-seat')) {
                Assignment._dropOnDriverSeat(dropSeat, d);
            } else if (dropSeat && d) {
                if (d.type === 'member') {
                    if (Assignment._blockedByExtraPassenger(dropSeat, d.name)) return;
                    Assignment.setSeatOccupant(dropSeat, d.name);
                    Assignment.saveAssignments();
                    Assignment.updateMembersList();
                } else if (d.type === 'seat') {
                    Assignment.handleSeatExchange(
                        d.fromCarIndex, d.fromSeatType, d.fromSeatIndex,
                        dropSeat.dataset.carIndex, dropSeat.dataset.seatType, dropSeat.dataset.seatIndex
                    );
                    Assignment.saveAssignments();
                    Assignment.updateMembersList();
                }
            } else if (backToList && d && d.type === 'seat') {
                var seat = document.querySelector(
                    '.seat[data-car-index="' + d.fromCarIndex + '"][data-seat-type="' + d.fromSeatType + '"][data-seat-index="' + d.fromSeatIndex + '"]'
                );
                // 兄弟児など（車の提供で登録したメンバー外乗員）は配置待ちに戻せない（戻すと名前が消え、その席に別の人が入った。2026-12-13）
                if (seat && seat.dataset.isExtraPassenger === 'true') { UI.showAlert(Assignment._extraPassengerMoveMessage(seat), 'warning'); return; }
                if (seat) { Assignment.clearSeat(seat); Assignment.saveAssignments(); Assignment.updateMembersList(); }
            }
        });

        // 着信・システムジェスチャー等でタッチが中断された場合、ドラッグ中の
        // 半透明の複製（ゴースト）が画面に残り続けないよう後片付けする
        el.addEventListener('touchcancel', function() {
            if (_td.el !== el) return;
            if (_td.armTimer) clearTimeout(_td.armTimer);
            if (_td.ghost) _td.ghost.remove();
            el.classList.remove('dragging');
            document.querySelectorAll('.seat.dragover').forEach(function(s) { s.classList.remove('dragover'); });
            _td = { el: null, ghost: null, data: null, x: 0, y: 0, on: false };
        });
    };

    /**
     * 割り当て機能の初期化
     */
    Assignment.init = async function() {
        console.log('割り当て機能を初期化しています...');

        // メンバーをロード（Firestore優先 → localStorageフォールバック）
        if (window.FCOjima && FCOjima.DB && FCOjima.DB.loadMembers) {
            try {
                app.Carpool.members = await FCOjima.DB.loadMembers();
                console.log('メンバーをFirestoreからロードしました: ' + app.Carpool.members.length + '人');
            } catch (e) {
                console.warn('Firestoreメンバーロード失敗、localStorageにフォールバック:', e);
                app.Carpool.loadMembers();
            }
        } else {
            app.Carpool.loadMembers();
        }

        // イベントデータをロード（Firestore優先 → localStorage フォールバック → Firestore移行）
        var event = Storage.getSelectedEvent();
        if (event) {
            // Firestore優先 → localStorageフォールバック（読み込んだ内容は保存時の差分判定の基準になる）
            var firestoreLoaded = await app.Carpool.loadEventDataForSelected();
            if (!firestoreLoaded) {
                console.log('localStorageからイベントデータをロードしました: 車両=' + app.Carpool.appData.carRegistrations.length + '台');
                // localStorageのデータがある場合はFirestoreに移行（サーバーにまだ配車データが無いときだけ）。
                // ※ 以前はサーバーから読めなかった（電波が悪い等）ときにも移行していたため、端末に残っていた
                //   前回の古い内容（車の登録・座席・出欠）で、その後に他の人が変更したサーバーの内容を上書きしていた。
                //   読み込みに失敗したときは移行しない。移行もトランザクションで「まだ無い」ことを確かめてから書く
                if (!app.Carpool._eventDataLoadFailed &&
                    app.Carpool.appData.carRegistrations.length > 0 &&
                    window.FCOjima && FCOjima.DB && FCOjima.DB.updateEventData) {
                    var migrateData = {
                        carRegistrations: app.Carpool.appData.carRegistrations,
                        assignments:      app.Carpool.appData.assignments,
                        attendance:       app.Carpool.appData.attendance,
                        notifications:    app.Carpool.appData.notifications,
                        comment:          app.Carpool.appData.comment,
                        comments:         app.Carpool.appData.comments
                    };
                    FCOjima.DB.updateEventData(event.id, function(remote) { return remote ? null : migrateData; })
                        .then(function(patch) { if (patch) console.log('localStorageデータをFirestoreに移行完了'); })
                        .catch(function(e) { console.warn('Firestore移行失敗:', e); });
                }
            }
        }

        // 帯同指導者（HUBで監督が決めた担当）。決まっていれば、監督・コーチはその人だけを座席の候補に出す
        await app.Carpool.loadEventCoaches();
        // 開いている間に監督が帯同指導者を決めた・変えたら、その場で割り振り待ち・座席の候補・人数を描き直す
        if (app.Carpool.watchEventCoaches) {
            app.Carpool.watchEventCoaches(function() {
                Assignment.updateAssignments();
                app.UI.showAlert('🧢 帯同指導者が変わりました。割り振り待ちを更新しました', 'info', 5000);
            });
        }

        // イベント情報を表示
        this.updateEventInfo();

        // 割り当て一覧を更新
        this.updateAssignments();

        // イベントリスナーの設定
        this.setupEventListeners();

        // コメントバッジ更新（既存コメントがあれば赤丸を表示）
        Assignment.updateCommentBadge();

        console.log('割り当て機能の初期化が完了しました');
    };
    
    /**
     * イベントリスナーの設定
     */
    Assignment.setupEventListeners = function() {
        console.log('割り当てのイベントリスナーを設定しています...');
        
        // ランダム割り当てボタン
        var generateRandomButton = document.getElementById('generate-random');
        if (generateRandomButton) {
            generateRandomButton.addEventListener('click', function() {
                Assignment.generateRandomAssignments();
            });
        }
        
        // 割り当て保存ボタン
        var saveAssignmentsButton = document.getElementById('save-assignments');
        if (saveAssignmentsButton) {
            saveAssignmentsButton.addEventListener('click', function() {
                Assignment.saveAssignments();
            });
        }
        
        // 割り当て共有ボタン
        var shareAssignmentsButton = document.getElementById('share-assignments');
        if (shareAssignmentsButton) {
            shareAssignmentsButton.addEventListener('click', function() {
                Assignment.shareAssignments();
            });
        }
        
        // 座席編集モーダルの保存ボタン
        var seatEditForm = document.getElementById('seat-edit-form');
        if (seatEditForm) {
            seatEditForm.addEventListener('submit', function(e) {
                e.preventDefault();
                Assignment.saveSeatEdit();
            });
        }
        
        // 座席クリアボタン
        var clearSeatButton = document.getElementById('clear-seat');
        if (clearSeatButton) {
            clearSeatButton.addEventListener('click', function() {
                Assignment.clearSelectedSeat();
            });
        }

        // キャンセルボタン（座席編集）
        var cancelSeatBtn = document.getElementById('cancel-seat-edit');
        if (cancelSeatBtn) {
            cancelSeatBtn.addEventListener('click', function() {
                UI.closeModal('seat-edit-modal');
            });
        }

        // リセットボタン
        var resetBtn = document.getElementById('reset-assignments');
        if (resetBtn) {
            resetBtn.addEventListener('click', function() {
                Assignment.resetAllAssignments();
            });
        }

        // 座席数変更モーダル：キャンセルボタン
        var cancelSeatCountBtn = document.getElementById('cancel-seat-count');
        if (cancelSeatCountBtn) {
            cancelSeatCountBtn.addEventListener('click', function() {
                UI.closeModal('seat-count-modal');
            });
        }

        // 座席数変更モーダル：確定ボタン
        var applySeatCountBtn = document.getElementById('apply-seat-count');
        if (applySeatCountBtn) {
            applySeatCountBtn.addEventListener('click', function() {
                var modal = document.getElementById('seat-count-modal');
                var carIndex = parseInt(modal.dataset.carIndex, 10);
                var availableCars = (app.Carpool.appData.carRegistrations || []).filter(function(c) {
                    return c.canDrive !== 'no';
                });
                var car = availableCars[carIndex];
                if (!car) { UI.closeModal('seat-count-modal'); return; }

                modal.querySelectorAll('[data-key]').forEach(function(span) {
                    car[span.dataset.key] = parseInt(span.dataset.value, 10) || 0;
                });

                UI.closeModal('seat-count-modal');
                Assignment.updateAssignments();
                // なくなった席にいた人は配置待ちに戻る（保存にも反映）
                Assignment.saveAssignments();
            });
        }

        // 運転手変更モーダル：キャンセルボタン
        var cancelDriverBtn = document.getElementById('cancel-driver-edit');
        if (cancelDriverBtn) {
            cancelDriverBtn.addEventListener('click', function() {
                UI.closeModal('driver-edit-modal');
            });
        }

        // コメントボタン：コメントモーダルを開く
        var openCommentBtn = document.getElementById('open-comment-btn');
        if (openCommentBtn) {
            openCommentBtn.addEventListener('click', function() {
                Assignment.openCommentModal();
            });
        }

        // コメントモーダルの閉じるボタン
        var closeCommentBtn = document.getElementById('close-comment-modal');
        if (closeCommentBtn) {
            closeCommentBtn.addEventListener('click', function() {
                UI.closeModal('comment-modal');
            });
        }

        // コメント投稿ボタン
        var saveCommentBtn = document.getElementById('save-comment-btn');
        if (saveCommentBtn) {
            saveCommentBtn.addEventListener('click', function() {
                Assignment.saveComment();
            });
        }

        // コメントテキストエリア：Ctrl+Enter / Cmd+Enter で投稿
        var commentTextarea = document.getElementById('assignment-comment');
        if (commentTextarea) {
            commentTextarea.addEventListener('keydown', function(e) {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    // 既定動作を止めないと、投稿後に空になった欄へ改行が入ってしまう
                    e.preventDefault();
                    Assignment.saveComment();
                }
            });
        }

        // メンバーコンテナへのドロップ（座席 → メンバーリストに戻す）
        // ここに設定することでsetupDragAndDropが複数回呼ばれても重複しない
        var membersContainer = document.getElementById('members-container');
        if (membersContainer) {
            membersContainer.addEventListener('dragover', function(e) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
            });
            membersContainer.addEventListener('drop', function(e) {
                e.preventDefault();
                try {
                    const jsonData = JSON.parse(e.dataTransfer.getData('application/json'));
                    if (jsonData.type === 'seat') {
                        const seat = document.querySelector(
                            `.seat[data-car-index="${jsonData.fromCarIndex}"][data-seat-type="${jsonData.fromSeatType}"][data-seat-index="${jsonData.fromSeatIndex}"]`
                        );
                        if (seat && seat.dataset.isExtraPassenger === 'true') {
                            UI.showAlert(Assignment._extraPassengerMoveMessage(seat), 'warning');
                        } else if (seat) {
                            Assignment.clearSeat(seat);
                            Assignment.saveAssignments();
                            Assignment.updateMembersList();
                        }
                    }
                } catch (err) {
                    console.error('ドロップデータの解析に失敗しました', err);
                }
            });
        }

        // レイアウト切り替え・全画面ボタンの初期化
        Assignment.initLayoutAndFullscreen();

        console.log('割り当てのイベントリスナー設定が完了しました');
    };

    /**
     * レイアウト切り替えと全画面モードの初期化
     */
    Assignment.initLayoutAndFullscreen = function() {
        var workArea = document.getElementById('assignment-work-area');
        if (!workArea) return;

        // 保存済みレイアウト設定を復元
        var layout = localStorage.getItem('assignmentLayout') || 'vertical';
        if (layout === 'horizontal') workArea.classList.add('layout-h');
        Assignment._updateLayoutBtnLabels(layout);

        // ノーマルモードのレイアウトトグルボタン
        var layoutBtn = document.getElementById('layout-toggle-btn');
        if (layoutBtn) layoutBtn.addEventListener('click', Assignment.toggleLayout);

        // 全画面モードのレイアウトトグルボタン
        var fsLayoutBtn = document.getElementById('fs-layout-btn');
        if (fsLayoutBtn) fsLayoutBtn.addEventListener('click', Assignment.toggleLayout);

        // 全画面を開くボタン（キャンバス型全画面モードを開く）
        var openFsBtn = document.getElementById('open-fs-btn');
        if (openFsBtn) openFsBtn.addEventListener('click', Assignment.openCanvasMode);

        // 全画面を閉じるボタン（旧全画面モード用・互換）
        var closeFsBtn = document.getElementById('close-fs-btn');
        if (closeFsBtn) closeFsBtn.addEventListener('click', Assignment.closeFullscreen);

        // キャンバスモードのジェスチャー・ボタン初期化
        Assignment._initCanvasMode();
    };

    /**
     * レイアウト切り替え（縦 ⇄ 横）
     */
    Assignment.toggleLayout = function() {
        var workArea = document.getElementById('assignment-work-area');
        if (!workArea) return;
        var isH = workArea.classList.toggle('layout-h');
        var layout = isH ? 'horizontal' : 'vertical';
        try { localStorage.setItem('assignmentLayout', layout); } catch (e) {}
        Assignment._updateLayoutBtnLabels(layout);
    };

    Assignment._updateLayoutBtnLabels = function(layout) {
        var isH = (layout === 'horizontal');
        var normalLabel = document.getElementById('layout-btn-label');
        if (normalLabel) normalLabel.textContent = isH ? '⇅ 縦レイアウトに切り替え' : '⇄ 横レイアウトに切り替え';
        var fsLabel = document.getElementById('fs-layout-label');
        if (fsLabel) fsLabel.textContent = isH ? '⇅ 縦' : '⇄ 横';
        var layoutBtn = document.getElementById('layout-toggle-btn');
        if (layoutBtn) layoutBtn.classList.toggle('is-active', isH);
        var fsLayoutBtn = document.getElementById('fs-layout-btn');
        if (fsLayoutBtn) fsLayoutBtn.classList.toggle('is-active', isH);
    };

    /**
     * 全画面モードを開く
     */
    Assignment.openFullscreen = function() {
        var workArea = document.getElementById('assignment-work-area');
        if (!workArea) return;
        workArea.classList.add('is-fullscreen');
        document.body.style.overflow = 'hidden';
        // 全画面ヘッダーにイベントタイトルを表示
        var event = Storage.getSelectedEvent();
        var fsTitle = document.getElementById('fs-event-title');
        if (fsTitle && event) {
            fsTitle.textContent = (event.title || '座席割り当て') +
                '　' + (Utils.formatDateForDisplay ? Utils.formatDateForDisplay(event.date) : (event.date || ''));
        }
    };

    /**
     * 全画面モードを閉じる
     */
    Assignment.closeFullscreen = function() {
        var workArea = document.getElementById('assignment-work-area');
        if (!workArea) return;
        workArea.classList.remove('is-fullscreen');
        document.body.style.overflow = '';
    };

    /* =============================================
       キャンバス型全画面モード
       車両を大きな紙面（キャンバス）上に並べ、
       ピンチズーム・パンで自由に動き回りながら割り振る
       ============================================= */

    // キャンバスモードの内部状態
    Assignment._canvas = {
        active: false,
        scale: 1, tx: 0, ty: 0,
        minScale: 0.2, maxScale: 3,
        pointers: {},      // pointerId -> {x, y}
        panStart: null,    // 1本指パンの開始状態
        pinchStart: null,  // 2本指ピンチの開始状態
        moved: false,      // パン/ピンチ発生フラグ（タップ誤発火抑止用）
        selected: null,    // タップ選択中のメンバー名
        homes: []          // 移動したDOMノードの戻し先
    };

    /**
     * キャンバスモードを開く
     * 実DOMノード（車両・メンバー・統計・ボタン）をキャンバスへ移動して再利用する
     */
    Assignment.openCanvasMode = function() {
        var c = Assignment._canvas;
        var root = document.getElementById('canvas-mode');
        if (!root || c.active) return;

        // DOMをキャンバスへ移動（元の位置を記録して閉じるとき戻す）
        c.homes = [];
        function moveTo(el, dest) {
            if (!el || !dest) return;
            c.homes.push({ el: el, parent: el.parentNode, next: el.nextSibling });
            dest.appendChild(el);
        }
        moveTo(document.getElementById('cars-container'), document.getElementById('canvas-surface'));
        moveTo(document.getElementById('members-container'), document.getElementById('canvas-members-dock'));
        moveTo(document.getElementById('assignment-stats-bar-fs'), document.getElementById('canvas-stats-dock'));
        moveTo(document.querySelector('.assignment-action-buttons'), document.getElementById('canvas-actions-dock'));

        c.active = true;
        root.classList.add('active');
        document.body.classList.add('canvas-mode-active');
        document.body.style.overflow = 'hidden';

        // イベントタイトルを表示
        var event = Storage.getSelectedEvent();
        var title = document.getElementById('canvas-title');
        if (title && event) {
            title.textContent = (event.title || '') + '　' +
                (Utils.formatDateForDisplay ? Utils.formatDateForDisplay(event.date) : (event.date || ''));
        }

        Assignment._layoutCanvasSurface();
        Assignment._canvasFitAll();
    };

    /**
     * キャンバスモードを閉じる（移動したDOMを元へ戻す）
     */
    Assignment.closeCanvasMode = function() {
        var c = Assignment._canvas;
        var root = document.getElementById('canvas-mode');
        if (!root || !c.active) return;

        Assignment._clearCanvasSelection();

        // 逆順で元の位置へ戻す
        for (var i = c.homes.length - 1; i >= 0; i--) {
            var h = c.homes[i];
            if (h.parent) h.parent.insertBefore(h.el, h.next);
        }
        c.homes = [];
        c.active = false;
        c.pointers = {};
        c.panStart = null;
        c.pinchStart = null;

        root.classList.remove('active');
        document.body.classList.remove('canvas-mode-active');
        document.body.style.overflow = '';
    };

    /**
     * キャンバス紙面のサイズを車両数に応じて決める（ほぼ正方形のグリッド）
     */
    Assignment._layoutCanvasSurface = function() {
        var c = Assignment._canvas;
        if (!c.active) return;
        var surface = document.getElementById('canvas-surface');
        if (!surface) return;
        var carCount = surface.querySelectorAll('.car-layout').length;
        var cols = Math.max(1, Math.ceil(Math.sqrt(Math.max(carCount, 1))));
        var CAR_W = 320, GAP = 16, PAD = 52; // padding 24px × 2 + border 2px × 2
        surface.style.width = (cols * CAR_W + (cols - 1) * GAP + PAD) + 'px';
    };

    /** transform を適用 */
    Assignment._applyCanvasTransform = function() {
        var c = Assignment._canvas;
        var surface = document.getElementById('canvas-surface');
        if (!surface) return;
        surface.style.transform = 'translate(' + c.tx + 'px,' + c.ty + 'px) scale(' + c.scale + ')';
    };

    /**
     * 全体表示：全車両が収まる倍率・位置に戻す
     */
    Assignment._canvasFitAll = function() {
        var c = Assignment._canvas;
        var viewport = document.getElementById('canvas-viewport');
        var surface = document.getElementById('canvas-surface');
        if (!viewport || !surface) return;
        var TOP = 60; // 浮遊コントロールと重ならないためのオフセット
        var vw = viewport.clientWidth, vh = viewport.clientHeight - TOP;
        var sw = surface.offsetWidth, sh = surface.offsetHeight;
        if (!vw || vh <= 0 || !sw || !sh) return;
        var s = Math.min(vw / sw, vh / sh) * 0.95;
        s = Math.max(c.minScale, Math.min(c.maxScale, s));
        c.scale = s;
        c.tx = (vw - sw * s) / 2;
        c.ty = TOP + Math.max((vh - sh * s) / 2, 4);
        Assignment._applyCanvasTransform();
    };

    /**
     * 指定スクリーン座標を固定点にしてズーム
     */
    Assignment._canvasZoomAt = function(clientX, clientY, factor) {
        var c = Assignment._canvas;
        var viewport = document.getElementById('canvas-viewport');
        if (!viewport) return;
        var rect = viewport.getBoundingClientRect();
        var x = clientX - rect.left, y = clientY - rect.top;
        var ns = Math.max(c.minScale, Math.min(c.maxScale, c.scale * factor));
        var applied = ns / c.scale;
        c.tx = x - (x - c.tx) * applied;
        c.ty = y - (y - c.ty) * applied;
        c.scale = ns;
        Assignment._applyCanvasTransform();
    };

    /**
     * メンバーをタップ選択 / 選択解除（タップ配置フローの起点）
     */
    Assignment.toggleCanvasSelect = function(name, el) {
        var c = Assignment._canvas;
        if (c.selected === name) {
            Assignment._clearCanvasSelection();
            return;
        }
        Assignment._clearCanvasSelection();
        c.selected = name;
        if (el) el.classList.add('canvas-selected');
        document.body.classList.add('canvas-select-active');
        var hint = document.getElementById('canvas-hint');
        if (hint) hint.textContent = name + ' を配置する座席をタップ';
    };

    /** 選択状態を解除 */
    Assignment._clearCanvasSelection = function() {
        Assignment._canvas.selected = null;
        document.querySelectorAll('.member-item.canvas-selected').forEach(function(el) {
            el.classList.remove('canvas-selected');
        });
        document.body.classList.remove('canvas-select-active');
    };

    /**
     * キャンバスモードの初期化（ジェスチャー・ボタン）
     * setupEventListeners から1回だけ呼ばれる
     */
    Assignment._initCanvasMode = function() {
        var viewport = document.getElementById('canvas-viewport');
        if (!viewport || viewport.dataset.canvasInit === '1') return;
        viewport.dataset.canvasInit = '1';
        var c = Assignment._canvas;

        // ── コントロールボタン ──
        // touch-action:none のviewport内ではタッチ後にブラウザがclickを合成しない
        // ことがあるため、タッチは pointerup で直接発火し、click（PC/キーボード）は
        // 二重発火ガード付きで併用する
        function bindTap(btn, fn) {
            if (!btn) return;
            var swallowUntil = 0;
            btn.addEventListener('pointerup', function(e) {
                if (e.pointerType === 'mouse') return; // PCはネイティブclickに任せる
                e.stopPropagation();
                swallowUntil = Date.now() + 600;
                fn();
            });
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                if (Date.now() < swallowUntil) return; // pointerupで処理済み
                fn();
            });
        }
        bindTap(document.getElementById('canvas-fit-btn'), function() { Assignment._canvasFitAll(); });
        bindTap(document.getElementById('canvas-zoom-in-btn'), function() {
            var r = viewport.getBoundingClientRect();
            Assignment._canvasZoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.3);
        });
        bindTap(document.getElementById('canvas-zoom-out-btn'), function() {
            var r = viewport.getBoundingClientRect();
            Assignment._canvasZoomAt(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.3);
        });
        bindTap(document.getElementById('canvas-close-btn'), function() { Assignment.closeCanvasMode(); });

        // ── 1本指パン・2本指ピンチ（Pointer Events）──
        viewport.addEventListener('pointerdown', function(e) {
            // コントロールボタン上ではジェスチャーを開始しない
            if (e.target.closest && e.target.closest('.canvas-controls')) return;
            c.pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
            var ids = Object.keys(c.pointers);
            if (ids.length === 1) {
                c.panStart = { x: e.clientX, y: e.clientY, tx: c.tx, ty: c.ty };
                c.moved = false;
            } else if (ids.length === 2) {
                var p1 = c.pointers[ids[0]], p2 = c.pointers[ids[1]];
                var rect = viewport.getBoundingClientRect();
                c.panStart = null;
                c.pinchStart = {
                    dist: Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1,
                    cx: (p1.x + p2.x) / 2 - rect.left,
                    cy: (p1.y + p2.y) / 2 - rect.top,
                    scale: c.scale, tx: c.tx, ty: c.ty
                };
                c.moved = true;
            }
        });

        viewport.addEventListener('pointermove', function(e) {
            if (!c.pointers[e.pointerId]) return;
            c.pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
            var ids = Object.keys(c.pointers);
            if (ids.length === 1 && c.panStart) {
                var dx = e.clientX - c.panStart.x, dy = e.clientY - c.panStart.y;
                if (!c.moved && Math.hypot(dx, dy) > 6) c.moved = true;
                if (c.moved) {
                    c.tx = c.panStart.tx + dx;
                    c.ty = c.panStart.ty + dy;
                    Assignment._applyCanvasTransform();
                }
            } else if (ids.length === 2 && c.pinchStart) {
                var q1 = c.pointers[ids[0]], q2 = c.pointers[ids[1]];
                var rect2 = viewport.getBoundingClientRect();
                var dist = Math.hypot(q2.x - q1.x, q2.y - q1.y) || 1;
                var cx = (q1.x + q2.x) / 2 - rect2.left;
                var cy = (q1.y + q2.y) / 2 - rect2.top;
                var ns = Math.max(c.minScale, Math.min(c.maxScale, c.pinchStart.scale * dist / c.pinchStart.dist));
                var applied = ns / c.pinchStart.scale;
                // ピンチ中心を固定点としてズームし、中心の移動分をパンに反映
                c.tx = cx - (c.pinchStart.cx - c.pinchStart.tx) * applied;
                c.ty = cy - (c.pinchStart.cy - c.pinchStart.ty) * applied;
                c.scale = ns;
                Assignment._applyCanvasTransform();
            }
        });

        function releasePointer(e) {
            delete c.pointers[e.pointerId];
            var ids = Object.keys(c.pointers);
            if (ids.length === 1) {
                // ピンチ→パンへ移行
                var p = c.pointers[ids[0]];
                c.panStart = { x: p.x, y: p.y, tx: c.tx, ty: c.ty };
                c.pinchStart = null;
            } else if (ids.length === 0) {
                c.panStart = null;
                c.pinchStart = null;
                // タッチではパン後にclickが発火しない場合があるため、
                // フラグを短時間で必ずリセットする（残留すると以降のボタンが効かなくなる）
                if (c.moved) {
                    setTimeout(function() { c.moved = false; }, 350);
                }
            }
        }
        viewport.addEventListener('pointerup', releasePointer);
        viewport.addEventListener('pointercancel', releasePointer);

        // ── タッチのタップを pointerup から自前で発火 ──
        // touch-action:none のviewport内ではタッチ後にブラウザがclickを
        // 合成しないことがある（実機で座席タップ・ボタンが効かなくなる原因）。
        // タップ判定（移動なし）なら対象要素の click() を直接呼ぶ。
        var passingSyntheticTap = false;
        var swallowClicksUntil = 0;
        viewport.addEventListener('pointerup', function(e) {
            if (e.pointerType === 'mouse') return;     // PCはネイティブclickでOK
            if (c.moved) return;                       // パン/ピンチはタップではない
            if (!e.target.closest) return;
            if (e.target.closest('.canvas-controls')) return; // ボタンは専用ハンドラ
            var target = e.target.closest('.seat-clear-btn, .seat-count-change-btn, .seat');
            if (!target) return;
            passingSyntheticTap = true;
            try { target.click(); } finally { passingSyntheticTap = false; }
            swallowClicksUntil = Date.now() + 600;     // ブラウザ由来の遅延clickを吸収
        });

        // クリック抑止（キャプチャ段階）:
        // 1) 上記で処理済みタップの重複click  2) パン/ピンチ直後の誤発火click
        viewport.addEventListener('click', function(e) {
            if (passingSyntheticTap) return;           // 自前発火分は通す
            if (e.target.closest && e.target.closest('.canvas-controls')) return; // ボタンは自前ガード持ち
            if (Date.now() < swallowClicksUntil || c.moved) {
                c.moved = false;                       // 誤発火clickを1回吸収したらフラグ消費
                e.stopPropagation();
                e.preventDefault();
            }
        }, true);

        // PC：ホイールでカーソル位置ズーム
        viewport.addEventListener('wheel', function(e) {
            if (!c.active) return;
            e.preventDefault();
            Assignment._canvasZoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.15 : 1 / 1.15);
        }, { passive: false });

        // ダブルタップ：等倍ズームイン ⇄ 全体表示
        var lastTap = 0, lastX = 0, lastY = 0;
        viewport.addEventListener('pointerup', function(e) {
            if (e.pointerType !== 'touch' || c.moved) { lastTap = 0; return; }
            var now = Date.now();
            if (now - lastTap < 300 && Math.hypot(e.clientX - lastX, e.clientY - lastY) < 40) {
                lastTap = 0;
                if (c.scale < 1) Assignment._canvasZoomAt(e.clientX, e.clientY, 1 / c.scale);
                else Assignment._canvasFitAll();
            } else {
                lastTap = now; lastX = e.clientX; lastY = e.clientY;
            }
        });

        // 画面回転・リサイズ時は全体表示に戻す
        window.addEventListener('resize', function() {
            if (c.active) Assignment._canvasFitAll();
        });
    };

    /**
     * イベント情報を表示
     */
    Assignment.updateEventInfo = function() {
        console.log('イベント情報を表示します...');

        const eventInfo = document.getElementById('assignment-event-info');
        if (!eventInfo) {
            console.log('イベント情報表示領域が見つかりません');
            return;
        }

        const event = Storage.getSelectedEvent();
        if (!event) {
            eventInfo.innerHTML = '<div class="alert alert-info">ℹ️ イベントが選択されていません。<br><br><a href="../hub/index.html" style="display:inline-block;margin-top:6px;padding:8px 16px;background:#E8A200;color:#1C1600;border-radius:4px;text-decoration:none;font-weight:bold;">HUBからイベントを選択 →</a></div>';
            console.log('選択されたイベントがありません');
            return;
        }
        
        // ヘッダーも他の配車管理ページと同じく「日付 イベント名」にする（以前はこのページだけ
        // 「FC尾島ジュニア 座席割り当て」のままで、どの予定の割り当てか分からなかった）
        const header = document.getElementById('event-header');
        if (header) header.textContent = Utils.formatDateForDisplay(event.date) + ' ' + event.title;

        // イベントタイプのクラスを付与
        eventInfo.className = `event-summary ${event.type || 'other'}`;
        
        // イベント情報を表示
        eventInfo.innerHTML = `
            <strong>${UI.escapeHTML(event.title)}</strong>
            (${UI.escapeHTML(Utils.formatDateForDisplay(event.date))} ${UI.escapeHTML(event.startTime || '')})
        `;
        
        console.log('イベント情報の表示が完了しました');
    };
    
    /**
     * 割り当て一覧を更新
     */
    Assignment.updateAssignments = function() {
        console.log('割り当て一覧を更新しています...');
        
        const carsContainer = document.getElementById('cars-container');
        if (!carsContainer) {
            console.log('車両コンテナが見つかりません');
            return;
        }
        
        carsContainer.innerHTML = '';
        
        const carRegistrations = app.Carpool.appData.carRegistrations;
        
        if (!carRegistrations || carRegistrations.length === 0) {
            carsContainer.innerHTML = '<div class="alert alert-info">ℹ️ 車両登録がありません。<br><br><a href="cars.html" style="display:inline-block;margin-top:6px;padding:8px 16px;background:#E8A200;color:#1C1600;border-radius:4px;text-decoration:none;font-weight:bold;">車提供タブで登録する →</a></div>';
            console.log('車両登録がありません');
            // 車両がなくてもメンバーリストは更新する
            this.updateMembersList();
            return;
        }

        // 車両提供者のみフィルタリング
        const availableCars = carRegistrations.filter(car => car.canDrive !== 'no');

        if (availableCars.length === 0) {
            carsContainer.innerHTML = '<div class="alert alert-info">ℹ️ 車両提供可能な登録がありません。<br><br><a href="cars.html" style="display:inline-block;margin-top:6px;padding:8px 16px;background:#E8A200;color:#1C1600;border-radius:4px;text-decoration:none;font-weight:bold;">車提供タブで変更する →</a></div>';
            console.log('車両提供可能な登録がありません');
            // 車両がなくてもメンバーリストは更新する
            this.updateMembersList();
            return;
        }
        
        console.log(`利用可能な車両数: ${availableCars.length}台`);
        
        // 行きのみ・帰りのみの車があれば、行き・帰りを切り替えて決める（なければ1つの表）
        if (!availableCars.some(function(c) { return c.canDrive === 'to' || c.canDrive === 'from'; })) Assignment._dir = '';
        else if (!Assignment._dir) Assignment._dir = 'to';
        Assignment._renderDirectionToggle();

        // 既存の配置データを取得（帰りをまだ保存していなければ行きと同じ並び）
        const existingAssignments = app.Utils.directionAssignments(app.Carpool.appData, Assignment._dir === 'from' ? 'from' : 'to');
        const matched = Assignment._matchAssignmentsToCars(availableCars, existingAssignments);
        
        // 車両ごとに配置レイアウトを作成（いまの向きで走らない車は出さない。carIndex はそのまま）
        availableCars.forEach((car, carIndex) => {
            if (!Assignment._shownCar(car)) return;
            const carLayout = this.createCarLayout(car, carIndex, existingAssignments, matched[carIndex]);
            carsContainer.appendChild(carLayout);
        });

        // 同じ人が2か所に出ないようにする（以前は運転手を替えたとき、新しい運転手が元の座席にも残ることがあった）。
        // 運転席を優先し、座席は先に出てきた方だけ残す（荷物・兄弟児などは同じ名前が並ぶことがあるので除く）。
        // 保存は次に操作したとき（開いただけで書き込むと、通信が悪いときの古い内容で上書きしかねない）
        var placed = new Set();
        carsContainer.querySelectorAll('.seat.driver-seat[data-person]').forEach(function(s) { placed.add(s.dataset.person); });
        carsContainer.querySelectorAll('.seat.filled[data-person]').forEach(function(s) {
            var p = s.dataset.person;
            if (!p || p === '荷物' || s.dataset.isExtraPassenger === 'true') return;
            if (placed.has(p)) Assignment.clearSeat(s);
            else placed.add(p);
        });
        
        // メンバーリストを更新
        this.updateMembersList();
        
        // ドラッグ＆ドロップのセットアップ
        this.setupDragAndDrop();

        // キャンバスモード中は紙面サイズを再計算（車両数変化に追従）
        if (Assignment._canvas && Assignment._canvas.active) {
            Assignment._layoutCanvasSurface();
        }

        console.log('割り当て一覧の更新が完了しました');
    };
    
    /**
     * 車両レイアウトを作成
     * @param {Object} car - 車両情報
     * @param {number} carIndex - 車両インデックス
     * @param {Array} existingAssignments - 既存の配置データ
     * @returns {HTMLElement} 車両レイアウト要素
     */
    /**
     * 保存済みの座席割り当てを、現在の車両一覧に対応づける（概要タブの集計と共通。overview.js）
     * @param {Array} cars - 提供可能な車両（表示順）
     * @param {Array} assignments - 保存済みの割り当て
     * @returns {Array} cars と同じ並びの割り当て（なければ null）
     */
    Assignment._matchAssignmentsToCars = function(cars, assignments) {
        return app.Carpool.matchAssignmentsToCars(cars, assignments);
    };

    Assignment.createCarLayout = function(car, carIndex, existingAssignments, matchedAssignment) {
        // 車両レイアウトのコンテナ
        const carLayout = document.createElement('div');
        carLayout.className = 'car-layout';
        carLayout.dataset.carIndex = carIndex;
        
        // 車両ヘッダー（運転手名＋座席数変更ボタンを横並び）
        const carHeader = document.createElement('div');
        carHeader.className = 'car-header';

        // 1行目：運転手名（車の名前。運転手を替えると替わる。決まっていなければ「運転手未定」）
        var carHeaderName = document.createElement('div');
        carHeaderName.className = 'car-header-name';
        Assignment._renderCarTitle(carHeaderName, car);
        carHeader.appendChild(carHeaderName);

        // 2行目：座席数変更ボタン
        var seatCountBtn = document.createElement('button');
        seatCountBtn.className = 'seat-count-change-btn';
        seatCountBtn.type = 'button';
        seatCountBtn.textContent = '座席数変更';
        seatCountBtn.addEventListener('click', (function(ci) {
            return function(e) { e.stopPropagation(); Assignment.openSeatCountModal(ci); };
        })(carIndex));
        carHeader.appendChild(seatCountBtn);

        carLayout.appendChild(carHeader);

        // 車両詳細情報（備考を赤字表示）
        if (car.notes) {
            const carInfo = document.createElement('div');
            carInfo.className = 'car-info car-notes-red';
            carInfo.textContent = car.notes;
            carLayout.appendChild(carInfo);
        }
        
        // 車両座席レイアウト
        const carSeatLayout = document.createElement('div');
        carSeatLayout.className = 'car-seat-layout';
        
        // 車の表現（上から見た図）を作成
        const carView = document.createElement('div');
        carView.className = 'car-top-view';
        
        // 前列：助手席（左）+ 運転席（右）を同じ行に並べる（右ハンドル車）
        const driverRow = document.createElement('div');
        driverRow.className = 'seat-row driver-row';

        // 助手席を左側に配置
        const frontCount = car.frontSeat || 0;
        for (let i = 0; i < frontCount; i++) {
            const seat = this.createSeat('助手席', i, carIndex);
            driverRow.appendChild(seat);
        }
        // 助手席ゼロの場合はスペーサーで運転席を右端に寄せる
        if (frontCount === 0) {
            const spacer = document.createElement('div');
            spacer.className = 'seat-spacer';
            driverRow.appendChild(spacer);
        }

        // 運転席を右側に配置
        const driverSeat = this.createDriverSeat(car.parent, carIndex);
        driverRow.appendChild(driverSeat);

        carView.appendChild(driverRow);
        
        // 中列
        if (car.middleSeat > 0) {
            const middleRow = document.createElement('div');
            middleRow.className = 'seat-row middle-row';
            
            for (let i = 0; i < car.middleSeat; i++) {
                const seat = this.createSeat('中列', i, carIndex);
                middleRow.appendChild(seat);
            }
            
            carView.appendChild(middleRow);
        }
        
        // 後列
        if (car.backSeat > 0) {
            const backRow = document.createElement('div');
            backRow.className = 'seat-row back-row';
            
            for (let i = 0; i < car.backSeat; i++) {
                const seat = this.createSeat('後列', i, carIndex);
                backRow.appendChild(seat);
            }
            
            carView.appendChild(backRow);
        }
        
        carSeatLayout.appendChild(carView);
        carLayout.appendChild(carSeatLayout);
        // 車の絵（まだ画面に付いていないので、大きさが分かる時点で描かれる。箱の大きさが変わるたびに描き直す）
        if (app.CarArt) app.CarArt.attach(carView);
        
        // 既存の配置データを反映
        var epNames = new Set((car.extraPassengers || []).map(function(ep) { return ep.name; }));
        const carAssignment = (matchedAssignment !== undefined)
            ? matchedAssignment
            : existingAssignments.find(a => String(a.carIndex) === String(carIndex));
        if (carAssignment && carAssignment.seats) {
            // 保存データの座席の種類・番号は誰でも書き込めるので、知らない値は使わない
            // （" などを含む値を querySelector に入れると例外で座席の画面が止まった。2026-12-17）
            const SEAT_TYPES = ['助手席', '中列', '後列'];
            Object.keys(carAssignment.seats).forEach(seatType => {
                if (SEAT_TYPES.indexOf(seatType) === -1 || !carAssignment.seats[seatType] || typeof carAssignment.seats[seatType] !== 'object') return;
                const seatIndices = Object.keys(carAssignment.seats[seatType]).filter(i => /^\d+$/.test(i));
                seatIndices.forEach(seatIndex => {
                    const person = carAssignment.seats[seatType][seatIndex];
                    if (person) {
                        const seat = carLayout.querySelector(`.seat[data-seat-type="${seatType}"][data-seat-index="${seatIndex}"]`);
                        if (seat) {
                            if (epNames.has(person)) seat.dataset.isExtraPassenger = 'true';
                            this.setSeatOccupant(seat, person);
                        }
                    }
                });
            });
        }

        // メンバー外乗員（兄弟児など）がまだ未配置なら、車提供で決めた席に座らせる。
        // 席が決まっていない（以前の登録）・その席がない・埋まっているときは空いている席（後列→中列→助手席）
        if (car.extraPassengers && car.extraPassengers.length > 0) {
            var alreadyInSeats = new Set();
            carLayout.querySelectorAll('.seat.filled[data-person]').forEach(function(s) {
                if (s.dataset.person) alreadyInSeats.add(s.dataset.person);
            });
            var self = this;
            var pending = car.extraPassengers.filter(function(ep) { return ep && ep.name && !alreadyInSeats.has(ep.name); });
            var placeAt = function(seat, ep) {
                seat.dataset.isExtraPassenger = 'true';
                self.setSeatOccupant(seat, ep.name);
            };
            pending = pending.filter(function(ep) {
                if (!ep.seatType || ['助手席', '中列', '後列'].indexOf(ep.seatType) === -1) return true;
                var seat = carLayout.querySelector('.seat[data-seat-type="' + ep.seatType + '"][data-seat-index="' + (parseInt(ep.seatIndex, 10) || 0) + '"]:not(.filled)');
                if (!seat) return true;
                placeAt(seat, ep);
                return false;
            });
            // 空き座席を後→中→前の順で収集
            var emptySeats = [];
            ['後列', '中列', '助手席'].forEach(function(type) {
                carLayout.querySelectorAll('.seat[data-seat-type="' + type + '"]:not(.filled)').forEach(function(s) {
                    emptySeats.push(s);
                });
            });
            pending.forEach(function(ep) {
                if (emptySeats.length > 0) placeAt(emptySeats.shift(), ep);
            });
        }

        return carLayout;
    };
    
    /**
     * 運転席を作成
     * @param {string} driverName - 運転者名（空なら「運転手未定」）
     * @param {number} carIndex - 車両インデックス
     * @returns {HTMLElement} 運転席要素
     */
    Assignment.createDriverSeat = function(driverName, carIndex) {
        const driverSeat = document.createElement('div');
        driverSeat.className = 'seat driver-seat';
        driverSeat.dataset.seatType = 'driver';
        driverSeat.dataset.seatIndex = '0';
        driverSeat.dataset.carIndex = carIndex;
        Assignment._fillDriverSeat(driverSeat, driverName);

        // タップ: キャンバスモードで人を選んでいれば運転席に置く。それ以外は運転手を選ぶ画面
        driverSeat.addEventListener('click', function(e) {
            e.stopPropagation();
            var c = Assignment._canvas;
            if (c && c.active && c.selected) {
                var name = c.selected;
                Assignment._clearCanvasSelection();
                if (Assignment._placeOnDriverSeat(carIndex, name)) {
                    Assignment.saveAssignments();
                    Assignment.updateMembersList();
                }
                return;
            }
            Assignment.editCarDriver(carIndex);
        });

        // ドラッグでほかの席・別の車の運転席・配置待ちへ（PC・スマホ）
        driverSeat.draggable = true;
        driverSeat.addEventListener('dragstart', this.handleDragStart.bind(this));
        driverSeat.addEventListener('dragend', function() { this.classList.remove('dragging'); });
        Assignment.initTouchDrag(driverSeat, function() {
            if (!driverSeat.dataset.person) return null;
            return { type: 'seat', name: driverSeat.dataset.person, fromCarIndex: driverSeat.dataset.carIndex, fromSeatType: 'driver', fromSeatIndex: '0' };
        });

        return driverSeat;
    };
    
    /**
     * 座席を作成
     * @param {string} seatType - 座席タイプ（助手席/中列/後列）
     * @param {number} seatIndex - 座席インデックス
     * @param {number} carIndex - 車両インデックス
     * @returns {HTMLElement} 座席要素
     */
    Assignment.createSeat = function(seatType, seatIndex, carIndex) {
        const seat = document.createElement('div');
        seat.className = 'seat';
        seat.dataset.seatType = seatType;
        seat.dataset.seatIndex = seatIndex;
        seat.dataset.carIndex = carIndex;
        
        const label = document.createElement('div');
        label.className = 'seat-label';
        label.textContent = `${seatType} ${seatIndex + 1}`;
        
        seat.appendChild(label);
        
        // 座席クリック時の処理（PCクリック・モバイルタップ両対応）
        seat.addEventListener('click', () => {
            // キャンバスモードでメンバー選択中：タップで直接配置
            var c = Assignment._canvas;
            if (c && c.active && c.selected) {
                var name = c.selected;
                if (Assignment._blockedByExtraPassenger(seat, name)) return;
                Assignment._clearCanvasSelection();
                delete seat.dataset.isExtraPassenger;
                Assignment.setSeatOccupant(seat, name);
                Assignment.saveAssignments();
                Assignment.updateMembersList();
                return;
            }
            if (seat.dataset.isExtraPassenger === 'true') {
                Assignment.openExtraPassengerModal(seat);
            } else {
                this.openSeatEditModal(seat);
            }
        });

        // HTML5ドラッグ（PC）
        seat.draggable = true;
        seat.addEventListener('dragstart', Assignment.handleDragStart.bind(Assignment));
        seat.addEventListener('dragend', function() { this.classList.remove('dragging'); });

        // タッチドラッグ（スマホ）
        Assignment.initTouchDrag(seat, function() {
            if (!seat.dataset.person) return null;
            return {
                type: 'seat',
                name: seat.dataset.person,
                fromCarIndex: seat.dataset.carIndex,
                fromSeatType: seat.dataset.seatType,
                fromSeatIndex: seat.dataset.seatIndex
            };
        });

        return seat;
    };
    
    /**
     * 座席に乗車メンバーを設定
     * @param {HTMLElement} seat - 座席要素
     * @param {string} personName - 乗車メンバー名
     */
    Assignment.setSeatOccupant = function(seat, personName) {
        // ドックからのドロップ・タップ配置は、既に埋まっている座席にも無条件で
        // 上書きしてしまう（座席同士の交換=handleSeatExchangeとは別経路のため）。
        // 元の乗員は次のupdateMembersList()でドックに戻るが、無言だと
        // 配置し忘れ・交代し忘れに気づけないため通知する。
        var previousOccupant = seat.dataset.person;
        if (previousOccupant && previousOccupant !== personName && UI && UI.showAlert) {
            UI.showAlert(previousOccupant + 'さんをこの座席から外し、' + personName + 'さんを配置しました');
        }

        seat.classList.add('filled');
        seat.dataset.person = personName;
        // メンバー外乗員かどうかは人で判定する（座席同士の入れ替え・ドラッグで
        // メンバー外乗員と選手が入れ替わっても、印が座席側に取り残されないように）
        if (Assignment._isExtraPassengerName(personName)) seat.dataset.isExtraPassenger = 'true';
        else delete seat.dataset.isExtraPassenger;

        // 既存の表示要素をクリア
        ['member-icon', 'seat-name-tag', 'seat-clear-btn', 'seat-absent-label', 'seat-outside-label'].forEach(function(cls) {
            var el = seat.querySelector('.' + cls);
            if (el) el.remove();
        });

        // メンバー情報を取得
        var member = app.Carpool.members.find(function(m) { return m.name === personName; });
        var displayName = member ? ((member.abbr != null && member.abbr !== '') ? member.abbr : member.name) : (personName.length > 4 ? personName.substring(0, 4) : personName);
        var gc = (member && member.role === 'player') ? Assignment.getGradeColor(member.grade) : null;

        // 学年色で座席背景を薄く色づけ（メンバー外乗員＝兄弟児などは車提供で決めた席なので紫の印）
        var isEP = seat.dataset.isExtraPassenger === 'true';
        seat.style.background = isEP ? '' : (gc ? Assignment._hexToRgba(gc, 0.12) : '');
        seat.classList.toggle('seat-extra', isEP);
        // 帯同指導者は名前の前に🧢
        seat.classList.toggle('seat-coach', !isEP && Assignment._isEventCoach(member));

        // × 解除ボタン（座席左上）。兄弟児などは外すとどの席にも出なくなるため付けない
        // （名前の変更・取り消しは席をタップした画面で行う）
        var clearBtn = document.createElement('button');
        clearBtn.className = 'seat-clear-btn';
        clearBtn.textContent = '×';
        clearBtn.title = '座席から外す';
        clearBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            Assignment.clearSeat(seat);
            Assignment.saveAssignments();
            Assignment.updateMembersList();
        });
        if (isEP) clearBtn.style.display = 'none';
        seat.insertBefore(clearBtn, seat.firstChild);

        // 名前タグ（丸なし、abbr優先）
        var nameTag = document.createElement('div');
        nameTag.className = 'seat-name-tag';
        nameTag.textContent = displayName;
        nameTag.title = personName;
        if (gc) nameTag.style.color = gc;
        seat.insertBefore(nameTag, clearBtn.nextSibling);

        // 割り当てた後に出欠が「不参加」になった人（座席には残る）に印を付ける
        var absent = Assignment._absentNameSet().has(personName);
        seat.classList.toggle('seat-absent', absent);
        if (absent) {
            var absentLabel = document.createElement('div');
            absentLabel.className = 'seat-absent-label';
            absentLabel.textContent = '不参加';
            seat.insertBefore(absentLabel, nameTag.nextSibling);
        }
        // 割り当てた後に対象でなくなったメンバー（帯同指導者から外れた監督・コーチ、出欠が未回答に戻った選手など）
        var outside = !absent && !isEP && Assignment._isOutsideEvent(personName);
        seat.classList.toggle('seat-outside', outside);
        if (outside) {
            var outsideLabel = document.createElement('div');
            outsideLabel.className = 'seat-outside-label';
            outsideLabel.textContent = '対象外';
            seat.insertBefore(outsideLabel, nameTag.nextSibling);
        }
    };

    /**
     * 座席にいるが、いまはこの予定の対象ではない人か（荷物・兄弟児などは対象外にしない）。
     * 名簿にない名前（メンバーから消した人など）も対象外にする（2026-12-17 ユーザーの判断「対象外と知らせる」。
     * 以前は名簿にない名前は何も知らせず座席に残っていた）。車提供で名前を入れた運転手は対象者に入っているので対象外にならない
     */
    Assignment._isOutsideEvent = function(name) {
        if (!name || name === '荷物') return false;
        // 名簿をまだ読み込んでいなければ決めない（全員が対象外に見えてしまう）
        if (!(app.Carpool.members || []).length) return false;
        if (!Assignment._memberByName(name) && Assignment._isExtraPassengerName(name)) return false;
        return !Assignment.getEventFilteredMembers().some(function(m) { return m.name === name; });
    };

    /**
     * 出欠が「不参加」の人と、出欠ページで参加者から外した人（attendanceRemoved。出欠表に戻した人は除く）の名前
     */
    Assignment._absentNameSet = function() {
        var attendance = app.Carpool.appData.attendance || [];
        var set = new Set(attendance.filter(function(a) {
            return a && a.status === 'absent';
        }).map(function(a) { return a.name; }));
        var listed = new Set(attendance.map(function(a) { return a && a.name; }));
        (app.Carpool.appData.attendanceRemoved || []).forEach(function(n) {
            if (n && !listed.has(n)) set.add(n);
        });
        return set;
    };

    /**
     * 割り当てた後に「不参加」になった人が座席に残っていれば、上部に知らせて外せるようにする。
     * 以前は座席に残ったまま何も表示されず、共有した割り当てにも載るため、運転手が来ない子を待つことがあった
     */
    Assignment.updateAbsentWarning = function() {
        Assignment._updateOutsideWarning();
        var names = [];
        document.querySelectorAll('.car-layout .seat.seat-absent[data-person]').forEach(function(seat) {
            if (names.indexOf(seat.dataset.person) === -1) names.push(seat.dataset.person);
        });
        var box = document.getElementById('seat-absent-warning');
        if (names.length === 0) {
            if (box) box.style.display = 'none';
            return;
        }
        if (!box) {
            box = document.createElement('div');
            box.id = 'seat-absent-warning';
            box.className = 'seat-absent-warning';
            var area = document.getElementById('assignment-work-area');
            if (area && area.parentNode) area.parentNode.insertBefore(box, area);
            else return;
        }
        box.innerHTML = '';
        var msg = document.createElement('span');
        msg.textContent = '⚠ 割り当てた後に「不参加」になった人（参加者から外した人を含む）が座席に残っています: ' + names.join('、');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'seat-absent-clear-btn';
        btn.textContent = '座席から外す';
        btn.addEventListener('click', function() {
            document.querySelectorAll('.car-layout .seat.seat-absent[data-person]').forEach(function(seat) {
                Assignment.clearSeat(seat);
            });
            Assignment.saveAssignments();
            Assignment.updateMembersList();
            Assignment.updateAbsentWarning();
            UI.showAlert(names.join('、') + 'さんを座席から外しました', 'success');
        });
        box.appendChild(msg);
        box.appendChild(btn);
        box.style.display = '';
    };

    /**
     * メンバー外乗員（車提供で登録した、メンバー名簿にいない同乗者）かどうか
     * @param {string} name
     * @returns {boolean}
     */
    /**
     * 兄弟児など（車提供で登録したメンバー外乗員）が座っている席に、ほかの人を置こうとしていれば知らせて true。
     * その席は車提供で決めた席なので、選手などは割り当てない
     */
    Assignment._blockedByExtraPassenger = function(seat, personName) {
        var occupant = seat && seat.dataset.person;
        if (!occupant || occupant === personName || seat.dataset.isExtraPassenger !== 'true') return false;
        if (UI && UI.showAlert) {
            UI.showAlert(occupant + 'さん（兄弟児など）の席です。ほかの空いている席に入れてください', 'warning');
        }
        return true;
    };

    /** 兄弟児などを配置待ちに戻そうとしたときの案内 */
    Assignment._extraPassengerMoveMessage = function(seat) {
        return (seat.dataset.person || '') + 'さん（兄弟児など）は配置待ちに戻せません。乗せないときは、車の提供の画面でその車の同乗者から外してください';
    };

    Assignment._isExtraPassengerName = function(name) {
        if (!name) return false;
        if ((app.Carpool.members || []).some(function(m) { return m.name === name; })) return false;
        return (app.Carpool.appData.carRegistrations || []).some(function(c) {
            return (c.extraPassengers || []).some(function(ep) { return ep.name === name; });
        });
    };

    /** hex色をrgba文字列に変換 */
    Assignment._hexToRgba = function(hex, alpha) {
        var r = parseInt(hex.slice(1, 3), 16);
        var g = parseInt(hex.slice(3, 5), 16);
        var b = parseInt(hex.slice(5, 7), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    };
    
    /**
     * 名前からイニシャルを取得
     * @param {string} name - 名前
     * @returns {string} イニシャル（最大2文字）
     */
    Assignment.getNameInitials = function(name) {
        if (!name) return '';
        
        // 名前を分割（空白または記号で区切る）
        const parts = name.split(/[\s\-_,\.]/);
        
        if (parts.length > 1) {
            // 複数の部分があれば、最初の部分の最初の文字と次の部分の最初の文字
            return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
        } else {
            // 単一の名前の場合は、最初の1〜2文字
            return name.substring(0, 2);
        }
    };
    
    /**
     * 提供タイプのラベルを取得
     * @param {string} type - 提供タイプ
     * @returns {string} ラベル
     */
    /**
     * 学年に対応する色を返す
     * @param {string|null} grade - 学年（'1'〜'6', '年少'等）
     * @returns {string|null} CSSカラー文字列
     */
    Assignment.getGradeColor = function(grade) {
        var colors = {
            '1': '#e74c3c',
            '2': '#e67e22',
            '3': '#27ae60',
            '4': '#16a085',
            '5': '#2980b9',
            '6': '#8e44ad',
            '年少': '#95a5a6',
            '年中': '#7f8c8d',
            '年長': '#636e72'
        };
        return colors[grade] || null;
    };

    Assignment.getProvideTypeLabel = function(type) {
        const types = {
            'both': '行き帰り可能',
            'no': '不可',
            'to': '行きのみ可能',
            'from': '帰りのみ可能'
        };
        
        return types[type] || type;
    };
    
    /**
     * メンバーリストを更新
     */
    Assignment.updateMembersList = function() {
        console.log('メンバーリストを更新しています...');
        
        const membersContainer = document.getElementById('members-container');
        if (!membersContainer) {
            console.log('メンバーコンテナが見つかりません');
            return;
        }
        
        membersContainer.innerHTML = '';

        // 対象者算出はgetEventFilteredMembersに一本化（欠席除外・自己出欠登録の保護者を含む）
        let filteredMembers = Assignment.getEventFilteredMembers();

        // 既に座席に配置されているメンバーを除外（ドライバー座席も含む）
        const assignedMembers = [];
        document.querySelectorAll('.seat.filled, .seat.driver-seat').forEach(seat => {
            if (seat.dataset.person) {
                assignedMembers.push(seat.dataset.person);
            }
        });

        // 名前の書き方の違い（空白など）は同じ人とみなす（運転席の「小川恵」と名簿の「小川 恵」）
        const assignedKeys = assignedMembers.map(app.Utils.normalizeName);
        filteredMembers = filteredMembers.filter(m =>
            !assignedKeys.includes(app.Utils.normalizeName(m.name))
        );
        
        // 重複排除（同じid/nameが複数ある場合）
        var seenKeys = new Set();
        filteredMembers = filteredMembers.filter(function(m) {
            var key = String(m.id || m.name);
            if (seenKeys.has(key)) return false;
            seenKeys.add(key);
            return true;
        });

        // 荷物アイテムを追加
        filteredMembers.push({
            id: 'luggage',
            name: '荷物',
            role: 'other'
        });
        
        console.log(`配置可能なメンバー数: ${filteredMembers.length}人`);
        
        // メンバーリストに表示
        if (filteredMembers.length === 0) {
            membersContainer.innerHTML = UI.createAlert('info', '配置可能なメンバーがいません。');
            return;
        }
        
        // 役割ごとに分類（帯同指導者が決まっていれば担当の人だけを「帯同指導者」に。
        // 担当でない監督・コーチ（子供が参加する保護者として乗る人）は保護者に入れる）
        const hasCoaches = app.Carpool.hasEventCoaches && app.Carpool.hasEventCoaches();
        const roleGroups = {
            coach: { title: hasCoaches ? '🧢 帯同指導者' : '監督・コーチ（帯同指導者が未定のため全員）', members: [] },
            player: { title: '選手', members: [] },
            parent: { title: '保護者', members: [] },
            other: { title: 'その他', members: [] }
        };

        filteredMembers.forEach(member => {
            if (Assignment._isEventCoach(member)) {
                roleGroups.coach.members.push(member);
            } else if (Assignment._isCoachRole(member.role)) {
                roleGroups.parent.members.push(member);
            } else if (member.role === 'player') {
                roleGroups.player.members.push(member);
            } else if (member.role !== 'other' && Assignment._isGuardianRole(member.role)) {
                // 父・母・役員（荷物などの 'other' は「その他」）
                roleGroups.parent.members.push(member);
            } else {
                roleGroups.other.members.push(member);
            }
        });

        // 選手を高学年順でソート
        var gradeOrderDesc = { '6': 0, '5': 1, '4': 2, '3': 3, '2': 4, '1': 5, '年長': 6, '年中': 7, '年少': 8 };
        roleGroups.player.members.sort(function(a, b) {
            var ga = gradeOrderDesc[a.grade] !== undefined ? gradeOrderDesc[a.grade] : 99;
            var gb = gradeOrderDesc[b.grade] !== undefined ? gradeOrderDesc[b.grade] : 99;
            return ga - gb;
        });

        // 各グループを表示
        Object.values(roleGroups).forEach(group => {
            if (group.members.length === 0) return;

            const groupHeader = document.createElement('h3');
            groupHeader.textContent = group.title;
            groupHeader.className = 'member-group-header';
            membersContainer.appendChild(groupHeader);

            const membersList = document.createElement('div');
            membersList.className = 'members-list';

            group.members.forEach(member => {
                const memberItem = this.createMemberItem(member);
                membersList.appendChild(memberItem);
            });

            membersContainer.appendChild(membersList);
        });
        
        console.log('メンバーリストの更新が完了しました');

        // キャンバスモードの選択状態を復元（再描画で選択ハイライトが消えるため）
        if (Assignment._canvas && Assignment._canvas.selected) {
            var selName = Assignment._canvas.selected;
            var selEl = Array.prototype.find.call(
                membersContainer.querySelectorAll('.member-item'),
                function(el) { return el.dataset.name === selName; }
            );
            if (selEl) selEl.classList.add('canvas-selected');
            else Assignment._clearCanvasSelection();
        }

        this.updateAbsentWarning();
        this.updateDriverWarning();
        this.updateStatsBar();
    };

    /**
     * 統計バーを更新（参加人数/座席数・配置済・空席・配置前）
     */
    Assignment.updateStatsBar = function() {
        var bars = [
            document.getElementById('assignment-stats-bar-fs'),
            document.getElementById('assignment-stats-bar-nav')
        ];
        if (!bars[0] && !bars[1]) return;

        // 運転手名セット・車両数
        var carRegistrations = app.Carpool.appData.carRegistrations || [];
        // 行き・帰りに分けているときは、いまの向きで走る車だけ
        var availableCars = carRegistrations.filter(function(c) { return c.canDrive !== 'no' && Assignment._shownCar(c); });
        var driverNames = new Set(availableCars.map(function(c) { return app.Utils.normalizeName(c.parent); }));
        var carCount = availableCars.length;

        // 参加人数 = 座席が要る人（出欠で「参加」の人・帯同指導者・運転を替わった車の持ち主など。運転する人を除く）。
        // 概要・車提供の「必要 N席」と同じ数え方。以前は参加する選手の保護者（出欠で答えていない人）まで数えていた
        // （2026-12-17 ユーザーの判断「保護者を外す」。保護者が乗るなら出欠で「参加」と答えれば数えられる）
        var needKeys = new Set(app.Carpool.seatNeeders().map(app.Utils.normalizeName));
        // 行き・帰りに分けているときは、いまの向きで走らない車の運転手も座席が要る
        if (Assignment._dir) {
            carRegistrations.forEach(function(c) {
                if (c.canDrive !== 'no' && !Assignment._shownCar(c) && c.parent) needKeys.add(app.Utils.normalizeName(c.parent));
            });
        }
        driverNames.forEach(function(k) { needKeys.delete(k); });
        var participantCount = needKeys.size;

        // 座席数 = 乗車可能な席（運転手席と、車提供で登録した兄弟児などが乗る席を除く。参加人数にも
        // 兄弟児などは入らないので、同じ基準で比べる）
        // ※ 旧データでは座席数が文字列のことがあり、+ で文字列連結されて「座席数 012」のように
        //   表示されていたため数値に変換する（Utils.carSeatTotal）
        var totalSeats = availableCars.reduce(function(sum, car) {
            return sum + Utils.carOpenSeats(car);
        }, 0);

        // 配置済（荷物・兄弟児などを除く）
        var assignedCount = 0;
        document.querySelectorAll('.seat.filled[data-person]').forEach(function(s) {
            if (s.dataset.person && s.dataset.person !== '荷物' && s.dataset.isExtraPassenger !== 'true') assignedCount++;
        });

        // 空席
        var emptyCount = totalSeats - assignedCount;
        if (emptyCount < 0) emptyCount = 0;

        // 配置前（配置待ちメンバーのうち荷物除く）
        var waitingCount = 0;
        document.querySelectorAll('#members-container .member-item').forEach(function(el) {
            if (el.dataset.memberId !== 'luggage' && el.dataset.memberName !== '荷物') waitingCount++;
        });

        var html =
            (Assignment._dir ? '<span class="stats-item stats-dir">' + (Assignment._dir === 'from' ? '帰り' : '行き') + '</span><span class="stats-sep">｜</span>' : '') +
            '<span class="stats-item"><span class="stats-label">車両</span><span class="stats-value">' + carCount + '</span></span>' +
            '<span class="stats-sep">｜</span>' +
            '<span class="stats-item"><span class="stats-label">参加人数</span><span class="stats-value">' + participantCount + '</span><span class="stats-label">/座席数</span><span class="stats-value">' + totalSeats + '</span></span>' +
            '<span class="stats-sep">｜</span>' +
            '<span class="stats-item"><span class="stats-label">配置済</span><span class="stats-value">' + assignedCount + '</span></span>' +
            '<span class="stats-sep">｜</span>' +
            '<span class="stats-item"><span class="stats-label">空席</span><span class="stats-value">' + emptyCount + '</span></span>' +
            '<span class="stats-sep">｜</span>' +
            '<span class="stats-item"><span class="stats-label">配置前</span><span class="stats-value">' + waitingCount + '</span></span>';

        bars.forEach(function(bar) { if (bar) bar.innerHTML = html; });
    };

    /**
     * メンバーアイテムを作成
     * @param {Object} member - メンバー情報
     * @returns {HTMLElement} メンバーアイテム要素
     */
    Assignment.createMemberItem = function(member) {
        const memberItem = document.createElement('div');
        memberItem.className = 'member-item';
        memberItem.classList.add(member.role || 'other');
        memberItem.dataset.memberId = member.id;
        memberItem.dataset.name = member.name;

        // 学年バッジ（選手のみ）
        var gc = (member.role === 'player') ? Assignment.getGradeColor(member.grade) : null;
        if (gc) {
            var badge = document.createElement('span');
            badge.className = 'grade-badge';
            badge.style.background = gc;
            badge.textContent = ['年少', '年中', '年長'].includes(member.grade) ? member.grade : member.grade + '年';
            memberItem.appendChild(badge);
        }

        // 座席の割り当てで運転手にしたことだけで加わっている人: 配置待ちから外せる
        if (Assignment._removableDrivers && Assignment._removableDrivers.has(member.name)) {
            var rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'member-remove-btn';
            rm.textContent = '×';
            rm.title = 'この予定の配置待ちから外す';
            rm.setAttribute('aria-label', member.name + 'さんをこの予定の配置待ちから外す');
            rm.addEventListener('click', function(e) {
                e.stopPropagation();
                Assignment.removeDriverPerson(member.name);
            });
            // ドラッグの始まりにしない
            rm.addEventListener('touchstart', function(e) { e.stopPropagation(); }, { passive: true });
            rm.addEventListener('mousedown', function(e) { e.stopPropagation(); });
            memberItem.appendChild(rm);
        }

        // 帯同指導者の印
        if (Assignment._isEventCoach(member)) {
            memberItem.classList.add('event-coach');
            var coachIcon = document.createElement('span');
            coachIcon.className = 'coach-icon';
            coachIcon.textContent = '🧢';
            coachIcon.title = '帯同指導者';
            memberItem.appendChild(coachIcon);
        }

        // 名前（略称優先、丸なし）
        const nameLabel = document.createElement('div');
        nameLabel.className = 'member-name';
        nameLabel.textContent = (member.abbr != null && member.abbr !== '') ? member.abbr : member.name;
        memberItem.appendChild(nameLabel);

        // キャンバスモード：タップで選択（→座席タップで配置）
        memberItem.addEventListener('click', function() {
            if (Assignment._canvas && Assignment._canvas.active) {
                Assignment.toggleCanvasSelect(member.name, memberItem);
            }
        });

        // HTML5ドラッグ（PC）
        memberItem.draggable = true;
        memberItem.addEventListener('dragstart', Assignment.handleDragStart.bind(Assignment));
        memberItem.addEventListener('dragend', function() { this.classList.remove('dragging'); });

        // タッチドラッグ（スマホ）— 関数クロージャで各アイテム固有のデータを保持
        Assignment.initTouchDrag(memberItem, (function(n) {
            return function() { return { type: 'member', name: n }; };
        })(member.name));

        return memberItem;
    };
    
    /**
     * ドラッグ開始ハンドラ
     * @param {DragEvent} e - ドラッグイベント
     */
    Assignment.handleDragStart = function(e) {
        var el = e.currentTarget;
        // キャンバスモード中：座席からのドラッグのみ無効（パン操作と衝突するため）。
        // メンバー帯からのドラッグは許可
        if (Assignment._canvas && Assignment._canvas.active && !el.classList.contains('member-item')) {
            e.preventDefault();
            return;
        }
        // 要素がメンバーアイテムの場合
        if (el.classList.contains('member-item')) {
            e.dataTransfer.setData('text/plain', el.dataset.name);
            e.dataTransfer.setData('application/json', JSON.stringify({
                type: 'member',
                name: el.dataset.name
            }));
            e.dataTransfer.effectAllowed = 'move';
            el.classList.add('dragging');
        }
        // 要素が座席の場合（人が設定されている場合のみ）
        else if (el.classList.contains('seat') && el.dataset.person) {
            e.dataTransfer.setData('text/plain', el.dataset.person);
            e.dataTransfer.setData('application/json', JSON.stringify({
                type: 'seat',
                name: el.dataset.person,
                fromCarIndex: el.dataset.carIndex,
                fromSeatType: el.dataset.seatType,
                fromSeatIndex: el.dataset.seatIndex
            }));
            e.dataTransfer.effectAllowed = 'move';
            el.classList.add('dragging');
        } else {
            e.preventDefault();
        }
    };
    
    /**
     * ドラッグ＆ドロップのセットアップ
     */
    Assignment.setupDragAndDrop = function() {
        console.log('ドラッグ＆ドロップをセットアップします...');
        
        // 全ての座席要素に対してイベントリスナーを設定
        const seats = document.querySelectorAll('.seat');

        seats.forEach(seat => {
            // 運転席: 運転できる人だけを置ける（座席・別の車の運転席・メンバー帯から）
            if (seat.classList.contains('driver-seat')) {
                seat.addEventListener('dragover', function(e) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    this.classList.add('dragover');
                });
                seat.addEventListener('dragleave', function() { this.classList.remove('dragover'); });
                seat.addEventListener('drop', function(e) {
                    e.preventDefault();
                    this.classList.remove('dragover');
                    var data = null;
                    try { data = JSON.parse(e.dataTransfer.getData('application/json')); } catch (err) { data = null; }
                    if (!data) {
                        var text = e.dataTransfer.getData('text/plain');
                        data = text ? { type: 'member', name: text } : null;
                    }
                    Assignment._dropOnDriverSeat(this, data);
                });
                return;
            }

            seat.addEventListener('dragover', function(e) {
                e.preventDefault(); // ドロップを許可
                e.dataTransfer.dropEffect = 'move';
                this.classList.add('dragover');
            });

            seat.addEventListener('dragleave', function(e) {
                this.classList.remove('dragover');
            });

            seat.addEventListener('drop', function(e) {
                e.preventDefault();
                this.classList.remove('dragover');

                // ドロップされたデータを取得
                const memberName = e.dataTransfer.getData('text/plain');

                try {
                    const jsonData = JSON.parse(e.dataTransfer.getData('application/json'));

                    // 座席データの場合は交換処理
                    if (jsonData.type === 'seat') {
                        Assignment.handleSeatExchange(
                            jsonData.fromCarIndex,
                            jsonData.fromSeatType,
                            jsonData.fromSeatIndex,
                            this.dataset.carIndex,
                            this.dataset.seatType,
                            this.dataset.seatIndex
                        );
                        // 座席移動後はメンバーリストを再描画（空席になった座席の人が一覧に戻る場合がある）
                        Assignment.updateMembersList();
                    } else {
                        // 新規配置（兄弟児などの席には置かない）
                        if (Assignment._blockedByExtraPassenger(this, memberName)) return;
                        Assignment.setSeatOccupant(this, memberName);
                        
                        // 配置データを保存
                        Assignment.saveAssignments();
                        
                        // 配置された人をリストから削除
                        Assignment.updateMembersList();
                    }
                } catch (e) {
                    console.error('ドロップデータの解析に失敗しました', e);
                    
                    // 単純に配置
                    if (Assignment._blockedByExtraPassenger(this, memberName)) return;
                    Assignment.setSeatOccupant(this, memberName);
                    
                    // 配置データを保存
                    Assignment.saveAssignments();
                    
                    // 配置された人をリストから削除
                    Assignment.updateMembersList();
                }
            });
        });
        
        console.log('ドラッグ＆ドロップのセットアップが完了しました（メンバーコンテナへのドロップはsetupEventListenersで設定）');
    };
    
    /**
     * 座席交換処理
     * @param {number} fromCarIndex - 元の車両インデックス
     * @param {string} fromSeatType - 元の座席タイプ
     * @param {number} fromSeatIndex - 元の座席インデックス
     * @param {number} toCarIndex - 先の車両インデックス
     * @param {string} toSeatType - 先の座席タイプ
     * @param {number} toSeatIndex - 先の座席インデックス
     */
    Assignment.handleSeatExchange = function(fromCarIndex, fromSeatType, fromSeatIndex, toCarIndex, toSeatType, toSeatIndex) {
        console.log(`座席交換: 車${fromCarIndex}の${fromSeatType}${fromSeatIndex} -> 車${toCarIndex}の${toSeatType}${toSeatIndex}`);
        
        // 元の座席と先の座席を取得
        const fromSeat = document.querySelector(`.seat[data-car-index="${fromCarIndex}"][data-seat-type="${fromSeatType}"][data-seat-index="${fromSeatIndex}"]`);
        const toSeat = document.querySelector(`.seat[data-car-index="${toCarIndex}"][data-seat-type="${toSeatType}"][data-seat-index="${toSeatIndex}"]`);
        
        if (!fromSeat || !toSeat) {
            console.error('座席要素が見つかりません');
            return;
        }
        if (fromSeat === toSeat) return;

        // 運転席がからむ移動・入れ替え（運転できる人だけが運転席に入る）
        if (fromSeat.classList.contains('driver-seat') || toSeat.classList.contains('driver-seat')) {
            Assignment._exchangeWithDriver(fromSeat, toSeat);
            return;
        }
        
        // 交換データの一時保存
        const fromPerson = fromSeat.dataset.person;
        const toPerson = toSeat.dataset.person;

        // 兄弟児など（車提供で登録したメンバー外乗員）は、登録した車から別の車へは移さない
        if (String(fromCarIndex) !== String(toCarIndex)) {
            var epMoving = [[fromSeat, fromPerson], [toSeat, toPerson]].filter(function(x) {
                return x[1] && x[0].dataset.isExtraPassenger === 'true';
            })[0];
            if (epMoving) {
                UI.showAlert(epMoving[1] + 'さん（兄弟児など）は車提供で登録した車に乗ります。ほかの車には移せません', 'warning');
                return;
            }
        }
        
        // 先に両方の座席を空けてから置き直す（埋まっている座席へ直接 setSeatOccupant すると
        // 「○○さんをこの座席から外し…」という上書き用の通知が出て、入れ替えなのに
        // 誰かが外されたように見えていた）
        if (fromPerson) this.clearSeat(fromSeat);
        if (toPerson) this.clearSeat(toSeat);
        if (fromPerson) this.setSeatOccupant(toSeat, fromPerson);
        if (toPerson) this.setSeatOccupant(fromSeat, toPerson);
        
        // 配置データを保存
        this.saveAssignments();
    };

    /**
     * 画像をダウンロードする（PC Chrome 対応フォールバック）
     */
    Assignment._downloadImage = function(blob, fileName) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function() { URL.revokeObjectURL(url); }, 2000);
    };

    /**
     * 全車両の座席割り当てを画像として出力
     * html2canvas でキャプチャし、Web Share API または直接ダウンロード
     */
    Assignment.exportAssignmentsAsImage = function() {
        console.log('画像エクスポートを開始します...');

        if (typeof html2canvas === 'undefined') {
            UI.showAlert('画像出力ライブラリを読み込み中です。少し待って再試行してください。');
            return;
        }

        var carsContainer = document.getElementById('cars-container');
        if (!carsContainer || carsContainer.children.length === 0) {
            UI.showAlert('車両情報が表示されていません。割り当てを保存してから再試行してください。');
            return;
        }

        // 処理中表示
        var exportBtn = document.getElementById('export-image');
        var origText = exportBtn ? exportBtn.textContent : '';
        if (exportBtn) { exportBtn.textContent = '生成中...'; exportBtn.disabled = true; }

        var event = Storage.getSelectedEvent();

        // 台数・行数に応じて画像サイズを決定（4台/行、5台目以降2行目）
        var carCount = carsContainer.children.length;
        var carsPerRow = Math.min(4, carCount);
        var numRows = Math.ceil(carCount / 4);
        var exportWidth = Math.max(960, carsPerRow * 360 + 48); // 3席の列（72px×3）と車の絵の左右の余白が収まる幅
        // ヘッダー+情報行の高さ + 車両行ごとの高さ
        var carRowHeight = 480; // 1行分の車両エリア高さ（目安）
        var headerHeight = 120; // ヘッダー・情報エリア高さ
        var exportHeight = headerHeight + carRowHeight * numRows;

        // エクスポート用ラッパー（画面外に配置）
        var wrap = document.createElement('div');
        wrap.style.cssText = 'position:absolute;top:0;left:-9999px;background:#fff;padding:14px 16px;font-family:sans-serif;box-sizing:border-box;width:' + exportWidth + 'px;min-height:' + exportHeight + 'px;overflow:visible;display:flex;flex-direction:column;';

        // ヘッダー（コンパクト）
        var header = document.createElement('div');
        header.style.cssText = 'margin-bottom:8px;padding-bottom:6px;border-bottom:2px solid #E8A200;display:flex;align-items:baseline;gap:12px;flex-shrink:0;';
        header.innerHTML = '<span style="font-size:15px;font-weight:bold;color:#E8A200;">FC尾島ジュニア　乗車割り当て</span>';
        wrap.appendChild(header);

        // イベント情報サマリー（コンパクト）
        if (event) {
            var infoSection = document.createElement('div');
            infoSection.style.cssText = 'background:#fffbef;border:1px solid #E8A200;border-radius:6px;padding:5px 10px;margin-bottom:8px;font-size:12px;color:#333;display:flex;flex-wrap:wrap;gap:2px 14px;flex-shrink:0;';

            var infoRows = [
                { label: '日時', value: Utils.formatDateForDisplay(event.date) + (event.startTime ? '　' + event.startTime + '〜' : '') },
                { label: 'イベント名', value: (event.title || '') + (Assignment._dir === 'from' ? '（帰り）' : Assignment._dir === 'to' ? '（行き）' : '') },
                { label: '集合時間', value: event.departureTime || '未設定' },
                { label: '集合場所', value: event.meetingPlace || '未設定' },
                { label: '会場', value: event.venue || '未設定' }
            ];

            // 当日参加する指導者: HUBで決めた帯同指導者。まだ決まっていなければ、運転手・座席にいる監督・コーチ
            // 出欠で「不参加」にした帯同指導者は載せない（以前は不参加の指導者も「参加指導者」に載っていた）
            var absentForImage = Assignment._absentNameSet();
            var coachNames = (app.Carpool.eventCoaches ? app.Carpool.eventCoaches() : []).map(function(m) { return m.name; })
                .filter(function(n) { return !absentForImage.has(n); });
            if (coachNames.length === 0) document.querySelectorAll('.seat.driver-seat, .seat.filled').forEach(function(s) {
                if (!s.dataset.person) return;
                var m = (app.Carpool.members || []).find(function(x) { return x.name === s.dataset.person; });
                if (m && (m.role === 'coach' || m.role === 'assist') && !coachNames.includes(m.name)) {
                    coachNames.push(m.name);
                }
            });
            // ドライバーシートから取得（coach/assistでなくても運転手に登録されているケース）
            if (coachNames.length === 0) {
                var filtered = Assignment.getEventFilteredMembers();
                coachNames = filtered.filter(function(m) { return m.role === 'coach' || m.role === 'assist'; }).map(function(m) { return m.name; });
            }
            infoRows.push({ label: '参加指導者', value: coachNames.length > 0 ? coachNames.join('、') : '未設定' });

            // 参加選手名（この予定の対象の選手で、不参加でない人。座席に置いたかどうかは問わない）
            // 以前は座席に置いた選手だけで、置いていない参加の選手が漏れ、割り当て後に不参加になった選手が載っていた
            var playerNames = [];
            Assignment.getEventFilteredMembers().forEach(function(m) {
                if (m.role === 'player' && playerNames.indexOf(m.name) === -1) playerNames.push(m.name);
            });
            infoRows.push({ label: '参加選手', value: playerNames.length > 0 ? playerNames.join('、') : '未設定' });

            infoRows.forEach(function(row) {
                var cell = document.createElement('div');
                // 参加選手は長くなるので折り返し・全幅表示
                if (row.label === '参加選手') {
                    cell.style.cssText = 'display:flex;gap:3px;white-space:normal;flex-wrap:wrap;width:100%;align-items:flex-start;';
                    cell.innerHTML = '<span style="color:#E8A200;font-weight:bold;white-space:nowrap;">' + row.label + ':</span><span style="word-break:break-all;flex:1;">' + UI.escapeHTML(String(row.value)) + '</span>';
                } else {
                    cell.style.cssText = 'display:flex;gap:3px;white-space:nowrap;';
                    cell.innerHTML = '<span style="color:#E8A200;font-weight:bold;">' + row.label + ':</span><span>' + UI.escapeHTML(String(row.value)) + '</span>';
                }
                infoSection.appendChild(cell);
            });
            wrap.appendChild(infoSection);
        }

        // コメント（コンパクト）
        var comment = app.Carpool.appData.comment || '';
        var commentTextarea = document.getElementById('assignment-comment');
        if (!comment && commentTextarea) comment = commentTextarea.value || '';
        if (comment) {
            var commentDiv = document.createElement('div');
            commentDiv.style.cssText = 'margin-bottom:6px;padding:5px 10px;background:#fff5f5;border:1px solid #dc3545;border-radius:6px;flex-shrink:0;';
            var commentLabel = document.createElement('span');
            commentLabel.style.cssText = 'font-size:11px;color:#dc3545;font-weight:bold;margin-right:4px;';
            commentLabel.textContent = 'コメント:';
            var commentText = document.createElement('span');
            commentText.style.cssText = 'font-size:12px;color:#dc3545;font-weight:bold;white-space:pre-wrap;';
            commentText.textContent = comment;
            commentDiv.appendChild(commentLabel);
            commentDiv.appendChild(commentText);
            wrap.appendChild(commentDiv);
        }

        // 実際の cars-container をクローン（4台/行でラップ）
        var carsClone = carsContainer.cloneNode(true);
        var carItemWidth = Math.floor((exportWidth - 32 - (carsPerRow - 1) * 12) / carsPerRow) - 2; // -2: 端数で4台目が次の行に折り返さないように
        carsClone.style.cssText = 'overflow:visible;max-height:none;height:auto;display:flex;flex-direction:row;flex-wrap:wrap;gap:12px;align-items:flex-start;';
        // 各car-layoutを指定幅で表示（box-sizing:border-boxでpadding込みの幅にする）
        carsClone.querySelectorAll('.car-layout').forEach(function(el) {
            el.style.flexShrink = '0';
            el.style.width = carItemWidth + 'px';
            el.style.marginBottom = '0';
            el.style.boxSizing = 'border-box';
            el.style.minWidth = '0';
            el.style.overflow = 'visible';
            el.style.height = 'auto';
        });
        // クローン内のコンテナ要素のスクロール制限を解除
        carsClone.querySelectorAll('.car-seat-layout, .car-top-view, .seat-row, .car-info').forEach(function(el) {
            el.style.overflow = 'visible';
            el.style.maxHeight = 'none';
            el.style.height = 'auto';
        });
        // car-top-viewの高さ制限解除（3列目の見切れ防止）
        carsClone.querySelectorAll('.car-top-view').forEach(function(el) {
            el.style.overflow = 'visible';
            el.style.maxHeight = 'none';
            el.style.height = 'auto';
            // 車の絵（左右のタイヤ・ミラーが箱の外にはみ出す）が切れないよう、左右に余白を取る。
            // 下はリアガラスの分（絵と同じ余白。以前の10pxだと最後の列がガラスに重なっていた）
            el.style.boxSizing = 'border-box';
            el.style.width = 'auto';
            el.style.maxWidth = 'none';
            el.style.margin = '0 4px';
            el.style.paddingTop = '45px';
            el.style.paddingLeft = '19px';
            el.style.paddingRight = '19px';
            el.style.paddingBottom = '39px';
        });
        // クローン内の不要なボタン類を非表示（座席数変更ボタン含む）
        carsClone.querySelectorAll('.seat-clear-btn, .seat-count-adjuster, .seat-count-change-btn').forEach(function(el) {
            el.style.display = 'none';
        });
        // 座席・アイコンをやや大きく
        carsClone.querySelectorAll('.seat').forEach(function(s) {
            s.style.minWidth = '72px';
            s.style.minHeight = '72px';
        });
        carsClone.querySelectorAll('.member-icon').forEach(function(ic) {
            ic.style.width = '44px';
            ic.style.height = '44px';
        });
        carsClone.querySelectorAll('.seat-name-tag').forEach(function(t) {
            t.style.fontSize = '12px';
            t.style.padding = '0 6px';
            t.style.whiteSpace = 'normal';
            t.style.wordBreak = 'break-all';
            t.style.overflow = 'visible';
            t.style.textOverflow = 'clip';
        });
        wrap.appendChild(carsClone);

        document.body.appendChild(wrap);
        // 書き出し用の複製は箱の大きさが違うので、車の絵を描き直す（複製した絵は元の大きさのまま）
        if (app.CarArt) carsClone.querySelectorAll('.car-top-view').forEach(function(b) { app.CarArt.attach(b, { inset: true }); });

        // 実際のラッパー高さを取得（コンテンツに合わせる）
        var actualHeight = wrap.scrollHeight || exportHeight;
        html2canvas(wrap, {
            scale: 2,
            useCORS: true,
            backgroundColor: '#ffffff',
            scrollX: 0,
            scrollY: 0,
            windowWidth: exportWidth,
            windowHeight: actualHeight,
            width: exportWidth,
            height: actualHeight
        }).then(function(canvas) {
            document.body.removeChild(wrap);
            if (exportBtn) { exportBtn.textContent = origText; exportBtn.disabled = false; }
            canvas.toBlob(function(blob) {
                var fileName = '乗車割り当て' + (event ? '_' + event.date : '') + '.png';

                // モバイルのWeb Share API（ファイル共有対応）を試みる
                var canShareFiles = false;
                try {
                    var testFile = new File([blob], fileName, { type: 'image/png' });
                    canShareFiles = !!(navigator.canShare && navigator.canShare({ files: [testFile] }));
                } catch (e) {}

                if (canShareFiles) {
                    var file = new File([blob], fileName, { type: 'image/png' });
                    navigator.share({ title: '乗車割り当て', files: [file] })
                        .catch(function(err) {
                            console.warn('share cancelled or failed:', err);
                            // share失敗時はダウンロードにフォールバック
                            Assignment._downloadImage(blob, fileName);
                        });
                } else {
                    // PC Chrome など：直接ダウンロード
                    Assignment._downloadImage(blob, fileName);
                }
            }, 'image/png');
        }).catch(function(err) {
            if (document.body.contains(wrap)) document.body.removeChild(wrap);
            if (exportBtn) { exportBtn.textContent = origText; exportBtn.disabled = false; }
            console.error('html2canvas エラー:', err);
            UI.showAlert('画像の生成に失敗しました。');
        });
    };

    // =============================================
    // メンバー外乗員 編集モーダル
    // =============================================
    Assignment.openExtraPassengerModal = function(seat) {
        var modal = document.getElementById('extra-passenger-modal');
        if (!modal) return;
        var nameEl = document.getElementById('ep-modal-name');
        if (nameEl) nameEl.textContent = seat.dataset.person || '';

        var editBtn = document.getElementById('ep-modal-edit');
        var deleteBtn = document.getElementById('ep-modal-delete');

        // クローン差し替えでリスナー重複防止
        if (editBtn) {
            var newEdit = editBtn.cloneNode(true);
            editBtn.parentNode.replaceChild(newEdit, editBtn);
            newEdit.addEventListener('click', function() {
                var newName = prompt('新しい名前を入力してください', seat.dataset.person || '');
                if (!newName || !newName.trim()) return;
                newName = newName.trim();
                var oldName = seat.dataset.person;
                // carRegistrationsのextraPassengersも更新
                var carIndex = parseInt(seat.dataset.carIndex);
                var cars = app.Carpool.appData.carRegistrations || [];
                var car = cars.filter(function(c) { return c.canDrive !== 'no'; })[carIndex];
                if (car && car.extraPassengers) {
                    car.extraPassengers.forEach(function(ep) {
                        if (ep.name === oldName) ep.name = newName;
                    });
                }
                seat.dataset.person = newName;
                // setSeatOccupantで表示更新
                Assignment.clearSeat(seat);
                seat.dataset.isExtraPassenger = 'true';
                Assignment.setSeatOccupant(seat, newName);
                Assignment.saveAssignments();
                app.Carpool.saveData();
                UI.closeModal('extra-passenger-modal');
            });
        }

        if (deleteBtn) {
            var newDelete = deleteBtn.cloneNode(true);
            deleteBtn.parentNode.replaceChild(newDelete, deleteBtn);
            newDelete.addEventListener('click', function() {
                var oldName = seat.dataset.person;
                var carIndex = parseInt(seat.dataset.carIndex);
                var cars = app.Carpool.appData.carRegistrations || [];
                var car = cars.filter(function(c) { return c.canDrive !== 'no'; })[carIndex];
                if (car && car.extraPassengers) {
                    car.extraPassengers = car.extraPassengers.filter(function(ep) { return ep.name !== oldName; });
                }
                Assignment.clearSeat(seat);
                Assignment.saveAssignments();
                app.Carpool.saveData();
                UI.closeModal('extra-passenger-modal');
            });
        }

        UI.openModal('extra-passenger-modal');
    };
})(window.FCOjima);

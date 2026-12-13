/**
 * FC尾島ジュニア - 会場管理
 */

window.FCOjima = window.FCOjima || {};
FCOjima.Hub = FCOjima.Hub || {};
FCOjima.Hub.Venues = FCOjima.Hub.Venues || {};

(function(app) {
    var Venues = app.Hub.Venues;
    var UI = app.UI;
    var Storage = app.Storage;

    /**
     * 会場を追加・編集・削除できるか（権限の設定の「会場」。初期値は管理者・監督・コーチ・役員）。
     * 以前は保護者にも追加・編集ボタンが表示され、保存すると画面上は成功表示なのに
     * サーバーへの書き込みは拒否され、再読み込みで消えていた
     */
    function canManage() {
        return !!(app.Auth && app.Auth.can && app.Auth.can('venues'));
    }
    Venues.canManage = canManage;

    function denyIfCannotManage() {
        if (canManage()) return false;
        UI.showAlert('会場の追加・編集・削除の権限がありません（権限の設定で変えられます）', 'warning');
        return true;
    }

    /**
     * 会場管理機能の初期化
     */
    Venues.init = function() {
        console.log('会場管理機能を初期化しています...');
        this.renderVenueList();
        this.setupEventListeners();
        console.log('会場管理機能の初期化が完了しました');
    };

    /**
     * 地図確認ボタンのリスナーを設定
     */
    Venues.setupMapListeners = function() {
        // 「地図を開いて住所を確認」ボタン
        var mapOpenBtn = document.getElementById('venue-map-open');
        if (mapOpenBtn) {
            mapOpenBtn.addEventListener('click', function() {
                var addr = (document.getElementById('venue-address') || {}).value || '';
                var mapsUrl = addr
                    ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr)
                    : 'https://www.google.com/maps/';
                window.open(mapsUrl, '_blank');
            });
        }
    };

    /**
     * イベントリスナーを設定
     */
    Venues.setupEventListeners = function() {
        if (Venues._listenersSetup) return;
        Venues._listenersSetup = true;
        Venues.setupMapListeners();

        var addBtn = document.getElementById('add-venue');
        if (addBtn) {
            addBtn.addEventListener('click', function() {
                Venues.openAddVenueModal();
            });
            if (!canManage()) addBtn.style.display = 'none';
        }

        var venueForm = document.getElementById('venue-form');
        if (venueForm) {
            venueForm.addEventListener('submit', function(e) {
                e.preventDefault();
                Venues.saveVenue();
            });
        }

        var cancelBtn = document.getElementById('cancel-venue');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', function() {
                UI.closeModal('venue-modal');
            });
        }

        var logsBtn = document.getElementById('venues-logs');
        if (logsBtn) {
            logsBtn.addEventListener('click', function() {
                app.Hub.openLogsModal('venues');
            });
        }

        var searchInput = document.getElementById('venue-search');
        if (searchInput) {
            searchInput.addEventListener('input', function() {
                Venues.filterVenues(this.value);
            });
        }
    };

    /**
     * 会場一覧をレンダリング（カード形式）
     */
    Venues.renderVenueList = function() {
        var venues = app.Hub.venues || [];
        var listEl = document.getElementById('venues-list');
        if (!listEl) return;

        if (venues.length === 0) {
            listEl.innerHTML = UI.createAlert('info', '登録された会場はありません。');
            return;
        }

        listEl.innerHTML = '';

        var isManager = canManage();

        venues.forEach(function(venue) {
            var card = document.createElement('div');
            card.className = 'venue-card';
            card.dataset.venueId = venue.id;
            card.dataset.venueName = venue.name || '';

            // 地図リンクを生成（住所ベース）
            var mapsQuery = app.Utils.encodeForOnclick(venue.address || venue.name || '');
            var mapsUrl = 'https://www.google.com/maps/search/?api=1&query=' + mapsQuery;
            var locationHtml = venue.address
                ? '<div class="venue-address">📍 ' + UI.escapeHTML(venue.address) + '</div>'
                : '';

            // 編集・削除ボタンは権限者のみ（会場の書き込みはFirestoreルール上マネージャー限定）

            card.innerHTML =
                '<div class="venue-card-header">' +
                    '<h3 class="venue-name">' + UI.escapeHTML(venue.name || '') + '</h3>' +
                '</div>' +
                '<div class="venue-card-body">' +
                    locationHtml +
                    (venue.notes ? '<div class="venue-notes">' + UI.escapeHTML(venue.notes) + '</div>' : '') +
                '</div>' +
                '<div class="venue-card-actions">' +
                    '<button type="button" class="secondary-button venue-act-map">地図を開く</button>' +
                    (isManager ? '<button type="button" class="secondary-button venue-act-edit">編集</button>' : '') +
                    (isManager ? '<button type="button" class="delete-button venue-act-del">削除</button>' : '') +
                '</div>';
            // 会場IDは名前などと違いエスケープせず onclick の文字列に入れていた（細工したIDで他の人の画面で実行された）。
            // ボタンの onclick をやめ、ここで直接つなぐ（IDは値のまま渡す）
            var vid = venue.id;
            var mapBtn = card.querySelector('.venue-act-map');
            if (mapBtn) mapBtn.addEventListener('click', function() { window.open(mapsUrl, '_blank'); });
            var editBtn = card.querySelector('.venue-act-edit');
            if (editBtn) editBtn.addEventListener('click', function() { app.Hub.Venues.editVenue(vid); });
            var delBtn = card.querySelector('.venue-act-del');
            if (delBtn) delBtn.addEventListener('click', function() { app.Hub.Venues.deleteVenue(vid); });

            listEl.appendChild(card);
        });
    };

    Venues.updateVenueList = Venues.renderVenueList;

    /**
     * 会場フィルタリング（名前のみ）
     */
    Venues.filterVenues = function(searchText) {
        var cards = document.querySelectorAll('.venue-card');
        var text = (searchText || '').toLowerCase();

        cards.forEach(function(card) {
            var name = (card.dataset.venueName || '').toLowerCase();
            card.style.display = (!text || name.includes(text)) ? '' : 'none';
        });
    };

    /**
     * 会場追加モーダルを開く
     */
    Venues.openAddVenueModal = function(venueId) {
        if (denyIfCannotManage()) return;
        var venues = app.Hub.venues || [];

        var titleEl = document.querySelector('#venue-modal h2');
        if (titleEl) titleEl.textContent = venueId ? '会場を編集' : '会場を追加';

        var form = document.getElementById('venue-form');
        if (form) form.reset();

        if (venueId) {
            var venue = venues.find(function(v) { return String(v.id) === String(venueId); });
            if (!venue) {
                console.warn('編集対象の会場が見つかりません: id=' + venueId);
                return; // モーダルを開かずに終了
            }
            form.setAttribute('data-venue-id', venue.id);
            document.getElementById('venue-name').value = venue.name || '';
            document.getElementById('venue-address').value = venue.address || '';
            document.getElementById('venue-notes').value = venue.notes || '';
        } else {
            if (form) form.removeAttribute('data-venue-id');
        }

        UI.openModal('venue-modal');
    };

    /**
     * 会場を保存
     */
    Venues.saveVenue = function() {
        if (denyIfCannotManage()) return;
        var venues = app.Hub.venues || [];
        var logs = app.Hub.logs || [];

        var name = document.getElementById('venue-name').value.trim();
        var address = document.getElementById('venue-address').value.trim();
        var notes = document.getElementById('venue-notes').value.trim();

        if (!name) {
            UI.showAlert('会場名は必須です', 'warning');
            return;
        }

        var form = document.getElementById('venue-form');
        var venueFormId = form ? form.getAttribute('data-venue-id') : null;
        var currentUser = (app.Auth && app.Auth.getDisplayName) ? app.Auth.getDisplayName() : 'システム';

        // 予定は会場を名前で参照する（地図・天気の住所もそこから引く）ため、同じ名前の会場が
        // 2つあるとどちらの住所が使われるか分からない
        var sameName = venues.find(function(v) {
            return String(v.id) !== String(venueFormId) && (v.name || '').trim() === name;
        });
        if (sameName) {
            UI.showAlert('「' + name + '」という会場はすでに登録されています。別の名前にしてください', 'warning', 5000);
            return;
        }

        if (venueFormId) {
            var index = venues.findIndex(function(v) { return String(v.id) === String(venueFormId); });
            if (index !== -1) {
                var orig = venues[index];
                venues[index] = { id: orig.id, name: name, address: address, notes: notes, createdBy: orig.createdBy || currentUser };
                app.Hub.venues = venues; // 編集後もapp.Hub.venuesを最新状態に保つ
                app.Hub.logs = Storage.addLog('venues', '会場更新', '「' + name + '」', logs);
                if (orig.name && orig.name !== name) Venues._renameInEvents(orig.name, name);
            }
        } else {
            // タイムスタンプIDで採番（parseInt(最大値)+1 方式はFirestoreの英数字IDが
            // 0扱いになり既存IDと衝突するため廃止）
            var newId = Date.now();
            venues.push({ id: newId, name: name, address: address, notes: notes, createdBy: currentUser });
            app.Hub.venues = venues;
            app.Hub.logs = Storage.addLog('venues', '会場追加', '「' + name + '」', logs);
        }

        Storage.saveVenues(venues);
        this.renderVenueList();

        UI.closeModal('venue-modal');
        if (form) {
            form.reset();
            form.removeAttribute('data-venue-id');
        }
        UI.showAlert('会場を保存しました', 'success');
    };

    /**
     * 会場名を変えたとき、その会場を使っている予定の会場名・集合場所も揃える（確認あり）。
     * 予定は会場を名前で持っているため、名前だけ変わると予定側から会場の住所が引けなくなり、
     * 地図が旧名での検索になる・天気が住所で取れなくなる
     */
    Venues._renameInEvents = function(oldName, newName) {
        var events = app.Hub.events || [];
        var targets = events.filter(function(ev) { return ev.venue === oldName || ev.meetingPlace === oldName; });
        if (targets.length === 0) return;
        // 会場の権限だけで予定の権限がない人が変えると、予定の保存がサーバーで拒否されて
        // 「保存に失敗しました」と出るうえ、手元の予定だけ名前が変わった状態になる。
        // 予定を直せる人にだけ聞き、それ以外は予定を直せる人に頼むよう伝える
        if (!(app.Auth && app.Auth.can && app.Auth.can('events'))) {
            UI.showAlert('「' + oldName + '」を使っている予定が' + targets.length + '件あります。予定の会場名は、予定を編集できる人に直してもらってください', 'info', 8000);
            return;
        }
        if (!UI.showConfirm('「' + oldName + '」を会場・集合場所にしている予定が' + targets.length + '件あります。\n予定の会場名も「' + newName + '」に変更しますか？')) return;
        targets.forEach(function(ev) {
            if (ev.venue === oldName) ev.venue = newName;
            if (ev.meetingPlace === oldName) ev.meetingPlace = newName;
        });
        Storage.saveEvents(events);
        if (app.Hub.Calendar) {
            if (app.Hub.Calendar.renderCalendar) app.Hub.Calendar.renderCalendar();
            if (app.Hub.Calendar.renderEventsList) app.Hub.Calendar.renderEventsList();
        }
    };

    /**
     * 会場編集
     */
    Venues.editVenue = function(venueId) {
        this.openAddVenueModal(venueId);
    };

    /**
     * 会場削除（権限チェック）
     */
    Venues.deleteVenue = function(venueId) {
        var venues = app.Hub.venues || [];
        var venue = venues.find(function(v) { return String(v.id) === String(venueId); });
        if (!venue) return;

        if (denyIfCannotManage()) return;

        if (!UI.showConfirm('会場「' + venue.name + '」を削除してもよろしいですか？')) return;

        app.Hub.logs = Storage.addLog('venues', '会場削除', '「' + venue.name + '」', app.Hub.logs || []);
        app.Hub.venues = venues.filter(function(v) { return String(v.id) !== String(venueId); });
        Storage.saveVenues(app.Hub.venues);
        this.renderVenueList();
        UI.showAlert('会場を削除しました', 'success');
    };

    /**
     * 会場選択モーダルを開く（イベント作成時）
     * @param {string|Function} target - 'venue' または 'meeting'。関数なら選んだ会場の名前を渡す（予定をまとめて追加の各行）
     */
    Venues.openVenueSelect = function(target) {
        var venues = app.Hub.venues || [];
        var selectList = document.getElementById('venue-select-list');
        if (!selectList) return;

        selectList.innerHTML = '';

        if (venues.length === 0) {
            selectList.innerHTML = UI.createAlert('info', '登録されている会場はありません。');
        } else {
            var sorted = venues.slice().sort(function(a, b) { return (a.name || '').localeCompare(b.name || '', 'ja'); });

            sorted.forEach(function(venue) {
                var item = document.createElement('div');
                item.className = 'list-item';
                item.textContent = venue.name;

                item.addEventListener('click', function() {
                    if (typeof target === 'function') {
                        target(venue.name);
                    } else if (target === 'venue') {
                        var el = document.getElementById('event-venue');
                        if (el) el.value = venue.name;
                    } else if (target === 'meeting') {
                        var el = document.getElementById('event-meeting-place');
                        if (el) el.value = venue.name;
                    }
                    UI.closeModal('venue-select-modal');
                });

                selectList.appendChild(item);
            });
        }

        // まとめて追加の画面（あとから body に足すモーダル）より上に出す
        var modal = document.getElementById('venue-select-modal');
        if (modal) modal.style.zIndex = typeof target === 'function' ? '1050' : '';
        UI.openModal('venue-select-modal');
    };

})(window.FCOjima);

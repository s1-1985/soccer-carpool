/**
 * FC尾島ジュニア - ユーティリティ関数
 * 共通で使用するユーティリティ関数の集まり
 */

// 名前空間の確保
window.FCOjima = window.FCOjima || {};
FCOjima.Utils = FCOjima.Utils || {};

// ユーティリティモジュール
(function() {
    // 名前空間のショートカット
    const Utils = FCOjima.Utils;
    
    /**
     * 日付をYYYY-MM-DD形式にフォーマット
     * @param {Date} date - 日付オブジェクト
     * @returns {string} YYYY-MM-DD形式の日付文字列
     */
    Utils.formatDate = function(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return year + '-' + month + '-' + day;
    };
    
    /**
     * 日付を人間が読みやすい形式にフォーマット
     * @param {string} dateString - YYYY-MM-DD形式の日付文字列
     * @returns {string} 「YYYY年MM月DD日(曜日)」形式の日付文字列
     */
    Utils.formatDateForDisplay = function(dateString) {
        if (!dateString) return '-';
        // YYYY-MM-DD は new Date() だとUTCの0時として解釈され、日本より西の時差の端末
        // （海外滞在中など）では前日の日付・曜日になるため、端末のローカル日付として解釈する
        const s = String(dateString);
        const date = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00') : new Date(s);
        // 日付として解釈できない値はそのまま返さない（HTMLに埋め込まれる箇所があるため）
        if (isNaN(date.getTime())) return /^[0-9\/\-:. ]+$/.test(s) ? s : '-';
        const year = date.getFullYear();
        const month = date.getMonth() + 1;
        const day = date.getDate();
        const dayOfWeek = ['日', '月', '火', '水', '木', '金', '土'][date.getDay()];

        return year + '年' + month + '月' + day + '日(' + dayOfWeek + ')';
    };
    
    /**
     * イベントタイプのラベルを取得
     * @param {string} type - イベントタイプ識別子
     * @returns {string} 表示用ラベル
     */
    Utils.getEventTypeLabel = function(type) {
        const types = {
            'game': '試合',
            'practice': '練習',
            'nighter': 'ナイター',
            'event': 'イベント',
            'other': 'その他'  // 後方互換
        };
        return types[type] || type;
    };
    
    /**
     * 学年ラベルを取得
     * @param {string} grade - 学年識別子
     * @returns {string} 表示用ラベル
     */
    Utils.getGradeLabel = function(grade) {
        if (!grade) return '-';
        if (grade === '年少' || grade === '年中' || grade === '年長') {
            return grade;
        }
        return grade + '年';
    };
    
    /**
     * 生年月日から学年を計算
     * @param {string} birthDate - YYYY-MM-DD形式の生年月日
     * @returns {string} 学年識別子
     */
    Utils.calculateGrade = function(birthDate) {
        const today = new Date();
        // YYYY-MM-DD を端末のローカル日付として解釈（UTC解釈だと4/1生まれ等の境界で学年がずれうる）
        const birth = /^\d{4}-\d{2}-\d{2}$/.test(String(birthDate)) ? new Date(birthDate + 'T00:00:00') : new Date(birthDate);
        
        // 日本の学年制度は4月1日開始
        const schoolYearStartMonth = 3; // 0-indexedで3が4月
        const schoolYearStartDay = 1;
        
        // 現在の学年年度の開始日を計算
        let currentSchoolYearStart = new Date(today.getFullYear(), schoolYearStartMonth, schoolYearStartDay);
        
        // 今日が4月1日より前なら、前年度が現在の学年年度
        if (today < currentSchoolYearStart) {
            currentSchoolYearStart.setFullYear(currentSchoolYearStart.getFullYear() - 1);
        }
        
        // 生まれた年を取得
        const birthYear = birth.getFullYear();
        
        // 生まれた月日が4月2日以降なら次の年度扱い
        const isAfterSchoolYearStart = 
            birth.getMonth() > schoolYearStartMonth || 
            (birth.getMonth() === schoolYearStartMonth && birth.getDate() > schoolYearStartDay);
        
        // 小学校入学年度を計算（生まれた年から6年後、ただし4月2日以降生まれは7年後）
        const elementarySchoolEntryYear = birthYear + (isAfterSchoolYearStart ? 7 : 6);
        
        // 今年の4月1日時点での学年を計算
        const currentSchoolYear = currentSchoolYearStart.getFullYear();
        
        // 学年を算出
        const gradeOffset = currentSchoolYear - elementarySchoolEntryYear;
        
        // 学年を決定
        if (gradeOffset < -3) {
            return null; // まだ集団教育の年齢に達していない
        } else if (gradeOffset === -3) {
            return '年少'; // 3歳児
        } else if (gradeOffset === -2) {
            return '年中'; // 4歳児
        } else if (gradeOffset === -1) {
            return '年長'; // 5歳児
        } else if (gradeOffset >= 0 && gradeOffset <= 5) {
            return String(gradeOffset + 1); // 小学1年〜6年
        } else {
            return null; // 小学生を超える年齢
        }
    };
    
    /**
     * 小学校を卒業した年齢（中学1年以上）かどうか。
     * calculateGrade は「未就学で年少未満」「生年月日が不正」でも null を返すため、
     * null だけで卒団判定すると、生年月日の入力ミスや未就学の兄弟を登録した選手まで
     * 自動卒団（削除）されてしまう。卒団判定には必ずこちらを使う。
     * @param {string} birthDate - YYYY-MM-DD形式の生年月日
     * @returns {boolean}
     */
    Utils.isGraduated = function(birthDate) {
        if (!birthDate) return false;
        const birth = /^\d{4}-\d{2}-\d{2}$/.test(String(birthDate)) ? new Date(birthDate + 'T00:00:00') : new Date(birthDate);
        if (isNaN(birth.getTime())) return false;
        const today = new Date();
        let schoolYear = today.getFullYear();
        if (today < new Date(today.getFullYear(), 3, 1)) schoolYear -= 1;
        const afterApr1 = birth.getMonth() > 3 || (birth.getMonth() === 3 && birth.getDate() > 1);
        const entryYear = birth.getFullYear() + (afterApr1 ? 7 : 6);
        return schoolYear - entryYear > 5;
    };

    /**
     * 配列をシャッフル（ランダム化）
     * @param {Array} array - シャッフルする配列
     * @returns {Array} シャッフルされた新しい配列
     */
    Utils.shuffleArray = function(array) {
        const newArray = array.slice();
        for (let i = newArray.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = newArray[i];
            newArray[i] = newArray[j];
            newArray[j] = temp;
        }
        return newArray;
    };
    
    /**
     * 指定されたURLを新しいタブで開く
     * @param {string} url - 開くURL
     */
    Utils.openNewTab = function(url) {
        window.open(url, '_blank');
    };
    
    /**
     * テキストをクリップボードにコピー
     * @param {string} text - コピーするテキスト
     * @returns {boolean} コピー成功したかどうか
     */
    Utils.copyToClipboard = function(text) {
        // 新しい実装（navigator.clipboard APIが使用可能な場合はそちらを優先）
        if (navigator.clipboard && window.isSecureContext) {
            // 非同期のため結果を待たずに true を返す（呼び出し側は「コピーしました」と表示する）。
            // 以前は失敗しても何も出ず、コピーされていないのに貼り付けようとして困っていた。
            // 失敗したら従来方式で再試行し、それでもだめなら失敗を表示し直す
            navigator.clipboard.writeText(text)
                .then(function() {
                    console.log('テキストをクリップボードにコピーしました');
                })
                .catch(function(err) {
                    console.error('クリップボードへのコピーに失敗しました', err);
                    if (!legacyCopy(text) && FCOjima.UI && FCOjima.UI.showAlert) {
                        FCOjima.UI.showAlert('クリップボードへのコピーに失敗しました。もう一度お試しください', 'error', 6000);
                    }
                });
            return true;
        }
        return legacyCopy(text);
    };

    /** 従来方式のコピー（execCommand）。成功したら true */
    function legacyCopy(text) {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.setAttribute('readonly', '');   // iOSでキーボードが出ないように
        textArea.style.position = 'fixed';  // スクロールを防止
        textArea.style.opacity = '0';       // 非表示に
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try { textArea.setSelectionRange(0, text.length); } catch (e) {}

        try {
            return document.execCommand('copy');
        } catch (err) {
            console.error('クリップボードへのコピーに失敗しました', err);
            return false;
        } finally {
            document.body.removeChild(textArea);
        }
    }
    
    /**
     * LINEで共有（モバイルのみ）
     * @param {string} message - 共有するメッセージ
     * @returns {boolean} 共有処理が開始されたかどうか
     */
    Utils.shareViaLINE = function(message) {
        if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
            const encodedMessage = encodeURIComponent(message);
            // window.open()を使用してユーザーブロックを回避
            window.open('https://line.me/R/msg/text/?' + encodedMessage, '_blank');
            console.log('LINEで共有を開始しました');
            return true;
        } else {
            console.log('このデバイスではLINE共有がサポートされていません');
            return false;
        }
    };
    
    /**
     * 日付の差分を計算（日数）
     * @param {string|Date} date1 - 日付1
     * @param {string|Date} date2 - 日付2
     * @returns {number} 日数の差
     */
    Utils.dateDiffInDays = function(date1, date2) {
        // 日付オブジェクトに変換
        const d1 = date1 instanceof Date ? date1 : new Date(date1);
        const d2 = date2 instanceof Date ? date2 : new Date(date2);
        
        // 時間部分を無視して日付のみで計算
        const utc1 = Date.UTC(d1.getFullYear(), d1.getMonth(), d1.getDate());
        const utc2 = Date.UTC(d2.getFullYear(), d2.getMonth(), d2.getDate());
        
        const MS_PER_DAY = 1000 * 60 * 60 * 24;
        return Math.floor((utc2 - utc1) / MS_PER_DAY);
    };
    
    /**
     * 日付が範囲内にあるか確認
     * @param {string|Date} date - 確認する日付
     * @param {string|Date} startDate - 開始日
     * @param {string|Date} endDate - 終了日
     * @returns {boolean} 範囲内にあるか
     */
    Utils.isDateInRange = function(date, startDate, endDate) {
        // 日付オブジェクトに変換
        const d = date instanceof Date ? date : new Date(date);
        const start = startDate instanceof Date ? startDate : new Date(startDate);
        const end = endDate instanceof Date ? endDate : new Date(endDate);
        
        // 時間部分を無視して日付のみで比較
        d.setHours(0, 0, 0, 0);
        start.setHours(0, 0, 0, 0);
        end.setHours(0, 0, 0, 0);
        
        return d >= start && d <= end;
    };
    
    /**
     * 日付に日数を加算
     * @param {string|Date} date - 元の日付
     * @param {number} days - 加算する日数
     * @returns {Date} 加算後の日付
     */
    Utils.addDays = function(date, days) {
        const result = date instanceof Date ? new Date(date) : new Date(date);
        result.setDate(result.getDate() + days);
        return result;
    };
    
    /**
     * URLパラメータを取得
     * @param {string} name - パラメータ名
     * @returns {string|null} パラメータの値
     */
    Utils.getUrlParameter = function(name) {
        const urlParams = new URLSearchParams(window.location.search);
        return urlParams.get(name);
    };
    
    /**
     * オブジェクトを深くコピー
     * @param {Object} obj - コピーするオブジェクト
     * @returns {Object} コピーされたオブジェクト
     */
    Utils.deepCopy = function(obj) {
        return JSON.parse(JSON.stringify(obj));
    };
    
    /**
     * 文字列が数値かどうか
     * @param {string} str - 確認する文字列
     * @returns {boolean} 数値かどうか
     */
    Utils.isNumeric = function(str) {
        if (typeof str !== "string") return false;
        return !isNaN(str) && !isNaN(parseFloat(str));
    };
    
    /**
     * URLのクエリ値としてエンコードし、onclick="window.open('…')" の中に
     * そのまま埋め込めるようにする。encodeURIComponent は ' をエンコードしないため、
     * 「Let'sフットサル」のような会場名・住所だと onclick の文字列が途中で閉じて
     * 「地図を開く」ボタンが動かなかった
     * @param {string} value
     * @returns {string}
     */
    Utils.encodeForOnclick = function(value) {
        return encodeURIComponent(value == null ? '' : String(value)).replace(/'/g, '%27');
    };

    /**
     * Google Mapリンクを生成
     * @param {string} address - 住所
     * @param {string} label - ラベル
     * @returns {string} Google MapのURL
     */
    Utils.createMapUrl = function(address, label = '') {
        if (!address) return '';
        
        const encodedAddress = Utils.encodeForOnclick(address);
        let mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodedAddress}`;
        
        if (label) {
            mapUrl += `&query_place_id=${encodeURIComponent(label)}`;
        }
        
        return mapUrl;
    };
    
    /**
     * Map表示ボタンを生成
     * @param {string} address - 住所
     * @param {string} buttonText - ボタンテキスト
     * @returns {string} ボタンのHTML
     */
    Utils.createMapButton = function(address, buttonText = 'Google Mapで開く') {
        if (!address) return '';

        const mapUrl = Utils.createMapUrl(address);
        return `<button type="button" class="map-button" onclick="window.open('${mapUrl}', '_blank')">${buttonText}</button>`;
    };

    /**
     * 氏名照合用の正規化。空白（半角・全角・タブ）をすべて除去し、NFKCで
     * 全角英数・半角カナ等の表記揺れも吸収する。
     * usersドキュメントの氏名は本人入力（例:「曽根　靖弘」全角スペース入り）、
     * メンバー名は管理者入力（例:「曽根靖弘」）で空白の有無が一致しないことがあるため。
     */
    Utils.normalizeName = function(name) {
        if (!name) return '';
        var s = String(name);
        if (String.prototype.normalize) s = s.normalize('NFKC');
        return s.replace(/[\s　]+/g, '');
    };

    /**
     * ユーザー/保護者の子供IDを解決する。
     * usersコレクションのchildrenIdsは登録申請時点のスナップショットで、その後
     * 「メンバー」タブで保護者メンバーのchildrenIdsを編集しても同期されない
     * （別々のドキュメントのため）。メンバー側を正とする方針により、氏名が一致する
     * 保護者メンバーが見つかればそちらのchildrenIdsを優先する。
     *
     * 照合は正規化した氏名（空白除去）で行う。usersドキュメントの氏名に全角スペースが
     * 入っているとメンバー名と完全一致せず、古いスナップショット（メンバー再登録で
     * IDが振り直された後は別人を指すことがある）へフォールバックして誤った子供が
     * 表示されるバグがあった（2026-07-19実機報告: 曽根さんの子が高阪姓の選手と表示）。
     * 氏名で当たらない場合はフリガナ（kana）でも照合する。
     * father/mother以外の役割（役員等）で登録された保護者メンバーも対象に含める。
     * @param {{name: string, kana?: string, childrenIds?: Array}} userLike - name必須のユーザー/プロフィールオブジェクト
     * @param {Array} members - FCOjima.Hub.members相当のメンバー一覧
     * @returns {Array} 解決済みchildrenIds
     */
    /**
     * childrenIdsのID→選手メンバー解決。
     * 過去のID採番バグ（連番衝突）でIDが重複している場合に備え、
     * 選手(role==='player')を優先して返す
     */
    Utils.findChildMemberById = function(members, cid) {
        var list = members || [];
        var player = list.find(function(m) {
            return m.role === 'player' && String(m.id) === String(cid);
        });
        if (player) return player;
        return list.find(function(m) { return String(m.id) === String(cid); }) || null;
    };

    Utils.resolveChildrenIds = function(userLike, members) {
        if (!userLike) return [];
        var list = members || [];
        var nName = Utils.normalizeName(userLike.name);
        var nKana = Utils.normalizeName(userLike.kana);

        // 選手以外（＝保護者になり得るメンバー）から氏名一致→カナ一致の順で探す。
        // father/mother を優先し、見つからなければ他役割（役員等で登録された保護者）も許容
        function findBy(matcher) {
            var hit = list.find(function(m) {
                return (m.role === 'father' || m.role === 'mother') && matcher(m);
            });
            if (hit) return hit;
            return list.find(function(m) {
                return m.role !== 'player' && m.childrenIds && m.childrenIds.length > 0 && matcher(m);
            });
        }

        var parentMember = null;
        if (nName) {
            parentMember = findBy(function(m) { return Utils.normalizeName(m.name) === nName; });
        }
        if (!parentMember && nKana) {
            parentMember = findBy(function(m) { return Utils.normalizeName(m.kana) === nKana; });
        }
        if (parentMember) return parentMember.childrenIds || [];

        // フォールバック（登録時スナップショット）。メンバー再登録でIDが振り直されると
        // 旧IDが別人（選手以外含む）を指すことがあるため、選手として実在するIDのみ残す
        var ids = (userLike.childrenIds || []).filter(function(cid) {
            return list.some(function(m) {
                return m.role === 'player' && String(m.id) === String(cid);
            });
        }).map(String);
        // 登録時に入力された子供の氏名（childrenNames）でも照合する（承認時に管理者が
        // 照合しなかった場合や、承認後に選手が登録された場合でも子供が見つかるように）。
        // 管理者が承認時に照合した場合（childrenLinked）はその結果を優先し、自動照合しない
        if (!userLike.childrenLinked) (userLike.childrenNames || []).forEach(function(n) {
            var m = Utils.matchPlayerByName(list, n);
            if (m && ids.indexOf(String(m.id)) === -1) ids.push(String(m.id));
        });
        return ids;
    };

    /**
     * 入力された氏名に一致する選手を返す（空白・全角半角・ひらがな/カタカナの違いは無視。
     * 氏名またはフリガナと一致）。一致する選手が複数いる場合は判断できないため null
     * @param {Array} members
     * @param {string} name
     * @returns {Object|null}
     */
    Utils.matchPlayerByName = function(members, name) {
        var key = Utils.normalizeNameLoose(name);
        if (!key) return null;
        var hits = (members || []).filter(function(m) {
            return m.role === 'player' &&
                (Utils.normalizeNameLoose(m.name) === key || (m.kana && Utils.normalizeNameLoose(m.kana) === key));
        });
        return hits.length === 1 ? hits[0] : null;
    };

    /** normalizeName に加えて、ひらがなをカタカナに揃える（読みでの照合用） */
    Utils.normalizeNameLoose = function(name) {
        return Utils.normalizeName(name).replace(/[\u3041-\u3096]/g, function(c) {
            return String.fromCharCode(c.charCodeAt(0) + 0x60);
        });
    };

    /**
     * イベントの並び順（日付→開始時刻→タイトル）。
     * 一覧は取得元によって順序が違い（初回は日付順・リアルタイム更新後はID順）、
     * 同じ日の予定が開始時刻と関係ない順に並んでいたため、表示側で必ずこれで並べる
     */
    Utils.compareEvents = function(a, b) {
        return String(a.date || '').localeCompare(String(b.date || ''))
            || String(a.startTime || '99:99').localeCompare(String(b.startTime || '99:99'))
            || String(a.title || '').localeCompare(String(b.title || ''), 'ja');
    };

    /**
     * 選手メンバーがイベントの対象かどうかを判定する（学年一致 or 学年外追加選手）。
     * このロジックは以前、admin.js内に2箇所独立実装されており、ドリフトの温床に
     * なりかけたため共通化した。出欠マトリクス・参加率集計など、選手の対象判定を
     * 行うすべての箇所はこの関数に委譲すること。
     * @param {{grade?: string, name: string}} member - 選手メンバー
     * @param {{target?: Array, extraPlayers?: Array}} event - イベント
     * @returns {boolean}
     */
    /**
     * 保護者として扱うメンバーか。父・母・役員（役員は子供が所属している保護者）と、
     * 子供を紐づけたコーチ（保護者を兼ねるコーチ。子供が卒団したなどでコーチだけの人は含まない）
     * @param {Object} m - メンバー
     */
    Utils.isGuardian = function(m) {
        if (!m) return false;
        if (m.role === 'father' || m.role === 'mother' || m.role === 'officer') return true;
        return m.role === 'assist' && Array.isArray(m.childrenIds) && m.childrenIds.length > 0;
    };

    /**
     * 車の座席数（運転席を除く）。旧データでは座席数が文字列のことがあるため数値にして足す
     * @param {Object} car - carRegistrations の1台
     */
    Utils.carSeatTotal = function(car) {
        if (!car) return 0;
        return (parseInt(car.frontSeat, 10) || 0) + (parseInt(car.middleSeat, 10) || 0) + (parseInt(car.backSeat, 10) || 0);
    };

    /** 車提供で登録した、その車に乗る兄弟児など（メンバー外乗員）の人数 */
    Utils.carExtraCount = function(car) {
        return ((car && car.extraPassengers) || []).filter(function(ep) { return ep && ep.name; }).length;
    };

    /**
     * 乗車可能な席の数（選手・指導者・保護者が乗れる席）= 座席数 − 兄弟児など。
     * 兄弟児などが座る席には選手を割り当てないため、提供できる席の数から差し引く
     */
    Utils.carOpenSeats = function(car) {
        return Math.max(0, Utils.carSeatTotal(car) - Utils.carExtraCount(car));
    };

    /**
     * 行き・帰りそれぞれの乗車可能な席（2026-12-17 ユーザーの判断「向きごとに数える」）。
     * 行きのみ（to）の車は帰りに、帰りのみ（from）の車は行きに数えない。以前は往復と同じに数え、帰りの席が足りなくても分からなかった
     * @param {Array} cars - 提供できる車（Utils.availableCars）
     * @returns {{to:number, from:number, oneWay:boolean, seats:number}} seats は少ない方（両方そろって足りるかの判定に使う）
     */
    Utils.directionSeats = function(cars) {
        var to = 0, from = 0, oneWay = false;
        (cars || []).forEach(function(car) {
            if (!car || car.canDrive === 'no') return;
            var n = Utils.carOpenSeats(car);
            if (car.canDrive === 'to') { to += n; oneWay = true; }
            else if (car.canDrive === 'from') { from += n; oneWay = true; }
            else { to += n; from += n; }
        });
        return { to: to, from: from, oneWay: oneWay, seats: Math.min(to, from) };
    };

    /** 席の数の表示: 往復だけなら「6」、行きのみ・帰りのみの車があれば「行き 6・帰り 4」 */
    Utils.directionSeatsText = function(ds, sep) {
        return ds.oneWay ? '行き ' + ds.to + (sep || '・') + '帰り ' + ds.from : String(ds.seats);
    };

    /**
     * 運転者（保護者）の家庭の兄弟児を返す。家庭 = その保護者と、同じ子供に紐づいている保護者
     * （父と母がそれぞれ登録していても、どちらに登録した兄弟児も呼び出せるように）
     * @param {Array} members
     * @param {string} driverName
     * @returns {{member: Object|null, siblings: Array<{name:string, note:string, ownerId:string, raw:Object}>}}
     */
    Utils.findFamilySiblings = function(members, driverName) {
        var list = members || [];
        var key = Utils.normalizeName(driverName);
        if (!key) return { member: null, siblings: [] };
        var me = list.find(function(m) { return m.role !== 'player' && Utils.normalizeName(m.name) === key; });
        if (!me) return { member: null, siblings: [] };
        var kids = (me.childrenIds || []).map(String);
        var family = list.filter(function(m) {
            if (m === me) return true;
            if (m.role === 'player' || kids.length === 0) return false;
            return (m.childrenIds || []).some(function(c) { return kids.indexOf(String(c)) !== -1; });
        });
        var seen = {};
        var siblings = [];
        family.forEach(function(m) {
            (m.siblings || []).forEach(function(s) {
                var k = Utils.normalizeName(s.name);
                if (!k || seen[k]) return;
                seen[k] = true;
                siblings.push({ name: s.name, note: s.note || '', ownerId: String(m.id), raw: s });
            });
        });
        return { member: me, siblings: siblings };
    };

    Utils.isTargetFor = function(member, event) {
        var evTargets = (event.target && event.target.length > 0) ? event.target : null;
        var extraPlayers = event.extraPlayers || [];
        return !evTargets
            || (member.grade && evTargets.some(function(g) { return String(g) === String(member.grade); }))
            || extraPlayers.includes(member.name);
    };

    /**
     * 配車管理の出欠ページで「出欠リストから削除」して、その予定の参加者から外した人か（attendanceRemoved）。
     * 出欠リストに戻した人（出欠表に行がある人）は外れていない扱い。
     * 以前はHUB側（予定の詳細・参加予定タブ・出欠状況の表・参加率）が外したことを見ておらず、
     * 外した選手が「未回答」の対象として残り、保護者の参加予定にも出続けていた
     * @param {Object} member
     * @param {Object|null} eventData - その予定の出欠・配車データ
     */
    Utils.isRemovedFromEvent = function(member, eventData) {
        if (!member || !eventData || !Array.isArray(eventData.attendanceRemoved)) return false;
        if (eventData.attendanceRemoved.indexOf(member.name) === -1) return false;
        return !(eventData.attendance || []).some(function(a) { return a && a.name === member.name; });
    };

    /**
     * LINE のトークで押したときに、LINE の中のブラウザではなく Safari・Chrome で開くリンクにする。
     * LINE の中のブラウザでは Google のログインができず、URL をコピーして開き直す必要があった。
     * LINE 以外で開いたときは何も変わらない
     * @param {string} url
     */
    Utils.lineSafeUrl = function(url) {
        url = String(url || '');
        if (!url || /[?&]openExternalBrowser=1(&|#|$)/.test(url)) return url;
        var hash = '';
        var h = url.indexOf('#');
        if (h >= 0) { hash = url.slice(h); url = url.slice(0, h); }
        return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'openExternalBrowser=1' + hash;
    };

    /**
     * 出欠の対象の人（名前）: 対象学年の選手（学年指定なしなら全選手）＋学年外追加選手
     * ＋（種類が「イベント」なら）父・母・役員。出欠表から外した人（attendanceRemoved）は除く。
     * 出欠ページはこの人たちを出欠表に足し、概要・HUB の集計もこの人たちを対象に数える
     * @param {Object} event
     * @param {Array} members
     * @param {Object|null} eventData
     * @returns {Array<string>}
     */
    Utils.attendanceTargetNames = function(event, members, eventData) {
        if (!event) return [];
        var removed = (eventData && Array.isArray(eventData.attendanceRemoved)) ? eventData.attendanceRemoved : [];
        var targetGrades = (event.target && event.target.length > 0) ? event.target : null;
        var names = [];
        var add = function(n) { if (n && names.indexOf(n) === -1 && removed.indexOf(n) === -1) names.push(n); };
        (members || []).forEach(function(m) {
            if (m.role !== 'player') return;
            if (targetGrades && !(m.grade && targetGrades.some(function(g) { return String(g) === String(m.grade); }))) return;
            add(m.name);
        });
        (event.extraPlayers || []).forEach(add);
        if (event.type === 'event') {
            (members || []).forEach(function(m) { if (Utils.isGuardian(m)) add(m.name); });
        }
        return names;
    };

    /**
     * 出欠の集計。対象 = 出欠表の人＋まだ出欠表にいない対象者（出欠ページを誰も開いていなくても数える）。
     * 出欠表の「未回答」の行のうち、いまの対象（学年・学年外追加）でない選手は数えない（Utils.isStaleAttendanceRow）。予定の対象学年を
     * あとから変えると、前の学年の子の行が出欠表に残り、その子の参加予定には出ない（答えられない）のに
     * HUB の「今週の予定の状況」・配車の概要で「未回答」と数え続けていた（予定の詳細・週末の段取りは数えない）
     * @returns {{total:number, present:number, absent:number, unanswered:number}}
     */
    /**
     * 出欠表の行が「対象から外れた選手の未回答」か（予定の対象学年をあとから変えたときに残る行）。
     * 答えた行・メモのある行・選手でない人（手で足した指導者など）の行は対象外でも残す
     * @param {Object} a - 出欠表の行
     * @param {Array<string>} targets - Utils.attendanceTargetNames の結果
     * @param {Array} members
     */
    Utils.isStaleAttendanceRow = function(a, targets, members) {
        if (!a || !a.name || a.status === 'present' || a.status === 'absent' || (a.notes && String(a.notes).trim())) return false;
        if (targets.indexOf(a.name) !== -1) return false;
        // 保護者の行も同じ（種類を「イベント」から「試合」などに変えると、イベントのときにできた保護者の
        // 未回答の行が残り、保護者は答えようがないのに「未回答」と数え続けていた。2026-12-13）。
        // 保護者を出欠表に手で足せるのは種類が「イベント」のときだけ（そのときは対象に入っている）
        return (members || []).some(function(m) { return m && m.name === a.name && (m.role === 'player' || Utils.isGuardian(m)); });
    };

    Utils.attendanceSummary = function(event, members, eventData) {
        var att = (eventData && Array.isArray(eventData.attendance)) ? eventData.attendance : [];
        var targets = Utils.attendanceTargetNames(event, members, eventData);
        var statusOf = {};
        var names = [];
        att.forEach(function(a) {
            if (!a || !a.name) return;
            statusOf[a.name] = a.status;
            if (Utils.isStaleAttendanceRow(a, targets, members)) return;
            if (names.indexOf(a.name) === -1) names.push(a.name);
        });
        targets.forEach(function(n) {
            if (names.indexOf(n) === -1) names.push(n);
        });
        var present = names.filter(function(n) { return statusOf[n] === 'present'; }).length;
        var absent = names.filter(function(n) { return statusOf[n] === 'absent'; }).length;
        return { total: names.length, present: present, absent: absent, unanswered: names.length - present - absent };
    };

    // ---------- 配車（eventData）の集計。配車ページ・HUB で同じ数え方にする ----------

    /** 車の持ち主（車提供で登録した人）。座席の割り当てで運転手を替えても変わらない */
    Utils.carOwner = function(car) {
        return car ? String(car.owner || car.parent || '').trim() : '';
    };

    /** 提供できる車（「提供できない」を除く。割り当ての画面の車の並び） */
    Utils.availableCars = function(eventData) {
        return ((eventData && eventData.carRegistrations) || []).filter(function(c) { return c && c.canDrive !== 'no'; });
    };

    /**
     * 運転手としてこの予定に加わる人（提供できる車の持ち主・いま運転席にいる人・座席の割り当てで運転手になった人）
     * @param {Object} eventData
     */
    Utils.driverPool = function(eventData) {
        var names = [];
        var add = function(n) {
            n = String(n || '').trim();
            if (n && names.indexOf(n) === -1) names.push(n);
        };
        Utils.availableCars(eventData).forEach(function(c) {
            add(Utils.carOwner(c));
            add(c.parent);
        });
        ((eventData && eventData.driverPeople) || []).forEach(add);
        return names;
    };

    /**
     * 座席が要る人（運転する人を除く）: 出欠で「参加」の人・帯同指導者（不参加を除く）・運転手として加わった人
     * @param {Object} eventData
     * @param {Array<Object>} coachMembers - 帯同指導者のメンバー
     */
    Utils.seatNeeders = function(eventData, coachMembers) {
        var attendance = (eventData && eventData.attendance) || [];
        // 名前は空白などの違いを無視して照合する（運転手が「小川恵」で出欠が「小川 恵」だと、運転する人を
        // 「席が要る人」に数え、割り当てがいつまでも終わらない表示になっていた。2026-12-04）
        var N = Utils.normalizeName;
        var driverNames = new Set(Utils.availableCars(eventData).map(function(c) { return N(c.parent); }));
        var absentNames = attendance.filter(function(a) { return a && a.status === 'absent'; }).map(function(a) { return a.name; });
        var need = [], needKeys = [];
        var add = function(n) {
            var k = N(n);
            if (n && k && !driverNames.has(k) && needKeys.indexOf(k) === -1) { need.push(n); needKeys.push(k); }
        };
        attendance.forEach(function(a) { if (a && a.status === 'present') add(a.name); });
        (coachMembers || []).forEach(function(m) { if (m && absentNames.indexOf(m.name) === -1) add(m.name); });
        Utils.driverPool(eventData).forEach(add);
        return need;
    };

    /**
     * 保存済みの座席割り当てを、現在の車両一覧に対応づける。
     * 割り当ては「何台目の車か（carIndex）」で保存されているため、割り当て後に
     * 前の方の車が登録削除・提供不可に変更されると、以降の車の乗員が1台ずつ
     * ずれて別の車に表示されていた。運転手名が一致する割り当てを優先して対応づけ、
     * 見つからない車（運転手を変更した等）だけ carIndex で対応づける。
     * どの車にも対応しない割り当て（削除した車の分）は使わない。
     * @param {Array} cars - 提供可能な車両（表示順）
     * @param {Array} assignments - 保存済みの割り当て
     * @returns {Array} cars と同じ並びの割り当て（なければ null）
     */
    Utils.matchAssignmentsToCars = function(cars, assignments) {
        assignments = assignments || [];
        var used = new Set();
        var result = cars.map(function() { return null; });
        function claim(ci, pred) {
            if (result[ci]) return;
            for (var i = 0; i < assignments.length; i++) {
                if (used.has(i) || !assignments[i]) continue;
                if (pred(assignments[i])) { used.add(i); result[ci] = assignments[i]; return; }
            }
        }
        // 1) 運転手名と位置の両方が一致
        cars.forEach(function(car, ci) {
            claim(ci, function(a) { return a.driver && a.driver === car.parent && String(a.carIndex) === String(ci); });
        });
        // 2) 運転手名が一致（前の車が消えて位置がずれた場合）
        cars.forEach(function(car, ci) {
            claim(ci, function(a) { return a.driver && a.driver === car.parent; });
        });
        // 2b) 車の持ち主が一致（運転手を変えた・運転手を未定にした車。2026-12-13 から割り当てに owner を残す）
        //     同じ人が2台出すこともあるので、位置も一致するものを先に
        cars.forEach(function(car, ci) {
            var owner = Utils.carOwner(car);
            claim(ci, function(a) { return a.owner && owner && a.owner === owner && String(a.carIndex) === String(ci); });
        });
        cars.forEach(function(car, ci) {
            var owner = Utils.carOwner(car);
            claim(ci, function(a) { return a.owner && owner && a.owner === owner; });
        });
        // 3) 位置が一致し、その運転手がもう車両一覧にいない（運転手を変更した場合。owner のない古い割り当て用）。
        //    持ち主が分かっていて違う車には付けない（前の車が提供をやめて位置がずれたとき、運転手が未定の車に
        //    やめた車の乗員が出ていた）
        var parents = new Set(cars.map(function(c) { return c.parent; }));
        cars.forEach(function(car, ci) {
            var owner = Utils.carOwner(car);
            claim(ci, function(a) {
                if (a.owner && owner && a.owner !== owner) return false;
                return String(a.carIndex) === String(ci) && !(a.driver && parents.has(a.driver));
            });
        });
        return result;
    };

    /** 行きのみ・帰りのみの車があるか（あれば座席の割り当てを行き・帰りに分ける） */
    Utils.hasOneWayCars = function(eventData) {
        return Utils.availableCars(eventData).some(function(c) { return c.canDrive === 'to' || c.canDrive === 'from'; });
    };

    /**
     * その向きの保存済みの座席の割り当て。帰り（assignmentsFrom）をまだ保存していなければ行き（assignments）と同じ
     * （2026-12-17 ユーザーの判断「割り当ても分ける。行き帰りが同じ場合はひとつで」）
     * @param {string} dir - 'to' | 'from'
     */
    Utils.directionAssignments = function(eventData, dir) {
        eventData = eventData || {};
        if (dir === 'from' && Array.isArray(eventData.assignmentsFrom) && eventData.assignmentsFrom.length) return eventData.assignmentsFrom;
        return eventData.assignments || [];
    };

    /** その向きで走る車の座席に割り当てられている人の名前（運転手を除く）。dir を省くと行き */
    function seatedIn(eventData, dir) {
        var seated = new Set();
        var cars = Utils.availableCars(eventData);
        Utils.matchAssignmentsToCars(cars, Utils.directionAssignments(eventData, dir)).forEach(function(a, ci) {
            if (!a || !a.seats) return;
            var cd = cars[ci] && cars[ci].canDrive;
            if ((dir === 'from' && cd === 'to') || (dir !== 'from' && cd === 'from')) return;
            Object.keys(a.seats).forEach(function(type) {
                var row = a.seats[type] || {};
                Object.keys(row).forEach(function(i) { if (row[i]) seated.add(row[i]); });
            });
        });
        return seated;
    }

    /**
     * 今ある車の座席に割り当てられている人の名前（運転手を除く）。
     * 行きのみ・帰りのみの車があれば、行きと帰りの両方で席がある人だけ（片方だけでは「割り当て済み」にしない）
     */
    Utils.seatedNames = function(eventData) {
        var to = seatedIn(eventData, 'to');
        if (!Utils.hasOneWayCars(eventData)) return to;
        var from = seatedIn(eventData, 'from');
        return new Set(Array.from(to).filter(function(n) { return from.has(n); }));
    };

    /**
     * その人が乗る車（座席の割り当て）。割り当てられていなければ null
     * @returns {{carIndex:number, driver:string}|null} driver = 運転している人（未定なら空）
     */
    Utils.carOf = function(eventData, name) {
        // 行きのみ・帰りのみの車があれば、行きと帰りの車を分けて返す（同じ車なら今までどおり1つ）
        if (Utils.hasOneWayCars(eventData)) {
            var go = carIn(eventData, name, 'to');
            var back = carIn(eventData, name, 'from');
            if (!go && !back) return null;
            if (go && back && go.carIndex === back.carIndex) return go;
            return { carIndex: go ? go.carIndex : -1, driver: go ? go.driver : '', go: go, back: back, split: true };
        }
        return carIn(eventData, name, 'to');
    };
    function carIn(eventData, name, dir) {
        var cars = Utils.availableCars(eventData);
        var matched = Utils.matchAssignmentsToCars(cars, Utils.directionAssignments(eventData, dir));
        for (var ci = 0; ci < cars.length; ci++) {
            var a = matched[ci];
            if (!a || !a.seats) continue;
            if ((dir === 'from' && cars[ci].canDrive === 'to') || (dir !== 'from' && cars[ci].canDrive === 'from')) continue;
            var found = Object.keys(a.seats).some(function(type) {
                var row = a.seats[type] || {};
                return Object.keys(row).some(function(i) { return row[i] === name; });
            });
            if (found) return { carIndex: ci, driver: String(cars[ci].parent || '').trim() };
        }
        return null;
    };

    /**
     * 配車の状況（配車の概要の4つのカード・HUB の「今週の予定」で同じ数え方）
     * @param {Object} event
     * @param {Array} members
     * @param {Object|null} eventData
     * @param {Array<Object>} coachMembers - 帯同指導者のメンバー
     */
    Utils.carpoolStatus = function(event, members, eventData, coachMembers) {
        eventData = eventData || {};
        var regs = eventData.carRegistrations || [];
        var cars = Utils.availableCars(eventData);
        // 行きのみ・帰りのみの車があれば、席は向きごとに数えて少ない方（seats）で足りるかを見る
        var ds = Utils.directionSeats(cars);
        var seats = ds.seats;
        var need = Utils.seatNeeders(eventData, coachMembers);
        var seated = Utils.seatedNames(eventData);
        return {
            attendance: Utils.attendanceSummary(event, members, eventData),
            totalCars: regs.length,
            cars: cars.length,
            seats: seats,
            seatsTo: ds.to,
            seatsFrom: ds.from,
            oneWay: ds.oneWay,
            need: need.length,
            assigned: (function() {
                var keys = new Set(); seated.forEach(function(n) { keys.add(Utils.normalizeName(n)); });
                return need.filter(function(n) { return keys.has(Utils.normalizeName(n)); }).length;
            })()
        };
    };
})();
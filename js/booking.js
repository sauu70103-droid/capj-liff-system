/**
 * ============================================================================
 * 錦葳健康美學中心 - 後台店務預約模組 (js/booking.js)
 * V5.0 安全強化與一般客戶免手機版：
 *   1. 一般客戶免填手機，以姓名作為主要識別與對標欄位
 *   2. 鎖定 BookingRequests 三維狀態燈號（尚未處理／預約已確認／無效或取消）
 *   3. 全面採用 DOM API + textContent + addEventListener，杜絕前端 XSS 注入
 * ============================================================================
 */

const COURSE_OPTIONS = [
    '無痛滑罐放鬆 (快速修復)',
    '單部位舒緩修復 (精準調理)',
    '重點平衡調理 (半身放鬆+全身傳統整復)',
    '全身深度重整 (全身放鬆+全身傳統整復)',
    '專案套票/多堂課程 (純購買)',
    '其他'
];

window.addEventListener('DOMContentLoaded', () => {
    if (el('bkStartTime')) el('bkStartTime').innerHTML = getTimeOptionsHTML();
    if (el('bkEndTime')) el('bkEndTime').innerHTML = getTimeOptionsHTML();
    if (el('fTime')) el('fTime').innerHTML = getTimeOptionsHTML();

    const today = new Date();
    const tzOffset = today.getTimezoneOffset() * 60000;
    const localToday = new Date(today - tzOffset).toISOString().split('T')[0];

    if (el('bkStartDate')) el('bkStartDate').value = localToday;
    if (el('bkEndDate')) el('bkEndDate').value = localToday;
    if (el('fDate')) el('fDate').value = localToday;

    window.handleCustomerTypeChange();
});

// V5.0 客戶屬性切換：一般客戶解除手機必填提示
window.handleCustomerTypeChange = () => {
    const type = v('bkCustomerType') || '會員';
    const nameLabel = el('bkNameLabel');
    const phoneLabel = el('bkPhoneLabel');
    const phoneInput = el('bkPhone');

    if (type === '一般客戶') {
        if (nameLabel) nameLabel.textContent = '客戶姓名 (必填，主要識別對標欄位)';
        if (phoneLabel) phoneLabel.textContent = '手機號碼 (一般客戶選填，可留空)';
        if (phoneInput) phoneInput.placeholder = '選填（一般客戶可空白直接送出）';
    } else {
        if (nameLabel) nameLabel.textContent = '會員姓名 (必填，支援自動帶入與記憶)';
        if (phoneLabel) phoneLabel.textContent = '手機號碼 (會員必填 / JW_ID 映射鍵)';
        if (phoneInput) phoneInput.placeholder = '09xxxxxxxx';
    }
};

window.toggleMultipleBox = () => {
    const box = el('multipleBox');
    if (!box) return;
    if (box.classList.contains('hidden')) {
        box.classList.remove('hidden');
        window.currentBookingMode = 'multiple';
    } else {
        box.classList.add('hidden');
        if (el('bkRepeatCount')) el('bkRepeatCount').value = 1;
        window.currentBookingMode = 'single';
    }
};

window.autoCalcEndTime = () => {
    const startDate = v('bkStartDate');
    const startTime = v('bkStartTime');
    if (!startDate || !startTime) return;

    const course = v('bkCourse') || '';
    let addMinutes = 60;
    if (course.includes('單部位舒緩修復')) addMinutes = 15;
    else if (course.includes('無痛滑罐放鬆')) addMinutes = 30;
    else if (course.includes('重點平衡調理')) addMinutes = 60;
    else if (course.includes('全身深度重整')) addMinutes = 120;
    else if (course.includes('套票') || course.includes('純購')) addMinutes = 15;

    const [y, mo, d] = startDate.split('-');
    const [h, m] = startTime.split(':');
    const endObj = new Date(y, mo - 1, d, h, m);
    endObj.setMinutes(endObj.getMinutes() + addMinutes);

    const endY = endObj.getFullYear();
    const endMo = String(endObj.getMonth() + 1).padStart(2, '0');
    const endD = String(endObj.getDate()).padStart(2, '0');
    if (el('bkEndDate')) el('bkEndDate').value = `${endY}-${endMo}-${endD}`;

    const endH = String(endObj.getHours()).padStart(2, '0');
    const endM = String(endObj.getMinutes()).padStart(2, '0');
    if (el('bkEndTime')) el('bkEndTime').innerHTML = getTimeOptionsHTML(`${endH}:${endM}`);
};

// 安全 DOM 建構：三維狀態燈號 Badge（使用 textContent 防 XSS）
function createStatusLightNode(statusStr) {
    const st = String(statusStr || '尚未處理').trim();
    const span = document.createElement('span');
    span.style.cssText = 'color:white; padding:3px 8px; border-radius:12px; font-size:12px; font-weight:bold;';

    if (st === '預約已確認' || st.includes('已確認')) {
        span.style.background = '#16a34a';
        span.textContent = '🟢 預約已確認';
    } else if (st === '無效或取消' || st.includes('取消') || st.includes('無效')) {
        span.style.background = '#ef4444';
        span.textContent = '🔴 無效或取消';
    } else {
        span.style.background = '#eab308';
        span.textContent = '🟡 尚未處理';
    }
    return span;
}

// 安全 DOM 建構：客戶屬性標籤（會員 / 一般客戶）
function createCustomerTypeNode(typeStr) {
    const t = String(typeStr || '會員').trim();
    const span = document.createElement('span');
    span.style.cssText = 'color:white; padding:2px 6px; border-radius:4px; font-size:11px; margin-right:6px;';
    if (t === '一般客戶') {
        span.style.background = '#64748b';
        span.textContent = '👤 一般客戶';
    } else {
        span.style.background = '#ea580c';
        span.textContent = '💎 會員';
    }
    return span;
}

function getCardThemeByStatus(statusStr) {
    const st = String(statusStr || '');
    if (st.includes('確認')) return { border: '#16a34a', bg: '#f0fdf4' };
    if (st.includes('取消') || st.includes('無效')) return { border: '#ef4444', bg: '#fff5f5' };
    return { border: '#eab308', bg: '#FFFFFF' };
}

// 載入最新預約申請（唯一鎖定 BookingRequests，純 DOM 安全渲染）
window.loadOnlineRequests = async () => {
    const btn = el('btnLoadRequests');
    const area = el('onlineRequestsArea');
    if (!btn || !area) return;

    btn.textContent = '連線讀取中...';

    try {
        const r = await window.apiFetch('fetchOnlineBookings', {});
        btn.textContent = '📥 載入最新預約申請';
        area.textContent = '';

        if (r && r.status === 'success' && Array.isArray(r.data) && r.data.length > 0) {
            r.data.forEach((item) => {
                const theme = getCardThemeByStatus(item.status);
                const card = document.createElement('div');
                card.className = 'result-card';
                card.id = `req-card-${item.id}`;
                card.style.cssText = `border-left: 5px solid ${theme.border}; background: ${theme.bg}; box-shadow: 0 2px 8px rgba(0,0,0,0.05); padding: 15px; margin-bottom: 15px; border-radius: 8px;`;

                // 頂部列：客戶屬性 + 姓名 + 電話/單號 + 狀態燈號
                const headerRow = document.createElement('div');
                headerRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;';

                const titleWrap = document.createElement('strong');
                titleWrap.style.cssText = 'color:var(--text-main); font-size:15px;';
                titleWrap.appendChild(createCustomerTypeNode(item.customerType));
                titleWrap.appendChild(document.createTextNode(item.name || '未登錄姓名'));

                const metaSpan = document.createElement('span');
                metaSpan.style.cssText = 'font-size:12px; color:#666; font-weight:normal; margin-left:6px;';
                const contactLabel = item.phone ? item.phone : '未留手機';
                metaSpan.textContent = `(${contactLabel}) [${item.orderId || item.id || '無單號'}]`;
                titleWrap.appendChild(metaSpan);

                const badgeWrap = document.createElement('div');
                badgeWrap.id = `status-badge-${item.id}`;
                badgeWrap.appendChild(createStatusLightNode(item.status));

                headerRow.appendChild(titleWrap);
                headerRow.appendChild(badgeWrap);
                card.appendChild(headerRow);

                // 項目與備註
                const infoDiv = document.createElement('div');
                infoDiv.style.cssText = 'font-size:14px; margin-bottom:8px; line-height:1.6;';

                const courseLine = document.createElement('div');
                courseLine.textContent = `項目：${item.course || '未指定'}`;
                infoDiv.appendChild(courseLine);

                if (item.note) {
                    const noteLine = document.createElement('div');
                    noteLine.style.color = '#666';
                    noteLine.textContent = `備註：${item.note}`;
                    infoDiv.appendChild(noteLine);
                }
                card.appendChild(infoDiv);

                // 時段帶入按鈕
                if (Array.isArray(item.times) && item.times.length > 0) {
                    const timesWrap = document.createElement('div');
                    timesWrap.style.cssText = 'margin-top:8px; margin-bottom:12px;';

                    item.times.forEach((t, idx) => {
                        if (t && t.date && t.time) {
                            const applyBtn = document.createElement('button');
                            applyBtn.type = 'button';
                            applyBtn.className = 'btn-submit';
                            applyBtn.style.cssText = 'padding:8px 10px; font-size:13px; margin-top:6px; background:var(--primary); color:white; border-radius:6px; display:block; width:100%; text-align:left;';
                            applyBtn.textContent = `📥 帶入表單 (方案 ${idx + 1})：${t.date} ${t.time}`;
                            applyBtn.addEventListener('click', () => {
                                window.approveRequest(
                                    item.id,
                                    item.name || '',
                                    item.phone || '',
                                    item.course || '',
                                    t.date,
                                    t.time,
                                    item.customerType || '會員'
                                );
                            });
                            timesWrap.appendChild(applyBtn);
                        }
                    });
                    card.appendChild(timesWrap);
                }

                // 狀態切換按鈕列
                const actionRow = document.createElement('div');
                actionRow.style.cssText = 'display:flex; gap:8px; margin-top:10px;';

                const confirmBtn = document.createElement('button');
                confirmBtn.type = 'button';
                confirmBtn.className = 'btn-small';
                confirmBtn.style.cssText = 'flex:1; padding:10px; font-size:13px; background:#16a34a; color:white; border:none; border-radius:6px; cursor:pointer; font-weight:bold;';
                confirmBtn.textContent = '🟢 確認預約';
                confirmBtn.addEventListener('click', () => window.updateBookingStatus(item.id, '預約已確認'));

                const cancelBtn = document.createElement('button');
                cancelBtn.type = 'button';
                cancelBtn.className = 'btn-small';
                cancelBtn.style.cssText = 'flex:1; padding:10px; font-size:13px; background:#ef4444; color:white; border:none; border-radius:6px; cursor:pointer; font-weight:bold;';
                cancelBtn.textContent = '🔴 取消預約';
                cancelBtn.addEventListener('click', () => window.updateBookingStatus(item.id, '無效或取消'));

                actionRow.appendChild(confirmBtn);
                actionRow.appendChild(cancelBtn);
                card.appendChild(actionRow);

                area.appendChild(card);
            });
        } else {
            const emptyP = document.createElement('p');
            emptyP.style.cssText = 'font-size:14px; color:var(--text-light); text-align:center;';
            emptyP.textContent = (r && r.message) || '目前 BookingRequests 無預約申請紀錄。';
            area.appendChild(emptyP);
        }
    } catch (e) {
        btn.textContent = '📥 載入最新預約申請';
        Swal.fire('讀取失敗', '無法連線至資料庫，請確認網路連線。', 'error');
    }
};

// 狀態更新連動（直接寫回 BookingRequests）
window.updateBookingStatus = async (reqId, newStatus) => {
    const confirmResult = await Swal.fire({
        title: '確認更新狀態？',
        text: `確定將此筆預約狀態更新為「${newStatus}」嗎？`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: newStatus === '預約已確認' ? '#16a34a' : '#ef4444',
        confirmButtonText: '確定更新',
        cancelButtonText: '取消'
    });
    if (!confirmResult.isConfirmed) return;

    const r = await window.apiCall(
        'updateBookingRequestStatus',
        { reqId: reqId, newStatus: newStatus },
        `✅ 狀態已成功更新為「${newStatus}」！`
    );

    if (r && r.status === 'success') {
        const badgeEl = el(`status-badge-${reqId}`);
        const cardEl = el(`req-card-${reqId}`);
        const theme = getCardThemeByStatus(newStatus);
        if (badgeEl) {
            badgeEl.textContent = '';
            badgeEl.appendChild(createStatusLightNode(newStatus));
        }
        if (cardEl) {
            cardEl.style.borderLeftColor = theme.border;
            cardEl.style.background = theme.bg;
        }
    }
};

window.approveRequest = (reqId, name, phone, course, date, time, customerType = '會員') => {
    if (el('bkCustomerType')) {
        el('bkCustomerType').value = customerType === '一般客戶' ? '一般客戶' : '會員';
        window.handleCustomerTypeChange();
    }
    if (el('bkName')) el('bkName').value = name || '';
    if (el('bkPhone')) el('bkPhone').value = phone || '';

    if (course && el('bkCourse')) {
        let matched = false;
        const keywordMap = {
            '無痛滑罐': '無痛滑罐放鬆 (快速修復)',
            '快速修復': '無痛滑罐放鬆 (快速修復)',
            '單部位': '單部位舒緩修復 (精準調理)',
            '精準調理': '單部位舒緩修復 (精準調理)',
            '重點平衡': '重點平衡調理 (半身放鬆+全身傳統整復)',
            '平衡調理': '重點平衡調理 (半身放鬆+全身傳統整復)',
            '全身深度': '全身深度重整 (全身放鬆+全身傳統整復)',
            '深度重整': '全身深度重整 (全身放鬆+全身傳統整復)',
            '套票': '專案套票/多堂課程 (純購買)',
            '其他': '其他'
        };
        const opts = el('bkCourse').options;
        for (let i = 0; i < opts.length; i++) {
            if (opts[i].value === course) {
                el('bkCourse').selectedIndex = i;
                matched = true;
                break;
            }
        }
        if (!matched) {
            for (const key in keywordMap) {
                if (course.includes(key)) {
                    el('bkCourse').value = keywordMap[key];
                    matched = true;
                    break;
                }
            }
        }
        if (!matched) el('bkCourse').value = '其他';
    }

    if (date && el('bkStartDate')) el('bkStartDate').value = date;
    if (time && el('bkStartTime')) {
        el('bkStartTime').innerHTML = getTimeOptionsHTML(time);
        el('bkStartTime').value = time;
    }

    window.autoCalcEndTime();
    window.currentOnlineReqId = reqId;
    if (el('bkName')) el('bkName').scrollIntoView({ behavior: 'smooth', block: 'center' });

    setTimeout(() => {
        Swal.fire('已帶入表單', '請確認「客戶屬性」、「師傅」與「結束時間」後，點擊【確認建立預約排程】即可同步為綠燈。', 'info');
    }, 300);
};

// V5.0 預約排程寫入引擎：一般客戶解除手機必填，以姓名為主鍵對標
window.submitBookingData = async () => {
    const rawCustomerType = v('bkCustomerType') || '會員';
    const rawName = v('bkName').trim();
    const rawPhone = v('bkPhone').trim();
    const rawStartDate = v('bkStartDate');
    const rawStartTime = v('bkStartTime');
    const rawEndDate = v('bkEndDate');
    const rawEndTime = v('bkEndTime');

    if (!rawName) {
        return Swal.fire('資料不全', '請填寫客戶姓名！', 'warning');
    }
    if (rawCustomerType !== '一般客戶' && !rawPhone) {
        return Swal.fire('資料不全', '「會員」預約須填寫手機號碼；若無手機請將客戶屬性切換為「一般客戶」。', 'warning');
    }
    if (!rawStartDate || !rawStartTime || !rawEndDate || !rawEndTime) {
        return Swal.fire('資料不全', '請完整選擇開始與結束時間！', 'warning');
    }

    const btn = document.querySelector('#bookingTab .btn-submit');
    const originalText = btn ? btn.textContent : '確認建立預約排程';
    if (btn) {
        btn.textContent = '排程寫入中...';
        btn.disabled = true;
    }

    const payload = {
        name: rawName,
        phone: rawPhone, // 一般客戶允許為空字串
        people: v('bkPeople') || '1',
        customerType: rawCustomerType,
        course: v('bkCourse') || '其他',
        hero: v('bkHero') || '奎元',
        startDateTime: `${rawStartDate} ${rawStartTime}`,
        endDateTime: `${rawEndDate} ${rawEndTime}`,
        note: v('bkNote').trim(),
        mode: window.currentBookingMode || 'single',
        repeatCount: Number(v('bkRepeatCount') || 1),
        onlineReqId: window.currentOnlineReqId || ''
    };

    const res = await window.apiCall(
        'createBooking',
        payload,
        '✅ 預約已成功寫入 BookingRequests 並同步為「預約已確認」！'
    );

    if (res && window.currentOnlineReqId) {
        const badgeEl = el(`status-badge-${window.currentOnlineReqId}`);
        const cardEl = el(`req-card-${window.currentOnlineReqId}`);
        if (badgeEl) {
            badgeEl.textContent = '';
            badgeEl.appendChild(createStatusLightNode('預約已確認'));
        }
        if (cardEl) {
            cardEl.style.borderLeftColor = '#16a34a';
            cardEl.style.background = '#f0fdf4';
        }
    }

    if (res) {
        if (el('bkName')) el('bkName').value = '';
        if (el('bkPhone')) el('bkPhone').value = '';
        if (el('bkNote')) el('bkNote').value = '';
        if (el('bkCustomerType')) el('bkCustomerType').value = '會員';
        window.handleCustomerTypeChange();
    }

    window.currentOnlineReqId = '';
    if (btn) {
        btn.textContent = originalText;
        btn.disabled = false;
    }
};

window.searchBks = async () => {
    const kw = v('srchKw').trim();
    if (!kw) return Swal.fire('請輸入關鍵字', '請輸入客戶姓名或手機！', 'warning');

    const btn = el('btnSearch');
    const area = el('srchArea');
    if (btn) btn.textContent = '調閱中...';

    try {
        const r = await window.apiFetch('searchBookings', { keyword: kw });
        if (r && r.status === 'success') {
            window.renderBks(r.data);
        } else if (area) {
            area.textContent = `搜尋失敗：${(r && r.message) || '未知錯誤'}`;
        }
    } catch (e) {
        if (area) area.textContent = '網路連線異常，請稍後再試。';
    } finally {
        if (btn) btn.textContent = '搜尋預約紀錄';
    }
};

// 安全 DOM 建構：搜尋結果渲染（零 innerHTML 拼接使用者資料）
window.renderBks = (data) => {
    const area = el('srchArea');
    if (!area) return;
    area.textContent = '';

    if (!Array.isArray(data) || data.length === 0) {
        const emptyP = document.createElement('p');
        emptyP.style.cssText = 'text-align:center; color:var(--text-light);';
        emptyP.textContent = '查無符合的預約紀錄。';
        area.appendChild(emptyP);
        return;
    }

    data.forEach((item) => {
        let sD = '', sT = '', eD = '', eT = '';
        if (item.start && item.start.includes(' ')) [sD, sT] = item.start.split(' ');
        if (item.end && item.end.includes(' ')) [eD, eT] = item.end.split(' ');

        const card = document.createElement('div');
        card.className = 'result-card';
        card.id = `bk-${item.id}`;

        // 標題與狀態燈號
        const topRow = document.createElement('div');
        topRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;';

        const titleEl = document.createElement('strong');
        titleEl.style.fontSize = '15px';
        titleEl.appendChild(createCustomerTypeNode(item.customerType));
        titleEl.appendChild(document.createTextNode(item.name || '未登錄姓名'));

        const subSpan = document.createElement('span');
        subSpan.style.cssText = 'font-size:12px; color:#888; font-weight:normal; margin-left:6px;';
        subSpan.textContent = `(${item.phone || '未留手機'}) [${item.orderId || item.id || '無單號'}]`;
        titleEl.appendChild(subSpan);

        topRow.appendChild(titleEl);
        topRow.appendChild(createStatusLightNode(item.status));
        card.appendChild(topRow);

        // 明細列
        const addLine = (label, value, highlight = false) => {
            const line = document.createElement('div');
            line.style.fontSize = '14px';
            line.appendChild(document.createTextNode(label));
            const valSpan = document.createElement('span');
            if (highlight) valSpan.style.cssText = 'color:var(--primary); font-weight:bold;';
            valSpan.textContent = value;
            line.appendChild(valSpan);
            card.appendChild(line);
        };

        addLine('時間：', `${item.start || ''} ~ ${item.end || ''}`, true);
        addLine('項目：', item.course || '未指定');
        addLine('師傅：', item.hero || '奎元');
        addLine('備註：', item.note || '無');

        // 操作按鈕
        const actions = document.createElement('div');
        actions.className = 'result-actions';
        actions.style.marginTop = '15px';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn-small';
        editBtn.style.cssText = 'background:var(--primary); color:white;';
        editBtn.textContent = '修改改期';
        editBtn.addEventListener('click', () => window.toggleBookingEditForm(item.id));

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn-small';
        cancelBtn.style.cssText = 'background:#ef4444; color:white;';
        cancelBtn.textContent = '取消預約';
        cancelBtn.addEventListener('click', () => window.cancelBooking(item.id, item.eventId || ''));

        actions.appendChild(editBtn);
        actions.appendChild(cancelBtn);
        card.appendChild(actions);

        // 改期折疊表單
        const editBox = document.createElement('div');
        editBox.id = `editBk-${item.id}`;
        editBox.style.cssText = 'display:none; background:#FAFAFA; padding:15px; border-radius:8px; border:1px solid var(--border); margin-top:15px;';

        const timeRow = document.createElement('div');
        timeRow.style.cssText = 'display:flex; gap:10px; margin-bottom:10px;';

        const buildDateTimeCol = (labelText, dateId, dateVal, timeId, timeVal) => {
            const col = document.createElement('div');
            col.style.flex = '1';
            const lbl = document.createElement('label');
            lbl.style.fontSize = '12px';
            lbl.textContent = labelText;
            const dateInp = document.createElement('input');
            dateInp.type = 'date';
            dateInp.id = dateId;
            dateInp.value = dateVal;
            dateInp.style.cssText = 'padding:6px; font-size:13px; width:100%; margin-bottom:5px;';
            const timeSel = document.createElement('select');
            timeSel.id = timeId;
            timeSel.style.cssText = 'padding:6px; font-size:13px; width:100%;';
            timeSel.innerHTML = getTimeOptionsHTML(timeVal);
            col.appendChild(lbl);
            col.appendChild(dateInp);
            col.appendChild(timeSel);
            return col;
        };

        timeRow.appendChild(buildDateTimeCol('新開始時間', `ebSDate-${item.id}`, sD, `ebSTime-${item.id}`, sT));
        timeRow.appendChild(buildDateTimeCol('新結束時間', `ebEDate-${item.id}`, eD, `ebETime-${item.id}`, eT));
        editBox.appendChild(timeRow);

        const courseWrap = document.createElement('div');
        courseWrap.style.marginBottom = '10px';
        const courseLbl = document.createElement('label');
        courseLbl.style.fontSize = '12px';
        courseLbl.textContent = '新課程項目';
        const courseSel = document.createElement('select');
        courseSel.id = `ebCourse-${item.id}`;
        courseSel.style.cssText = 'padding:6px; font-size:13px; width:100%;';

        COURSE_OPTIONS.forEach((optText) => {
            const opt = document.createElement('option');
            opt.value = optText;
            opt.textContent = optText;
            if (item.course && (item.course === optText || item.course.includes(optText.split(' ')[0]))) {
                opt.selected = true;
            }
            courseSel.appendChild(opt);
        });

        courseWrap.appendChild(courseLbl);
        courseWrap.appendChild(courseSel);
        editBox.appendChild(courseWrap);

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn-submit';
        saveBtn.style.cssText = 'background:var(--primary); color:white; padding:12px; font-size:14px;';
        saveBtn.textContent = '確認修改此排程';
        saveBtn.addEventListener('click', () => window.submitBookingUpdate(item.id, item.eventId || ''));
        editBox.appendChild(saveBtn);

        card.appendChild(editBox);
        area.appendChild(card);
    });
};

window.toggleBookingEditForm = (id) => {
    const b = el(`editBk-${id}`);
    if (!b) return;
    b.style.display = b.style.display === 'block' ? 'none' : 'block';
};

window.cancelBooking = async (id, eventId) => {
    const confirmResult = await Swal.fire({
        title: '確認取消預約？',
        text: '確定要取消這筆預約嗎？系統將同步標記為「無效或取消」。',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: '確認取消',
        cancelButtonText: '返回'
    });
    if (!confirmResult.isConfirmed) return;

    await window.apiCall(
        'updateBookingRequestStatus',
        { reqId: id, newStatus: '無效或取消', eventId: eventId },
        '預約已更新為「無效或取消」！'
    );
    window.searchBks();
};

window.submitBookingUpdate = async (id, eventId) => {
    const sD = v(`ebSDate-${id}`);
    const sT = v(`ebSTime-${id}`);
    const eD = v(`ebEDate-${id}`);
    const eT = v(`ebETime-${id}`);

    if (!sD || !sT || !eD || !eT) {
        return Swal.fire('資料不全', '日期與時間必須完整填寫！', 'warning');
    }

    const confirmResult = await Swal.fire({
        title: '確認修改排程？',
        text: '系統將更新 BookingRequests 排程並維持「預約已確認」狀態。',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: '確認修改',
        cancelButtonText: '取消'
    });
    if (!confirmResult.isConfirmed) return;

    const payload = {
        id: String(id),
        eventId: String(eventId),
        newStart: `${sD} ${sT}`,
        newEnd: `${eD} ${eT}`,
        newCourse: String(v(`ebCourse-${id}`) || '其他')
    };

    await window.apiCall('updateBooking', payload, '預約排程已成功修改與同步！');
    window.searchBks();
};

/**
 * ============================================================================
 * 錦葳健康美學中心 - 點數銀行獨立模組 (js/points.js)
 * V2.0 全面第二代基準版：
 *   1. 獨立拆檔自 finance.js，未來點數規則迭代不影響財務結帳
 *   2. 支援「會員姓名」與「手機號碼 / JW_ID」雙向部分輸入自動匹配
 *   3. 任一欄位定位皆可導出完整會員資料與現有有效剩餘點數（A/B/C 分類明細）
 *   4. 全面採用 window.apiFetch() + window.escapeHtml() 防範 XSS 注入
 * ============================================================================
 */

window.handlePointAutocomplete = function(section, field) {
    const isIssue = (section === 'issue');
    const nameId = isIssue ? 'ptIssueName' : 'ptRefundName';
    const phoneId = isIssue ? 'ptIssuePhone' : 'ptRefundPhone';
    const nameListId = isIssue ? 'ptIssueNameList' : 'ptRefundNameList';
    const phoneListId = isIssue ? 'ptIssuePhoneList' : 'ptRefundPhoneList';

    const inputId = (field === 'name') ? nameId : phoneId;
    const listId = (field === 'name') ? nameListId : phoneListId;
    const secondaryId = (field === 'name') ? phoneId : nameId;

    window.showAutocomplete(inputId, listId, secondaryId, {
        fillField: field === 'name' ? 'name' : 'phone',
        secondaryField: field === 'name' ? 'phone' : 'name',
        onSelect: () => {
            if (isIssue) {
                window.queryPointMemberProfile('issue');
            } else {
                window.fetchWalletForRefund();
            }
        }
    });
};

/**
 * 渲染完整會員資訊與現有剩餘點數核對卡片
 */
function renderPointProfileCard(targetElId, member, wallet) {
    const box = el(targetElId);
    if (!box || !member || !wallet) return;

    const safeName = window.escapeHtml(member.name || '未登錄會員');
    const safeJwId = window.escapeHtml(member.jwId || '無');
    const safePhone = window.escapeHtml(member.phone || '無');
    const safeTier = window.escapeHtml(member.tier || '一般會員');
    const safeVip = member.vipName ? ` / 特約：${window.escapeHtml(member.vipName)}` : '';
    const pkgCount = Number(member.packages) || 0;

    const avail = Number(wallet.totalAvailable) || 0;
    const clsA = Number(wallet.classA) || 0;
    const clsBUn = Number(wallet.classBUnlocked) || 0;
    const clsBLk = Number(wallet.classBLocked) || 0;
    const clsC = Number(wallet.classC) || 0;

    box.innerHTML = `
        <div style="background:#ffffff; border:1px solid #86efac; border-radius:8px; padding:12px; font-size:13px; line-height:1.6; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px dashed #e5e7eb; padding-bottom:6px; margin-bottom:8px;">
                <strong style="font-size:15px; color:#1f2937;">👤 ${safeName}</strong>
                <span style="background:#f0fdf4; color:#15803d; border:1px solid #bbf7d0; padding:2px 8px; border-radius:12px; font-size:11px; font-weight:bold;">${safeTier}${safeVip}</span>
            </div>
            <div style="color:#4b5563; margin-bottom:8px;">
                編號：<strong>${safeJwId}</strong> ｜ 手機：<strong>${safePhone}</strong> ｜ 剩餘堂數：<strong>${pkgCount}</strong> 堂
            </div>
            <div style="background:#f9fafb; border-radius:6px; padding:10px; border:1px solid #e5e7eb;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <span style="font-weight:bold; color:#16a34a;">💰 目前可用點數餘額</span>
                    <span style="font-size:18px; font-weight:bold; color:#16a34a;">${avail} 點</span>
                </div>
                <div style="font-size:12px; color:#6b7280; display:grid; grid-template-columns:1fr 1fr; gap:4px;">
                    <div>• A類(本金)：<strong>${clsA}</strong> 點</div>
                    <div>• C類(短效)：<strong>${clsC}</strong> 點</div>
                    <div>• B類(已解鎖)：<strong>${clsBUn}</strong> 點</div>
                    <div>• B類(待解鎖)：<strong>${clsBLk}</strong> 點</div>
                </div>
            </div>
        </div>
    `;
}

/**
 * 透過姓名或手機／JW_ID 查詢完整會員資料與現有剩餘點數
 */
window.queryPointMemberProfile = async function(section = 'issue') {
    const nameInput = v(section === 'issue' ? 'ptIssueName' : 'ptRefundName').trim();
    const phoneInput = v(section === 'issue' ? 'ptIssuePhone' : 'ptRefundPhone').trim();
    const targetId = (section === 'issue') ? 'ptIssueProfileCard' : 'ptRefundArea';

    if (!nameInput && !phoneInput) {
        return Swal.fire('提醒', '請至少輸入「會員姓名」或「手機號碼 / JW_ID」！', 'warning');
    }

    const box = el(targetId);
    if (box) box.textContent = '連線查詢會員資料與點數餘額中...';

    try {
        const r = await window.apiFetch('getMemberPointProfile', {
            name: nameInput,
            phone: phoneInput
        });

        if (r && r.status === 'success' && r.data && r.data.member) {
            const m = r.data.member;
            // 自動補齊雙欄位，確保兩邊同步對標
            if (section === 'issue') {
                if (el('ptIssueName') && m.name && m.name !== '未登錄會員') el('ptIssueName').value = m.name;
                if (el('ptIssuePhone') && m.phone) el('ptIssuePhone').value = m.phone;
            } else {
                if (el('ptRefundName') && m.name && m.name !== '未登錄會員') el('ptRefundName').value = m.name;
                if (el('ptRefundPhone') && m.phone) el('ptRefundPhone').value = m.phone;
            }
            renderPointProfileCard(targetId, m, r.data.wallet);
        } else if (box) {
            box.innerHTML = `<p style="color:#ef4444; font-size:13px; margin:0;">${window.escapeHtml((r && r.message) || '查無會員資料')}</p>`;
        }
    } catch (e) {
        if (box) box.textContent = '網路連線異常，無法查詢。';
    }
};

/**
 * 點數發行（支援姓名／手機雙向定位，發行後即時更新餘額核對卡）
 */
window.issuePoints = async function() {
    const nameInput = v('ptIssueName').trim();
    const phoneInput = v('ptIssuePhone').trim();
    const aPts = parseInt(v('ptIssueA') || 0, 10);
    const bPts = parseInt(v('ptIssueB') || 0, 10);
    const cPts = parseInt(v('ptIssueC') || 0, 10);
    const note = v('ptIssueNote').trim();

    if (!nameInput && !phoneInput) {
        return Swal.fire('提醒', '請輸入發行對象的「姓名」或「手機號碼 / JW_ID」！', 'warning');
    }
    if (aPts <= 0 && bPts <= 0 && cPts <= 0) {
        return Swal.fire('提醒', '請至少輸入一種大於 0 的點數額度！', 'warning');
    }

    const targetLabel = nameInput && phoneInput
        ? `${nameInput} (${phoneInput})`
        : (nameInput || phoneInput);

    if (!confirm(`⚠️ 確認發行點數？\n對象: ${targetLabel}\nA類(本金): ${aPts}\nB類(解鎖): ${bPts}\nC類(短效): ${cPts}\n備註: ${note || '無'}`)) {
        return;
    }

    try {
        const res = await window.apiFetch('issuePoints', {
            name: nameInput,
            phone: phoneInput,
            a: aPts,
            b: bPts,
            c: cPts,
            note: note
        });
        if (res && res.status === 'success') {
            Swal.fire('發行成功', '點數發行成功，已寫入點數錢包並即時更新餘額！', 'success');
            el('ptIssueA').value = '';
            el('ptIssueB').value = '';
            el('ptIssueC').value = '';
            el('ptIssueNote').value = '';

            // 立即刷新會員卡片顯示最新剩餘點數，方便操作員核對
            if (res.data && res.data.member && res.data.wallet) {
                if (el('ptIssueName') && res.data.member.name) el('ptIssueName').value = res.data.member.name;
                if (el('ptIssuePhone') && res.data.member.phone) el('ptIssuePhone').value = res.data.member.phone;
                renderPointProfileCard('ptIssueProfileCard', res.data.member, res.data.wallet);
            }
        } else {
            Swal.fire('點數發行失敗', (res && res.message) || '未知錯誤', 'warning');
        }
    } catch (e) {
        Swal.fire('網路異常', '點數發行失敗，請檢查網路連線。', 'error');
    }
};

/**
 * 查詢退費對象完整會員資訊、現有餘額與可退本金／作廢贈點
 */
window.fetchWalletForRefund = async function() {
    const nameInput = v('ptRefundName').trim();
    const phoneInput = v('ptRefundPhone').trim();

    if (!nameInput && !phoneInput) {
        return Swal.fire('提醒', '請輸入退費對象的「姓名」或「手機號碼 / JW_ID」！', 'warning');
    }

    const area = el('ptRefundArea');
    area.textContent = '連線資料庫結算中...';

    try {
        const r = await window.apiFetch('fetchWalletRefundInfo', {
            name: nameInput,
            phone: phoneInput
        });
        if (r && r.status === 'success' && r.data) {
            const data = r.data;
            if (el('ptRefundName') && data.name && data.name !== '未登錄會員') el('ptRefundName').value = data.name;
            if (el('ptRefundPhone') && data.phone) el('ptRefundPhone').value = data.phone;

            const safeJwId = window.escapeHtml(data.jwId);
            const safeName = window.escapeHtml(data.name || '會員');
            const safePhone = window.escapeHtml(data.phone || '無');
            const safeTier = window.escapeHtml(data.tier || '一般會員');
            const refA = Number(data.refundableA) || 0;
            const voidBC = Number(data.voidableBC) || 0;
            const availTotal = data.wallet ? (Number(data.wallet.totalAvailable) || 0) : refA;

            if (refA === 0) {
                area.innerHTML = `
                    <div style="background:#fff; border:1px solid #fecaca; border-radius:8px; padding:12px; font-size:13px;">
                        <p style="margin:0 0 6px 0;"><strong>會員：</strong>${safeName} (${safeJwId} / ${safePhone}) [${safeTier}]</p>
                        <p style="margin:0 0 6px 0;"><strong>目前可用餘額：</strong>${availTotal} 點（含贈點 ${voidBC} 點）</p>
                        <p style="color:#ef4444; font-weight:bold; margin:0;">查無該會員可退費之 A 類本金點數。</p>
                    </div>
                `;
                return;
            }

            area.innerHTML = `
                <div style="background:#fff; border:1px solid #ef4444; border-radius:8px; padding:15px; margin-top:10px; font-size:13px; line-height:1.6;">
                    <p style="margin:0 0 6px 0;"><strong>會員：</strong>${safeName} (${safeJwId} / ${safePhone}) [${safeTier}]</p>
                    <p style="margin:0 0 6px 0;"><strong>目前可用總餘額：</strong>${availTotal} 點</p>
                    <p style="margin:0 0 6px 0;"><strong>可退本金 (A類)：</strong> <span style="color:#16a34a; font-size:18px; font-weight:bold;">${refA} 點</span> (= ${refA} 元新台幣)</p>
                    <p style="color:#ef4444; font-size:13px; font-weight:bold; margin:0 0 10px 0;">⚠️ 防禦機制警告：執行退費將連帶作廢關聯之 B、C 類贈點共計 <strong>${voidBC}</strong> 點。</p>
                    <button class="btn-submit" style="background:#ef4444; margin-top:5px; width:100%; padding:12px;" onclick="executeRefund('${safeJwId}', ${refA}, ${voidBC})">確認結算並執行退費作廢</button>
                </div>
            `;
        } else {
            area.textContent = '查詢失敗：' + ((r && r.message) || '未知錯誤');
        }
    } catch (e) {
        area.textContent = '網路異常，無法結算。';
    }
};

window.executeRefund = async function(jwId, refundA, voidBC) {
    if (!confirm(`【不可逆操作警告】\n確定退還 ${refundA} 元本金，並作廢 ${voidBC} 點無償贈點嗎？\n此動作將寫入不可篡改之作廢流水！`)) return;
    try {
        const r = await window.apiFetch('refundPoints', { jwId: jwId });
        if (r && r.status === 'success') {
            Swal.fire('退費完成', '退費與點數作廢已成功執行！', 'success');
            el('ptRefundArea').textContent = '';
            el('ptRefundName').value = '';
            el('ptRefundPhone').value = '';
        } else {
            Swal.fire('退費執行失敗', (r && r.message) || '未知錯誤', 'warning');
        }
    } catch (e) {
        Swal.fire('網路異常', '執行失敗，請檢查網路狀態。', 'error');
    }
};

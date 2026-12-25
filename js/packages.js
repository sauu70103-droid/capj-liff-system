/**
 * ============================================================================
 * 錦葳健康美學中心 - 套票與實體券管理模組 (js/packages.js)
 * V2.1 全面第二代基準版：
 *   1. 獨立模組管理套票方案設定（新增 / 編輯 / 上下架）
 *   2. 支援電子套票與實體紙本券發放，預設 12 個月自動推算到期日
 *   3. 支援合約／實體券拍照壓縮上雲並自動記錄雲端網址
 *   4. 全面採用 window.apiFetch() 與 window.escapeHtml() 防範 XSS 注入
 * ============================================================================
 */

window.cachedPackagePlans = [];
window.pkgIssuePhotoBase64 = '';
window.__packagesTabInitialized = false;

window.initPackagesTabData = function() {
    if (!el('pkgIssuePurchaseDate').value) {
        const today = new Date();
        const tzOffset = today.getTimezoneOffset() * 60000;
        const localToday = new Date(today - tzOffset).toISOString().split('T')[0];
        el('pkgIssuePurchaseDate').value = localToday;
    }
    window.recalcPkgIssueExpiry();

    if (!window.__packagesTabInitialized) {
        window.__packagesTabInitialized = true;
        window.loadPackagePlansUI();
        window.searchMemberPackagesUI();
    }
};

window.handlePkgFormTypeChange = function() {
    const formType = v('pkgIssueFormType') || '電子套票';
    const label = el('pkgIssuePhoneLabel');
    if (!label) return;
    if (formType === '實體紙本') {
        label.textContent = '購買人手機 / JW_ID (實體紙本選填，可留空)';
    } else {
        label.textContent = '手機號碼 / JW_ID (電子套票必填)';
    }
};

window.handlePkgAutocomplete = function(field) {
    const inputId = (field === 'name') ? 'pkgIssueName' : 'pkgIssuePhone';
    const listId = (field === 'name') ? 'pkgIssueNameList' : 'pkgIssuePhoneList';
    const secondaryId = (field === 'name') ? 'pkgIssuePhone' : 'pkgIssueName';

    window.showAutocomplete(inputId, listId, secondaryId, {
        fillField: field === 'name' ? 'name' : 'phone',
        secondaryField: field === 'name' ? 'phone' : 'name'
    });
};

window.recalcPkgIssueExpiry = function() {
    const purchaseDateStr = v('pkgIssuePurchaseDate');
    const months = Math.max(parseInt(v('pkgIssueMonths'), 10) || 12, 1);
    if (!purchaseDateStr) return;

    const parts = purchaseDateStr.split('-');
    if (parts.length !== 3) return;
    const base = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const exp = new Date(base.getFullYear(), base.getMonth() + months, base.getDate());

    const y = exp.getFullYear();
    const m = String(exp.getMonth() + 1).padStart(2, '0');
    const d = String(exp.getDate()).padStart(2, '0');
    if (el('pkgIssueExpiryDate')) {
        el('pkgIssueExpiryDate').value = `${y}-${m}-${d}`;
    }
};

window.handlePkgIssuePhotoSelect = async function(event) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    const statusEl = el('pkgIssuePhotoStatus');
    if (!file) {
        window.pkgIssuePhotoBase64 = '';
        if (statusEl) statusEl.textContent = '';
        return;
    }
    if (statusEl) statusEl.textContent = '圖片壓縮準備中...';
    try {
        window.pkgIssuePhotoBase64 = await window.compressImageFileToBase64(file, 1000, 0.72);
        if (statusEl) statusEl.textContent = `✅ 已就緒（${file.name}），送出發放時將自動存入雲端。`;
    } catch (e) {
        window.pkgIssuePhotoBase64 = '';
        if (statusEl) statusEl.textContent = '❌ 圖片處理失敗，請重新選擇。';
    }
};

// ============================================================================
// 一、套票方案管理（載入 / 套用 / 儲存）
// ============================================================================

window.loadPackagePlansUI = async function() {
    const listBox = el('pkgPlansList');
    const selBox = el('pkgIssuePlanSelect');
    if (listBox) listBox.textContent = '載入方案中...';

    try {
        const r = await window.apiFetch('getPackagePlans', {});
        if (r && r.status === 'success' && Array.isArray(r.data)) {
            window.cachedPackagePlans = r.data;
            renderPackagePlansList(r.data);

            if (selBox) {
                selBox.innerHTML = '<option value="">-- 手動填寫或選擇已上架方案 --</option>';
                r.data.filter(p => p.status === '上架').forEach(p => {
                    const opt = document.createElement('option');
                    opt.value = p.planId;
                    opt.textContent = `${p.planName} (${p.totalSessions}堂 / $${p.price} / ${p.validMonths}個月)`;
                    selBox.appendChild(opt);
                });
            }
        } else if (listBox) {
            listBox.textContent = '載入失敗：' + ((r && r.message) || '未知錯誤');
        }
    } catch (e) {
        if (listBox) listBox.textContent = '網路連線異常，無法載入方案。';
    }
};

function renderPackagePlansList(plans) {
    const listBox = el('pkgPlansList');
    if (!listBox) return;
    if (!plans || plans.length === 0) {
        listBox.innerHTML = '<p style="font-size:13px; color:var(--text-light); text-align:center;">尚無套票方案，請於上方新增。</p>';
        return;
    }

    let html = '';
    plans.forEach(p => {
        const isOn = p.status === '上架';
        const badgeColor = isOn ? '#16a34a' : '#6b7280';
        const safeId = window.escapeHtml(p.planId);
        html += `
            <div class="result-card" style="border-left-color:${badgeColor}; padding:10px; margin-bottom:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                    <strong>${window.escapeHtml(p.planName)}</strong>
                    <span style="background:${badgeColor}; color:white; padding:2px 8px; border-radius:10px; font-size:11px;">${window.escapeHtml(p.status)}</span>
                </div>
                <div style="font-size:12px; color:#4b5563;">
                    適用：${window.escapeHtml(p.course)}<br>
                    規格：<strong>${Number(p.totalSessions)}</strong> 堂 ｜ 售價：<strong>$${Number(p.price)}</strong>（均價 $${Number(p.unitPrice)}/堂）｜ 效期：${Number(p.validMonths)} 個月
                    ${p.note ? `<br>備註：${window.escapeHtml(p.note)}` : ''}
                </div>
                <div style="margin-top:8px; text-align:right;">
                    <button type="button" class="btn-small" style="background:#7c3aed; color:white;" onclick="editPackagePlan('${safeId}')">編輯此方案</button>
                </div>
            </div>
        `;
    });
    listBox.innerHTML = html;
}

window.editPackagePlan = function(planId) {
    const plan = window.cachedPackagePlans.find(p => p.planId === planId);
    if (!plan) return;
    if (el('pkgPlanId')) el('pkgPlanId').value = plan.planId;
    if (el('pkgPlanName')) el('pkgPlanName').value = plan.planName;
    if (el('pkgPlanCourse')) el('pkgPlanCourse').value = plan.course || '其他';
    if (el('pkgPlanSessions')) el('pkgPlanSessions').value = plan.totalSessions;
    if (el('pkgPlanPrice')) el('pkgPlanPrice').value = plan.price;
    if (el('pkgPlanMonths')) el('pkgPlanMonths').value = plan.validMonths || 12;
    if (el('pkgPlanStatus')) el('pkgPlanStatus').value = plan.status || '上架';
    if (el('pkgPlanNote')) el('pkgPlanNote').value = plan.note || '';
    if (el('pkgPlanName')) el('pkgPlanName').scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.resetPackagePlanForm = function() {
    if (el('pkgPlanId')) el('pkgPlanId').value = '';
    if (el('pkgPlanName')) el('pkgPlanName').value = '';
    if (el('pkgPlanSessions')) el('pkgPlanSessions').value = '10';
    if (el('pkgPlanPrice')) el('pkgPlanPrice').value = '0';
    if (el('pkgPlanMonths')) el('pkgPlanMonths').value = '12';
    if (el('pkgPlanStatus')) el('pkgPlanStatus').value = '上架';
    if (el('pkgPlanNote')) el('pkgPlanNote').value = '';
};

window.savePackagePlanUI = async function() {
    const payload = {
        planId: v('pkgPlanId').trim(),
        planName: v('pkgPlanName').trim(),
        course: v('pkgPlanCourse'),
        totalSessions: parseInt(v('pkgPlanSessions'), 10) || 1,
        price: parseInt(v('pkgPlanPrice'), 10) || 0,
        validMonths: parseInt(v('pkgPlanMonths'), 10) || 12,
        status: v('pkgPlanStatus'),
        note: v('pkgPlanNote').trim()
    };

    if (!payload.planName) {
        return Swal.fire('提醒', '請填寫套票方案名稱！', 'warning');
    }

    const r = await window.apiCall('savePackagePlan', payload, '套票方案已成功儲存！');
    if (r && r.status === 'success') {
        window.resetPackagePlanForm();
        window.loadPackagePlansUI();
    }
};

window.applySelectedPackagePlan = function() {
    const planId = v('pkgIssuePlanSelect');
    const plan = window.cachedPackagePlans.find(p => p.planId === planId);
    if (!plan) return;

    if (el('pkgIssuePlanName')) el('pkgIssuePlanName').value = plan.planName;
    if (el('pkgIssueCourse')) el('pkgIssueCourse').value = plan.course || '其他';
    if (el('pkgIssueSessions')) el('pkgIssueSessions').value = plan.totalSessions;
    if (el('pkgIssuePrice')) el('pkgIssuePrice').value = plan.price;
    if (el('pkgIssueMonths')) el('pkgIssueMonths').value = plan.validMonths || 12;
    window.recalcPkgIssueExpiry();
};

// ============================================================================
// 二、發放套票與查詢總帳
// ============================================================================

window.issueMemberPackageUI = async function() {
    const formType = v('pkgIssueFormType') || '電子套票';
    const memberName = v('pkgIssueName').trim();
    const memberPhone = v('pkgIssuePhone').trim();
    const planName = v('pkgIssuePlanName').trim();
    const course = v('pkgIssueCourse');
    const totalSessions = parseInt(v('pkgIssueSessions'), 10) || 1;
    const paidPrice = parseInt(v('pkgIssuePrice'), 10) || 0;
    const purchaseDate = v('pkgIssuePurchaseDate');
    const validMonths = parseInt(v('pkgIssueMonths'), 10) || 12;
    const expiryDate = v('pkgIssueExpiryDate');
    const customCode = v('pkgIssueCustomCode').trim();
    const note = v('pkgIssueNote').trim();

    if (!memberName) return Swal.fire('提醒', '請填寫購買人／會員姓名！', 'warning');
    if (formType === '電子套票' && !memberPhone) {
        return Swal.fire('提醒', '電子套票須填寫手機號碼或 JW_ID！', 'warning');
    }
    if (!planName) return Swal.fire('提醒', '請填寫套票方案名稱！', 'warning');

    if (!confirm(`⚠️ 確認發放套票？\n形式：${formType}\n對象：${memberName} (${memberPhone || '無手機'})\n方案：${planName}\n堂數：${totalSessions} 堂 / 實付 $${paidPrice}\n優惠到期日：${expiryDate}`)) {
        return;
    }

    Swal.fire({ title: '發放寫入中...', text: '正在寫入財務套票總帳並同步憑證照片', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    try {
        const r = await window.apiFetch('issueMemberPackage', {
            formType: formType,
            memberName: memberName,
            memberPhone: memberPhone,
            planId: v('pkgIssuePlanSelect'),
            planName: planName,
            course: course,
            totalSessions: totalSessions,
            paidPrice: paidPrice,
            purchaseDate: purchaseDate,
            validMonths: validMonths,
            expiryDate: expiryDate,
            customCode: customCode,
            photoBase64: window.pkgIssuePhotoBase64 || '',
            note: note
        }, 20000);

        if (r && r.status === 'success' && r.data) {
            Swal.fire(
                '發放成功',
                `套票編號：${r.data.packageCode}\n單堂均價：$${r.data.unitPrice}\n優惠到期日：${r.data.expiryDate}${r.data.photoUrl ? '\n✅ 憑證照片已存入雲端' : ''}`,
                'success'
            );
            el('pkgIssueCustomCode').value = '';
            el('pkgIssueNote').value = '';
            if (el('pkgIssuePhotoInput')) el('pkgIssuePhotoInput').value = '';
            if (el('pkgIssuePhotoStatus')) el('pkgIssuePhotoStatus').textContent = '';
            window.pkgIssuePhotoBase64 = '';
            window.searchMemberPackagesUI();
        } else {
            Swal.fire('發放失敗', (r && r.message) || '未知錯誤', 'warning');
        }
    } catch (e) {
        Swal.fire('網路異常', '發放連線逾時或發生錯誤，請檢查網路。', 'error');
    }
};

window.searchMemberPackagesUI = async function() {
    const area = el('pkgLedgerList');
    if (!area) return;
    area.textContent = '查詢財務套票總帳中...';

    const kw = v('pkgSearchKw').trim();
    const onlyActive = el('pkgSearchOnlyActive') ? el('pkgSearchOnlyActive').checked : true;

    const payload = { onlyActive: onlyActive };
    if (kw) {
        if (/^(PK|PV)-/i.test(kw)) payload.packageCode = kw;
        else if (/^(JW)?09\d+/i.test(kw)) payload.phone = kw;
        else payload.name = kw;
    }

    try {
        const r = await window.apiFetch('getMemberPackages', payload, 12000);
        if (r && r.status === 'success' && Array.isArray(r.data)) {
            if (r.data.length === 0) {
                area.innerHTML = '<p style="font-size:13px; color:var(--text-light); text-align:center;">查無符合條件的套票紀錄。</p>';
                return;
            }
            let html = '';
            r.data.forEach(item => {
                let badgeBg = '#16a34a';
                if (item.status === '逾期需補差') badgeBg = '#dc2626';
                else if (item.status === '已用完' || item.status === '作廢') badgeBg = '#6b7280';

                const typeTag = item.formType === '實體紙本' ? '🎫 實體紙本' : '💳 電子套票';
                const photoLink = item.photoUrl
                    ? `<a href="${window.escapeHtml(item.photoUrl)}" target="_blank" style="color:#0284c7; font-weight:bold; text-decoration:underline;">📷 查看雲端憑證</a>`
                    : '<span style="color:#9ca3af;">無憑證照片</span>';

                html += `
                    <div class="result-card" style="border-left-color:${badgeBg}; padding:12px; margin-bottom:10px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                            <strong>${window.escapeHtml(item.memberName)} <span style="font-size:12px; color:#6b7280; font-weight:normal;">(${window.escapeHtml(item.packageCode)})</span></strong>
                            <span style="background:${badgeBg}; color:white; padding:2px 8px; border-radius:10px; font-size:11px; font-weight:bold;">${window.escapeHtml(item.status)}</span>
                        </div>
                        <div style="font-size:12px; color:#374151; line-height:1.6;">
                            ${typeTag} ｜ 方案：<strong>${window.escapeHtml(item.planName)}</strong><br>
                            剩餘堂數：<strong style="color:${badgeBg}; font-size:14px;">${Number(item.remainingSessions)}</strong> / ${Number(item.originalSessions)} 堂（單堂均價 $${Number(item.unitPrice)}）<br>
                            購買日：${window.escapeHtml(item.purchaseDate)} ｜ 優惠到期日：<strong>${window.escapeHtml(item.expiryDate)}</strong><br>
                            ${photoLink}
                            ${item.note ? `<br>備註：${window.escapeHtml(item.note)}` : ''}
                        </div>
                    </div>
                `;
            });
            area.innerHTML = html;
        } else {
            area.textContent = '查詢失敗：' + ((r && r.message) || '未知錯誤');
        }
    } catch (e) {
        area.textContent = '網路連線異常。';
    }
};

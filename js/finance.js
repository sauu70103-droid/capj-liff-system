/**
 * ============================================================================
 * 錦葳健康美學中心 - 後台財務結帳與異動模組 (js/finance.js)
 * V2.1 混用付款與套票核銷整合版：
 *   1. 支援「套票扣堂 + 逾期補差價 + 實體券折抵 + 點數扣抵 + 現金/轉帳」混用結帳
 *   2. 套票逾期自動偵測並依單堂均價自動帶出補差價（可手動微調）
 *   3. 支援實體券核銷現場拍照壓縮上雲存證
 *   4. 全面使用 window.apiFetch() 與 window.escapeHtml() 防範 XSS 注入
 * ============================================================================
 */

// V2.1 混用付款狀態物件
window.mixedPayState = {
    selectedPkg: null,
    memberPkgList: [],
    pkgPhotoBase64: '',
    voucherPhotoBase64: ''
};

function toggleRem() {
    const method = v('fPay');

    el('transferBox').classList.add('hidden');
    el('packageBox').classList.add('hidden');
    el('remotePayBox').classList.add('hidden');

    if (method === '轉帳/匯款') {
        el('transferBox').classList.remove('hidden');
    } else if (method === '扣堂' || method === '點數扣抵_實體') {
        el('packageBox').classList.remove('hidden');
    } else if (method === '點數代付_遠端') {
        el('remotePayBox').classList.remove('hidden');
    }
}

// ============================================================================
// V2.1 混用折抵面板（套票 / 實體券 / 點數）
// ============================================================================

window.toggleMixedPayPanel = function() {
    const panel = el('mixedPayPanel');
    if (panel) panel.classList.toggle('hidden');
};

window.lookupMixedPackageCode = async function() {
    const code = v('mixPkgCodeInput').trim();
    if (!code) return Swal.fire('提醒', '請輸入套票或實體券編號！', 'warning');

    const infoBox = el('mixPkgInfoBox');
    if (infoBox) infoBox.textContent = '查詢券號中...';

    try {
        const r = await window.apiFetch('lookupVoucherByCode', { packageCode: code });
        if (r && r.status === 'success' && r.data) {
            applyMixedPackageObj(r.data);
        } else if (infoBox) {
            infoBox.innerHTML = `<span style="color:#dc2626;">${window.escapeHtml((r && r.message) || '查無此券號')}</span>`;
        }
    } catch (e) {
        if (infoBox) infoBox.textContent = '網路異常，無法查詢。';
    }
};

window.loadCartMemberPackages = async function() {
    if (cart.length === 0) return Swal.fire('提醒', '請先從中台清單帶入結帳會員！', 'warning');
    const first = cart[0];
    const infoBox = el('mixPkgInfoBox');
    const sel = el('mixPkgSelect');
    if (infoBox) infoBox.textContent = `正在查詢 ${first.name} 的可用套票...`;

    try {
        const r = await window.apiFetch('getMemberPackages', {
            name: first.name,
            phone: first.phone || '',
            onlyActive: true
        });
        if (r && r.status === 'success' && Array.isArray(r.data) && r.data.length > 0) {
            window.mixedPayState.memberPkgList = r.data;
            if (sel) {
                sel.innerHTML = '<option value="">-- 請選擇要核銷的套票 --</option>';
                r.data.forEach(p => {
                    const opt = document.createElement('option');
                    opt.value = p.packageCode;
                    const overdueTag = p.isOverdue ? ' [已逾期需補差]' : '';
                    opt.textContent = `${p.packageCode}｜${p.planName} (餘${p.remainingSessions}堂 / 均價$${p.unitPrice})${overdueTag}`;
                    sel.appendChild(opt);
                });
                sel.classList.remove('hidden');
            }
            if (infoBox) infoBox.textContent = `✅ 找到 ${r.data.length} 張可用套票，請於上方下拉選單選擇。`;
        } else {
            if (sel) sel.classList.add('hidden');
            if (infoBox) infoBox.textContent = `目前查無 ${first.name} 尚有餘堂的套票。`;
        }
    } catch (e) {
        if (infoBox) infoBox.textContent = '網路異常，無法查詢。';
    }
};

window.selectMixedPackageFromList = function() {
    const code = v('mixPkgSelect');
    const pkg = window.mixedPayState.memberPkgList.find(p => p.packageCode === code);
    if (pkg) applyMixedPackageObj(pkg);
};

function applyMixedPackageObj(pkg) {
    if (pkg.remainingSessions <= 0 || pkg.status === '作廢') {
        Swal.fire('無法使用', `套票 ${pkg.packageCode} 目前狀態為「${pkg.status}」，剩餘 ${pkg.remainingSessions} 堂。`, 'warning');
        return;
    }

    window.mixedPayState.selectedPkg = pkg;
    if (el('mixPkgCodeInput')) el('mixPkgCodeInput').value = pkg.packageCode;
    if (el('mixPkgControls')) el('mixPkgControls').classList.remove('hidden');

    const cartTotal = cart.reduce((acc, cur) => acc + Number(cur.price || 0), 0);
    const firstPrice = cart.length > 0 ? (Number(cart[0].price) || 0) : 0;

    // 計算預設折抵與逾期補差價
    let defaultDiscount = firstPrice > 0 ? firstPrice : (Number(pkg.unitPrice) || 0);
    let defaultOverdueDiff = 0;

    if (pkg.isOverdue) {
        // 逾期絕不作廢：以單堂均價折抵，自動帶出與現場原價之差額
        defaultDiscount = firstPrice > 0 ? Math.min(firstPrice, Number(pkg.unitPrice) || 0) : (Number(pkg.unitPrice) || 0);
        defaultOverdueDiff = firstPrice > (Number(pkg.unitPrice) || 0)
            ? (firstPrice - (Number(pkg.unitPrice) || 0))
            : 0;
        // 若已用單堂均價折抵，則差額已反映在 (總價 - 折抵)，避免重複加計
        defaultDiscount = firstPrice;
    }

    if (el('mixPkgSessions')) el('mixPkgSessions').value = '1';
    if (el('mixPkgDiscount')) el('mixPkgDiscount').value = String(Math.min(defaultDiscount, cartTotal || defaultDiscount));
    if (el('mixPkgOverdueDiff')) el('mixPkgOverdueDiff').value = String(defaultOverdueDiff);

    const infoBox = el('mixPkgInfoBox');
    if (infoBox) {
        const overdueAlert = pkg.isOverdue
            ? `<div style="color:#dc2626; font-weight:bold; margin-top:4px;">⚠️ 此套票已過優惠期（${window.escapeHtml(pkg.expiryDate)}），已依單堂均價 $${Number(pkg.unitPrice)} 自動試算補差價 $${defaultOverdueDiff}（可手動微調）！</div>`
            : `<div style="color:#16a34a; font-weight:bold; margin-top:4px;">✅ 優惠效期內（至 ${window.escapeHtml(pkg.expiryDate)}）</div>`;
        infoBox.innerHTML = `
            <div style="background:#f9fafb; border:1px solid #e5e7eb; padding:8px; border-radius:6px;">
                <strong>${window.escapeHtml(pkg.packageCode)}</strong>（${window.escapeHtml(pkg.formType)}）｜ 購買人：${window.escapeHtml(pkg.memberName)}<br>
                方案：${window.escapeHtml(pkg.planName)} ｜ 餘 <strong>${Number(pkg.remainingSessions)}</strong> 堂（均價 $${Number(pkg.unitPrice)}）
                ${overdueAlert}
            </div>
        `;
    }

    window.recalcMixedCheckout();
}

window.clearMixedPackageSelection = function() {
    window.mixedPayState.selectedPkg = null;
    window.mixedPayState.pkgPhotoBase64 = '';
    if (el('mixPkgCodeInput')) el('mixPkgCodeInput').value = '';
    if (el('mixPkgSelect')) { el('mixPkgSelect').value = ''; el('mixPkgSelect').classList.add('hidden'); }
    if (el('mixPkgControls')) el('mixPkgControls').classList.add('hidden');
    if (el('mixPkgInfoBox')) el('mixPkgInfoBox').textContent = '';
    if (el('mixPkgDiscount')) el('mixPkgDiscount').value = '0';
    if (el('mixPkgOverdueDiff')) el('mixPkgOverdueDiff').value = '0';
    if (el('mixPkgPhotoInput')) el('mixPkgPhotoInput').value = '';
    if (el('mixPkgPhotoStatus')) el('mixPkgPhotoStatus').textContent = '';
    window.recalcMixedCheckout();
};

window.handleMixedPhotoSelect = async function(event, target) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    const statusEl = el(target === 'pkg' ? 'mixPkgPhotoStatus' : 'mixVoucherPhotoStatus');
    if (!file) {
        if (target === 'pkg') window.mixedPayState.pkgPhotoBase64 = '';
        else window.mixedPayState.voucherPhotoBase64 = '';
        if (statusEl) statusEl.textContent = '';
        return;
    }
    if (statusEl) statusEl.textContent = '圖片壓縮準備中...';
    try {
        const b64 = await window.compressImageFileToBase64(file, 1000, 0.72);
        if (target === 'pkg') window.mixedPayState.pkgPhotoBase64 = b64;
        else window.mixedPayState.voucherPhotoBase64 = b64;
        if (statusEl) statusEl.textContent = `✅ 憑證已就緒（${file.name}）`;
    } catch (e) {
        if (statusEl) statusEl.textContent = '❌ 圖片處理失敗';
    }
};

window.recalcMixedCheckout = function() {
    const cartTotal = cart.reduce((acc, cur) => acc + Number(cur.price || 0), 0);
    const pkgDiscount = window.mixedPayState.selectedPkg ? (parseInt(v('mixPkgDiscount'), 10) || 0) : 0;
    const overdueDiff = window.mixedPayState.selectedPkg ? (parseInt(v('mixPkgOverdueDiff'), 10) || 0) : 0;
    const voucherDiscount = parseInt(v('mixVoucherDiscount'), 10) || 0;
    const pointDeduct = parseInt(v('mixPointDeduct'), 10) || 0;

    const finalPayable = Math.max(0, cartTotal - pkgDiscount - voucherDiscount - pointDeduct + overdueDiff);
    if (el('mixFinalPayVal')) {
        el('mixFinalPayVal').textContent = '$' + finalPayable;
    }
    return {
        cartTotal,
        pkgDiscount,
        overdueDiff,
        voucherDiscount,
        pointDeduct,
        finalPayable
    };
};

function resetAllMixedPaymentUI() {
    window.clearMixedPackageSelection();
    window.mixedPayState.voucherPhotoBase64 = '';
    if (el('mixVoucherDiscount')) el('mixVoucherDiscount').value = '0';
    if (el('mixVoucherNote')) el('mixVoucherNote').value = '';
    if (el('mixVoucherPhotoInput')) el('mixVoucherPhotoInput').value = '';
    if (el('mixVoucherPhotoStatus')) el('mixVoucherPhotoStatus').textContent = '';
    if (el('mixPointDeduct')) el('mixPointDeduct').value = '0';
    if (el('mixPointPayerPhone')) el('mixPointPayerPhone').value = '';
    window.recalcMixedCheckout();
}

// ============================================================================
// 原有財務結帳與中台待結帳流程（完整保留並連動混用試算）
// ============================================================================

async function checkPackageAssets() {
    if (cart.length === 0) return Swal.fire('提醒', '購物車內目前無會員，請先帶入中台清單。', 'warning');
    const area = el('packageStatusArea');
    area.textContent = '連線讀取存摺中...';
    const names = cart.map(c => c.name);

    try {
        const r = await window.apiFetch('checkPackageStatus', { names: names });
        if (r && r.status === 'success') {
            if (!r.data || r.data.length === 0) {
                area.innerHTML = '目前資料庫尚無此會員的購買紀錄。<br>💡 結帳將自動為新客開戶建檔。';
            } else {
                let html = '';
                r.data.forEach(m => {
                    html += `<div style="margin-bottom:12px; padding-bottom:12px; border-bottom: 1px dashed var(--border);">
                                <span style="font-size: 16px; font-weight: bold; color: var(--primary);">${window.escapeHtml(m.name)}</span><br>
                                專案：${window.escapeHtml(m.courseName)}<br>
                                堂數：已用 <span style="color:#ef4444; font-weight:bold;">${window.escapeHtml(m.used)}</span> / 剩餘 <span style="color:#4ade80; font-weight:bold;">${window.escapeHtml(m.remain)}</span><br>
                                <span style="color:var(--text-light); font-size:12px;">(前次紀錄: ${window.escapeHtml(m.lastRecord || '無')})</span>
                             </div>`;
                });
                area.innerHTML = html;
            }
        } else {
            area.textContent = '讀取失敗：' + ((r && r.message) || '未知錯誤');
        }
    } catch (e) {
        area.textContent = '網路連線異常。';
    }
}

async function loadPend() {
    const btn = el('btnFetchPending');
    if (btn) btn.textContent = '讀取中...';
    try {
        const memRes = await window.apiFetch('fetchMembers', {});
        const members = (memRes && memRes.data) ? memRes.data : [];
        window.membersData = members;

        const r = await window.apiFetch('fetchPendingCheckouts', {});
        el('pendArea').textContent = '';

        if (r && r.status === 'success' && Array.isArray(r.data) && r.data.length > 0) {
            r.data.forEach(i => {
                const d = document.createElement('div');
                d.className = 'pending-item';
                const displayCourse = (i.course || '未定').replace(/\(.*?\)/g, '');
                d.textContent = `+ ${i.name} [${i.dateStr}] [${displayCourse}]`;

                d.onclick = () => {
                    let matchedCourse = '無痛滑罐放鬆 (快速修復)';
                    let matchedPrice = 600;
                    const rawC = i.course || '';

                    if (rawC.includes('全身深度') || rawC.includes('深度重整')) {
                        matchedCourse = '全身深度重整 (全身放鬆+全身傳統整復)';
                        matchedPrice = 3600;
                    } else if (rawC.includes('重點平衡') || rawC.includes('平衡調理')) {
                        matchedCourse = '重點平衡調理 (半身放鬆+全身傳統整復)';
                        matchedPrice = rawC.includes('滑罐') ? 2200 : 2000;
                    } else if (rawC.includes('單部位') || rawC.includes('精準調理')) {
                        matchedCourse = '單部位舒緩修復 (精準調理)';
                        matchedPrice = 600;
                    } else if (rawC.includes('無痛滑罐') || rawC.includes('快速修復')) {
                        matchedCourse = '無痛滑罐放鬆 (快速修復)';
                        matchedPrice = 600;
                    } else if (rawC.includes('套票') || rawC.includes('純購')) {
                        matchedCourse = '專案套票/多堂課程 (純購買)';
                        matchedPrice = 0;
                    }

                    const memData = members.find(m => m.name === i.name);
                    const isVip = memData ? memData.isVip : false;
                    const finalPrice = isVip ? Math.round(matchedPrice * 0.88) : matchedPrice;

                    cart.push({
                        id: 'i' + Date.now() + Math.random().toString(36).substr(2, 3),
                        name: i.name,
                        phone: i.phone || '',
                        course: matchedCourse,
                        hero: i.hero || '奎元',
                        basePrice: matchedPrice,
                        price: finalPrice,
                        note: '',
                        isVip: isVip,
                        vipName: memData ? memData.vipName : '',
                        orderId: i.orderId || ''
                    });
                    renderCart();
                    if (v('fPay') === '扣堂' || v('fPay') === '點數扣抵_實體') checkPackageAssets();
                };
                el('pendArea').appendChild(d);
            });
        } else {
            el('pendArea').textContent = (r && r.status === 'error')
                ? '讀取失敗：' + r.message
                : '目前中台沒有待結帳的會員。';
        }
    } catch (e) {
        console.error(e);
        el('pendArea').textContent = '網路連線異常，請稍後再試。';
    } finally {
        if (btn) btn.textContent = '📥 載入中台待結帳清單';
    }
}

function renderCart() {
    el('cBody').innerHTML = '';
    let totalSum = 0;

    window.uc = (id, field, val) => {
        const item = cart.find(x => x.id === id);
        if (item) {
            item[field] = val;
            if (field === 'course') {
                let basePrice = 600;
                if (val.includes('深度重整')) basePrice = 3600;
                else if (val.includes('重點平衡')) basePrice = 2000;
                else if (val.includes('單部位')) basePrice = 600;
                else if (val.includes('無痛滑罐')) basePrice = 600;
                else if (val.includes('套票')) basePrice = 0;
                item.basePrice = basePrice;
                item.price = item.isVip ? Math.round(item.basePrice * 0.88) : item.basePrice;
                renderCart();
            } else if (field === 'price') {
                item.price = Number(val) || 0;
                el('cSum').textContent = '$' + cart.reduce((acc, cur) => acc + Number(cur.price || 0), 0);
                window.recalcMixedCheckout();
            }
        }
    };

    window.toggleVip = (id, isChecked) => {
        const item = cart.find(x => x.id === id);
        if (item) {
            item.isVip = isChecked;
            item.price = isChecked ? Math.round(item.basePrice * 0.88) : item.basePrice;
            renderCart();
        }
    };

    cart.forEach(i => {
        totalSum += Number(i.price || 0);
        const c = i.course || '';
        const safeId = window.escapeHtml(i.id);
        const safeName = window.escapeHtml(i.name);
        const safeOrderId = window.escapeHtml(i.orderId);
        const safeVipName = window.escapeHtml(i.vipName);
        const safeNote = window.escapeHtml(i.note);
        const safePrice = Number(i.price) || 0;

        el('cBody').innerHTML += `
        <div class="cart-item-card">
            <button class="cart-item-del" onclick="cart=cart.filter(x=>x.id!=='${safeId}');renderCart()">✕</button>
            <div class="cart-item-row" style="padding-right: 35px;">
                <div>
                    <label style="font-size:12px;margin-bottom:2px;">會員姓名 <span style="color:#888;">${safeOrderId ? '[' + safeOrderId + ']' : ''}</span></label>
                    <div class="autocomplete-container">
                        <input value="${safeName}" onkeyup="uc('${safeId}','name',this.value); showAutocomplete('cartName-${safeId}', 'cartDrop-${safeId}', null)" onfocus="showAutocomplete('cartName-${safeId}', 'cartDrop-${safeId}', null)" id="cartName-${safeId}" style="padding:6px;font-size:14px;" autocomplete="off">
                        <div id="cartDrop-${safeId}" class="autocomplete-list"></div>
                    </div>
                </div>
                <div>
                    <label style="font-size:12px;margin-bottom:2px;">調理師傅</label>
                    <select onchange="uc('${safeId}','hero',this.value)" style="padding:6px;font-size:14px;">
                        <option value="千芳" ${i.hero === '千芳' ? 'selected' : ''}>千芳</option>
                        <option value="奎元" ${i.hero === '奎元' ? 'selected' : ''}>奎元</option>
                    </select>
                </div>
            </div>

            <div style="margin-bottom:10px; font-size:13px; color:var(--primary); font-weight:bold;">
                <label style="display:inline;"><input type="checkbox" onchange="toggleVip('${safeId}', this.checked)" ${i.isVip ? 'checked' : ''}> 💎 啟用特約 88 折優惠</label>
                ${safeVipName ? `<span style="color:var(--text-light); font-size:12px; font-weight:normal;">(偵測：${safeVipName})</span>` : ''}
            </div>
            <div class="cart-item-row">
                <div style="flex:2;">
                    <label style="font-size:12px;margin-bottom:2px;">消費項目</label>
                    <select onchange="uc('${safeId}','course',this.value)" style="padding:6px;font-size:14px;">
                        <option value="無痛滑罐放鬆 (快速修復)" ${c.includes('無痛滑罐放鬆') ? 'selected' : ''}>無痛滑罐放鬆 (快速修復)</option>
                        <option value="單部位舒緩修復 (精準調理)" ${c.includes('單部位舒緩修復') ? 'selected' : ''}>單部位舒緩修復 (精準調理)</option>
                        <option value="重點平衡調理 (半身放鬆+全身傳統整復)" ${c.includes('重點平衡調理') ? 'selected' : ''}>重點平衡調理 (半身放鬆+全身傳統整復)</option>
                        <option value="全身深度重整 (全身放鬆+全身傳統整復)" ${c.includes('全身深度重整') ? 'selected' : ''}>全身深度重整 (全身放鬆+全身傳統整復)</option>
                        <option value="專案套票/多堂課程 (純購買)" ${c.includes('套票') ? 'selected' : ''}>專案套票/多堂課程 (純購買)</option>
                        <option value="其他" ${c === '其他' ? 'selected' : ''}>其他</option>
                    </select>
                </div>
                <div style="flex:1;">
                    <label style="font-size:12px;margin-bottom:2px;">金額</label>
                    <input type="number" value="${safePrice}" onchange="uc('${safeId}','price',this.value)" style="padding:6px;font-size:14px; font-weight:bold; color:var(--primary);">
                </div>
            </div>
            <div>
                <input value="${safeNote}" placeholder="調理細節或備註..." onchange="uc('${safeId}','note',this.value)" style="padding:6px;font-size:13px;">
            </div>
        </div>`;
    });
    el('cSum').textContent = '$' + totalSum;
    window.recalcMixedCheckout();
}

function base64ToBlob(base64, mime) {
    const byteString = atob(base64.split(',')[1]);
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i);
    }
    return new Blob([ab], { type: mime });
}

window.addEventListener('DOMContentLoaded', () => {
    const btnShare = el('btnUniversalShare');
    if (btnShare) {
        btnShare.onclick = async () => {
            if (!window.currentReceiptBase64) return;
            const blob = base64ToBlob(window.currentReceiptBase64, 'image/png');
            const file = new File([blob], window.currentReceiptFileName, { type: 'image/png' });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                try {
                    await navigator.share({ files: [file], title: '錦葳結帳明細', text: '感謝您的蒞臨！' });
                } catch (error) {}
            } else {
                try {
                    const url = window.URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = window.currentReceiptFileName;
                    a.click();
                    window.URL.revokeObjectURL(url);
                } catch (e) {
                    Swal.fire('提示', '您的系統目前阻擋了直接下載功能。請直接長按畫面上的收據圖片即可存檔！', 'info');
                }
            }
        };
    }
});

async function processCart() {
    if (cart.length === 0) return Swal.fire('提醒', '結帳核對清單內無資料！', 'warning');

    const btn = el('btnCheckout');
    btn.textContent = '處理中，請稍候...';
    btn.disabled = true;

    const fid = 'F' + Date.now();
    const fd = v('fDate'), ft = v('fTime');
    let finalCheckoutTime = '';
    if (fd && ft) {
        finalCheckoutTime = `${fd} ${ft}`;
    } else {
        const nowObj = new Date();
        const tzOffset = nowObj.getTimezoneOffset() * 60000;
        finalCheckoutTime = (new Date(nowObj - tzOffset)).toISOString().slice(0, 16).replace('T', ' ');
    }

    const rawPayMethod = v('fPay');
    const genNote = v('fGenNote').trim();
    const calc = window.recalcMixedCheckout();

    // 判斷是否啟用 V2.1 混用付款折抵
    const hasMixedPkg = Boolean(window.mixedPayState.selectedPkg);
    const hasMixedVoucher = calc.voucherDiscount > 0;
    const hasMixedPoint = calc.pointDeduct > 0;
    const isMixedActive = hasMixedPkg || hasMixedVoucher || hasMixedPoint;

    // ==========================================
    // 支付分流：遠端代付 Token 發起模式
    // ==========================================
    if (rawPayMethod === '點數代付_遠端') {
        const payerPhone = v('fRemotePayerPhone').trim();
        if (!payerPhone) {
            btn.textContent = '執行結帳動作';
            btn.disabled = false;
            return Swal.fire('資料不全', '遠端代付模式必須填寫代付者(付款人)的手機號碼！', 'warning');
        }

        try {
            const r = await window.apiFetch('generateRemotePaymentToken', {
                orderId: fid,
                payerPhone: payerPhone,
                totalAmount: calc.finalPayable,
                cartItems: cart,
                generalNote: genNote,
                startTime: finalCheckoutTime
            }, 12000);

            btn.textContent = '執行結帳動作';
            btn.disabled = false;

            if (r && r.status === 'success') {
                Swal.fire('代付發起成功', `系統已產生授權 Token，請通知付款人 (${payerPhone}) 透過官方 LINE 開啟並簽名授權，系統將自動完成扣點。`, 'success');
                cart = [];
                renderCart();
                resetAllMixedPaymentUI();
                el('fRemotePayerPhone').value = '';
                el('fGenNote').value = '';
            } else {
                Swal.fire('代付發起失敗', (r && r.message) || '未知錯誤', 'warning');
            }
        } catch (e) {
            btn.textContent = '執行結帳動作';
            btn.disabled = false;
            Swal.fire('網路異常', '發起代付失敗，請稍後再試。', 'error');
        }
        return;
    }

    // ==========================================
    // 實體結帳 (含混用付款) 與收據產生模式
    // ==========================================
    let mixedPaymentPayload = null;
    const receiptMixNotes = [];

    if (isMixedActive) {
        mixedPaymentPayload = {
            packageUse: hasMixedPkg ? {
                packageCode: window.mixedPayState.selectedPkg.packageCode,
                deductSessions: parseInt(v('mixPkgSessions'), 10) || 1,
                discountValue: calc.pkgDiscount,
                overdueDiffAmount: calc.overdueDiff,
                voucherPhotoBase64: window.mixedPayState.pkgPhotoBase64 || '',
                note: genNote
            } : null,
            voucherDiscount: calc.voucherDiscount,
            voucherNote: v('mixVoucherNote').trim(),
            voucherPhotoBase64: window.mixedPayState.voucherPhotoBase64 || '',
            pointDeduct: calc.pointDeduct,
            pointPayerPhone: v('mixPointPayerPhone').trim()
        };

        if (hasMixedPkg) {
            let s = `套票 ${window.mixedPayState.selectedPkg.packageCode} 扣 ${parseInt(v('mixPkgSessions'), 10) || 1} 堂 (-$${calc.pkgDiscount})`;
            if (calc.overdueDiff > 0) s += ` / 逾期補差 +$${calc.overdueDiff}`;
            receiptMixNotes.push(s);
        }
        if (hasMixedVoucher) receiptMixNotes.push(`實體禮券折抵 -$${calc.voucherDiscount}`);
        if (hasMixedPoint) receiptMixNotes.push(`點數錢包扣抵 -${calc.pointDeduct}點`);
    }

    el('rId').textContent = fid;
    el('rTm').textContent = finalCheckoutTime;

    let finalPayMethodStr = rawPayMethod;
    if (rawPayMethod === '轉帳/匯款') {
        finalPayMethodStr = `轉帳/匯款 (${v('fRecAcc')})`;
    }
    if (isMixedActive) {
        finalPayMethodStr = calc.finalPayable > 0
            ? `混用折抵 + ${finalPayMethodStr}`
            : '全額套票/券/點數折抵';
    }
    el('rMth').textContent = finalPayMethodStr;
    el('rCsh').textContent = v('fCash');

    const remVal = v('fRem');
    if (rawPayMethod === '轉帳/匯款' && remVal) {
        el('rRemRow').style.display = 'flex';
        el('rRemNote').textContent = remVal;
    } else {
        el('rRemRow').style.display = 'none';
    }

    const combinedReceiptNote = [
        receiptMixNotes.length > 0 ? '【折抵明細】' + receiptMixNotes.join('；') : '',
        genNote
    ].filter(Boolean).join('\n');

    el('rGenNoteBox').style.display = combinedReceiptNote ? 'block' : 'none';
    if (combinedReceiptNote) el('rGenNote').textContent = combinedReceiptNote;

    el('rItems').innerHTML = '';
    cart.forEach(i => {
        const displayCourse = (i.course || '').replace(/\(.*?\)/g, '');
        el('rItems').innerHTML += `
            <tr>
                <td style="font-weight:bold;">
                    ${window.escapeHtml(i.name)}<br>
                    <small style="color:#666; font-weight:normal;">
                        ${window.escapeHtml(displayCourse)} ${i.isVip ? '(88折)' : ''} ${i.note ? ' / ' + window.escapeHtml(i.note) : ''}
                    </small>
                </td>
                <td style="text-align:center;">1</td>
                <td style="text-align:right;">
                    $${Number(i.price) || 0}<br>
                    <small style="color:#666;">(${window.escapeHtml(i.hero)})</small>
                </td>
            </tr>`;
    });
    el('rSum').textContent = '$' + (isMixedActive ? calc.finalPayable : calc.cartTotal);

    html2canvas(el('receiptCaptureArea'), {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff'
    }).then(async canvas => {
        const base64Data = canvas.toDataURL('image/png');
        const combinedNames = cart.map(c => c.name).join('_');
        const safeFileName = `錦葳健康美學中心_結帳明細_${combinedNames}_${fid}.png`.replace(/[\/\\:*?"<>|]/g, '');

        window.currentReceiptBase64 = base64Data;
        window.currentReceiptFileName = safeFileName;

        const payload = {
            orderId: fid,
            paymentMethod: finalPayMethodStr,
            remittanceNote: remVal,
            cashier: v('fCash'),
            startTime: finalCheckoutTime,
            customerNames: combinedNames,
            cartItems: cart,
            generalNote: genNote,
            mixedPayment: mixedPaymentPayload,
            receiptImageBase64: base64Data
        };

        try {
            const r = await window.apiFetch('createFinance', payload, 20000);
            btn.textContent = '執行結帳動作';
            btn.disabled = false;

            if (r && r.status === 'success') {
                el('finalReceiptImage').src = base64Data;
                el('receiptSaveModal').style.display = 'flex';
                cart = [];
                renderCart();
                resetAllMixedPaymentUI();
                el('fGenNote').value = '';
                el('fRem').value = '';
                el('packageStatusArea').textContent = '';
            } else {
                Swal.fire('結帳失敗', '結帳線上存檔/扣點/核銷失敗：' + ((r && r.message) || '未知錯誤'), 'warning');
            }
        } catch (e) {
            btn.textContent = '執行結帳動作';
            btn.disabled = false;
            Swal.fire('網路異常', '結帳連線逾時或異常，請檢查網路。', 'error');
        }
    });
}

function closeReceiptModal() {
    el('receiptSaveModal').style.display = 'none';
}

async function fetchSum() {
    el('sumData').classList.remove('hidden');
    try {
        const r = await window.apiFetch('getSummary', {});
        if (r && r.status === 'success' && r.summary) {
            el('vD').textContent = '$' + r.summary.daily;
            el('vW').textContent = '$' + r.summary.weekly;
            el('vM').textContent = '$' + r.summary.monthly;
        }
    } catch (e) {
        console.error('無法取得營收總計');
    }
}

async function searchFin() {
    const k = v('adjKw').trim();
    if (!k) return Swal.fire('提醒', '請輸入會員姓名或手機', 'warning');
    const btn = el('btnSearchFinance');
    btn.textContent = '調閱中...';
    try {
        const r = await window.apiFetch('searchFinanceRecords', { keyword: k });
        renderFinanceRecords((r && r.data) ? r.data : [], 'adjArea');
    } catch (e) {
        el('adjArea').textContent = '網路異常，無法調閱。';
    } finally {
        btn.textContent = '手動搜尋歷史財務紀錄';
    }
}

function renderFinanceRecords(dataArray, targetElId) {
    const area = el(targetElId);
    area.innerHTML = '';

    if (dataArray && dataArray.length > 0) {
        dataArray.forEach(i => {
            const c = i.course || '';
            let adjDate = '', adjTime = '';
            if (i.date && i.date.includes(' ')) {
                [adjDate, adjTime] = i.date.split(' ');
            }

            const safeOrderId = window.escapeHtml(i.orderId);
            const safeDate = window.escapeHtml(i.date);
            const safeName = window.escapeHtml(i.name);
            const safePhone = window.escapeHtml(i.phone || '');
            const safeMethod = window.escapeHtml(i.method || '');
            const safeNote = window.escapeHtml(i.note || '');
            const safeCourseDisplay = window.escapeHtml(c.replace(/\(.*?\)/g, ''));

            area.innerHTML += `
                <div class="result-card" style="border-left-color:var(--primary);" id="f-${safeOrderId}">
                    <strong>單號：${safeOrderId}</strong> (${safeDate})<br>
                    客戶：${safeName} | 金額：<span style="color:var(--primary);font-weight:bold;">$${Number(i.amount) || 0}</span> (${safeMethod})<br>
                    項目：${safeCourseDisplay}<br>
                    備註：<span style="color:var(--text-light);">${safeNote || '無'}</span><br>

                    <div class="result-actions" style="margin-top:10px;">
                        <button class="btn-small btn-del" style="background:#ef4444;" onclick="toggleVoidForm('${safeOrderId}')">進行財務項目異動</button>
                    </div>

                    <div id="voidForm-${safeOrderId}" class="void-box" style="display:none; background:rgba(239, 68, 68, 0.05); padding:15px; border-radius:8px; border-left:4px solid #ef4444; margin-top:10px;">
                        <p style="color:#ef4444; font-size:12px; font-weight:bold; margin-top:0;">⚠️ 警告：此動作將作廢原單並產生一筆 -1 的新單覆蓋營收！</p>

                        <div style="display:flex; gap:10px; margin-bottom:10px;">
                            <div style="flex:1;">
                                <label style="font-size:12px;">日期時間</label>
                                <div style="display:flex; gap:5px;">
                                    <input type="date" id="fAdjDate-${safeOrderId}" value="${window.escapeHtml(adjDate)}" style="padding:6px; font-size:13px; flex:1;">
                                    <select id="fAdjTime-${safeOrderId}" style="padding:6px; font-size:13px; flex:1;">${getTimeOptionsHTML(adjTime)}</select>
                                </div>
                            </div>
                        </div>
                        <div style="display:flex; gap:10px; margin-bottom:10px;">
                            <div style="flex:1;"><label style="font-size:12px;">姓名</label><input type="text" id="fAdjName-${safeOrderId}" value="${safeName}" style="padding:6px; font-size:13px;"></div>
                            <div style="flex:1;"><label style="font-size:12px;">手機</label><input type="text" id="fAdjPhone-${safeOrderId}" value="${safePhone}" style="padding:6px; font-size:13px;"></div>
                        </div>
                        <div style="display:flex; gap:10px; margin-bottom:10px;">
                            <div style="flex:2;">
                                <label style="font-size:12px;">消費項目</label>
                                <select id="fAdjCourse-${safeOrderId}" style="padding:6px; font-size:13px;">
                                    <option value="無痛滑罐放鬆 (快速修復)" ${c.includes('無痛滑罐放鬆') ? 'selected' : ''}>無痛滑罐放鬆 (快速修復)</option>
                                    <option value="單部位舒緩修復 (精準調理)" ${c.includes('單部位舒緩修復') ? 'selected' : ''}>單部位舒緩修復 (精準調理)</option>
                                    <option value="重點平衡調理 (半身放鬆+全身傳統整復)" ${c.includes('重點平衡調理') ? 'selected' : ''}>重點平衡調理 (半身放鬆+全身傳統整復)</option>
                                    <option value="全身深度重整 (全身放鬆+全身傳統整復)" ${c.includes('全身深度重整') ? 'selected' : ''}>全身深度重整 (全身放鬆+全身傳統整復)</option>
                                    <option value="專案套票/多堂課程 (純購買)" ${c.includes('套票') ? 'selected' : ''}>專案套票/多堂課程 (純購買)</option>
                                    <option value="其他" ${c === '其他' ? 'selected' : ''}>其他</option>
                                </select>
                            </div>
                            <div style="flex:1;">
                                <label style="font-size:12px;">實收金額</label>
                                <input type="number" id="fAdjAmt-${safeOrderId}" value="${Number(i.amount) || 0}" style="padding:6px; font-size:13px;">
                            </div>
                        </div>
                        <div style="display:flex; gap:10px; margin-bottom:10px;">
                            <div style="flex:1;">
                                <label style="font-size:12px;">結帳方式</label>
                                <select id="fAdjPay-${safeOrderId}" style="padding:6px; font-size:13px;">
                                    <option value="現金" ${safeMethod.includes('現金') ? 'selected' : ''}>現金</option>
                                    <option value="轉帳/匯款" ${safeMethod.includes('轉帳') || safeMethod.includes('匯款') ? 'selected' : ''}>轉帳/匯款</option>
                                    <option value="點數扣抵_實體" ${safeMethod.includes('點數') ? 'selected' : ''}>點數扣抵_實體</option>
                                    <option value="扣堂" ${safeMethod.includes('扣堂') ? 'selected' : ''}>扣堂</option>
                                </select>
                            </div>
                            <div style="flex:1;">
                                <label style="font-size:12px;">師傅</label>
                                <select id="fAdjHero-${safeOrderId}" style="padding:6px; font-size:13px;">
                                    <option value="千芳" ${i.hero === '千芳' ? 'selected' : ''}>千芳</option>
                                    <option value="奎元" ${i.hero === '奎元' ? 'selected' : ''}>奎元</option>
                                </select>
                            </div>
                        </div>

                        <label style="font-size:12px;">新備註</label>
                        <input type="text" id="fAdjNote-${safeOrderId}" value="${safeNote}" style="padding:6px; font-size:13px;">
                        <button class="btn-submit" style="background:#ef4444; color: white; margin-top:15px;" onclick="submitFinanceUpdate('${safeOrderId}')">確認作廢並紀錄</button>
                    </div>
                </div>`;
        });
    } else {
        area.innerHTML = '<p style="text-align:center; color:var(--text-light);">查無符合紀錄</p>';
    }
}

function toggleVoidForm(id) {
    const box = el(`voidForm-${id}`);
    if (!box) return;
    box.style.display = box.style.display === 'block' ? 'none' : 'block';
}

async function submitFinanceUpdate(orderId) {
    if (!confirm(`警告：確定要變更單號 ${orderId} 嗎？此動作將會作廢原單並產生一筆 -1 的新單！`)) return;
    const newDate = v(`fAdjDate-${orderId}`) + ' ' + v(`fAdjTime-${orderId}`);
    const payload = {
        orderId: orderId,
        newDate: newDate,
        newName: v(`fAdjName-${orderId}`),
        newPhone: v(`fAdjPhone-${orderId}`),
        newCourse: v(`fAdjCourse-${orderId}`),
        newAmount: v(`fAdjAmt-${orderId}`),
        newPayMethod: v(`fAdjPay-${orderId}`),
        newHero: v(`fAdjHero-${orderId}`),
        newNote: v(`fAdjNote-${orderId}`)
    };
    try {
        const r = await window.apiFetch('updateFinanceRecord', payload);
        if (r && r.status === 'success') {
            Swal.fire('成功', '該筆財務檔案已成功變更紀錄！', 'success');
            const rowEl = el(`f-${orderId}`);
            if (rowEl) {
                rowEl.style.opacity = '0.5';
                rowEl.innerHTML = '<p style="color:#ef4444;text-align:center;font-weight:bold;margin-top:10px;">[此項紀錄已完成修改，並產生了新的 -1 單號，請重新搜尋]</p>';
            }
        } else {
            Swal.fire('異動失敗', (r && r.message) || '未知錯誤', 'warning');
        }
    } catch (e) {
        Swal.fire('網路異常', '執行異動時發生網路錯誤', 'error');
    }
}

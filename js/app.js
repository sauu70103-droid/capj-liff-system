/**
 * ============================================================================
 * 錦葳健康美學中心 - 後台店務系統 (js/app.js)
 * V2.1 套票與混用結帳整合版：
 *   1. 零前端密鑰：嚴禁寫死密碼與資料庫 ID
 *   2. 主要通道：liff.getIDToken() 送交 GAS 向 LINE 官方端點驗簽並核對 Staff_Auth D 欄
 *   3. 平滑降級：非 LINE 環境或逾時立即拆遮罩，改由操作員選單 + 密碼送交 GAS 比對 EMERGENCY_PIN
 *   4. 登入解鎖後自動預載會員名冊，提供共用圖片壓縮工具供套票與實體券拍照上雲使用
 * ============================================================================
 */

if (typeof API === 'undefined') {
    window.API = 'https://script.google.com/macros/s/AKfycbwvFhB4fX_h3W2BdHadQOXo1VJzUaEzmiO93kxoNlaOLBwJz0tblFWPABB9q18aDIS4/exec';
}

function el(id) { return document.getElementById(id); }
function v(id) { return el(id) ? el(id).value : ''; }

// 資安防護：全域 HTML 跳脫函式（防範 XSS 跨站腳本攻擊）
window.escapeHtml = function(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

window.currentOperator = '未登入';
window.authSessionToken = ''; // 僅存於執行期記憶體，由後端驗簽後核發
window.membersData = [];

// 專屬後台 LIFF ID（公開前端識別碼，非機密密鑰）
const LIFF_ID = '2011305352-C27AFX04';

function hideLoadingOverlay() {
    if (el('loadingOverlay')) {
        el('loadingOverlay').style.display = 'none';
    }
}

async function initSystemAuth() {
    try {
        if (typeof liff === 'undefined') {
            throw new Error('LIFF_SDK_MISSING');
        }

        const liffInitPromise = liff.init({ liffId: LIFF_ID });
        const liffTimeout = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('LIFF_TIMEOUT')), 5000)
        );

        await Promise.race([liffInitPromise, liffTimeout]);

        if (liff.isLoggedIn()) {
            // 資安防護：傳送 LINE 官方簽發之 ID Token，絕不單靠前端 userId 驗權
            const idToken = liff.getIDToken();
            if (idToken) {
                await verifyIdTokenViaGas(idToken);
                return;
            }
        }
        // 非 LINE 環境或未取得 ID Token：平滑降級至後端緊急備援密碼
        promptEmergencyPinLogin();
    } catch (err) {
        console.warn('LIFF 啟動異常或逾時，執行平滑降級：', err);
        promptEmergencyPinLogin();
    } finally {
        // 終極防卡死：無論任何路徑，強制解除遮罩
        hideLoadingOverlay();
    }
}

// 主要通道：將 ID Token 送交 GAS 向 LINE 官方端點驗簽
async function verifyIdTokenViaGas(idToken) {
    try {
        const fetchPromise = fetch(API, {
            method: 'POST',
            body: JSON.stringify({
                action: 'verifyIdTokenAuth',
                idToken: idToken
            })
        });
        const fetchTimeout = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('AUTH_TIMEOUT')), 6000)
        );

        const res = await Promise.race([fetchPromise, fetchTimeout]);
        const data = await res.json();

        hideLoadingOverlay();

        if (data && data.status === 'success' && data.staff && data.staff.authStore === true) {
            window.authSessionToken = data.sessionToken || '';
            renderBackendPlatform(data.staff.staffName, Boolean(data.staff.authFinance));
        } else {
            console.warn('ID Token 驗證未通過或無後台權限，降級至緊急備援通道');
            promptEmergencyPinLogin(data && data.message ? data.message : '');
        }
    } catch (err) {
        console.error('後端驗簽逾時或網路異常，平滑降級：', err);
        hideLoadingOverlay();
        promptEmergencyPinLogin('LINE 免密驗簽逾時，請改用緊急備援密碼登入');
    }
}

// 降級通道：操作員選單 + 密碼框（密碼送交 GAS 與指令碼屬性 EMERGENCY_PIN 比對，前端零硬編碼）
function promptEmergencyPinLogin(noticeText = '') {
    hideLoadingOverlay();

    Swal.fire({
        title: '錦葳店務後台 - 緊急備援登入',
        html: noticeText
            ? `<p style="font-size:13px;color:#b45309;margin-bottom:12px;">${window.escapeHtml(noticeText)}</p>` +
              '<select id="swalOperator" class="swal2-select" style="display:flex;width:85%;margin:0 auto 10px;">' +
              '<option value="奎元">奎元</option><option value="千芳">千芳</option></select>' +
              '<input id="swalPin" type="password" class="swal2-input" placeholder="請輸入備援密碼" autocomplete="off">'
            : '<select id="swalOperator" class="swal2-select" style="display:flex;width:85%;margin:0 auto 10px;">' +
              '<option value="奎元">奎元</option><option value="千芳">千芳</option></select>' +
              '<input id="swalPin" type="password" class="swal2-input" placeholder="請輸入備援密碼" autocomplete="off">',
        allowOutsideClick: false,
        allowEscapeKey: false,
        confirmButtonText: '驗證並解鎖',
        confirmButtonColor: '#ea580c',
        showLoaderOnConfirm: true,
        preConfirm: async () => {
            const operatorEl = document.getElementById('swalOperator');
            const pinEl = document.getElementById('swalPin');
            const operator = operatorEl ? operatorEl.value : '';
            const pin = pinEl ? pinEl.value.trim() : '';

            if (!operator) {
                Swal.showValidationMessage('請選擇操作人員');
                return false;
            }
            if (!pin) {
                Swal.showValidationMessage('請輸入備援密碼');
                return false;
            }

            try {
                const fetchPromise = fetch(API, {
                    method: 'POST',
                    body: JSON.stringify({
                        action: 'verifyEmergencyPin',
                        operator: operator,
                        pin: pin
                    })
                });
                const timeoutPromise = new Promise((_, reject) =>
                    setTimeout(() => reject(new Error('TIMEOUT')), 8000)
                );

                const res = await Promise.race([fetchPromise, timeoutPromise]);
                const data = await res.json();

                if (data && data.status === 'success' && data.staff && data.staff.authStore === true) {
                    return data;
                }
                Swal.showValidationMessage((data && data.message) || '密碼錯誤或驗證失敗');
                return false;
            } catch (err) {
                Swal.showValidationMessage(
                    err.message === 'TIMEOUT' ? '連線逾時，請檢查網路後重試' : '無法連線至驗證伺服器'
                );
                return false;
            }
        }
    }).then((result) => {
        if (result.isConfirmed && result.value && result.value.staff) {
            window.authSessionToken = result.value.sessionToken || '';
            renderBackendPlatform(
                result.value.staff.staffName,
                Boolean(result.value.staff.authFinance)
            );
        }
    });
}

// 背景預載會員名冊（讓預約、異動、點數銀行、套票管理一進系統就能自動匹配）
window.preloadMembersDatabase = async function() {
    try {
        const res = await window.apiFetch('fetchMembers', {}, 10000);
        if (res && res.status === 'success' && Array.isArray(res.data)) {
            window.membersData = res.data;
            if (typeof memberDatabase !== 'undefined') {
                memberDatabase = res.data;
            }
        }
    } catch (e) {
        console.warn('背景預載會員名冊略過：', e);
    }
};

// 渲染並解鎖後台介面
function renderBackendPlatform(operatorName, hasFinanceAuth = true) {
    const safeName = String(operatorName || '操作員').trim();
    window.currentOperator = safeName;

    if (el('fCash')) el('fCash').value = safeName;
    if (el('staffBadge')) el('staffBadge').textContent = `目前操作員：${safeName}`;

    const financeButtons = ['btnTabFinance', 'btnTabAdjust', 'btnTabPoints', 'btnTabPackages'];
    financeButtons.forEach((btnId) => {
        const node = el(btnId);
        if (!node) return;
        if (hasFinanceAuth) node.classList.remove('ui-guard-locked');
        else node.classList.add('ui-guard-locked');
    });

    const appContainer = el('mainAppContainer');
    if (appContainer) appContainer.classList.remove('ui-guard-locked');

    hideLoadingOverlay();

    const defaultTabBtn = document.getElementById('btnTabBooking');
    if (defaultTabBtn) window.switchTab('bookingTab', defaultTabBtn);

    // 登入後自動預載會員資料庫供全站自動匹配使用
    window.preloadMembersDatabase();
}

window.addEventListener('DOMContentLoaded', initSystemAuth);

// ==========================================
// 共用工具庫
// ==========================================
window.switchTab = function(tabId, btn) {
    document.querySelectorAll('.form-section').forEach((sec) => {
        sec.classList.remove('active');
        sec.style.display = 'none';
    });
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    const target = document.getElementById(tabId);
    if (target) {
        target.classList.add('active');
        target.style.display = 'block';
    }
    if (btn) btn.classList.add('active');

    if (tabId === 'packagesTab' && typeof window.initPackagesTabData === 'function') {
        window.initPackagesTabData();
    }
};

// 共用圖片壓縮工具（供套票合約與實體券拍照上雲使用）
window.compressImageFileToBase64 = function(file, maxWidth = 1000, quality = 0.72) {
    return new Promise((resolve, reject) => {
        if (!file) return reject(new Error('未選擇圖片檔案'));
        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                let w = img.width;
                let h = img.height;
                if (w > maxWidth) {
                    h = Math.round((h * maxWidth) / w);
                    w = maxWidth;
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = () => reject(new Error('圖片解析失敗'));
            img.src = ev.target.result;
        };
        reader.onerror = () => reject(new Error('檔案讀取失敗'));
        reader.readAsDataURL(file);
    });
};

// 統一安全請求層：自動夾帶後端簽發的 sessionToken 與操作員實名
window.apiFetch = async function(action, payload = {}, timeoutMs = 8000) {
    const finalPayload = {
        action: action,
        sessionToken: window.authSessionToken || '',
        operator: window.currentOperator !== '未登入' ? window.currentOperator : '',
        ...payload
    };

    const fetchPromise = fetch(API, {
        method: 'POST',
        body: JSON.stringify(finalPayload)
    });
    const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT')), timeoutMs)
    );

    const response = await Promise.race([fetchPromise, timeoutPromise]);
    return await response.json();
};

window.apiCall = async function(action, payload, successMsg) {
    try {
        const r = await window.apiFetch(action, payload, 8000);
        if (r && r.status === 'success') {
            if (successMsg) Swal.fire('成功', successMsg, 'success');
            return r;
        }
        if (r && r.code === 'SESSION_EXPIRED') {
            Swal.fire('憑證已逾時', '請重新驗證登入以繼續操作。', 'warning').then(() => {
                promptEmergencyPinLogin('登入憑證已逾時，請重新驗證');
            });
            return null;
        }
        Swal.fire('操作失敗', (r && r.message) || '未知錯誤', 'warning');
        return null;
    } catch (e) {
        if (e.message === 'TIMEOUT') {
            Swal.fire('連線逾時', '⚠️ 系統連線逾時！請檢查網路連線後重試。', 'error');
        } else {
            Swal.fire('網路異常', '系統網路異常，請稍後再試。', 'error');
        }
        console.error(e);
        return null;
    }
};

window.getTimeOptionsHTML = function(selectedValue = '') {
    let options = '<option value="">請選擇時間</option>';
    let found = false;
    for (let h = 9; h <= 23; h++) {
        ['00', '15', '30', '45'].forEach((m) => {
            const hh = String(h).padStart(2, '0');
            if (selectedValue === `${hh}:${m}`) found = true;
        });
    }
    if (selectedValue && !found && /^\d{1,2}:\d{2}$/.test(selectedValue)) {
        const [hStr, mStr] = selectedValue.split(':');
        const h = parseInt(hStr, 10);
        const ampm = h < 12 ? '上午' : (h < 18 ? '下午' : '晚上');
        let displayH = h > 12 ? h - 12 : h;
        if (displayH === 0) displayH = 12;
        const safeVal = window.escapeHtml(selectedValue);
        options += `<option value="${safeVal}" selected>${safeVal} (${ampm} ${displayH}:${window.escapeHtml(mStr)})</option>`;
    }
    for (let h = 9; h <= 23; h++) {
        ['00', '15', '30', '45'].forEach((m) => {
            const hh = String(h).padStart(2, '0');
            const ampm = h < 12 ? '上午' : (h < 18 ? '下午' : '晚上');
            let displayH = h > 12 ? h - 12 : h;
            if (displayH === 0) displayH = 12;
            const val = `${hh}:${m}`;
            const sel = selectedValue === val ? 'selected' : '';
            options += `<option value="${val}" ${sel}>${val} (${ampm} ${displayH}:${m})</option>`;
        });
    }
    return options;
};

/**
 * 升級版自動匹配：支援姓名、手機、JW_ID 部分輸入比對與雙向欄位帶入
 */
window.showAutocomplete = function(inputId, listId, secondaryInputId, options = {}) {
    const input = el(inputId);
    const list = el(listId);
    if (!input || !list) return;

    const dataSrc = (window.membersData && window.membersData.length > 0)
        ? window.membersData
        : (typeof memberDatabase !== 'undefined' ? memberDatabase : []);

    if (!dataSrc || dataSrc.length === 0) {
        list.style.display = 'none';
        return;
    }

    const rawVal = input.value.trim();
    list.textContent = '';
    if (!rawVal) {
        list.style.display = 'none';
        return;
    }

    const kwLower = rawVal.toLowerCase();
    const fillField = options.fillField || 'name';
    const secondaryField = options.secondaryField || 'phone';

    const filtered = dataSrc.filter((m) => {
        const nameMatch = m.name && String(m.name).toLowerCase().includes(kwLower);
        const phoneMatch = m.phone && String(m.phone).toLowerCase().includes(kwLower);
        const jwMatch = m.jwId && String(m.jwId).toLowerCase().includes(kwLower);
        return nameMatch || phoneMatch || jwMatch;
    }).slice(0, 8);

    if (filtered.length > 0) {
        filtered.forEach((m) => {
            const item = document.createElement('div');
            item.className = 'autocomplete-item';
            const jwLabel = m.jwId ? ` [${m.jwId}]` : '';
            const vipLabel = m.isVip ? ' 💎' : '';
            item.textContent = `${m.name || '未命名'} (${m.phone || '無手機'})${jwLabel}${vipLabel}`;
            item.addEventListener('click', () => {
                input.value = m[fillField] || '';
                if (secondaryInputId && el(secondaryInputId)) {
                    el(secondaryInputId).value = m[secondaryField] || '';
                }
                list.style.display = 'none';
                if (typeof options.onSelect === 'function') {
                    options.onSelect(m);
                }
            });
            list.appendChild(item);
        });
        list.style.display = 'block';
    } else {
        list.style.display = 'none';
    }
};

document.addEventListener('click', function(e) {
    document.querySelectorAll('.autocomplete-list').forEach((list) => {
        if (!list.contains(e.target) && e.target.tagName !== 'INPUT') {
            list.style.display = 'none';
        }
    });
});

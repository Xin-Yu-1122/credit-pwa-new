// ─────────────────────────────────────────────────────────────
// 信用卡記帳 PWA - 主邏輯
// ─────────────────────────────────────────────────────────────
// 版本歷史
// v3.6.7  2026-12-03  修正（小更動）：
//   - 試算表資料區加列後，小計/總計/已匯入/待繳列整體下移（55→63 等），
//     原本寫死 row55~58 導致已結帳/已繳費與金額全部讀寫錯位
//   - 改為自動偵測：第一個含 =SUM( 公式的列 = 小計列(SUBROW)，其後依序為
//     總計、已匯入、待繳；資料列範圍 row4 ~ 小計列前一列。舊版面(55)與新版面皆可
//
// v3.6.6  2026-10-13  修正（小更動）：
//   - 修正「三不五時被要求重新登入」：原本 refresh 只要失敗一次（手機剛開網路還沒連上、
//     Worker 暫時沒回應）就 clearTokens() 刪掉 refresh token，只能重新登入
//   - refreshAccessToken() 失敗時標記 tokenRevoked（只有 Google 回 invalid_grant 才為 true），
//     boot() 與 retryWithAuth() 只在 tokenRevoked 時才清憑證回登入頁，其餘保留下次再試
//
// v3.6.5  2026-08-24  修改（小更動）：
//   - 儀表板「各銀行摘要」移除零值自動隱藏：原本消費總計/分期/抵扣回饋/
//     已匯入/待繳/帳戶餘額全部為0時該銀行卡片會整個不顯示（防雜亂設計），
//     實際排查發現富邦、永豐「消失」是這個機制，不是資料或結構有問題
//   - 使用者要求改為所有銀行卡片一律顯示，即使這個月完全零消費零餘額，
//     方便一眼看出哪些卡這個月沒用到，不用去猜是隱藏還是資料漏掉
//
// v3.6.4  2026-08-24  修正（小更動）：
//   - 修正 v3.6.3 銀行名冊的 bootstrap 漏洞：名冊原本從空陣列開始，只在偵測到
//     「完整」的月份時才學到某銀行存在過；若部署後第一次打開的月份剛好就是
//     缺漏的那個月，名冊永遠學不到，警示永遠不會跳
//   - getBankRoster() 改為第一次呼叫時用 BANK_NAME_KEYS（程式內建的固定銀行
//     清單）當初始名冊，不用再依賴「剛好遇到齊全的月份」
//
// v3.6.3  2026-08-24  新增（小更動）：
//   - 儀表板新增「銀行名冊」比對：動態結構引擎(v3.1)靠第1行文字關鍵字比對
//     銀行，一旦新分頁漏填/打錯某銀行名稱，該銀行會整個消失且完全不報錯
//   - 新增 BANK_ROSTER（localStorage 永久記錄，歷史上偵測過的銀行清單），
//     每次載入月份時累加；儀表板渲染時比對「名冊有、這個月分頁沒有」，
//     跳出可個別關閉的橘色警示（dismissMissingBank 把該銀行從名冊移除）
//   - updateBankRoster() 只在 CURRENT_MONTH 的載入流程觸發，避免預抓下個月/
//     其他月份的背景讀取干擾名冊
//
// v3.6.2  2026-08-10  修正（小更動）：
//   - 修正「記完帳後最近十筆沒即時更新」：saveAddEntry() 只清了 localStorage
//     快取和 MONTH_LOADED_FOR，從沒呼叫 ensureRecentListData()/renderRecentList()，
//     刻意避免整頁重繪（連續記帳用）卻漏了刷新清單這一步，導致要切分頁/月份
//     才會看到剛存的那筆
//   - 存檔成功後：CURRENT_MONTH 強制重抓，跨月則清 RECENT_XTRA 對應月份快取，
//     再呼叫 ensureRecentListData() 只刷新清單區塊、不動表單
//
// v3.6.1  2026-08-06  修正（小更動）：
//   - 修正手機 PWA 版本卡住不更新：sw.js 的 skipWaiting()/clients.claim() 只讓新
//     SW 接管「之後的 fetch」，不會讓已開啟分頁裡跑在記憶體中的舊 app.js 換掉；
//     手機 PWA 常年不真正 reload（只切背景/前景），所以永遠卡舊版
//   - 新增 controllerchange 監聽：新 SW 接管控制權時自動 location.reload()
//   - index.html 的 app.js 版本 query 字串（?v=3.1）長期沒跟著改版同步更新，
//     改為 ?v=3.6.1，往後每次改版須與 sw.js CACHE_NAME 一起更新
//
// v3.6  2026-07-26  修正（中型更動）：
//   - 修正「最近十筆排序完全失效」：日期欄在試算表是真正的日期格，
//     effectiveValue 回傳的是序號（例 46226 = 2026-07-23），不是 "M/D" 文字。
//     v3.5 的 mdSortKey 對序號完全不匹配 → 所有列排序鍵都是 0 → 退化成 rowIdx 排序
//   - 新增 sheetSerialToISO() / normalizeDateCell()：序號、YYYY/M/D、M/D 三種都能解析
//     解析結果同時存 date(M/D) 與 dateISO(YYYY-MM-DD)，排序改用 dateISO
//   - 修正「現金沒顯示日期」：同上，現金欄是日期格，原本直接印出序號
//   - 清單改為跨月：涵蓋目前月份 + 下個月（結帳後新帳務寫在下個月，
//     原本只讀 CURRENT_MONTH 所以永遠看不到最新的）；跨月列標橘色月份標籤
//   - 新增 fetchMonthEntries()：非破壞式讀取其他月份，不覆寫全域 MONTH_DATA
//   - 長按跨月的列會先自動切換月份再開編輯視窗（openRecentEdit）
//   - 編輯視窗的日期改優先用 dateISO，跨年週期也不會填錯年份
//
// v3.5  2026-07-25  新增（中型更動）：
//   - 記帳 Tab 下方新增「最近十筆」可摺疊清單（摺疊狀態記於 localStorage）
//   - 資料源＝記憶體中的 MONTH_DATA，排序零額外 API 呼叫
//     排序規則：消費日期新→舊，同日以 rowIdx 大者優先
//   - mdSortKey()：M/D 補上年份推算，處理跨年週期（如 26_01 分頁含 12/22）
//   - 長按 550ms 開啟既有編輯視窗（含刪除），touch/mouse 雙支援、擋 contextmenu
//   - renderRecentList() 只重繪清單區塊，不呼叫 renderTab，避免清掉表單輸入
//   - ensureRecentListData()：快取優先 + 背景刷新，維持記帳 Tab 不等 API 的特性
//
// v3.4  2026-07-25  修正（中型更動）：
//   - 修正「已結帳卻沒自動帶下個月」：自動換月的基準由 CURRENT_MONTH 改為
//     todayYYMM()。原本記帳存到八月後 CURRENT_MONTH 會被改成八月，導致之後
//     讀到八月（未結帳）的狀態、且目標月份算成九月，自動換月整個失效。
//   - 已結帳狀態改存於獨立的 BILLED_STATE（以月份為 key）+ localStorage 快取，
//     不再依賴 BANK_DATA；新增 ensureBilledState() 於狀態未載入時只讀
//     row1/row2/row55（成本極低），修正「未進儀表板時判斷永遠為 false」
//   - 新增 MONTH_MANUALLY_SET：使用者手動改過月份後不再自動覆蓋
//   - 提示文字改為顯示結帳基準月份，「改回」按鈕動態顯示月份
//
// v3.3  2026-05-30  修改：
//   - 「已結帳」狀態改寫入試算表 row55 銀行起始欄背景色(#FFF2CC)，
//     取代原 localStorage 做法，達成跨裝置同步（中型更動）
//   - 讀取月份時一併解析 row55 背景色 → BANK_DATA.isBilledCheck
//
// v3.2.1  2026-05-29  修改：
//   - 移除灰色底色選項（小更動）
//
// v3.2  2026-05-29  修改：
//   - 新增「已結帳」勾選框（儀表板），自動換月到下月（記帳 Tab）
//   - 修復：togglePaid bug（bank.totalCol 缺失）
//   - 新增 nextYYMM、isBankBilled 等輔助函式（中型更動）
//
// v3.1  版本基礎
// ─────────────────────────────────────────────────────────────

const CLIENT_ID = '144262693536-poq7p69eo0aqr3r0onjafrd2f1rfrmg3.apps.googleusercontent.com';
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file';
const APP_VERSION = 'v3.6.7';

// 9 個銀行（用於儀表板顯示與計算）
// totalCol = 該銀行總計欄(row 56)；paidCol/accBalCol = 在 row 57 該銀行的「已匯入」「帳戶餘額」位置
const BANKS = [
  { key:'cash', name:'現金', isCash:true, totalCol:'A',  paidCol:'D',  accBalCol:'C',  dateInfo:'' },
  { key:'fb',   name:'富邦', totalCol:'E',  paidCol:'L',  accBalCol:'K',  dateInfo:'結帳20/期限05' },
  { key:'es',   name:'玉山', totalCol:'M',  paidCol:'AB', accBalCol:'AA', dateInfo:'結帳21/期限07' },
  { key:'ub',   name:'聯邦', totalCol:'AC', paidCol:'AR', accBalCol:'AQ', dateInfo:'結帳22/期限07' },
  { key:'cu',   name:'國泰', totalCol:'AS', paidCol:'AV', accBalCol:'AU', dateInfo:'結帳22/期限08' },
  { key:'tx',   name:'台新', totalCol:'AW', paidCol:'AZ', accBalCol:'AY', dateInfo:'結帳22/期限09' },
  { key:'sf',   name:'永豐', totalCol:'BA', paidCol:'BD', accBalCol:'BC', dateInfo:'結帳23/期限07' },
  { key:'cb',   name:'彰銀', totalCol:'BE', paidCol:'BH', accBalCol:'BG', dateInfo:'月底結帳/期限18' },
  { key:'cc',   name:'中信', totalCol:'BI', paidCol:'BL', accBalCol:'BK', dateInfo:'結帳20/期限08' },
];

// 16 個記帳項目（13 張卡 + 現金，依試算表欄位順序）
// col = 日期欄；col+1=金額；col+2=備註；col+3=分類
const BANKS_CARDS = [
  {key:'cash',    col:'A',  bankKey:'cash', bank:'現金', name:'現金',         tag:'',     isCash:true},
  {key:'fb_2606', col:'E',  bankKey:'fb',   bank:'富邦', name:'Open Possible',tag:'2606'},
  {key:'fb_5389', col:'I',  bankKey:'fb',   bank:'富邦', name:'好事多',       tag:'5389'},
  {key:'es_3473', col:'M',  bankKey:'es',   bank:'玉山', name:'熊卡',         tag:'3473'},
  {key:'es_2649', col:'Q',  bankKey:'es',   bank:'玉山', name:'Unicard',      tag:'2649'},
  {key:'es_3327', col:'U',  bankKey:'es',   bank:'玉山', name:'數位 e 卡',     tag:'3327'},
  {key:'es_3179', col:'Y',  bankKey:'es',   bank:'玉山', name:'南山',         tag:'3179'},
  {key:'ub_9207', col:'AC', bankKey:'ub',   bank:'聯邦', name:'Line Bank',    tag:'9207'},
  {key:'ub_6903', col:'AG', bankKey:'ub',   bank:'聯邦', name:'幸福 M',       tag:'6903'},
  {key:'ub_7602', col:'AK', bankKey:'ub',   bank:'聯邦', name:'綠卡',         tag:'7602'},
  {key:'ub_7207', col:'AO', bankKey:'ub',   bank:'聯邦', name:'吉鶴',         tag:'7207'},
  {key:'cu_3568', col:'AS', bankKey:'cu',   bank:'國泰', name:'Cube',         tag:'3568'},
  {key:'tx_0106', col:'AW', bankKey:'tx',   bank:'台新', name:'太陽',         tag:'0106'},
  {key:'sf_2207', col:'BA', bankKey:'sf',   bank:'永豐', name:'Daway',        tag:'2207'},
  {key:'cb_2108', col:'BE', bankKey:'cb',   bank:'彰銀', name:'My 購',        tag:'2108'},
  {key:'cc_3568', col:'BI', bankKey:'cc',   bank:'中信', name:'英雄聯盟',     tag:'3568'},
];

// 銀行群組設定：bankKey → 預設卡 cardKey（給記帳表單用）
const BANK_DEFAULT_CARD = {
  cash: 'cash',
  fb:   'fb_5389',  // 預設好市多
  es:   'es_2649',  // 預設 Unicard
  ub:   'ub_9207',  // 預設 Line Bank
  cu:   'cu_3568',
  tx:   'tx_0106',
  sf:   'sf_2207',
  cb:   'cb_2108',
  cc:   'cc_3568',
};

// 9 種底色（位置 0=無 1-8=色）
const COLORS = [
  {id:0, name:'無', hex:''},
  {id:1, name:'紅', hex:'#E57373'},
  {id:2, name:'橘', hex:'#FF9900'},
  {id:3, name:'黃', hex:'#FFD54F'},
  {id:4, name:'綠', hex:'#81C784'},
  {id:5, name:'藍', hex:'#64B5F6'},
  {id:6, name:'紫', hex:'#BA68C8'},
  {id:7, name:'粉', hex:'#F48FB1'},
];

// 預設分類（從試算表「帳務類型」分頁讀取後會覆蓋）
let CATEGORIES = [
  {name:'飲食', essential:true},
  {name:'共同飲食', essential:true},
  {name:'交通', essential:true},
  {name:'保險', essential:true},
  {name:'房屋', essential:true},
  {name:'水電瓦斯', essential:true},
  {name:'通訊', essential:true},
  {name:'醫療', essential:true},
  {name:'服飾', essential:false},
  {name:'化妝品', essential:false},
  {name:'3C', essential:false},
  {name:'娛樂', essential:false},
  {name:'學習', essential:true},
  {name:'旅遊', essential:false},
  {name:'禮物', essential:false},
  {name:'家用', essential:true},
  {name:'日用品', essential:true},
  {name:'寵物', essential:true},
  {name:'手續費', essential:true},
  {name:'稅費', essential:true},
  {name:'開心購物', essential:false},
  {name:'其他代墊', essential:false},
  {name:'其他', essential:false},
];

// 消費分析分類顏色
const ESS_COLORS  = ['#534AB7','#7F77DD','#AFA9EC','#185FA5','#378ADD','#85B7EB','#B5D4F4','#3C3489'];
const NESS_COLORS = ['#D85A30','#EF9F27','#BA7517','#993556','#D4537E','#F09595','#FAC775','#F5C4B3'];

// 全域狀態
let SHEET_ID = '';
let TOKEN = null;
let CURRENT_USER = null;
let CURRENT_MONTH = ''; // 'YY_MM'
let CURRENT_TAB = 'add'; // 預設進記帳 tab
let MONTH_DATA = {}; // {cardKey: [{rowIdx, date, amount, note, category, installment}]}
let BANK_DATA = {};  // {bankKey: {total, rebate, install, paid, accBalRaw, accBal, net, pending, isPaidCheck}}
let EDIT_TARGET = null; // {bankKey(=cardKey), rowIdx} for editing
let HISTORY_DATA = null; // 6 個月歷史

// 載入狀態追蹤
let MONTH_LOADED_FOR = ''; // 已載入完成的月份 key（避免重複載）
let LOADING_MONTH = false; // 正在載入中
let MONTH_DATA_IS_STALE = false; // 當前 MONTH_DATA 來自快取（背景刷新中）

// 圖表實例（切換主題前先 destroy）
let pieChartInstance = null;
let trendChartInstance = null;
let TREND_CACHE = null;        // 趨勢資料快取（避免切月份重複抓）
let currentAnalysisTab = 0;    // 0=消費分析, 1=歷史趨勢

// ─── 快取系統 ────────────────────────────────────────────────
// 統一的 localStorage 快取，支援 TTL（-1 = 永久）
function cacheGet(key) {
  try {
    const raw = localStorage.getItem('cache-' + key);
    if (!raw) return null;
    const { ts, ttl, data } = JSON.parse(raw);
    if (ttl !== -1 && Date.now() - ts > ttl) return null;
    return data;
  } catch { return null; }
}
function cacheSet(key, data, ttlMs) {
  try {
    localStorage.setItem('cache-' + key, JSON.stringify({
      ts: Date.now(),
      ttl: ttlMs === Infinity ? -1 : (ttlMs || -1),
      data,
    }));
  } catch (e) { console.warn('快取寫入失敗', e); }
}
function cacheRemove(key) {
  try { localStorage.removeItem('cache-' + key); } catch {}
}

const CACHE_TTL = {
  categories: Infinity,        // 分類永久
  months: 24 * 60 * 60 * 1000, // 月份清單 24h
  monthData: 7 * 24 * 60 * 60 * 1000, // 月份資料 7 天（SWR：用過期的先顯示，背景再更新）
};

// ─── 銀行名冊（v3.6.3）：記錄歷史上偵測過哪些銀行，用來抓「這個月分頁漏填
// 第1行銀行名，導致該銀行整個消失卻不報錯」的狀況 ──
// 名冊只會增加、不會自動變少；使用者按「知道了」才會把某銀行從名冊移除
const BANK_ROSTER_KEY = 'bank-roster';
function getBankRoster() {
  const cached = cacheGet(BANK_ROSTER_KEY);
  if (cached) return cached; // [{key,name}]
  // 第一次啟用：用程式內建的固定銀行清單當初始名冊，不用等剛好偵測到完整的
  // 一個月才學到「這些銀行存在過」——否則若部署當下打開的月份剛好就是缺漏的
  // 那個月，名冊永遠學不到，警示永遠不會跳
  const seeded = BANK_NAME_KEYS.map(k => ({ key: k.key, name: k.match[0] }));
  cacheSet(BANK_ROSTER_KEY, seeded, Infinity);
  return seeded;
}
function updateBankRoster(struct) {
  if (!struct || !struct.banks) return;
  const roster = getBankRoster();
  const known = new Set(roster.map(r => r.key));
  let changed = false;
  struct.banks.forEach(b => {
    if (!known.has(b.key)) {
      const canon = BANK_NAME_KEYS.find(k => k.key === b.key);
      roster.push({ key: b.key, name: canon ? canon.match[0] : b.name });
      known.add(b.key);
      changed = true;
    }
  });
  if (changed) cacheSet(BANK_ROSTER_KEY, roster, Infinity);
}
function dismissMissingBank(bankKey) {
  const roster = getBankRoster().filter(r => r.key !== bankKey);
  cacheSet(BANK_ROSTER_KEY, roster, Infinity);
  renderTab();
}

function todayYYMM() {
  const d = new Date();
  return `${String(d.getFullYear()).slice(2)}_${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function nextYYMM(yymm) {
  const [yy, mm] = yymm.split('_').map(Number);
  const d = new Date(2000 + yy, mm, 1); // mm as 0-based index of next month
  return `${String(d.getFullYear()).slice(2)}_${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// ─── 初始化 ──────────────────────────────────────────────────
// OAuth 設定（Authorization Code flow + Cloudflare Worker）
const AUTH_WORKER = 'https://credit-pwa-auth.tp6vupu04.workers.dev';
const OAUTH_REDIRECT = 'https://xin-yu-1122.github.io/credit-pwa-new/oauth-callback.html';

let GAPI_READY = false;
let _authPopup = null;

// Splash 超時保護：12 秒沒載完就顯示錯誤訊息與重試按鈕
setTimeout(() => {
  if (!GAPI_READY) {
    const msg = document.getElementById('splash-msg');
    const retry = document.getElementById('splash-retry');
    if (msg) msg.innerHTML = `Google API 載入失敗<br><span style="font-size:11px;opacity:.7">GAPI:${GAPI_READY?'✓':'✗'}</span>`;
    if (retry) retry.classList.remove('hidden');
  }
}, 12000);

function checkReady() {
  if (GAPI_READY) {
    document.getElementById('splash').classList.add('hidden');
    boot();
  }
}

// 等 Google APIs 載入
window.addEventListener('load', () => {
  // 註冊 Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(r => console.log('SW registered:', r.scope))
      .catch(e => console.warn('SW failed:', e));

    // 新 SW 接管控制權時，強制 reload 才能真正換掉記憶體中執行的舊 app.js
    // （skipWaiting/clients.claim 只讓新 SW 接手之後的 fetch，不會自動換頁）
    let swReloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swReloaded) return;
      swReloaded = true;
      window.location.reload();
    });
  }

  // GAPI (for Sheets API)
  const tryGAPI = () => {
    if (window.gapi) {
      gapi.load('client', async () => {
        try {
          await gapi.client.init({
            discoveryDocs: ['https://sheets.googleapis.com/$discovery/rest?version=v4'],
          });
          GAPI_READY = true;
          checkReady();
        } catch (e) {
          console.error('GAPI init failed:', e);
        }
      });
    } else setTimeout(tryGAPI, 200);
  };
  tryGAPI();

  // 接收 OAuth popup 傳回的訊息
  window.addEventListener('message', handleOAuthMessage);
});

function boot() {
  // 載入儲存的設定
  SHEET_ID = localStorage.getItem('credit-sheet-id') || '';
  const accessToken = localStorage.getItem('credit-access-token');
  const accessExpiry = parseInt(localStorage.getItem('credit-access-expiry') || '0');
  const refreshTok = localStorage.getItem('credit-refresh-token');

  if (accessToken && Date.now() < accessExpiry) {
    // access token 還有效，直接用
    TOKEN = accessToken;
    gapi.client.setToken({access_token: TOKEN});
    enterApp();
  } else if (refreshTok) {
    // access token 過期，但有 refresh token → 自動續期（永久免登入的關鍵）
    refreshAccessToken().then(() => {
      enterApp();
    }).catch((e) => {
      console.warn('自動續期失敗', e);
      if (e?.tokenRevoked) {
        // refresh token 真的作廢才需要重新登入
        clearTokens();
        showLogin();
      } else {
        // 暫時性錯誤（網路未連上等）：保留 refresh token，先進 App，之後 API 呼叫會再自動續期
        enterApp();
      }
    });
  } else {
    // 完全沒有憑證 → 首次登入
    showLogin();
  }
}

function enterApp() {
  if (SHEET_ID) {
    showApp();
    initApp();
  } else {
    showSetup();
  }
}

// ─── OAuth：Authorization Code flow ─────────────────────────
// 第一步：開 popup 讓使用者選帳號授權
function signIn() {
  document.getElementById('login-error').classList.add('hidden');
  const state = Math.random().toString(36).slice(2);
  sessionStorage.setItem('oauth-state', state);

  const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: OAUTH_REDIRECT,
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',     // 要 refresh token 必須
    prompt: 'consent',          // 確保每次都拿得到 refresh token
    state: state,
  }).toString();

  // 開 popup
  const w = 480, h = 640;
  const left = (screen.width - w) / 2;
  const top = (screen.height - h) / 2;
  _authPopup = window.open(authUrl, 'google-oauth', `width=${w},height=${h},left=${left},top=${top}`);

  if (!_authPopup) {
    showLoginError('彈出視窗被阻擋，請允許此網站開啟彈出視窗後重試');
  }
}

// 第二步：popup 透過 postMessage 把授權碼傳回來
async function handleOAuthMessage(event) {
  // 安全檢查：只接受來自自己網域的訊息
  if (event.origin !== 'https://xin-yu-1122.github.io') return;
  const data = event.data;
  if (!data || data.source !== 'credit-pwa-oauth') return;

  if (_authPopup) { try { _authPopup.close(); } catch(e){} _authPopup = null; }

  if (!data.ok) {
    showLoginError(`登入失敗：${data.error || '未知錯誤'}`);
    return;
  }

  // 驗證 state 防 CSRF
  const savedState = sessionStorage.getItem('oauth-state');
  if (data.state && savedState && data.state !== savedState) {
    showLoginError('登入驗證失敗（state 不符），請重試');
    return;
  }
  sessionStorage.removeItem('oauth-state');

  // 第三步：把授權碼送去 Worker 換 token
  try {
    showLoginLoading('登入中，正在取得授權…');
    const resp = await fetch(`${AUTH_WORKER}/exchange`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({code: data.code, redirect_uri: OAUTH_REDIRECT}),
    });
    const tok = await resp.json();
    if (tok.error || !tok.access_token) {
      throw new Error(tok.error_description || tok.error || '換取 token 失敗');
    }
    saveTokens(tok);
    gapi.client.setToken({access_token: TOKEN});
    enterApp();
  } catch (e) {
    console.error('OAuth exchange 失敗', e);
    showLoginError('登入失敗：' + (e.message || e));
  }
}

// 儲存 token：access token + refresh token
function saveTokens(tok) {
  TOKEN = tok.access_token;
  const expiry = Date.now() + (tok.expires_in || 3600) * 1000 - 300000; // 提前 5 分鐘
  localStorage.setItem('credit-access-token', TOKEN);
  localStorage.setItem('credit-access-expiry', expiry.toString());
  // refresh token 只有初次授權會給，續期時不會再給 → 有才存
  if (tok.refresh_token) {
    localStorage.setItem('credit-refresh-token', tok.refresh_token);
  }
}

function clearTokens() {
  TOKEN = null;
  localStorage.removeItem('credit-access-token');
  localStorage.removeItem('credit-access-expiry');
  localStorage.removeItem('credit-refresh-token');
}

// 用 refresh token 換新的 access token（透過 Worker）
async function refreshAccessToken() {
  const refreshTok = localStorage.getItem('credit-refresh-token');
  if (!refreshTok) throw new Error('無 refresh token');
  const resp = await fetch(`${AUTH_WORKER}/refresh`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({refresh_token: refreshTok}),
  });
  const tok = await resp.json().catch(() => ({}));
  if (tok.error || !tok.access_token) {
    const err = new Error(tok.error_description || tok.error || 'refresh 失敗');
    // 只有 Google 明確回 invalid_grant（refresh token 已作廢）才算真的要重新登入；
    // 網路斷線、Worker 暫時錯誤等都保留 refresh token，下次再試
    err.tokenRevoked = tok.error === 'invalid_grant';
    throw err;
  }
  saveTokens(tok);
  gapi.client.setToken({access_token: TOKEN});
}

function signOut() {
  clearTokens();
  showLogin();
}

// ─── 畫面切換 ────────────────────────────────────────────────
function showLogin() {
  hideAll();
  document.getElementById('login-screen').classList.remove('hidden');
  // 還原登入按鈕狀態
  const btn = document.getElementById('login-btn');
  if (btn) { btn.disabled = false; btn.textContent = '使用 Google 帳號登入'; }
}
function showSetup() {
  hideAll();
  document.getElementById('setup-screen').classList.remove('hidden');
  const saved = localStorage.getItem('credit-sheet-id') || '';
  document.getElementById('setup-sheet-id').value = saved;
}
function showApp() {
  hideAll();
  document.getElementById('app').classList.remove('hidden');
}
function hideAll() {
  ['login-screen','setup-screen','app'].forEach(id => document.getElementById(id).classList.add('hidden'));
}
function showLoginError(msg) {
  const el = document.getElementById('login-error');
  el.textContent = msg;
  el.classList.remove('hidden');
  const btn = document.getElementById('login-btn');
  if (btn) { btn.disabled = false; btn.textContent = '使用 Google 帳號登入'; }
}
function showLoginLoading(msg) {
  const btn = document.getElementById('login-btn');
  if (btn) { btn.disabled = true; btn.textContent = msg; }
}


// ─── 設定 ───────────────────────────────────────────────────
function saveSetup() {
  const v = document.getElementById('setup-sheet-id').value.trim();
  if (!v) return notify('請輸入試算表 ID 或網址', 'err');
  // 從網址抽取 ID
  let id = v;
  const m = v.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (m) id = m[1];
  SHEET_ID = id;
  localStorage.setItem('credit-sheet-id', id);
  showApp();
  initApp();
}
function openSetupAgain() {
  showSetup();
}
function openSheet() {
  if (!SHEET_ID) return;
  window.open(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`, '_blank');
}
async function showAbout() {
  const modal = document.getElementById('install-guide-modal');
  const content = document.getElementById('install-guide-content');

  // 立即顯示彈窗，內容稍後填入
  content.innerHTML = '<div style="text-align:center;padding:20px"><span class="loader"></span> 執行診斷中…</div>';
  modal.classList.remove('hidden');

  // 收集診斷資料
  const ua = navigator.userAgent;
  let device = '其他';
  if (/iphone|ipad|ipod/i.test(ua)) device = 'iOS';
  else if (/android/i.test(ua)) device = 'Android';
  else if (/win|mac|linux/i.test(ua)) device = '桌面';

  let browser = '其他';
  if (/edg/i.test(ua)) browser = 'Edge';
  else if (/chrome/i.test(ua)) browser = 'Chrome';
  else if (/firefox/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';
  else if (/samsungbrowser/i.test(ua)) browser = 'Samsung';

  const chromeVer = (ua.match(/Chrome\/(\d+)/) || [])[1] || '?';

  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const hasPrompt = !!window._pwaPrompt;
  const isHTTPS = location.protocol === 'https:' || location.hostname === 'localhost';

  // 測試 manifest
  let manifestStatus = '⏳';
  let manifestDetails = '';
  try {
    const mr = await fetch('manifest.json?t=' + Date.now(), {cache: 'no-store'});
    if (mr.ok) {
      const mj = await mr.json();
      const has192 = mj.icons?.some(i => i.sizes === '192x192');
      const has512 = mj.icons?.some(i => i.sizes === '512x512');
      const hasName = !!(mj.name || mj.short_name);
      const hasDisplay = ['standalone','fullscreen','minimal-ui'].includes(mj.display);
      const okStartUrl = !!mj.start_url;
      if (has192 && has512 && hasName && hasDisplay && okStartUrl) {
        manifestStatus = '✓ 正常';
      } else {
        manifestStatus = '⚠ 欄位不齊';
        manifestDetails = `name:${hasName?'✓':'✗'} 192:${has192?'✓':'✗'} 512:${has512?'✓':'✗'} display:${hasDisplay?'✓':'✗'} start_url:${okStartUrl?'✓':'✗'}`;
      }
    } else {
      manifestStatus = `✗ HTTP ${mr.status}`;
    }
  } catch (e) {
    manifestStatus = '✗ ' + (e.message || e);
  }

  // 測試圖示實際尺寸（Chrome 安裝必檢項）
  const checkIconDim = (path, expectedSize) => new Promise(resolve => {
    const img = new Image();
    const t = setTimeout(() => resolve({label: '✗ 逾時', match: false}), 5000);
    img.onload = () => {
      clearTimeout(t);
      const w = img.naturalWidth, h = img.naturalHeight;
      const match = w === expectedSize && h === expectedSize;
      resolve({
        label: `${match?'✓':'⚠'} ${w}×${h}${match?'':` (應 ${expectedSize}×${expectedSize})`}`,
        match
      });
    };
    img.onerror = () => { clearTimeout(t); resolve({label: '✗ 載入失敗', match: false}); };
    img.src = path + '?t=' + Date.now();
  });
  const dim192 = await checkIconDim('icon-192.png', 192);
  const dim512 = await checkIconDim('icon-512.png', 512);

  // SW 深度狀態
  let swState = '✗ 未註冊';
  let swScope = '-';
  let swController = '✗';
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        swScope = reg.scope.replace(location.origin, '');
        if (reg.active) swState = '✓ Active';
        else if (reg.installing) swState = '⏳ Installing';
        else if (reg.waiting) swState = '⏳ Waiting';
        else swState = '⚠ Registered (no worker)';
      }
      swController = navigator.serviceWorker.controller ? '✓' : '✗';
    } catch {}
  }

  // 是否所有條件都符合
  const allOK = manifestStatus.startsWith('✓') && dim192.match && dim512.match && swState.startsWith('✓');

  // 建議區塊
  let suggestion;
  if (isStandalone) {
    suggestion = `<div style="background:#1a3a25;border:1px solid #1f4a30;color:#4CAF50;padding:12px;border-radius:8px;margin-top:12px;text-align:center">✅ 已成功以 App 模式運行！</div>`;
  } else if (hasPrompt) {
    suggestion = `<div style="background:#534AB7;color:#fff;padding:12px;border-radius:8px;margin-top:12px;text-align:center">🟢 可立即安裝<br><button class="btn-mini" style="margin-top:8px;background:#fff;color:#534AB7;font-weight:700;padding:6px 16px" onclick="closeInstallGuide();triggerInstall()">點此安裝</button></div>`;
  } else if (device === 'iOS') {
    suggestion = `<div style="background:var(--bg3);padding:12px;border-radius:8px;margin-top:12px;font-size:12px;line-height:1.7">
      <b>iOS 安裝</b><br>
      Safari 工具列分享 ⬆ → 加入主畫面 → 新增
    </div>`;
  } else if (allOK && device === 'Android') {
    suggestion = `<div style="background:#1a3a25;border:1px solid #4CAF50;padding:12px;border-radius:8px;margin-top:12px;font-size:12px;line-height:1.8">
      <b style="color:#4CAF50">✅ 所有 PWA 條件都符合！</b><br>
      請在 Chrome 三點選單 ⋮ 點 <b style="color:#6B5FE0">「加到主畫面」</b><br>
      會跳出系統安裝對話框（不是只做書籤）<br>
      <span style="color:var(--fg3);font-size:11px">※ 即使選單沒有「安裝應用程式」字樣，這個按鈕在條件符合時就會直接安裝成 PWA</span>
    </div>`;
  } else if (device === 'Android') {
    suggestion = `<div style="background:var(--bg3);padding:12px;border-radius:8px;margin-top:12px;font-size:12px;line-height:1.7">
      ⚠ 上方檢查還有不通過的項目，安裝會失敗。<br>
      請按下方「完全重置 PWA」清除舊狀態後再試。
    </div>`;
  }

  content.innerHTML = `
    <div style="font-size:13px;line-height:1.8">
      <div style="background:var(--bg3);padding:10px 12px;border-radius:8px;margin-bottom:10px">
        <div style="font-weight:700;font-size:14px">信用卡記帳 ${APP_VERSION}</div>
        <div style="font-size:11px;color:var(--fg3);margin-top:2px">PWA 診斷工具</div>
      </div>

      <div style="font-weight:600;color:var(--fg2);margin:8px 0 4px;font-size:12px">執行環境</div>
      <table style="font-size:12px">
        <tr><td>裝置</td><td class="r">${device}</td></tr>
        <tr><td>瀏覽器</td><td class="r">${browser}${chromeVer!=='?'?` ${chromeVer}`:''}</td></tr>
        <tr><td>HTTPS</td><td class="r">${isHTTPS?'✓':'✗'}</td></tr>
        <tr><td>顯示模式</td><td class="r">${isStandalone?'✓ Standalone':'瀏覽器內'}</td></tr>
      </table>

      <div style="font-weight:600;color:var(--fg2);margin:10px 0 4px;font-size:12px">PWA 安裝必要條件</div>
      <table style="font-size:12px">
        <tr><td>manifest.json</td><td class="r">${manifestStatus}</td></tr>
        ${manifestDetails ? `<tr><td colspan="2" class="dim" style="font-size:10px">${manifestDetails}</td></tr>` : ''}
        <tr><td>icon-192.png 實際尺寸</td><td class="r">${dim192.label}</td></tr>
        <tr><td>icon-512.png 實際尺寸</td><td class="r">${dim512.label}</td></tr>
        <tr><td>SW 狀態</td><td class="r">${swState}</td></tr>
        <tr><td>SW Scope</td><td class="r dim" style="font-size:10px">${escapeHtml(swScope)}</td></tr>
        <tr><td>SW 控制中</td><td class="r">${swController}</td></tr>
        <tr><td>beforeinstallprompt</td><td class="r">${hasPrompt?'✓ 已捕捉':'✗ 未觸發'}</td></tr>
      </table>

      ${suggestion || ''}

      <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--bg3)">
        <button class="btn btn-danger btn-full" onclick="resetPWA()" style="font-size:13px">🔄 完全重置 PWA（解除 SW + 清快取）</button>
        <p style="font-size:10px;color:var(--fg3);margin-top:6px;text-align:center">當 Chrome 把網站誤判為「不可安裝」時，用此按鈕清空狀態後重新試</p>
      </div>
    </div>
  `;
}

async function resetPWA() {
  if (!confirm('將解除所有 Service Worker 並清除快取，然後重新載入頁面。確定？')) return;
  try {
    // 1. 解除所有 SW 註冊
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) await reg.unregister();
    }
    // 2. 清除所有 Cache Storage
    if ('caches' in window) {
      const keys = await caches.keys();
      for (const k of keys) await caches.delete(k);
    }
    // 3. 清除這個 app 的 localStorage
    localStorage.removeItem('pwa-banner-dismissed');
    localStorage.removeItem('ios-guide-dismissed');
    notify('✓ 已重置，正在重新載入…', 'ok');
    setTimeout(() => location.reload(), 1200);
  } catch (e) {
    notify('重置失敗：' + (e.message || e), 'err');
  }
}

// ─── 主程式啟動 ─────────────────────────────────────────────
// 登入後第一時間進入 App：不等任何 API，直接顯示記帳 tab
async function initApp() {
  // 1) 預設月份 = 今天
  CURRENT_MONTH = todayYYMM();
  CURRENT_TAB = 'add';

  // 1b) 讀取已結帳狀態快取（試算表仍是真正的來源，這只是加速用）
  loadBilledStateCache();

  // 2) 從快取讀分類；沒快取就用程式內預設（CATEGORIES 已有預設值）
  const cachedCats = cacheGet('categories');
  if (cachedCats && cachedCats.length) CATEGORIES = cachedCats;

  // 3) 月份清單：從快取讀；沒快取就用最近 6 個月當 fallback
  const cachedMonths = cacheGet('months');
  window.AVAILABLE_MONTHS = (cachedMonths && cachedMonths.length) ? cachedMonths : defaultMonthsList();

  // 4) 立刻渲染上方月份下拉、記帳 tab
  populateMonthSelector();
  switchTab('add');

  // 5) 背景刷新（不阻塞）：去抓真實的分類 + 月份清單
  refreshCategoriesBg();
  refreshMonthsBg();

  // 6) 背景預抓當月資料（不阻塞），方便切到儀表板時瞬間顯示
  prefetchCurrentMonth();
}

// 預設月份清單：最近 6 個月（用於還沒拿到試算表清單時的 fallback）
function defaultMonthsList() {
  const list = [];
  const now = new Date();
  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yy = String(d.getFullYear()).slice(2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    list.push(`${yy}_${mm}`);
  }
  return list;
}

// 背景刷新分類（不阻塞 UI）
async function refreshCategoriesBg() {
  try {
    const r = await sheetGet(SHEET_ID, '帳務類型!A2:C100');
    const rows = r.result.values || [];
    if (!rows.length) return;
    const cats = [];
    rows.forEach(row => {
      const name = (row[0] || '').trim();
      if (!name) return;
      const must = !!(row[1] && row[1].trim());
      cats.push({ name, essential: must });
    });
    if (cats.length) {
      CATEGORIES = cats;
      cacheSet('categories', cats, CACHE_TTL.categories);
      // 若記帳 tab 在前景，更新分類下拉
      if (CURRENT_TAB === 'add') updateAddCategoryOptions();
    }
  } catch (e) {
    console.warn('刷新分類失敗（用快取/預設）', e);
  }
}

// 背景刷新月份清單
async function refreshMonthsBg() {
  try {
    const r = await retryWithAuth(() => gapi.client.sheets.spreadsheets.get({
      spreadsheetId: SHEET_ID,
      fields: 'sheets.properties.title',
    }));
    const sheets = r.result.sheets || [];
    const months = [];
    sheets.forEach(s => {
      const t = s.properties.title;
      if (/^\d{2}_\d{2}$/.test(t)) months.push(t);
    });
    months.sort().reverse();
    window.AVAILABLE_MONTHS = months;
    cacheSet('months', months, CACHE_TTL.months);
    // 若上方月份下拉/記帳 tab 在用，更新它
    populateMonthSelector();
    if (CURRENT_TAB === 'add') updateAddMonthOptions();
  } catch (e) {
    console.warn('刷新月份清單失敗（用快取/預設）', e);
  }
}

// 背景預抓當月資料：寫進快取，使用者切到儀表板時可瞬間顯示
async function prefetchCurrentMonth() {
  const monthKey = CURRENT_MONTH;
  // 已有快取就跳過（除非太舊，但 SWR 流程自己會處理）
  const cached = cacheGet(`month-${monthKey}`);
  if (cached) return;
  try {
    await fetchAndParseMonth(monthKey);
  } catch (e) {
    // 預抓失敗無所謂（使用者切過去時再試）
    console.warn('預抓當月失敗', e);
  }
}

// 取得分類（給記帳表單下拉用）— 一律從 CATEGORIES（已含快取/預設 fallback）
function getCategoriesForForm() {
  return CATEGORIES || [];
}

function populateMonthSelector() {
  const months = window.AVAILABLE_MONTHS || defaultMonthsList();
  const items = months.map(m => {
    const [yy, mm] = m.split('_');
    return {value: m, label: `20${yy}/${mm}`};
  });
  csInit('cs-month-wrap', items, CURRENT_MONTH, async (newVal) => {
    if (newVal === CURRENT_MONTH) return;
    CURRENT_MONTH = newVal;
    MONTH_LOADED_FOR = ''; // 強制下次切到儀表板/分析時重抓
    // 只有目前在儀表板/分析才立刻載入；在記帳 tab 則延後
    if (CURRENT_TAB === 'dashboard' || CURRENT_TAB === 'analysis') {
      await loadCurrentMonth();
    }
    // 同步更新記帳表單的月份預設（如果在記帳 tab）
    if (CURRENT_TAB === 'add') {
      const sel = document.getElementById('f2-month');
      if (sel) sel.value = newVal;
      MONTH_MANUALLY_SET = true;      // 使用者主動換月 → 不再自動覆蓋
      RECENT_XTRA = {};
      renderRecentList();
      if (!isRecentCollapsed()) ensureRecentListData();
    }
  });
}

// ─── Custom Select 工具 ──────────────────────────────────────
function csInit(wrapId, items, currentValue, onChange) {
  const wrap = document.getElementById(wrapId);
  if (!wrap) return;
  wrap._items = items;
  wrap._onChange = onChange;
  csSetValue(wrapId, currentValue);
  // 渲染選項列表
  const panel = wrap.querySelector('.cs-panel');
  panel.innerHTML = items.map(it =>
    `<div class="cs-opt ${it.value===currentValue?'selected':''}" data-value="${escapeHtml(it.value)}">${escapeHtml(it.label)}</div>`
  ).join('');
  panel.querySelectorAll('.cs-opt').forEach(opt => {
    opt.onclick = () => {
      const v = opt.dataset.value;
      csSetValue(wrapId, v);
      panel.querySelectorAll('.cs-opt').forEach(o => o.classList.toggle('selected', o.dataset.value === v));
      wrap.classList.remove('open');
      if (wrap._onChange) wrap._onChange(v);
    };
  });
}

function csSetValue(wrapId, value) {
  const wrap = document.getElementById(wrapId);
  if (!wrap) return;
  wrap._value = value;
  const items = wrap._items || [];
  const found = items.find(i => i.value === value);
  // 找到對應的 label 元素
  const labelEl = wrap.querySelector('.cs-trigger span') || wrap.querySelector('.cs-trigger');
  if (labelEl && found) labelEl.textContent = found.label;
}

function csGetValue(wrapId) {
  return document.getElementById(wrapId)?._value;
}

function csToggle(wrapId) {
  // 先關掉所有其他下拉
  document.querySelectorAll('.cs-wrap.open').forEach(w => {
    if (w.id !== wrapId) w.classList.remove('open');
  });
  document.getElementById(wrapId)?.classList.toggle('open');
}

// 點擊外部關閉所有 cs-wrap
document.addEventListener('click', (e) => {
  if (!e.target.closest('.cs-wrap')) {
    document.querySelectorAll('.cs-wrap.open').forEach(w => w.classList.remove('open'));
  }
});

function populateBankSelector() {
  // 銀行群組（9 個）
  const sel = document.getElementById('f-bankgroup');
  sel.innerHTML = '<option value="">— 請選擇 —</option>' +
    getBanks().map(b => `<option value="${b.key}">${b.name}</option>`).join('');
}

// 切換銀行 → 自動帶卡別下拉（單卡銀行直接隱藏）
function onBankGroupChange() {
  const bankKey = document.getElementById('f-bankgroup').value;
  const cardField = document.getElementById('f-card-field');
  const cardSel = document.getElementById('f-card');
  if (!bankKey) {
    cardField.classList.add('hidden');
    cardSel.innerHTML = '';
    return;
  }
  const cards = getCards().filter(c => c.bankKey === bankKey);
  if (cards.length <= 1) {
    // 單卡銀行：隱藏卡別下拉，內部維持唯一一張
    cardField.classList.add('hidden');
    cardSel.innerHTML = `<option value="${cards[0]?.key || ''}">${cards[0]?.name || ''}</option>`;
    cardSel.value = cards[0]?.key || '';
  } else {
    // 多卡銀行：顯示卡別下拉，套用預設
    cardField.classList.remove('hidden');
    cardSel.innerHTML = cards.map(c =>
      `<option value="${c.key}">${c.name}${c.tag?` (${c.tag})`:''}</option>`
    ).join('');
    const def = BANK_DEFAULT_CARD[bankKey] || cards[0]?.key;
    cardSel.value = def;
  }
}

function populateCategorySelector() {
  const sel = document.getElementById('f-cat');
  sel.innerHTML = CATEGORIES.map(c => `<option value="${c.name}">${c.name}</option>`).join('');
}

function populateColorPicker() {
  const wrap = document.getElementById('f-colors');
  wrap.innerHTML = COLORS.map(c => {
    const bg = c.hex || 'transparent';
    const border = c.hex ? c.hex : 'var(--bg4)';
    const inner = c.hex ? '' : `<span style="font-size:10px;color:var(--fg3)">無</span>`;
    return `<div class="color-opt" data-color="${c.id}" onclick="selectColor(${c.id})" style="background:${bg};border-color:${border};display:flex;align-items:center;justify-content:center" title="${c.name}">${inner}</div>`;
  }).join('');
  selectColor(0);
}

let SELECTED_COLOR = 0;
function selectColor(id) {
  SELECTED_COLOR = id;
  document.querySelectorAll('.color-opt').forEach(el => {
    el.classList.toggle('selected', parseInt(el.dataset.color) === id);
  });
}

function onInstallmentChange() {
  const checked = document.getElementById('f-installment').checked;
  if (checked) selectColor(2); // 自動套橘色
}

// 載入當月資料：SWR 策略（先用快取顯示，背景刷新）
async function loadCurrentMonth() {
  const monthKey = CURRENT_MONTH;
  // 先看快取
  const cached = cacheGet(`month-${monthKey}`);
  if (cached && cached.MONTH_DATA && cached.BANK_DATA) {
    MONTH_DATA = cached.MONTH_DATA;
    BANK_DATA = cached.BANK_DATA;
    LAST_STRUCT = cached._struct || null;
    if (LAST_STRUCT) syncDynamicToGlobals(LAST_STRUCT);
    MONTH_LOADED_FOR = monthKey;
    MONTH_DATA_IS_STALE = true;
    syncBilledStateFrom(monthKey);
    renderTab(); // 立刻渲染快取資料
    // 背景靜默刷新
    fetchAndParseMonth(monthKey).then(() => {
      // 若使用者還在這個月份，重新渲染
      if (CURRENT_MONTH === monthKey) {
        MONTH_DATA_IS_STALE = false;
        if (CURRENT_TAB === 'dashboard' || CURRENT_TAB === 'analysis') renderTab();
        else if (CURRENT_TAB === 'add') renderRecentList(); // 只重繪清單，保留表單內容
      }
    }).catch(e => console.warn('背景刷新月份失敗', e));
    return;
  }

  // 沒快取 → 顯示 skeleton 載入
  showSkeleton();
  try {
    await fetchAndParseMonth(monthKey);
    MONTH_LOADED_FOR = monthKey;
    MONTH_DATA_IS_STALE = false;
    renderTab();
  } catch (e) {
    handleMonthLoadError(e, monthKey);
  }
}

// 小計列位置（1-based）：第一個含 SUM 公式的列（資料列只有手填值）。
// 舊版面 = 55；在資料區加列後會自動下移。總計=+1、已匯入=+2、待繳=+3。
const SUBROW = {};
function findSubRowIn(rowDataArr) {
  for (let i = 3; i < rowDataArr.length; i++) {
    for (const c of rowDataArr[i]?.values || []) {
      if (/^=\s*SUM\(/i.test(c?.userEnteredValue?.formulaValue || '')) return i + 1;
    }
  }
  return 55;
}
async function getSubRow(monthKey) {
  if (SUBROW[monthKey]) return SUBROW[monthKey];
  try {
    const r = await retryWithAuth(() => gapi.client.sheets.spreadsheets.get({
      spreadsheetId: SHEET_ID,
      ranges: [`${monthKey}!A1:BL100`],
      fields: 'sheets.data.rowData.values.userEnteredValue.formulaValue',
    }));
    SUBROW[monthKey] = findSubRowIn(r.result.sheets?.[0]?.data?.[0]?.rowData || []);
  } catch (e) {
    return 55;
  }
  return SUBROW[monthKey];
}

// 實際打 API 並 parse 資料 + 寫入快取
async function fetchAndParseMonth(monthKey) {
  if (LOADING_MONTH) return; // 避免並發
  LOADING_MONTH = true;
  try {
    // 抓 A1:BL58：含標題列(1-3)、資料(4-53)、折抵(54)、小計(55)、總計(56)、餘額(57)、已匯入(58)
    const r = await retryWithAuth(() => gapi.client.sheets.spreadsheets.get({
      spreadsheetId: SHEET_ID,
      ranges: [`${monthKey}!A1:BL100`],
      fields: 'sheets.data.rowData.values(formattedValue,effectiveValue,userEnteredValue.formulaValue,effectiveFormat.backgroundColor)',
    }));
    const sheetData = r.result.sheets?.[0]?.data?.[0];
    const rowDataArr = sheetData?.rowData || [];
    SUBROW[monthKey] = findSubRowIn(rowDataArr);

    // 解析成 [100 列][64 欄] 的 values 與 backgrounds（rowsFull[0] = 第 1 行）
    const rowsFull = [];
    const bgsFull = [];
    for (let i = 0; i < 100; i++) {
      const cells = rowDataArr[i]?.values || [];
      const rv = [], rb = [];
      for (let j = 0; j < 64; j++) {
        const cell = cells[j] || {};
        const ev = cell.effectiveValue;
        let v = '';
        if (ev) {
          if ('numberValue' in ev) v = ev.numberValue;
          else if ('stringValue' in ev) v = ev.stringValue;
          else if ('boolValue' in ev) v = ev.boolValue;
        } else if (cell.formattedValue !== undefined) {
          v = cell.formattedValue;
        }
        rv.push(v);
        rb.push(cell.effectiveFormat?.backgroundColor || null);
      }
      rowsFull.push(rv);
      bgsFull.push(rb);
    }

    // rows/bgs：從第 4 行起
    const rows = rowsFull.slice(3);
    const bgs = bgsFull.slice(3);

    // ── v3.1 動態解析（一律新格式，不再做新舊偵測）──
    const detected = detectStructure(rowsFull);
    LAST_STRUCT = detected;
    if (monthKey === CURRENT_MONTH) updateBankRoster(detected);
    parseMonthDataDynamic(rowsFull, bgsFull, detected, monthKey);
    syncBilledStateFrom(monthKey);

    // 寫入快取
    if (CURRENT_MONTH === monthKey) {
      cacheSet(`month-${monthKey}`, {
        MONTH_DATA, BANK_DATA, _struct: detected,
      }, CACHE_TTL.monthData);
    } else {
      // 預抓的情況
      const tmpMD = JSON.parse(JSON.stringify(MONTH_DATA));
      const tmpBD = JSON.parse(JSON.stringify(BANK_DATA));
      cacheSet(`month-${monthKey}`, { MONTH_DATA: tmpMD, BANK_DATA: tmpBD, _struct: detected }, CACHE_TTL.monthData);
    }
  } finally {
    LOADING_MONTH = false;
  }
}

function handleMonthLoadError(e, monthKey) {
  console.error('載入月份失敗', e);
  const el = document.getElementById('tab-content');
  if (!el) return;
  if (e?.status === 404 || (e?.result?.error?.code === 400)) {
    el.innerHTML = `<div class="empty"><div class="empty-icon">📋</div><p>找不到 ${monthKey} 月份分頁<br><br>請先在試算表建立此月份分頁</p><button class="btn btn-primary" style="margin-top:14px" onclick="openSheet()">前往試算表</button></div>`;
  } else {
    el.innerHTML = `<div class="empty"><div class="empty-icon">⚠</div><p>載入失敗<br><span class="dim">${e?.result?.error?.message || e?.message || e}</span></p></div>`;
  }
}

// Skeleton 載入畫面（含已等待秒數）
let _skeletonTimer = null;
function showSkeleton() {
  const el = document.getElementById('tab-content');
  if (!el) return;
  const startTs = Date.now();
  el.innerHTML = `
    <div class="sk-kpi-grid">
      <div class="skeleton sk-kpi"></div>
      <div class="skeleton sk-kpi"></div>
      <div class="skeleton sk-kpi"></div>
      <div class="skeleton sk-kpi"></div>
      <div class="skeleton sk-kpi"></div>
      <div class="skeleton sk-kpi"></div>
    </div>
    <div class="skeleton sk-bank"></div>
    <div class="skeleton sk-bank"></div>
    <div class="loading-elapsed" id="loading-elapsed">載入中… 0.0s</div>
  `;
  if (_skeletonTimer) clearInterval(_skeletonTimer);
  _skeletonTimer = setInterval(() => {
    const lbl = document.getElementById('loading-elapsed');
    if (!lbl) { clearInterval(_skeletonTimer); _skeletonTimer = null; return; }
    const s = ((Date.now() - startTs) / 1000).toFixed(1);
    lbl.textContent = `載入中… ${s}s`;
  }, 100);
}
function hideSkeleton() {
  if (_skeletonTimer) { clearInterval(_skeletonTimer); _skeletonTimer = null; }
}

// 顏色判斷工具：判斷儲存格背景色
function colorClose(bg, r, g, b, tol) {
  if (!bg) return false;
  tol = tol || 0.08;
  return Math.abs((bg.red||0) - r) < tol &&
         Math.abs((bg.green||0) - g) < tol &&
         Math.abs((bg.blue||0) - b) < tol;
}
function isOrange(bg) { return colorClose(bg, 1, 0.6, 0); }       // #ff9900
function isPaidGray(bg) { return colorClose(bg, 0.7176, 0.7176, 0.7176); } // #b7b7b7
function isBilledColor(bg) { return colorClose(bg, 1, 0.9490, 0.8); } // #FFF2CC（已結帳）

// ═══════════════════════════════════════════════════════════
// v3.0 動態結構引擎
// ═══════════════════════════════════════════════════════════
// 狀態
let LAST_STRUCT = null;       // 最近一次偵測到的結構

// 已知銀行名稱關鍵字 → bankKey（用於從第 1 行辨識銀行）
const BANK_NAME_KEYS = [
  { key:'cash', match:['現金'] },
  { key:'fb',   match:['富邦'] },
  { key:'es',   match:['玉山'] },
  { key:'ub',   match:['聯邦'] },
  { key:'cu',   match:['國泰'] },
  { key:'tx',   match:['台新'] },
  { key:'sf',   match:['永豐'] },
  { key:'cb',   match:['彰銀','彰化'] },
  { key:'cc',   match:['中信','中國信託'] },
];

function bankKeyFromName(text) {
  const t = String(text || '');
  for (const b of BANK_NAME_KEYS) {
    if (b.match.some(m => t.includes(m))) return b.key;
  }
  return null;
}

// 從第 1、2 行動態偵測銀行區塊與卡片
// rowsFull[0]=第1行, [1]=第2行, [56]=第57行, [57]=第58行
function detectStructure(rowsFull) {
  const row1 = rowsFull[0] || [];
  const row2 = rowsFull[1] || [];

  // 1) 找所有銀行起始欄（第 1 行有銀行名的欄）
  const bankCols = []; // [{key,name,colIdx}]
  for (let j = 0; j < 64; j++) {
    const v = row1[j];
    if (v === '' || v == null) continue;
    const bk = bankKeyFromName(v);
    if (bk) bankCols.push({ key: bk, name: String(v), colIdx: j });
  }
  bankCols.sort((a, b) => a.colIdx - b.colIdx);

  // 2) 找所有卡片（第 2 行有卡名的欄）
  const cardCols = []; // [{name,colIdx}]
  for (let j = 0; j < 64; j++) {
    const v = row2[j];
    if (v === '' || v == null) continue;
    cardCols.push({ name: String(v).split('\n')[0].trim(), colIdx: j, rawName: String(v) });
  }
  cardCols.sort((a, b) => a.colIdx - b.colIdx);

  // 3) 每個銀行的範圍 = [本銀行起欄, 下一個銀行起欄)
  const banks = []; // [{key,name,colIdx,endColIdx,cards:[...]}]
  for (let i = 0; i < bankCols.length; i++) {
    const b = bankCols[i];
    const endColIdx = (i + 1 < bankCols.length) ? bankCols[i + 1].colIdx : 64;
    banks.push({ ...b, endColIdx, cards: [] });
  }

  // 4) 把卡片分配到所屬銀行（現金特殊：不從第2行找卡，直接用 A 欄）
  for (const card of cardCols) {
    const owner = banks.find(b => card.colIdx >= b.colIdx && card.colIdx < b.endColIdx && b.key !== 'cash');
    if (owner) {
      owner.cards.push({
        name: card.name,
        rawName: card.rawName,
        colIdx: card.colIdx,
        // 產生穩定 key：bankKey + 末四碼（若卡名含 (xxxx)）或序號
        key: makeCardKey(owner.key, card.rawName, owner.cards.length),
      });
    }
  }

  // 5) 現金：固定 A 欄（colIdx 0）
  const cashBank = banks.find(b => b.key === 'cash');
  if (cashBank) {
    cashBank.cards.push({ name: '現金', rawName: '現金', colIdx: 0, key: 'cash', isCash: true });
  }

  return { banks, bankCount: banks.length };
}

// 產生穩定卡片 key
function makeCardKey(bankKey, rawName, seq) {
  const m = String(rawName).match(/\((\d{3,4})\)/); // 抓 (2606) 之類末碼
  if (m) return `${bankKey}_${m[1]}`;
  return `${bankKey}_c${seq}`;
}

// 動態解析（v3.1）
const REBATE_CATEGORY = '抵扣回饋'; // 特殊分類：抵扣回饋（記負數，獨立統計）
function parseMonthDataDynamic(rowsFull, bgsFull, struct, monthKey) {
  MONTH_DATA = {};
  BANK_DATA = {};
  // 資料列 row4~row54 → rowsFull[3]~rowsFull[53]（51 筆，row54 不再是折抵）
  // row55小計=rowsFull[54], row56總計=rowsFull[55]
  // row57餘額=rowsFull[56], row58已匯入=rowsFull[57]

  const S = SUBROW[monthKey] || 55; // 小計列(1-based)；總計=S+1、已匯入=S+2、待繳=S+3
  struct.banks.forEach(bank => {
    let total = 0, rebate = 0, install = 0;

    bank.cards.forEach(card => {
      const cIdx = card.colIdx;
      const aIdx = cIdx + 1, nIdx = cIdx + 2, ccIdx = cIdx + 3;
      const items = [];
      for (let i = 0; i < S - 4; i++) { // row4 ~ 小計列前一列
        const r = rowsFull[3 + i] || [];
        const _dRaw = (r[cIdx] === '' || r[cIdx] == null) ? '' : r[cIdx];
        const _d = normalizeDateCell(_dRaw, monthKey);
        const date = _d.md;
        const amountRaw = r[aIdx];
        const note = r[nIdx] || '';
        const category = r[ccIdx] || '';
        const amt = parseAmount(amountRaw);
        if ((amt === null || amt === 0) && !date && !note) continue;
        const cellBg = (bgsFull[3 + i] || [])[aIdx];
        const isInst = /\[分期\]/.test(String(note)) || isOrange(cellBg);
        const isRebate = String(category).trim() === REBATE_CATEGORY;
        items.push({
          rowIdx: i + 4, date, dateISO: _d.iso, amount: amt || 0, note, category,
          installment: isInst, isRebate,
        });
        if (amt && amt !== 0) {
          total += amt; // 抵扣回饋已記負數，自然被算進 total（呼應你試算表小計公式）
          if (isRebate) {
            rebate += amt; // 累計抵扣回饋（負數，直接加）
          } else if (amt > 0 && isInst) {
            install += amt;
          }
        }
      }
      MONTH_DATA[card.key] = items;
    });

    // 銀行繳費欄位（v3.1 修正）：
    //   row57 = 已匯入金額
    //   row58 = 待繳款餘額（試算表公式：帳戶餘額 - 消費總計）
    //           >= 0 → 待繳款 = row58、帳戶餘額 = 0
    //           <  0 → 待繳款 = 0、帳戶餘額 = |row58|
    //   現金特殊：A56=總計(顯示用)、A57=目前現金，無待繳/已匯入概念
    let paid = 0, pending = 0, accBalRaw = 0, accBal = 0, isPaidCheck = false, isBilledCheck = false;
    if (bank.key === 'cash') {
      const cashTotal = parseAmount((rowsFull[S] || [])[0]); // 總計列 A 欄
      if (cashTotal != null) total = cashTotal;
      accBalRaw = parseAmount((rowsFull[S + 1] || [])[0]) || 0;   // 下一列 A 欄 = 目前現金
      accBal = accBalRaw;
      paid = 0;
      pending = 0;
    } else {
      paid = parseAmount((rowsFull[S + 1] || [])[bank.colIdx]) || 0; // S+2 列 = 已匯入
      const r58 = parseAmount((rowsFull[S + 2] || [])[bank.colIdx]) || 0; // S+3 列 = 待繳款餘額
      if (r58 >= 0) {
        pending = r58;
        accBalRaw = 0;
        accBal = 0;
      } else {
        pending = 0;
        accBalRaw = r58;          // 負數
        accBal = Math.abs(r58);   // 帳戶餘額（取絕對值）
      }
      const r56bg = (bgsFull[S] || [])[bank.colIdx]; // 總計列 = 已繳費
      isPaidCheck = isPaidGray(r56bg);
      const r55bg = (bgsFull[S - 1] || [])[bank.colIdx]; // 小計列 銀行起始欄背景色 = 已結帳
      isBilledCheck = isBilledColor(r55bg);
    }
    // total 已含負的抵扣回饋（試算表小計公式自行處理），net 不再額外扣 rebate
    const net = total;

    BANK_DATA[bank.key] = {
      total, rebate, install, paid, accBalRaw, accBal,
      net, pending, isPaidCheck, isBilledCheck,
      _name: bank.name, _cards: bank.cards.map(c => ({ key: c.key, name: c.name })),
    };
  });

  syncDynamicToGlobals(struct);
}

// 把動態偵測的銀行/卡片同步到全域 BANKS / BANKS_CARDS（記帳表單、儀表板共用）
function syncDynamicToGlobals(struct) {
  const newBanks = [];
  const newCards = [];
  struct.banks.forEach(b => {
    newBanks.push({
      key: b.key,
      name: b.name.split('(')[0].split('（')[0].trim(),
      isCash: b.key === 'cash',
      _colIdx: b.colIdx,
      totalCol: idxToCol(b.colIdx),
    });
    b.cards.forEach(c => {
      newCards.push({
        key: c.key,
        col: idxToCol(c.colIdx),
        bankKey: b.key,
        bank: b.name.split('(')[0].split('（')[0].trim(),
        name: c.name,
        tag: (c.key.match(/_(\d{3,4})$/) || [])[1] || '',
        isCash: c.isCash || false,
      });
    });
  });
  DYNAMIC_BANKS = newBanks;
  DYNAMIC_CARDS = newCards;
}

let DYNAMIC_BANKS = null;
let DYNAMIC_CARDS = null;


// 取得目前要用的 BANKS / BANKS_CARDS（動態優先，否則寫死）
function getBanks() { return DYNAMIC_BANKS || BANKS; }
function getCards() { return DYNAMIC_CARDS || BANKS_CARDS; }


function colToIdx(col) {
  let n = 0;
  for (let i = 0; i < col.length; i++) n = n * 26 + (col.charCodeAt(i) - 64);
  return n - 1;
}

function idxToCol(idx) {
  let col = '';
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    col = String.fromCharCode(65 + r) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function parseAmount(v) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') return v;
  const s = String(v).replace(/[,\s$]/g, '');
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

// ─── Sheets API 包裝 ────────────────────────────────────────
async function sheetGet(sheetId, range) {
  return await retryWithAuth(() => gapi.client.sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range,
  }));
}
async function sheetUpdate(sheetId, range, values) {
  return await retryWithAuth(() => gapi.client.sheets.spreadsheets.values.update({
    spreadsheetId: sheetId,
    range,
    valueInputOption: 'USER_ENTERED',
    resource: {values},
  }));
}
async function retryWithAuth(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e?.status === 401 || e?.status === 403) {
      // access token 過期 → 用 refresh token 自動續期
      try {
        await refreshAccessToken();
        return await fn();
      } catch (e2) {
        // refresh token 真的作廢才需要重新登入；暫時性錯誤保留憑證，只把錯誤往上拋
        if (e2?.tokenRevoked) {
          clearTokens();
          showLogin();
        }
        throw e2;
      }
    }
    throw e;
  }
}

// ─── 標籤切換 ────────────────────────────────────────────────
async function switchTab(tab) {
  CURRENT_TAB = tab;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));

  // 記帳 tab → 直接渲染表單（不需要試算表資料）
  if (tab === 'add') {
    hideSkeleton();
    renderAddTab();
    return;
  }

  // 儀表板 / 消費分析 → 需要月份資料
  if (tab === 'dashboard' || tab === 'analysis') {
    // 已載入過當月 → 直接渲染
    if (MONTH_LOADED_FOR === CURRENT_MONTH && Object.keys(MONTH_DATA).length) {
      renderTab();
      return;
    }
    // 否則啟動 SWR 載入流程
    await loadCurrentMonth();
  }
}

function renderTab() {
  hideSkeleton();
  if (CURRENT_TAB === 'add') renderAddTab();
  else if (CURRENT_TAB === 'dashboard') renderDashboard();
  else if (CURRENT_TAB === 'analysis') renderAnalysis();
}

// ─── 記帳 Tab（inline 表單）──────────────────────────────────
// 這個表單獨立於 modal 編輯表單，使用 f2-* 前綴的元素 id
function renderAddTab() {
  const el = document.getElementById('tab-content');
  if (!el) return;
  const cats = getCategoriesForForm();
  const months = window.AVAILABLE_MONTHS || defaultMonthsList();
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
  const monthDefault = todayYYMM();

  el.innerHTML = `
    <div class="card" style="padding:18px 16px;margin-bottom:12px">
      <div style="font-size:15px;font-weight:600;color:var(--fg1);margin-bottom:14px">✏️ 新增記帳</div>

      <div class="field">
        <label>月份分頁</label>
        <select class="inp" id="f2-month" onchange="onAddMonthChange2()"></select>
      </div>

      <div class="field">
        <label>記帳項目（銀行）</label>
        <select class="inp" id="f2-bankgroup" onchange="onBankGroupChange2()">
          <option value="">— 請選擇 —</option>
          ${getBanks().map(b => `<option value="${b.key}">${b.name}</option>`).join('')}
        </select>
      </div>

      <div id="f2-billed-notice" style="display:none;margin:-4px 0 10px;padding:10px 12px;background:rgba(255,153,0,0.1);border:1px solid rgba(255,153,0,0.5);border-radius:8px;font-size:13px;color:var(--fg1,#222);line-height:1.5">
        <span id="f2-billed-notice-text"></span>
        <button id="f2-billed-back" onclick="dismissBilledNotice()" style="display:block;margin-top:6px;border:none;background:rgba(0,0,0,0.08);color:var(--fg2,#555);cursor:pointer;font-size:12px;padding:4px 10px;border-radius:6px;width:100%">← 改回本月</button>
      </div>

      <div class="field hidden" id="f2-card-field">
        <label>卡別</label>
        <select class="inp" id="f2-card"></select>
      </div>

      <div class="field">
        <label>日期</label>
        <input class="inp" id="f2-date" type="date" value="${todayStr}"/>
      </div>

      <div class="field">
        <label>金額（負數=刷退）</label>
        <input class="inp" id="f2-amt" type="number" step="1" placeholder="例：350 或 -100" inputmode="numeric"/>
      </div>

      <div class="field">
        <label>備註 / 帳務資訊</label>
        <textarea class="inp" id="f2-note" placeholder="例：全家便利商店、午餐"></textarea>
      </div>

      <div class="field">
        <label>分類 <span style="color:var(--red)">*</span></label>
        <select class="inp" id="f2-cat">
          <option value="">— 請選擇分類 —</option>
          ${cats.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label>底色</label>
        <div class="color-grid" id="f2-colors"></div>
      </div>

      <div class="field">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="f2-installment" onchange="onInstallmentChange2()" style="accent-color:var(--orange)"/>
          <span>分期付款（自動加 [分期] + 橘色底）</span>
        </label>
      </div>

      <button class="btn btn-primary" id="f2-save" onclick="saveAddEntry()" style="width:100%;margin-top:18px;padding:15px;font-size:16px;font-weight:700">儲存</button>
      <button class="btn btn-ghost" onclick="resetAddForm()" style="width:100%;margin-top:10px">清除</button>
    </div>

    <div class="card" style="padding:0;margin-bottom:12px;overflow:hidden">
      <div id="recent-toggle" onclick="toggleRecentList()" style="display:flex;align-items:center;justify-content:space-between;padding:14px 16px;cursor:pointer;user-select:none;-webkit-user-select:none">
        <span style="font-size:15px;font-weight:600;color:var(--fg1)">🕘 最近十筆</span>
        <span id="recent-caret" style="font-size:13px;color:var(--fg2);transition:transform .15s">▾</span>
      </div>
      <div id="recent-body" style="padding:0 16px 12px"></div>
    </div>
  `;

  // 填入月份下拉、預設今天
  updateAddMonthOptions();
  document.getElementById('f2-month').value = monthDefault;
  MONTH_MANUALLY_SET = false;   // 新表單 → 回到自動模式

  // 渲染色卡
  renderAddColorPicker();
  selectColor2(0);

  // 預先載入「今天所屬月份」的已結帳狀態，讓選銀行時能立即判斷
  ensureBilledState(todayYYMM());

  // 最近十筆（可摺疊；展開時才載入資料）
  applyRecentCollapse();
  renderRecentList();
  if (!isRecentCollapsed()) ensureRecentListData();
}

function updateAddMonthOptions() {
  const sel = document.getElementById('f2-month');
  if (!sel) return;
  const months = window.AVAILABLE_MONTHS || defaultMonthsList();
  const current = sel.value || todayYYMM();
  sel.innerHTML = months.map(m => {
    const [yy, mm] = m.split('_');
    return `<option value="${m}">20${yy}/${mm}</option>`;
  }).join('');
  // 確保預設值在清單裡（不在就硬加進去）
  if (current && !months.includes(current)) {
    const [yy, mm] = current.split('_');
    sel.innerHTML = `<option value="${current}">20${yy}/${mm}（待建立）</option>` + sel.innerHTML;
  }
  sel.value = current;
}

function updateAddCategoryOptions() {
  const sel = document.getElementById('f2-cat');
  if (!sel) return;
  const current = sel.value;
  const cats = getCategoriesForForm();
  sel.innerHTML = '<option value="">— 請選擇分類 —</option>' +
    cats.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
  if (current) sel.value = current;
}

function renderAddColorPicker() {
  const wrap = document.getElementById('f2-colors');
  if (!wrap) return;
  wrap.innerHTML = COLORS.map(c => {
    const bg = c.hex || 'transparent';
    const border = c.hex ? c.hex : 'var(--bg4)';
    const inner = c.hex ? '' : `<span style="font-size:10px;color:var(--fg3)">無</span>`;
    return `<div class="color-opt" data-color="${c.id}" onclick="selectColor2(${c.id})" style="background:${bg};border-color:${border};display:flex;align-items:center;justify-content:center" title="${c.name}">${inner}</div>`;
  }).join('');
}

let SELECTED_COLOR_2 = 0;
function selectColor2(id) {
  SELECTED_COLOR_2 = id;
  document.querySelectorAll('#f2-colors .color-opt').forEach(el => {
    el.classList.toggle('selected', parseInt(el.dataset.color) === id);
  });
}

function onBankGroupChange2() {
  const bankKey = document.getElementById('f2-bankgroup').value;
  const cardField = document.getElementById('f2-card-field');
  const cardSel = document.getElementById('f2-card');
  if (!bankKey) {
    cardField.classList.add('hidden');
    cardSel.innerHTML = '';
    hideBilledNotice();
    return;
  }
  const cards = getCards().filter(c => c.bankKey === bankKey);
  if (cards.length <= 1) {
    cardField.classList.add('hidden');
    cardSel.innerHTML = `<option value="${cards[0]?.key || ''}">${cards[0]?.name || ''}</option>`;
    cardSel.value = cards[0]?.key || '';
  } else {
    cardField.classList.remove('hidden');
    cardSel.innerHTML = cards.map(c =>
      `<option value="${c.key}">${c.name}${c.tag?` (${c.tag})`:''}</option>`
    ).join('');
    const def = BANK_DEFAULT_CARD[bankKey] || cards[0]?.key;
    cardSel.value = def;
  }

  // 已結帳自動換月邏輯（v3.4：一律以「今天所屬月份」為基準）
  applyBilledAutoMonth(bankKey);
}

// 使用者是否已手動指定過月份（手動指定就不再自動覆蓋）
let MONTH_MANUALLY_SET = false;
function onAddMonthChange2() { MONTH_MANUALLY_SET = true; hideBilledNotice(); }

async function applyBilledAutoMonth(bankKey) {
  const monthSel = document.getElementById('f2-month');
  if (!monthSel || !bankKey) return;
  const baseMonth = todayYYMM();                 // 基準＝今天所屬月份，不是 CURRENT_MONTH
  const nm = nextYYMM(baseMonth);

  // 使用者已手動改過月份 → 尊重使用者，不覆蓋
  if (MONTH_MANUALLY_SET) { hideBilledNotice(); return; }

  await ensureBilledState(baseMonth);            // 確保狀態已載入（未載入才打 API）
  // 等待期間使用者可能已改動選單或換銀行
  if (document.getElementById('f2-bankgroup')?.value !== bankKey) return;
  if (MONTH_MANUALLY_SET) return;

  if (!isBankBilledIn(baseMonth, bankKey)) { hideBilledNotice(); return; }

  // 確保下個月選項存在
  if (!monthSel.querySelector(`option[value="${nm}"]`)) {
    const [y, m] = nm.split('_');
    const opt = document.createElement('option');
    opt.value = nm;
    opt.textContent = `20${y}/${m}（待建立）`;
    monthSel.prepend(opt);
  }
  monthSel.value = nm;

  const bankName = getBanks().find(b => b.key === bankKey)?.name || bankKey;
  const [yy, mm] = nm.split('_');
  const [byy, bmm] = baseMonth.split('_');
  const notExist = !(window.AVAILABLE_MONTHS || []).includes(nm);
  const noticeText = document.getElementById('f2-billed-notice-text');
  const notice = document.getElementById('f2-billed-notice');
  if (noticeText) {
    noticeText.textContent = `[${bankName} 20${byy}/${bmm} 已結帳] 月份已自動切換到 20${yy}/${mm}` +
      (notExist ? ` — ⚠️ 請先在試算表新增 ${nm} 分頁` : '');
  }
  const btn = document.getElementById('f2-billed-back');
  if (btn) btn.textContent = `← 改回 20${byy}/${bmm}`;
  if (notice) notice.style.display = 'block';
}

function hideBilledNotice() {
  const notice = document.getElementById('f2-billed-notice');
  if (notice) notice.style.display = 'none';
}

function dismissBilledNotice() {
  const monthSel = document.getElementById('f2-month');
  const baseMonth = todayYYMM();
  if (monthSel) {
    // 移除暫時加入的「待建立」選項（如果不在 AVAILABLE_MONTHS 裡）
    const nm = nextYYMM(baseMonth);
    if (!(window.AVAILABLE_MONTHS || []).includes(nm)) {
      const opt = monthSel.querySelector(`option[value="${nm}"]`);
      if (opt) opt.remove();
    }
    monthSel.value = baseMonth;
  }
  MONTH_MANUALLY_SET = true;   // 使用者明確要求改回，之後不再自動切換
  hideBilledNotice();
}

// ─── 最近十筆記錄（v3.5）────────────────────────────────────
// 資料來源＝記憶體中的 MONTH_DATA（CURRENT_MONTH），排序不需額外 API
// 排序：消費日期新→舊；同日以 rowIdx 大者優先（記帳往下附加，越大越晚寫入）
const RECENT_LIMIT = 10;
const RECENT_COLLAPSE_KEY = 'recent-list-collapsed';
// 結帳後新記錄會寫進「下個月」分頁，所以清單必須跨月，否則永遠看不到最新的
let RECENT_XTRA = {};              // { monthKey: {ts, entries} }（不覆寫全域 MONTH_DATA）
const RECENT_XTRA_TTL = 3 * 60 * 1000;

function isRecentCollapsed() { return localStorage.getItem(RECENT_COLLAPSE_KEY) === '1'; }

function applyRecentCollapse() {
  const body = document.getElementById('recent-body');
  const caret = document.getElementById('recent-caret');
  if (!body) return;
  const collapsed = isRecentCollapsed();
  body.style.display = collapsed ? 'none' : 'block';
  if (caret) caret.textContent = collapsed ? '▸' : '▾';
}

function toggleRecentList() {
  const nowCollapsed = !isRecentCollapsed();
  localStorage.setItem(RECENT_COLLAPSE_KEY, nowCollapsed ? '1' : '0');
  applyRecentCollapse();
  if (!nowCollapsed) { renderRecentList(); ensureRecentListData(); }
}

// 清單要涵蓋的月份：目前月份 + 下個月（結帳後的記錄會落在下個月）
function recentMonthScope() {
  const months = [CURRENT_MONTH];
  const nm = nextYYMM(CURRENT_MONTH);
  if ((window.AVAILABLE_MONTHS || []).includes(nm)) months.push(nm);
  return months;
}

// 非破壞式讀取某月份的所有記錄（不動全域 MONTH_DATA/BANK_DATA）
async function fetchMonthEntries(monthKey) {
  const r = await retryWithAuth(() => gapi.client.sheets.spreadsheets.get({
    spreadsheetId: SHEET_ID,
    ranges: [`${monthKey}!A1:BL100`],
    fields: 'sheets.data.rowData.values(formattedValue,effectiveValue,userEnteredValue.formulaValue,effectiveFormat.backgroundColor)',
  }));
  const rowDataArr = r.result.sheets?.[0]?.data?.[0]?.rowData || [];
  const S = SUBROW[monthKey] = findSubRowIn(rowDataArr);
  const rowsFull = [], bgsFull = [];
  for (let i = 0; i < S; i++) {
    const cells = rowDataArr[i]?.values || [];
    const rv = [], rb = [];
    for (let j = 0; j < 64; j++) {
      const cell = cells[j] || {};
      const ev = cell.effectiveValue;
      let v = '';
      if (ev) {
        if ('numberValue' in ev) v = ev.numberValue;
        else if ('stringValue' in ev) v = ev.stringValue;
      } else if (cell.formattedValue !== undefined) v = cell.formattedValue;
      rv.push(v);
      rb.push(cell.effectiveFormat?.backgroundColor || null);
    }
    rowsFull.push(rv); bgsFull.push(rb);
  }
  const struct = detectStructure(rowsFull);
  const out = [];
  struct.banks.forEach(b => {
    const bankName = b.name.split('(')[0].split('（')[0].trim();
    b.cards.forEach(card => {
      const cIdx = card.colIdx, aIdx = cIdx + 1, nIdx = cIdx + 2, ccIdx = cIdx + 3;
      for (let i = 0; i < S - 4; i++) {
        const rr = rowsFull[3 + i] || [];
        const raw = (rr[cIdx] === '' || rr[cIdx] == null) ? '' : rr[cIdx];
        const amt = parseAmount(rr[aIdx]);
        const note = rr[nIdx] || '';
        const category = rr[ccIdx] || '';
        if ((amt === null || amt === 0) && !raw && !note) continue;
        const d = normalizeDateCell(raw, monthKey);
        out.push({
          monthKey, cardKey: card.key, rowIdx: i + 4,
          date: d.md, dateISO: d.iso, amount: amt || 0, note, category,
          isRebate: String(category).trim() === REBATE_CATEGORY,
          bankName, cardName: card.name,
        });
      }
    });
  });
  return out;
}

// 合併目前月份（記憶體中的 MONTH_DATA）＋其他月份（RECENT_XTRA），依實際日期排序
function collectRecentEntries(limit) {
  const cards = getCards();
  const out = [];
  Object.keys(MONTH_DATA || {}).forEach(cardKey => {
    const card = cards.find(c => c.key === cardKey);
    (MONTH_DATA[cardKey] || []).forEach(it => {
      if (!it.date && !it.amount && !it.note) return;
      out.push({
        monthKey: CURRENT_MONTH, cardKey, rowIdx: it.rowIdx,
        date: it.date,
        dateISO: it.dateISO || normalizeDateCell(it.date, CURRENT_MONTH).iso,
        amount: it.amount, note: it.note, category: it.category, isRebate: it.isRebate,
        bankName: card ? card.bank : '', cardName: card ? card.name : cardKey,
      });
    });
  });
  Object.keys(RECENT_XTRA).forEach(mk => {
    if (mk === CURRENT_MONTH) return;
    (RECENT_XTRA[mk]?.entries || []).forEach(e => out.push(e));
  });
  out.sort((a, b) => {
    const ka = a.dateISO || '', kb = b.dateISO || '';
    if (ka !== kb) return kb.localeCompare(ka);          // 有日期的新→舊，無日期的排最後
    if (a.monthKey !== b.monthKey) return b.monthKey.localeCompare(a.monthKey);
    return b.rowIdx - a.rowIdx;                           // 同日以後寫入的優先
  });
  return out.slice(0, limit || RECENT_LIMIT);
}

// 只重繪清單區塊，絕不動表單（避免清掉使用者正在輸入的內容）
function renderRecentList() {
  const body = document.getElementById('recent-body');
  if (!body) return;
  if (isRecentCollapsed()) return;

  const loaded = MONTH_LOADED_FOR === CURRENT_MONTH && Object.keys(MONTH_DATA || {}).length;
  if (!loaded) {
    body.innerHTML = `<div style="padding:10px 0;color:var(--fg2);font-size:13px">載入中…</div>`;
    return;
  }

  const list = collectRecentEntries(RECENT_LIMIT);
  const scope = recentMonthScope().map(m => {
    const [y, mm] = m.split('_'); return `20${y}/${mm}`;
  }).join(' + ');
  if (!list.length) {
    body.innerHTML = `<div style="padding:10px 0;color:var(--fg2);font-size:13px">${scope} 還沒有任何記錄</div>`;
    return;
  }

  let h = `<div style="font-size:11px;color:var(--fg2);margin-bottom:8px">${scope} · 長按可編輯</div>`;
  list.forEach(e => {
    const neg = e.amount < 0 || e.isRebate;
    const amtColor = neg ? 'var(--teal,#0d9488)' : 'var(--fg1)';
    const who = [e.bankName, e.cardName].filter(Boolean).join(' ');
    const other = e.monthKey !== CURRENT_MONTH;
    const [oy, om] = e.monthKey.split('_');
    h += `<div class="recent-row" data-month="${e.monthKey}" data-card="${e.cardKey}" data-row="${e.rowIdx}"
      style="padding:9px 0;border-top:1px solid rgba(0,0,0,0.07);user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;transition:background .12s;border-radius:6px">
      <div style="display:flex;align-items:baseline;gap:8px">
        <span style="font-size:12px;color:var(--fg2);min-width:40px;white-space:nowrap">${e.date || '—'}</span>
        <span style="font-size:13px;color:var(--fg1);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${who}</span>
        <span style="font-size:14px;font-weight:700;color:${amtColor};white-space:nowrap">${fmtMoney(e.amount)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:6px;margin-top:3px;padding-left:48px">
        ${other ? `<span style="font-size:10px;padding:1px 6px;border-radius:99px;background:rgba(255,153,0,.15);color:#b46a00;white-space:nowrap">20${oy}/${om}</span>` : ''}
        ${e.category ? `<span style="font-size:11px;padding:1px 7px;border-radius:99px;background:rgba(0,0,0,0.06);color:var(--fg2);white-space:nowrap">${e.category}</span>` : ''}
        ${e.note ? `<span style="font-size:11px;color:var(--fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${e.note}</span>` : ''}
      </div>
    </div>`;
  });
  body.innerHTML = h;
  attachRecentLongPress();
}

// 長按（手機 touch ＋ 桌機滑鼠）→ 開啟既有的編輯視窗
function attachRecentLongPress() {
  document.querySelectorAll('.recent-row').forEach(row => {
    let timer = null;
    const monthKey = row.dataset.month;
    const cardKey = row.dataset.card;
    const rowIdx = parseInt(row.dataset.row, 10);
    const start = () => {
      row.style.background = 'rgba(0,0,0,0.06)';
      timer = setTimeout(() => {
        timer = null;
        row.style.background = '';
        if (navigator.vibrate) { try { navigator.vibrate(30); } catch {} }
        openRecentEdit(monthKey, cardKey, rowIdx);
      }, 550);
    };
    const cancel = () => {
      row.style.background = '';
      if (timer) { clearTimeout(timer); timer = null; }
    };
    row.addEventListener('touchstart', start, { passive: true });
    row.addEventListener('touchend', cancel);
    row.addEventListener('touchmove', cancel, { passive: true });
    row.addEventListener('touchcancel', cancel);
    row.addEventListener('mousedown', start);
    row.addEventListener('mouseup', cancel);
    row.addEventListener('mouseleave', cancel);
    row.addEventListener('contextmenu', e => e.preventDefault()); // 擋掉長按選字/選單
  });
}

// 編輯視窗只吃 CURRENT_MONTH 的資料；若該筆屬於別的月份，先切換月份再開
async function openRecentEdit(monthKey, cardKey, rowIdx) {
  if (monthKey === CURRENT_MONTH) return editEntry(cardKey, rowIdx);
  const [y, m] = monthKey.split('_');
  notify(`切換到 20${y}/${m} …`, 'ok');
  CURRENT_MONTH = monthKey;
  csSetValue('cs-month-wrap', monthKey);
  RECENT_XTRA = {};
  MONTH_LOADED_FOR = '';
  try {
    await fetchAndParseMonth(monthKey);
    MONTH_LOADED_FOR = monthKey;
    renderRecentList();
    ensureRecentListData();
    editEntry(cardKey, rowIdx);
  } catch (e) {
    notify('切換月份失敗', 'err');
    console.error(e);
  }
}

// 展開時確保資料已載入；走快取優先，且「不呼叫 renderTab」以免清掉表單
async function ensureRecentListData() {
  const monthKey = CURRENT_MONTH;
  if (!(MONTH_LOADED_FOR === monthKey && Object.keys(MONTH_DATA || {}).length)) {
    const cached = cacheGet(`month-${monthKey}`);
    if (cached && cached.MONTH_DATA && cached.BANK_DATA) {
      MONTH_DATA = cached.MONTH_DATA;
      BANK_DATA = cached.BANK_DATA;
      LAST_STRUCT = cached._struct || null;
      if (LAST_STRUCT) syncDynamicToGlobals(LAST_STRUCT);
      MONTH_LOADED_FOR = monthKey;
      MONTH_DATA_IS_STALE = true;
      syncBilledStateFrom(monthKey);
      renderRecentList();
      fetchAndParseMonth(monthKey).then(() => {
        if (CURRENT_MONTH === monthKey && CURRENT_TAB === 'add') renderRecentList();
      }).catch(e => console.warn('背景刷新失敗', e));
    } else {
      try {
        await fetchAndParseMonth(monthKey);
        if (CURRENT_MONTH !== monthKey) return;
        MONTH_LOADED_FOR = monthKey;
        MONTH_DATA_IS_STALE = false;
        if (CURRENT_TAB === 'add') renderRecentList();
      } catch (e) {
        console.warn('載入最近記錄失敗', e);
        const body = document.getElementById('recent-body');
        if (body && !isRecentCollapsed()) {
          body.innerHTML = `<div style="padding:10px 0;color:var(--fg2);font-size:13px">載入失敗 —
            <span onclick="ensureRecentListData()" style="color:var(--blue,#2563eb);cursor:pointer">重試</span></div>`;
        }
        return;
      }
    }
  }
  // 再補抓「下個月」的記錄（結帳後的新帳務在那裡）
  for (const mk of recentMonthScope()) {
    if (mk === monthKey) continue;
    const hit = RECENT_XTRA[mk];
    if (hit && Date.now() - hit.ts < RECENT_XTRA_TTL) continue;
    try {
      const entries = await fetchMonthEntries(mk);
      RECENT_XTRA[mk] = { ts: Date.now(), entries };
      if (CURRENT_MONTH === monthKey && CURRENT_TAB === 'add') renderRecentList();
    } catch (e) {
      console.warn('讀取跨月記錄失敗', mk, e);
      RECENT_XTRA[mk] = { ts: Date.now(), entries: [] };
    }
  }
}

function onInstallmentChange2() {
  const chk = document.getElementById('f2-installment').checked;
  if (chk) selectColor2(2); // 橘色
  else selectColor2(0);
}

function resetAddForm() {
  // 清空欄位、回到預設
  renderAddTab();
}

// 月份分頁不存在 modal
function openSheetNE(monthKey) {
  document.getElementById('sne-month-label').textContent = monthKey;
  document.getElementById('sheet-ne-modal').classList.remove('hidden');
}
function closeSheetNE() {
  document.getElementById('sheet-ne-modal').classList.add('hidden');
}

// 檢查目標月份是否存在試算表中（用快取的 AVAILABLE_MONTHS 做快速檢查；如果沒在快取就實際打 API 確認）
async function ensureMonthSheetExists(monthKey) {
  const months = window.AVAILABLE_MONTHS || [];
  if (months.includes(monthKey)) return true;
  // 快取沒有 → 再去抓最新清單確認
  try {
    const r = await retryWithAuth(() => gapi.client.sheets.spreadsheets.get({
      spreadsheetId: SHEET_ID,
      fields: 'sheets.properties.title',
    }));
    const sheets = r.result.sheets || [];
    const real = [];
    sheets.forEach(s => {
      const t = s.properties.title;
      if (/^\d{2}_\d{2}$/.test(t)) real.push(t);
    });
    real.sort().reverse();
    window.AVAILABLE_MONTHS = real;
    cacheSet('months', real, CACHE_TTL.months);
    return real.includes(monthKey);
  } catch (e) {
    console.warn('檢查月份分頁失敗', e);
    return false;
  }
}

// 從 inline 表單存記帳
async function saveAddEntry() {
  const bankKey = document.getElementById('f2-card').value;
  if (!bankKey) return notify('請選擇記帳項目', 'err');
  const targetMonth = document.getElementById('f2-month').value || todayYYMM();
  const dateRaw = document.getElementById('f2-date').value;
  if (!dateRaw) return notify('請選擇日期', 'err');
  const amt = document.getElementById('f2-amt').value;
  if (!amt) return notify('請輸入金額', 'err');
  let note = document.getElementById('f2-note').value.trim();
  const category = document.getElementById('f2-cat').value;
  if (!category) return notify('請選擇分類（分類為必填）', 'err');
  const installment = document.getElementById('f2-installment').checked;

  const btn = document.getElementById('f2-save');
  btn.disabled = true;
  btn.innerHTML = '<span class="loader"></span> 儲存中…';

  try {
    // 1) 先確認月份分頁存在
    const exists = await ensureMonthSheetExists(targetMonth);
    if (!exists) {
      openSheetNE(targetMonth);
      return;
    }

    // 2) 關鍵安全步驟：抓「目標月份」的實際結構（標題列），
    //    取得這張卡在「該月份」真正的欄位，避免用到過期/寫死的錯誤欄位
    const liveStruct = await fetchStructureOf(targetMonth);
    let writeCol = null, cardColIdx = null;
    if (liveStruct && liveStruct.banks) {
      for (const b of liveStruct.banks) {
        for (const c of b.cards) {
          if (c.key === bankKey) { cardColIdx = c.colIdx; writeCol = idxToCol(c.colIdx); }
        }
      }
    }
    if (!writeCol) {
      // 找不到這張卡的欄位 → 不允許寫入（避免寫錯位置）
      notify('找不到該卡在此月份的欄位，請確認月份分頁格式正確', 'err');
      return;
    }

    // 3) 找空 row（用 liveStruct 的欄位直接打 API 看該欄哪一列空）
    const rowIdx = await findEmptyRowByCol(targetMonth, writeCol);
    if (!rowIdx) return notify('該卡 50 筆已滿，請刪除舊記錄', 'err');

    // 4) 組備註的分期標記
    if (installment && !/\[分期\]/.test(note)) note = note ? `${note} [分期]` : '[分期]';
    if (!installment) note = note.replace(/\s*\[分期\]\s*/g, '').trim();

    // 5) 寫入（用動態解析出的正確欄位）
    const startCol = writeCol;
    const date = dateToMD(dateRaw);
    const range = `${targetMonth}!${startCol}${rowIdx}:${idxToCol(colToIdx(startCol)+3)}${rowIdx}`;
    await sheetUpdate(SHEET_ID, range, [[date, parseFloat(amt), note, category]]);

    // 6) 套底色（分期 → 橘；否則照選色）
    await applyRowColorByCol(startCol, rowIdx, installment ? 2 : SELECTED_COLOR_2, targetMonth);

    // 7) 共同飲食同步
    if (category === '共同飲食') {
      await syncCommonFood(rowIdx, date, parseFloat(amt), note, targetMonth);
    }

    notify('✓ 已儲存', 'ok');

    // 8) 清除該月份快取（因為資料變了），並刷新「最近十筆」清單
    cacheRemove(`month-${targetMonth}`);
    if (targetMonth === CURRENT_MONTH) {
      MONTH_LOADED_FOR = ''; // 強制重抓
    } else {
      delete RECENT_XTRA[targetMonth]; // 強制下次讀「最近十筆」時重新抓這個月
    }
    if (CURRENT_TAB === 'add') ensureRecentListData();

    // 9) 重置表單（保留月份、銀行/卡別）讓快速連續記帳
    document.getElementById('f2-amt').value = '';
    document.getElementById('f2-note').value = '';
    document.getElementById('f2-installment').checked = false;
    selectColor2(0);
    document.getElementById('f2-amt').focus();
  } catch (e) {
    console.error(e);
    notify('儲存失敗：' + (e?.result?.error?.message || e?.message || '未知錯誤'), 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = '儲存';
  }
}

// 抓某月份分頁的結構（只讀標題列相關資料）
async function fetchStructureOf(monthKey) {
  try {
    const r = await retryWithAuth(() => gapi.client.sheets.spreadsheets.get({
      spreadsheetId: SHEET_ID,
      ranges: [`${monthKey}!A1:BL58`],
      fields: 'sheets.data.rowData.values(formattedValue,effectiveValue)',
    }));
    const rowDataArr = r.result.sheets?.[0]?.data?.[0]?.rowData || [];
    const rowsFull = [];
    for (let i = 0; i < 58; i++) {
      const cells = rowDataArr[i]?.values || [];
      const rv = [];
      for (let j = 0; j < 64; j++) {
        const cell = cells[j] || {};
        const ev = cell.effectiveValue;
        let v = '';
        if (ev) {
          if ('numberValue' in ev) v = ev.numberValue;
          else if ('stringValue' in ev) v = ev.stringValue;
          else if ('boolValue' in ev) v = ev.boolValue;
        } else if (cell.formattedValue !== undefined) v = cell.formattedValue;
        rv.push(v);
      }
      rowsFull.push(rv);
    }
    return detectStructure(rowsFull);
  } catch (e) {
    console.warn('抓取月份結構失敗', e);
    return null;
  }
}

// 用欄位字母找該欄第一個空 row（4~53）
async function findEmptyRowByCol(monthKey, col) {
  try {
    const S = await getSubRow(monthKey);
    const r = await sheetGet(SHEET_ID, `${monthKey}!${col}4:${col}${S - 1}`);
    const vals = r.result.values || [];
    for (let i = 0; i < S - 4; i++) {
      const v = vals[i]?.[0];
      if (v === '' || v == null) return i + 4;
    }
    return null;
  } catch (e) {
    return 4;
  }
}

// 直接打 API 找指定月份+卡的空 row（沒快取時用）
async function findEmptyRowRemote(monthKey, bankKey) {
  const bank = getCards().find(b => b.key === bankKey);
  if (!bank) return null;
  try {
    const S = await getSubRow(monthKey);
    const r = await sheetGet(SHEET_ID, `${monthKey}!${bank.col}4:${bank.col}${S - 1}`);
    const vals = r.result.values || [];
    for (let i = 0; i < S - 4; i++) {
      const v = vals[i]?.[0];
      if (v === '' || v == null) return i + 4;
    }
    return null;
  } catch (e) {
    // 月份分頁不存在會走到這（前面 ensureMonthSheetExists 應該已經擋掉）
    return 4; // fallback
  }
}

// ─── 儀表板 ──────────────────────────────────────────────────
function renderDashboard() {
  // 全域加總
  let gTotal = 0, gRebate = 0, gPaid = 0, gPending = 0, gInstall = 0, gAccBalAccum = 0;

  getBanks().forEach(b => {
    const bd = BANK_DATA[b.key];
    if (!bd) return;
    gTotal += bd.total;
    gRebate += bd.rebate;
    gInstall += bd.install;
    if (b.isCash) {
      gAccBalAccum += bd.accBal; // 現金 = A57 目前現金
    } else {
      gPaid += bd.paid;
      gPending += bd.pending;
      gAccBalAccum += bd.accBal; // 銀行帳戶餘額（row58 為負時的溢繳額）
    }
  });
  const gNet = gTotal; // total 已含負的抵扣回饋，不再額外扣
  const gAccBalTotal = gAccBalAccum - gPending;

  // KPI
  let h = '';
  h += '<div class="kpi-grid">';
  h += `<div class="kpi-card"><div class="kpi-label">消費總計</div><div class="kpi-value">${fmtMoney(gTotal)}</div></div>`;
  h += `<div class="kpi-card"><div class="kpi-label">抵扣回饋</div><div class="kpi-value green">${fmtMoney(gRebate)}</div></div>`;
  h += `<div class="kpi-card"><div class="kpi-label">實際應付</div><div class="kpi-value">${fmtMoney(gNet)}</div></div>`;
  h += `<div class="kpi-card"><div class="kpi-label">已匯入現金</div><div class="kpi-value blue">${fmtMoney(gPaid)}</div></div>`;
  h += `<div class="kpi-card"><div class="kpi-label">待匯入繳款</div><div class="kpi-value red">${fmtMoney(gPending)}</div></div>`;
  h += `<div class="kpi-card"><div class="kpi-label">本月分期</div><div class="kpi-value orange">${fmtMoney(gInstall)}</div></div>`;
  h += `</div>`;
  h += `<div class="card"><div class="card-title">預計餘額</div><div class="card-value ${gAccBalTotal < 0 ? 'red' : ''}">${fmtMoney(gAccBalTotal)}</div><div class="card-sub">${gAccBalTotal < 0 ? '⚠ 透支' : '可用餘額'}</div></div>`;

  // 銀行名冊比對：抓「這個月分頁漏填第1行銀行名，導致銀行整個消失卻不報錯」的狀況
  const detectedKeys = new Set((LAST_STRUCT?.banks || []).map(b => b.key));
  const missingBanks = getBankRoster().filter(r => !detectedKeys.has(r.key));
  if (missingBanks.length) {
    h += `<div style="margin:0 0 12px;padding:10px 12px;background:rgba(255,153,0,0.1);border:1px solid rgba(255,153,0,0.5);border-radius:8px;font-size:13px;color:var(--fg1,#222);line-height:1.5">
      ⚠ 這個月分頁偵測不到：<b>${missingBanks.map(m => escapeHtml(m.name)).join('、')}</b>，可能是第 1 行銀行名漏填或打錯，該銀行暫時不會顯示在下方摘要
      ${missingBanks.map(m => `<button onclick="dismissMissingBank('${m.key}')" style="display:inline-block;margin-top:6px;margin-right:6px;border:none;background:rgba(0,0,0,0.08);color:var(--fg2,#555);cursor:pointer;font-size:12px;padding:4px 10px;border-radius:6px">知道了，不再提醒「${escapeHtml(m.name)}」</button>`).join('')}
    </div>`;
  }

  // 各銀行摘要 - 標題列 + 重新整理按鈕
  h += `<div class="section-head">
    <div class="section-head-title">各銀行摘要</div>
    <button class="refresh-mini" id="dashRefreshBtn" onclick="refreshDashboard()"><span class="ricon">⟳</span> 重新整理</button>
  </div>`;
  h += `<div class="bank-grid">`;

  getBanks().forEach(b => {
    const bd = BANK_DATA[b.key];
    if (!bd) return;
    if (b.isCash) {
      h += `<div class="card-row">
        <div class="bank-head">
          <div class="bank-name">${b.name}</div>
        </div>
        <div class="bank-line"><span>消費總計</span><span class="v">${fmtMoney(bd.total)}</span></div>
        <div class="bank-line divider"></div>
        <div class="bank-line"><span>目前現金</span><span class="v green">${fmtMoney(bd.accBal)}</span></div>
      </div>`;
    } else {
      const isPaid = bd.isPaidCheck;
      h += `<div class="card-row ${isPaid?'paid':''}">
        <div class="paid-badge">✓ 已繳</div>
        <div class="bank-head">
          <div class="bank-name">${b.name}</div>
          ${b.dateInfo?`<div class="bank-info">${b.dateInfo}</div>`:''}
        </div>
        <div class="bank-line"><span>分期</span><span class="v ${bd.install?'orange':''}">${fmtMoney(bd.install)}</span></div>
        <div class="bank-line"><span>消費總計</span><span class="v">${fmtMoney(bd.total)}</span></div>
        <div class="bank-line"><span>抵扣回饋</span><span class="v ${bd.rebate?'teal':''}">${fmtMoney(bd.rebate)}</span></div>
        <div class="bank-line"><span>已匯入</span><span class="v blue">${fmtMoney(bd.paid)}</span></div>
        <div class="bank-line highlight"><span>待繳</span><span class="v ${bd.pending>0?'red':'green'}">${fmtMoney(bd.pending)}</span></div>
        <div class="bank-line sub"><span>帳戶餘額</span><span class="v">${fmtMoney(bd.accBal)}</span></div>
        <label class="chk-paid" style="color:var(--orange,#f90);margin-bottom:4px"><input type="checkbox" ${isBankBilledIn(CURRENT_MONTH, b.key)?'checked':''} onchange="toggleBilled('${b.key}',this.checked)"/> 已結帳</label>
        <label class="chk-paid"><input type="checkbox" ${isPaid?'checked':''} onchange="togglePaid('${b.key}',this.checked)"/> 已繳費</label>
      </div>`;
    }
  });
  h += `</div>`;
  document.getElementById('tab-content').innerHTML = h;
}

async function refreshDashboard() {
  const btn = document.getElementById('dashRefreshBtn');
  if (btn) btn.classList.add('spinning');
  try {
    await loadCurrentMonth();
    notify('✓ 已更新', 'ok');
  } catch (e) {
    notify('重新整理失敗', 'err');
  }
}

function getColorByCategory(cat) {
  // 根據分類給對應顏色（簡單對應）
  const map = {'飲食':4,'共同飲食':4,'交通':5,'保險':6,'醫療':1,'娛樂':7,'旅遊':3,'開心購物':2};
  return map[cat] || 0;
}

function parseDateMD(s) {
  if (!s) return 0;
  const m = String(s).match(/(\d+)\/(\d+)/);
  if (!m) return 0;
  return parseInt(m[1]) * 100 + parseInt(m[2]);
}

// ─── 已結帳狀態（寫入試算表 row55 銀行起始欄背景色，跨裝置同步）──
// v3.4：狀態改用「以月份為 key」的獨立 store，不再依賴 BANK_DATA（BANK_DATA 只
// 反映「目前檢視中的月份」，一旦 CURRENT_MONTH 被改動就會讀錯月份的結帳狀態）
// BILLED_STATE = { 'YY_MM': ['fb','es', ...] }
let BILLED_STATE = {};
const BILLED_CACHE_KEY = 'billed-state-cache';

function loadBilledStateCache() {
  try {
    const raw = localStorage.getItem(BILLED_CACHE_KEY);
    if (raw) BILLED_STATE = JSON.parse(raw) || {};
  } catch { BILLED_STATE = {}; }
}
function persistBilledStateCache() {
  try { localStorage.setItem(BILLED_CACHE_KEY, JSON.stringify(BILLED_STATE)); } catch {}
}

// 由已解析好的 BANK_DATA 同步某月份的結帳狀態
function syncBilledStateFrom(monthKey) {
  if (!monthKey) return;
  const keys = Object.keys(BANK_DATA).filter(k => BANK_DATA[k] && BANK_DATA[k].isBilledCheck);
  BILLED_STATE[monthKey] = keys;
  persistBilledStateCache();
}

// 確保某月份的結帳狀態已載入（沒有就只讀 row1/row2/row55，成本極低）
async function ensureBilledState(monthKey) {
  if (!monthKey || BILLED_STATE[monthKey] !== undefined) return;
  if (!SHEET_ID || !GAPI_READY) return;
  try {
    const S = await getSubRow(monthKey);
    const r = await retryWithAuth(() => gapi.client.sheets.spreadsheets.get({
      spreadsheetId: SHEET_ID,
      ranges: [`${monthKey}!A1:BL2`, `${monthKey}!A${S}:BL${S}`],
      fields: 'sheets.data.rowData.values(formattedValue,effectiveValue,effectiveFormat.backgroundColor)',
    }));
    const dataArr = r.result.sheets?.[0]?.data || [];
    // 第一段 = row1~2 的值（給 detectStructure 用）
    const headRows = [];
    for (let i = 0; i < 2; i++) {
      const cells = dataArr[0]?.rowData?.[i]?.values || [];
      const rv = [];
      for (let j = 0; j < 64; j++) {
        const cell = cells[j] || {};
        const ev = cell.effectiveValue;
        let v = '';
        if (ev) {
          if ('stringValue' in ev) v = ev.stringValue;
          else if ('numberValue' in ev) v = ev.numberValue;
        } else if (cell.formattedValue !== undefined) v = cell.formattedValue;
        rv.push(v);
      }
      headRows.push(rv);
    }
    // 第二段 = row55 的背景色
    const r55cells = dataArr[1]?.rowData?.[0]?.values || [];
    const struct = detectStructure(headRows);
    const keys = [];
    struct.banks.forEach(b => {
      if (b.key === 'cash') return;
      const bg = r55cells[b.colIdx]?.effectiveFormat?.backgroundColor || null;
      if (isBilledColor(bg)) keys.push(b.key);
    });
    BILLED_STATE[monthKey] = keys;
    persistBilledStateCache();
  } catch (e) {
    // 分頁不存在或讀取失敗 → 記為空陣列，避免每次都重打 API
    console.warn('讀取已結帳狀態失敗', monthKey, e);
    BILLED_STATE[monthKey] = [];
  }
}

function isBankBilledIn(monthKey, bankKey) {
  const arr = BILLED_STATE[monthKey];
  return Array.isArray(arr) && arr.includes(bankKey);
}
// 自動換月判斷一律以「今天所屬月份」為準，而非目前檢視中的月份
function isBankBilled(bankKey) { return isBankBilledIn(todayYYMM(), bankKey); }

async function toggleBilled(bankKey, checked) {
  const bank = getBanks().find(b => b.key === bankKey);
  if (!bank || bank.isCash) return;
  if (BANK_DATA[bankKey]) BANK_DATA[bankKey].isBilledCheck = checked;
  // 同步更新該月份的 store（勾選框屬於「目前檢視的月份」）
  const arr = new Set(BILLED_STATE[CURRENT_MONTH] || []);
  checked ? arr.add(bankKey) : arr.delete(bankKey);
  BILLED_STATE[CURRENT_MONTH] = [...arr];
  persistBilledStateCache();
  renderTab();
  try {
    const meta = await gapi.client.sheets.spreadsheets.get({spreadsheetId: SHEET_ID});
    const sheet = meta.result.sheets.find(s => s.properties.title === CURRENT_MONTH);
    if (!sheet) throw new Error('找不到月份分頁');
    const sheetId = sheet.properties.sheetId;
    const totalIdx = colToIdx(bank.totalCol);
    const bgColor = checked ? {red:1, green:0.9490, blue:0.8} : {red:1, green:1, blue:1}; // #FFF2CC or white
    const S = await getSubRow(CURRENT_MONTH);

    await retryWithAuth(() => gapi.client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      resource: {
        requests: [{
          repeatCell: {
            range: {sheetId, startRowIndex: S - 1, endRowIndex: S, startColumnIndex: totalIdx, endColumnIndex: totalIdx + 1},
            cell: {userEnteredFormat: {backgroundColor: bgColor}},
            fields: 'userEnteredFormat.backgroundColor',
          }
        }]
      }
    }));
    notify(checked ? '✓ 已標記結帳' : '已取消結帳標記', 'ok');
    renderTab();
  } catch (e) {
    notify('更新失敗', 'err');
    console.error(e);
    if (BANK_DATA[bankKey]) BANK_DATA[bankKey].isBilledCheck = !checked;
    const back = new Set(BILLED_STATE[CURRENT_MONTH] || []);
    checked ? back.delete(bankKey) : back.add(bankKey);
    BILLED_STATE[CURRENT_MONTH] = [...back];
    persistBilledStateCache();
    renderTab();
  }
}

// ─── 切換已繳費（以「銀行」為單位，寫入 totalCol+'56' 的背景色）──
async function togglePaid(bankKey, checked) {
  const bank = getBanks().find(b => b.key === bankKey);
  if (!bank) return;
  if (BANK_DATA[bankKey]) BANK_DATA[bankKey].isPaidCheck = checked;
  try {
    // 取得該分頁的 sheetId
    const meta = await gapi.client.sheets.spreadsheets.get({spreadsheetId: SHEET_ID});
    const sheet = meta.result.sheets.find(s => s.properties.title === CURRENT_MONTH);
    if (!sheet) throw new Error('找不到月份分頁');
    const sheetId = sheet.properties.sheetId;
    const totalIdx = colToIdx(bank.totalCol);
    const bgColor = checked ? {red:0.7176, green:0.7176, blue:0.7176} : {red:1, green:1, blue:1}; // #b7b7b7 or white
    const S = await getSubRow(CURRENT_MONTH);

    await retryWithAuth(() => gapi.client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      resource: {
        requests: [{
          repeatCell: {
            range: {sheetId, startRowIndex: S, endRowIndex: S + 1, startColumnIndex: totalIdx, endColumnIndex: totalIdx + 1},
            cell: {userEnteredFormat: {backgroundColor: bgColor}},
            fields: 'userEnteredFormat.backgroundColor',
          }
        }]
      }
    }));
    notify(checked ? '✓ 已標記繳費' : '已取消繳費標記', 'ok');
    renderTab();
  } catch (e) {
    notify('更新失敗', 'err');
    console.error(e);
    if (BANK_DATA[bankKey]) BANK_DATA[bankKey].isPaidCheck = !checked;
    renderTab();
  }
}

// ─── 新增/編輯 ──────────────────────────────────────────────
// 日期轉換工具
function dateToMD(yyyymmdd) {
  // YYYY-MM-DD → M/D
  if (!yyyymmdd) return '';
  const parts = yyyymmdd.split('-');
  if (parts.length !== 3) return '';
  return `${parseInt(parts[1])}/${parseInt(parts[2])}`;
}
function mdToDate(md, refMonth) {
  // M/D → YYYY-MM-DD（年份從 refMonth 推算）
  if (!md) return '';
  const m = String(md).match(/(\d+)\/(\d+)/);
  if (!m) return '';
  let year = new Date().getFullYear();
  if (refMonth) {
    const [yy] = refMonth.split('_');
    year = 2000 + parseInt(yy);
  }
  return `${year}-${String(m[1]).padStart(2,'0')}-${String(m[2]).padStart(2,'0')}`;
}

// ─── 日期正規化（v3.6）─────────────────────────────────────
// 試算表的日期欄可能是「真正的日期格」→ effectiveValue 回傳序號（例 46226），
// 也可能是文字（例 "7/22"）。兩種都要能解析。
function sheetSerialToISO(n) {
  const num = Number(n);
  if (!isFinite(num) || num < 20000 || num > 80000) return ''; // 合理日期序號範圍
  const ms = Date.UTC(1899, 11, 30) + Math.floor(num) * 86400000;
  const d = new Date(ms);
  if (isNaN(d.getTime())) return '';
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}

// 回傳 { md:'M/D', iso:'YYYY-MM-DD' }；解析不出來就回空字串
function normalizeDateCell(v, monthKey) {
  if (v === '' || v == null) return { md: '', iso: '' };
  // (a) 日期序號
  const iso = sheetSerialToISO(v);
  if (iso) {
    const [y, m, d] = iso.split('-');
    return { md: `${parseInt(m)}/${parseInt(d)}`, iso };
  }
  const s = String(v).trim();
  // (b) YYYY/M/D 或 YYYY-M-D
  let m1 = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
  if (m1) {
    const y = m1[1], mo = parseInt(m1[2]), d = parseInt(m1[3]);
    return { md: `${mo}/${d}`, iso: `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}` };
  }
  // (c) M/D（年份由分頁月份推算，處理跨年週期）
  let m2 = s.match(/^(\d{1,2})[-\/](\d{1,2})$/);
  if (m2) {
    const mo = parseInt(m2[1]), d = parseInt(m2[2]);
    const mk = monthKey || todayYYMM();
    let y = 2000 + parseInt(mk.split('_')[0]);
    const diff = mo - parseInt(mk.split('_')[1]);
    if (diff > 6) y -= 1; else if (diff < -6) y += 1;
    return { md: `${mo}/${d}`, iso: `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}` };
  }
  return { md: s, iso: '' };
}

function populateFormMonthSelector(disabled) {
  const sel = document.getElementById('f-month');
  sel.innerHTML = (window.AVAILABLE_MONTHS || defaultMonthsList()).map(m => {
    const [yy, mm] = m.split('_');
    return `<option value="${m}">20${yy}/${mm}</option>`;
  }).join('');
  sel.disabled = !!disabled;
}

// Modal 表單共用：填入銀行/分類/底色（懶載入，editEntry 之前呼叫）
function ensureModalFormReady() {
  const bankSel = document.getElementById('f-bankgroup');
  if (bankSel && bankSel.options.length <= 1) {
    populateBankSelector();
  }
  const catSel = document.getElementById('f-cat');
  if (catSel && !catSel.options.length) {
    populateCategorySelector();
  }
  const colorWrap = document.getElementById('f-colors');
  if (colorWrap && !colorWrap.children.length) {
    populateColorPicker();
  }
}

function openAddForm() {
  EDIT_TARGET = null;
  populateFormMonthSelector(false);
  document.getElementById('form-title').textContent = '新增記帳';
  document.getElementById('f-delete').classList.add('hidden');
  document.getElementById('f-bankgroup').value = '';
  document.getElementById('f-bankgroup').disabled = false;
  document.getElementById('f-card-field').classList.add('hidden');
  document.getElementById('f-card').innerHTML = '';
  document.getElementById('f-month').value = CURRENT_MONTH;
  // 日期預設今天
  const now = new Date();
  document.getElementById('f-date').value = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  document.getElementById('f-amt').value = '';
  document.getElementById('f-note').value = '';
  document.getElementById('f-cat').value = CATEGORIES[0]?.name || '';
  document.getElementById('f-installment').checked = false;
  selectColor(0);
  document.getElementById('form-modal').classList.remove('hidden');
}

function editEntry(cardKey, rowIdx) {
  const items = MONTH_DATA[cardKey] || [];
  const it = items.find(x => x.rowIdx === rowIdx);
  if (!it) return;
  const card = getCards().find(c => c.key === cardKey);
  if (!card) return;
  ensureModalFormReady();
  EDIT_TARGET = {bankKey: cardKey, rowIdx};
  populateFormMonthSelector(true);
  document.getElementById('form-title').textContent = '編輯記錄';
  document.getElementById('f-delete').classList.remove('hidden');
  document.getElementById('f-bankgroup').value = card.bankKey;
  document.getElementById('f-bankgroup').disabled = true;
  // 觸發卡別下拉填充
  onBankGroupChange();
  document.getElementById('f-card').value = cardKey;
  document.getElementById('f-card').disabled = true;
  document.getElementById('f-month').value = CURRENT_MONTH;
  document.getElementById('f-date').value = it.dateISO || mdToDate(it.date, CURRENT_MONTH);
  document.getElementById('f-amt').value = it.amount;
  document.getElementById('f-note').value = (it.note || '').replace(/\s*\[分期\]\s*/g, '').trim();
  document.getElementById('f-cat').value = it.category || '';
  document.getElementById('f-installment').checked = it.installment;
  selectColor(it.installment ? 2 : 0);
  document.getElementById('form-modal').classList.remove('hidden');
}

function closeForm() {
  document.getElementById('form-modal').classList.add('hidden');
}

async function saveEntry() {
  const bankKey = document.getElementById('f-card').value;
  if (!bankKey) return notify('請選擇記帳項目', 'err');
  const targetMonth = document.getElementById('f-month').value || CURRENT_MONTH;
  const dateRaw = document.getElementById('f-date').value;
  if (!dateRaw) return notify('請選擇日期', 'err');
  const date = dateToMD(dateRaw);
  const amt = document.getElementById('f-amt').value;
  if (!amt) return notify('請輸入金額', 'err');
  let note = document.getElementById('f-note').value.trim();
  const category = document.getElementById('f-cat').value;
  const installment = document.getElementById('f-installment').checked;
  if (installment && !/\[分期\]/.test(note)) note = note ? `${note} [分期]` : '[分期]';
  if (!installment) note = note.replace(/\s*\[分期\]\s*/g, '').trim();

  const bank = getCards().find(b => b.key === bankKey);
  let rowIdx = EDIT_TARGET ? EDIT_TARGET.rowIdx : findEmptyRow(bankKey);
  if (!rowIdx) return notify('該卡 50 筆已滿，請刪除舊記錄', 'err');

  const startCol = bank.col;
  const range = `${targetMonth}!${startCol}${rowIdx}:${idxToCol(colToIdx(startCol)+3)}${rowIdx}`;
  const btn = document.getElementById('f-save');
  btn.disabled = true;
  btn.innerHTML = '<span class="loader"></span> 儲存中…';
  try {
    await sheetUpdate(SHEET_ID, range, [[date, parseFloat(amt), note, category]]);
    // 套用底色（用 targetMonth 不是 CURRENT_MONTH）
    await applyRowColor(bankKey, rowIdx, installment ? 2 : SELECTED_COLOR, targetMonth);
    // 同步「共同飲食」（也用 targetMonth）
    if (category === '共同飲食') {
      await syncCommonFood(rowIdx, date, parseFloat(amt), note, targetMonth);
    }
    notify('✓ 已儲存', 'ok');
    closeForm();
    // 清除快取（資料變了）
    cacheRemove(`month-${targetMonth}`);
    if (targetMonth !== CURRENT_MONTH) cacheRemove(`month-${CURRENT_MONTH}`);
    MONTH_LOADED_FOR = '';
    // 若寫入的月份就是當前顯示的月份，重新載入；否則切換過去
    if (targetMonth === CURRENT_MONTH) {
      await loadCurrentMonth();
    } else {
      CURRENT_MONTH = targetMonth;
      csSetValue('cs-month-wrap', targetMonth);
      await loadCurrentMonth();
    }
  } catch (e) {
    console.error(e);
    notify('儲存失敗：' + (e?.result?.error?.message || e?.message || '未知錯誤'), 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = '儲存';
  }
}

function findEmptyRow(bankKey) {
  const items = MONTH_DATA[bankKey] || [];
  const usedRows = new Set(items.map(it => it.rowIdx));
  const S = SUBROW[CURRENT_MONTH] || 55;
  for (let r = 4; r <= S - 1; r++) if (!usedRows.has(r)) return r;
  return null;
}

// 用欄位字母直接套底色（安全：不靠 bankKey 查寫死欄位）
async function applyRowColorByCol(col, rowIdx, colorId, monthOverride) {
  const color = COLORS.find(c => c.id === colorId);
  if (!color) return;
  const month = monthOverride || CURRENT_MONTH;
  try {
    const meta = await gapi.client.sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
    const sheet = meta.result.sheets.find(s => s.properties.title === month);
    if (!sheet) return;
    const sheetId = sheet.properties.sheetId;
    const startCol = colToIdx(col);
    const endCol = startCol + 4;
    const bgColor = color.hex ? hexToRgb(color.hex) : { red: 1, green: 1, blue: 1 };
    await retryWithAuth(() => gapi.client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      resource: {
        requests: [{
          repeatCell: {
            range: { sheetId, startRowIndex: rowIdx - 1, endRowIndex: rowIdx, startColumnIndex: startCol, endColumnIndex: endCol },
            cell: { userEnteredFormat: { backgroundColor: bgColor } },
            fields: 'userEnteredFormat.backgroundColor',
          }
        }]
      }
    }));
  } catch (e) {
    console.warn('套用底色失敗', e);
  }
}

async function applyRowColor(bankKey, rowIdx, colorId, monthOverride) {
  const color = COLORS.find(c => c.id === colorId);
  if (!color) return;
  const month = monthOverride || CURRENT_MONTH;
  try {
    const bank = getCards().find(b => b.key === bankKey);
    const meta = await gapi.client.sheets.spreadsheets.get({spreadsheetId: SHEET_ID});
    const sheet = meta.result.sheets.find(s => s.properties.title === month);
    if (!sheet) return;
    const sheetId = sheet.properties.sheetId;
    const startCol = colToIdx(bank.col);
    const endCol = startCol + 4;
    const bgColor = color.hex ? hexToRgb(color.hex) : {red:1,green:1,blue:1};
    await retryWithAuth(() => gapi.client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      resource: {
        requests: [{
          repeatCell: {
            range: {sheetId, startRowIndex: rowIdx-1, endRowIndex: rowIdx, startColumnIndex: startCol, endColumnIndex: endCol},
            cell: {userEnteredFormat: {backgroundColor: bgColor}},
            fields: 'userEnteredFormat.backgroundColor',
          }
        }]
      }
    }));
  } catch (e) {
    console.warn('套用底色失敗', e);
  }
}

function hexToRgb(hex) {
  const m = hex.replace('#','').match(/.{2}/g);
  if (!m) return {red:1,green:1,blue:1};
  return {red:parseInt(m[0],16)/255, green:parseInt(m[1],16)/255, blue:parseInt(m[2],16)/255};
}

async function deleteEntry() {
  if (!EDIT_TARGET) return;
  if (!confirm('確定刪除這筆記錄？')) return;
  const {bankKey, rowIdx} = EDIT_TARGET;
  const bank = getCards().find(b => b.key === bankKey);
  const range = `${CURRENT_MONTH}!${bank.col}${rowIdx}:${idxToCol(colToIdx(bank.col)+3)}${rowIdx}`;
  try {
    await sheetUpdate(SHEET_ID, range, [['', '', '', '']]);
    await applyRowColor(bankKey, rowIdx, 0);
    notify('已刪除', 'ok');
    closeForm();
    cacheRemove(`month-${CURRENT_MONTH}`);
    MONTH_LOADED_FOR = '';
    await loadCurrentMonth();
  } catch (e) {
    notify('刪除失敗', 'err');
    console.error(e);
  }
}

async function syncCommonFood(srcRow, date, amount, note, monthOverride) {
  const month = monthOverride || CURRENT_MONTH;
  try {
    const r = await sheetGet(SHEET_ID, `${month}!E59:G86`);
    const rows = r.result.values || [];
    let targetRow = -1;
    for (let i = 0; i < 28; i++) {
      const rr = rows[i] || [];
      if (!rr[0] && !rr[1] && !rr[2]) {
        targetRow = 59 + i;
        break;
      }
    }
    if (targetRow < 0) return;
    await sheetUpdate(SHEET_ID, `${month}!E${targetRow}:G${targetRow}`, [[date, amount, note]]);
  } catch (e) {
    console.warn('同步共同飲食失敗', e);
  }
}

// ─── 消費分析（含子頁籤：消費分析 / 歷史趨勢）──────────────
function renderAnalysis() {
  const isLight = document.documentElement.classList.contains('light');
  const wrap = document.getElementById('tab-content');
  // 渲染子頁籤框架 + 兩個面板
  wrap.innerHTML = `
    <div class="sub-tab-bar">
      <button class="sub-tab-btn ${currentAnalysisTab===0?'active':''}" onclick="switchAnalysisTab(0)">消費分析</button>
      <button class="sub-tab-btn ${currentAnalysisTab===1?'active':''}" onclick="switchAnalysisTab(1)">歷史趨勢</button>
    </div>
    <div id="analysis-pie-panel" ${currentAnalysisTab===1?'style="display:none"':''}></div>
    <div id="analysis-trend-panel" ${currentAnalysisTab===0?'style="display:none"':''}></div>
  `;
  if (currentAnalysisTab === 0) {
    renderPieContent();
  } else {
    renderTrends();
  }
}

function switchAnalysisTab(idx) {
  currentAnalysisTab = idx;
  document.querySelectorAll('.sub-tab-btn').forEach((b,i) => b.classList.toggle('active', i===idx));
  const pie = document.getElementById('analysis-pie-panel');
  const trend = document.getElementById('analysis-trend-panel');
  if (pie) pie.style.display = idx===0 ? '' : 'none';
  if (trend) trend.style.display = idx===1 ? '' : 'none';
  if (idx === 1) renderTrends();
  else renderPieContent();
}

// ─── 消費分析圖表（Chart.js 雙層甜甜圈）────────────────────
function renderPieContent() {
  const panel = document.getElementById('analysis-pie-panel');
  if (!panel) return;

  // 收集所有消費（排除「其他代墊」；抵扣回饋另外獨立統計）
  const catMap = {};
  let rebateTotal = 0;
  Object.values(MONTH_DATA).forEach(items => {
    (items || []).forEach(it => {
      if (it.amount === 0) return;
      const cat = (it.category || '其他').trim();
      if (cat === REBATE_CATEGORY) {        // 抵扣回饋：獨立累計（負數）
        rebateTotal += it.amount;
        return;
      }
      if (cat === '其他代墊') return;
      catMap[cat] = (catMap[cat] || 0) + it.amount;
    });
  });

  // 過濾淨額 <= 0 的分類（退款後淨負數不顯示）
  const essSet = new Set(CATEGORIES.filter(c => c.essential).map(c => c.name));
  let essItems = [], nessItems = [];
  let essTotal = 0, nessTotal = 0;

  Object.entries(catMap).forEach(([cat, amt]) => {
    if (amt <= 0) return;
    if (essSet.has(cat)) {
      essItems.push({name: cat, amount: amt});
      essTotal += amt;
    } else {
      // 未知分類歸入非必須
      nessItems.push({name: cat, amount: amt});
      nessTotal += amt;
    }
  });

  if (!essItems.length && !nessItems.length && rebateTotal === 0) {
    panel.innerHTML = `<div class="empty"><div class="empty-icon">📊</div><p>本月還沒有資料可分析</p></div>`;
    return;
  }

  // 金額由大到小排序
  essItems.sort((a, b) => b.amount - a.amount);
  nessItems.sort((a, b) => b.amount - a.amount);

  const grandTotal = essTotal + nessTotal;
  const essPct  = grandTotal > 0 ? Math.round(essTotal  / grandTotal * 1000) / 10 : 0;
  const nessPct = grandTotal > 0 ? Math.round(nessTotal / grandTotal * 1000) / 10 : 0;

  // Chart.js 外圈：所有分類（非必須在前，必須在後）
  const sortedItems = [...nessItems, ...essItems];
  const outerColors = sortedItems.map((item) => {
    if (essSet.has(item.name)) {
      return ESS_COLORS[essItems.indexOf(item) % ESS_COLORS.length];
    } else {
      return NESS_COLORS[nessItems.indexOf(item) % NESS_COLORS.length];
    }
  });

  // 取主題色
  const cs = getComputedStyle(document.documentElement);
  const tooltipBg  = cs.getPropertyValue('--bg2').trim() || '#1A2026';
  const tooltipFg  = cs.getPropertyValue('--fg').trim()  || '#E8E9EC';
  const borderCol  = cs.getPropertyValue('--bg').trim()  || '#0F1418';

  // 建構 HTML
  let h = `<div class="analysis-pie-grid">
    <div class="analysis-left">
      <div class="analysis-total-lbl">總消費金額（不含代墊）</div>
      <div class="analysis-total-val">${fmtMoney(grandTotal)}</div>
      <div class="ess-summary">
        <div class="ess-card e">
          <div class="ec-label">必須花費</div>
          <div class="ec-val">${fmtMoney(essTotal)}</div>
          <div class="ec-pct">${essPct}%</div>
        </div>
        <div class="ess-card n">
          <div class="ec-label">非必須花費</div>
          <div class="ec-val">${fmtMoney(nessTotal)}</div>
          <div class="ec-pct">${nessPct}%</div>
        </div>
      </div>
      <div style="max-width:260px;margin:0 auto"><canvas id="pie-canvas"></canvas></div>
    </div>
    <div class="analysis-right">`;

  if (essItems.length)  h += buildCatSection('必須花費明細',  'e', essItems,  essTotal,  grandTotal, ESS_COLORS);
  if (nessItems.length) h += buildCatSection('非必須花費明細', 'n', nessItems, nessTotal, grandTotal, NESS_COLORS);

  // 第 3 區塊：抵扣回饋（獨立，不進圓餅圖與總消費）
  if (rebateTotal !== 0) {
    h += `<div class="cat-section">
      <span class="cat-section-title r">抵扣回饋</span>
      <table class="cat-table">
        <tr class="cat-subtotal">
          <td>累計抵扣回饋</td>
          <td class="r teal">${fmtMoney(rebateTotal)}</td>
        </tr>
      </table>
      <div style="font-size:11px;color:var(--fg3);padding:6px 2px 0">此區為回饋抵扣累計，不計入上方總消費與圓餅圖</div>
    </div>`;
  }

  h += `</div></div>`;

  panel.innerHTML = h;

  // 建立 Chart.js 雙層甜甜圈
  setTimeout(() => {
    const canvas = document.getElementById('pie-canvas');
    if (!canvas) return;
    if (pieChartInstance) { pieChartInstance.destroy(); pieChartInstance = null; }
    pieChartInstance = new Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: sortedItems.map(x => x.name),
        datasets: [
          {
            // 外圈：各分類
            data: sortedItems.map(x => x.amount),
            backgroundColor: outerColors,
            borderWidth: 1.5,
            borderColor: borderCol,
          },
          {
            // 內圈：非必須 vs 必須（兩色）
            data: [nessTotal, essTotal],
            backgroundColor: ['#D85A30', '#534AB7'],
            borderWidth: 3,
            borderColor: borderCol,
          }
        ]
      },
      options: {
        responsive: true,
        cutout: '52%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(c) {
                if (c.datasetIndex === 1) {
                  const lbl = c.dataIndex === 0 ? '非必須花費' : '必須花費';
                  const p = grandTotal > 0 ? Math.round(c.parsed / grandTotal * 1000) / 10 : 0;
                  return `${lbl}: ${fmtMoney(c.parsed)} (${p}%)`;
                }
                const p = grandTotal > 0 ? Math.round(c.parsed / grandTotal * 1000) / 10 : 0;
                return `${c.label}: ${fmtMoney(c.parsed)} (${p}%)`;
              }
            },
            backgroundColor: tooltipBg,
            titleColor: tooltipFg,
            bodyColor: tooltipFg,
            padding: 10,
          }
        }
      }
    });
  }, 50);
}

// 建立分類表格區塊
function buildCatSection(title, type, items, sectionTotal, grandTotal, colors) {
  const totalPct = grandTotal > 0 ? Math.round(sectionTotal / grandTotal * 1000) / 10 : 0;

  const rows = items.map((item, i) => {
    const col = colors[i % colors.length];
    const p = grandTotal > 0 ? Math.round(item.amount / grandTotal * 1000) / 10 : 0;
    return `<tr>
      <td><span class="cat-dot" style="background:${col}"></span>${escapeHtml(item.name)}</td>
      <td class="r">${fmtMoney(item.amount)}</td>
      <td class="r dim">${p}%</td>
      <td style="width:56px"><div class="pct-bar-wrap"><div class="pct-bar" style="width:${Math.min(p*3,100)}%;background:${col}"></div></div></td>
    </tr>`;
  }).join('');

  const subtotal = `<tr class="cat-subtotal">
    <td>小計</td>
    <td class="r">${fmtMoney(sectionTotal)}</td>
    <td class="r">${totalPct}%</td>
    <td></td>
  </tr>`;

  return `<div class="cat-section">
    <span class="cat-section-title ${type}">${title}</span>
    <table class="cat-table">
      <tr><th>分類</th><th class="r">金額</th><th class="r">佔比</th><th></th></tr>
      ${rows}${subtotal}
    </table>
  </div>`;
}

// ─── 歷史趨勢（Lazy 載入，以 TREND_CACHE 避免重複 fetch）──
async function renderTrends() {
  const panel = document.getElementById('analysis-trend-panel');
  if (!panel) return;

  // 若已有快取，直接渲染不重新 fetch
  if (TREND_CACHE) {
    renderTrendContent(TREND_CACHE);
    return;
  }

  // 初次載入
  panel.innerHTML = `<div style="text-align:center;padding:40px;color:var(--fg3)"><span class="loader"></span> 計算 6 個月歷史…</div>`;

  const months = (window.AVAILABLE_MONTHS || []).slice(0, 6).reverse();
  const trends = [];
  const essSet = new Set(CATEGORIES.filter(c => c.essential).map(c => c.name));

  for (const m of months) {
    try {
      const S = await getSubRow(m);
      const r = await retryWithAuth(() => gapi.client.sheets.spreadsheets.get({
        spreadsheetId: SHEET_ID,
        ranges: [`${m}!A4:BL${S - 1}`],
        fields: 'sheets.data.rowData.values(effectiveValue)',
      }));
      const rowDataArr = r.result.sheets?.[0]?.data?.[0]?.rowData || [];
      let total = 0, ess = 0, non = 0;

      getCards().forEach(card => {
        const aIdx = colToIdx(card.col) + 1;
        const ccIdx = colToIdx(card.col) + 3;
        for (let i = 0; i < S - 4; i++) {
          const cells = rowDataArr[i]?.values || [];
          const n = cells[aIdx]?.effectiveValue?.numberValue;
          if (n == null || n === 0) continue;
          const cat = cells[ccIdx]?.effectiveValue?.stringValue || '';
          if (cat === '其他代墊') continue;
          total += n;
          if (essSet.has(cat)) ess += n; else non += n;
        }
      });
      trends.push({month: m, total, ess, non});
    } catch (e) {
      trends.push({month: m, total: 0, ess: 0, non: 0});
    }
  }

  TREND_CACHE = trends;
  renderTrendContent(trends);
}

function renderTrendContent(trends) {
  const panel = document.getElementById('analysis-trend-panel');
  if (!panel) return;

  const cs = getComputedStyle(document.documentElement);
  const tooltipBg = cs.getPropertyValue('--bg2').trim();
  const tooltipFg = cs.getPropertyValue('--fg').trim();
  const gridColor = cs.getPropertyValue('--bg3').trim();
  const tickColor = cs.getPropertyValue('--fg3').trim();

  let h = `<div class="trend-legend">
    <div class="tl-item"><div class="tl-dot" style="background:#534AB7"></div>消費總計</div>
    <div class="tl-item"><div class="tl-dot" style="background:#1D9E75"></div>必須花費</div>
    <div class="tl-item"><div class="tl-dot" style="background:#D85A30"></div>非必須花費</div>
  </div>`;
  h += `<div style="margin-bottom:14px"><canvas id="trend-canvas"></canvas></div>`;
  h += `<table class="cat-table">
    <tr><th>月份</th><th class="r">消費總計</th><th class="r" style="color:#1D9E75">必須</th><th class="r" style="color:#D85A30">非必須</th></tr>`;
  trends.slice().reverse().forEach(t => {
    const [yy, mm] = t.month.split('_');
    h += `<tr>
      <td>20${yy}/${mm}</td>
      <td class="r">${fmtMoney(t.total)}</td>
      <td class="r" style="color:#1D9E75">${fmtMoney(t.ess)}</td>
      <td class="r" style="color:#D85A30">${fmtMoney(t.non)}</td>
    </tr>`;
  });
  h += '</table>';
  panel.innerHTML = h;

  setTimeout(() => {
    const canvas = document.getElementById('trend-canvas');
    if (!canvas) return;
    if (trendChartInstance) { trendChartInstance.destroy(); trendChartInstance = null; }

    trendChartInstance = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: trends.map(t => { const [yy,mm] = t.month.split('_'); return `${yy}/${mm}`; }),
        datasets: [
          {
            label: '消費總計',
            data: trends.map(t => t.total),
            borderColor: '#534AB7',
            backgroundColor: 'rgba(83,74,183,.12)',
            tension: 0.3,
            fill: true,
            pointBackgroundColor: '#534AB7',
            pointRadius: 4,
          },
          {
            label: '必須花費',
            data: trends.map(t => t.ess),
            borderColor: '#1D9E75',
            backgroundColor: 'transparent',
            tension: 0.3,
            fill: false,
            pointBackgroundColor: '#1D9E75',
            pointRadius: 4,
          },
          {
            label: '非必須花費',
            data: trends.map(t => t.non),
            borderColor: '#D85A30',
            backgroundColor: 'transparent',
            tension: 0.3,
            fill: false,
            pointBackgroundColor: '#D85A30',
            pointRadius: 4,
          }
        ]
      },
      options: {
        responsive: true,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: c => `${c.dataset.label}: ${fmtMoney(c.parsed.y)}`
            },
            backgroundColor: tooltipBg,
            titleColor: tooltipFg,
            bodyColor: tooltipFg,
            padding: 10,
          }
        },
        scales: {
          y: {
            ticks: {
              callback: v => Math.abs(v) >= 10000 ? '$' + Math.round(v/1000) + 'k' : '$' + Math.round(v).toLocaleString(),
              color: tickColor,
            },
            grid: { color: gridColor }
          },
          x: {
            ticks: { color: tickColor },
            grid: { display: false }
          }
        }
      }
    });
  }, 50);
}

// ─── 工具函式 ────────────────────────────────────────────────
function fmtMoney(v) {
  v = v || 0;
  return (v < 0 ? '-' : '') + '$' + Math.abs(Math.round(v)).toLocaleString();
}
function pct(part, total) {
  if (!total) return 0;
  return Math.round(part/total*100);
}
function escapeHtml(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function notify(msg, type='') {
  const n = document.getElementById('notify');
  n.textContent = msg;
  n.className = 'notify ' + type;
  n.classList.remove('hidden');
  clearTimeout(window._notifyT);
  window._notifyT = setTimeout(() => n.classList.add('hidden'), 2500);
}

// 選單
function openMenu() {
  // 安裝按鈕：只要不在 standalone 模式都顯示（不論是否有 _pwaPrompt）
  const installBtn = document.getElementById('menu-install-btn');
  if (installBtn) {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    installBtn.style.display = isStandalone ? 'none' : '';
  }
  // 主題按鈕標籤
  const themeBtn = document.getElementById('menu-theme-btn');
  if (themeBtn) {
    const isLight = document.documentElement.classList.contains('light');
    themeBtn.innerHTML = isLight ? '🌙 切換為深色模式' : '☀ 切換為淺色模式';
  }
  document.getElementById('menu-modal').classList.remove('hidden');
}
function closeMenu() { document.getElementById('menu-modal').classList.add('hidden'); }

function toggleTheme() {
  const isLight = document.documentElement.classList.toggle('light');
  localStorage.setItem('theme', isLight ? 'light' : 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isLight ? '#FFFFFF' : '#534AB7');
  const themeBtn = document.getElementById('menu-theme-btn');
  if (themeBtn) themeBtn.innerHTML = isLight ? '🌙 切換為深色模式' : '☀ 切換為淺色模式';
  // 圖表需要重建才能吃到新的配色
  if (pieChartInstance) { pieChartInstance.destroy(); pieChartInstance = null; }
  if (trendChartInstance) { trendChartInstance.destroy(); trendChartInstance = null; }
  if (CURRENT_TAB === 'analysis') {
    setTimeout(() => renderAnalysis(), 50);
  }
}

async function reloadAll() {
  // 清除圖表快取與實例
  TREND_CACHE = null;
  if (pieChartInstance) { pieChartInstance.destroy(); pieChartInstance = null; }
  if (trendChartInstance) { trendChartInstance.destroy(); trendChartInstance = null; }
  // 清除月份資料快取（強制重抓）
  if (CURRENT_MONTH) cacheRemove(`month-${CURRENT_MONTH}`);
  MONTH_LOADED_FOR = '';
  // 刷新分類與月份清單
  await refreshCategoriesBg();
  await refreshMonthsBg();
  populateMonthSelector();
  // 若在記帳 tab，更新表單下拉
  if (CURRENT_TAB === 'add') {
    updateAddCategoryOptions();
    updateAddMonthOptions();
  }
  // 若在儀表板/分析，重新載入當月資料
  if (CURRENT_TAB === 'dashboard' || CURRENT_TAB === 'analysis') {
    await loadCurrentMonth();
  }
  notify('✓ 已重新載入', 'ok');
}

// ─── PWA 安裝提示 ────────────────────────────────────────────
// beforeinstallprompt 已在 index.html <head> 最早捕捉，存在 window._pwaPrompt

// App 載入完成後，定義 _showPwaBanner 並觸發（如果事件已捕捉到）
window._showPwaBanner = function() {
  if (localStorage.getItem('pwa-banner-dismissed')) return;
  if (window.matchMedia('(display-mode: standalone)').matches) return;
  setTimeout(() => {
    const banner = document.getElementById('pwa-banner');
    if (banner) banner.classList.remove('hidden');
  }, 1500);
};

// 標記 app 已就緒，若事件已提前捕捉就立刻顯示
window._pwaReady = true;
if (window._pwaPrompt) {
  window._showPwaBanner();
}

function triggerInstall() {
  const prompt = window._pwaPrompt;
  if (!prompt) return;
  prompt.prompt();
  prompt.userChoice.then(r => {
    window._pwaPrompt = null;
    document.getElementById('pwa-banner')?.classList.add('hidden');
    if (r.outcome === 'accepted') notify('✓ App 已安裝！', 'ok');
  });
}

// 點選單裡的安裝按鈕：能用 prompt 就用，不能就顯示手動步驟
function handleInstallClick() {
  if (window._pwaPrompt) {
    triggerInstall();
    return;
  }
  // 沒有 prompt 可用 → 顯示手動安裝指引
  showManualInstallGuide();
}

function showManualInstallGuide() {
  const ua = navigator.userAgent;
  const isIOS = /iphone|ipad|ipod/i.test(ua);
  const isAndroid = /android/i.test(ua);
  const isSamsung = /samsungbrowser/i.test(ua);
  const isFirefox = /firefox/i.test(ua);

  let html = '';
  if (isIOS) {
    html = `
      <div class="setup-info" style="margin-top:0">
        <p style="margin-bottom:10px">📱 <b>iPhone / iPad（Safari）</b></p>
        <div class="ios-steps">
          <div class="ios-step"><div class="ios-step-num">1</div><span>點下方 <b style="color:#6B5FE0">分享</b> 按鈕（方塊+箭頭）</span></div>
          <div class="ios-step" style="margin-top:8px"><div class="ios-step-num">2</div><span>選 <b style="color:#6B5FE0">「加入主畫面」</b></span></div>
          <div class="ios-step" style="margin-top:8px"><div class="ios-step-num">3</div><span>點右上角 <b style="color:#6B5FE0">「新增」</b></span></div>
        </div>
      </div>`;
  } else if (isFirefox) {
    html = `
      <div class="setup-info" style="margin-top:0">
        <p style="margin-bottom:10px">🦊 <b>Firefox</b></p>
        <div class="ios-steps">
          <div class="ios-step"><div class="ios-step-num">1</div><span>點右上角 <b style="color:#6B5FE0">⋮</b> 選單</span></div>
          <div class="ios-step" style="margin-top:8px"><div class="ios-step-num">2</div><span>選 <b style="color:#6B5FE0">「安裝」</b> 或 <b style="color:#6B5FE0">「加到主畫面」</b></span></div>
        </div>
      </div>`;
  } else if (isSamsung) {
    html = `
      <div class="setup-info" style="margin-top:0">
        <p style="margin-bottom:10px">📱 <b>Samsung Internet</b></p>
        <div class="ios-steps">
          <div class="ios-step"><div class="ios-step-num">1</div><span>點下方 <b style="color:#6B5FE0">≡</b> 選單</span></div>
          <div class="ios-step" style="margin-top:8px"><div class="ios-step-num">2</div><span>選 <b style="color:#6B5FE0">「將頁面新增至」</b> → <b style="color:#6B5FE0">「主畫面」</b></span></div>
        </div>
      </div>`;
  } else if (isAndroid) {
    html = `
      <div class="setup-info" style="margin-top:0">
        <p style="margin-bottom:10px">🤖 <b>Android Chrome</b></p>
        <div class="ios-steps">
          <div class="ios-step"><div class="ios-step-num">1</div><span>點 Chrome 右上角 <b style="color:#6B5FE0">⋮</b> 三點選單</span></div>
          <div class="ios-step" style="margin-top:8px"><div class="ios-step-num">2</div><span>找 <b style="color:#6B5FE0">「安裝應用程式」</b> 或 <b style="color:#6B5FE0">「新增至主畫面」</b></span></div>
          <div class="ios-step" style="margin-top:8px"><div class="ios-step-num">3</div><span>點 <b style="color:#6B5FE0">「安裝」</b> 完成</span></div>
        </div>
        <p style="margin-top:12px;font-size:11px;color:var(--fg3)">💡 找不到選項時：在頁面停留 30 秒以上、捲動互動後再試一次</p>
      </div>`;
  } else {
    html = `
      <div class="setup-info" style="margin-top:0">
        <p style="margin-bottom:10px">💻 <b>桌面瀏覽器</b></p>
        <div class="ios-steps">
          <div class="ios-step"><div class="ios-step-num">1</div><span>網址列右側應有 <b style="color:#6B5FE0">⊕</b> 安裝圖示</span></div>
          <div class="ios-step" style="margin-top:8px"><div class="ios-step-num">2</div><span>或從瀏覽器選單找「安裝」選項</span></div>
        </div>
      </div>`;
  }

  document.getElementById('install-guide-content').innerHTML = html;
  document.getElementById('install-guide-modal').classList.remove('hidden');
}

function closeInstallGuide() {
  document.getElementById('install-guide-modal').classList.add('hidden');
}

function dismissBanner() {
  document.getElementById('pwa-banner')?.classList.add('hidden');
  localStorage.setItem('pwa-banner-dismissed', '1');
}

function dismissIosGuide() {
  document.getElementById('ios-guide')?.classList.add('hidden');
  localStorage.setItem('ios-guide-dismissed', '1');
}

// 偵測 iOS 且非 standalone 模式 → 顯示安裝引導
(function checkIOSInstall() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.navigator.standalone === true;
  const isStandaloneMQ = window.matchMedia('(display-mode: standalone)').matches;
  const dismissed = localStorage.getItem('ios-guide-dismissed');
  if (isIOS && !isStandalone && !isStandaloneMQ && !dismissed) {
    setTimeout(() => {
      document.getElementById('ios-guide')?.classList.remove('hidden');
    }, 3000);
  }
})();

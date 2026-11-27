/**
 * AI 投資筆記：Google 試算表備份
 *
 * 安裝方式（只要做一次）：
 * 1. 開一個新的 Google 試算表 → 上方選單「擴充功能」→「Apps Script」
 * 2. 把這整段程式碼貼上，取代原本的內容
 * 3. 把下面 PASSWORD 改成你自己的密碼（App 裡要填一樣的）
 * 4. 右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *    執行身分：我　／　誰可以存取：所有人
 * 5. 按「部署」並授權，複製「網頁應用程式網址」（結尾是 /exec），貼到 App 的設定頁
 *
 * 之後改了程式碼要重新部署：「部署」→「管理部署作業」→ 編輯 → 版本選「新版本」。
 * （網址不會變，App 和 iPhone 捷徑都不用改）
 */
const PASSWORD = '請改成你自己的密碼';
const KEEP = 30;        // 保留最近幾份備份
const CHUNK = 45000;    // 每格最多 5 萬字，留一點空間
const DATA_SHEET = '_備份資料';
const INBOX_SHEET = '記帳收件匣'; // iPhone 捷徑送來的 Apple Pay 消費，App 打開時收走
const TZ = 'Asia/Taipei';

// 這些清單會另外整理成好讀的工作表（只放最新一份）
const READABLE = {
  trades: '交易紀錄', accounts: '帳戶', ledger: '記帳', recurring: '固定收支',
  insurance: '保險', property: '房產', cards: '研究卡', reviews: '覆盤',
  monitors: '監控', claims: '待驗主張', etfs: 'ETF', positions: '產業定位',
};

function doGet() {
  return ContentService.createTextOutput('投資筆記備份服務運作中');
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { req = e.parameter || {}; } // 捷徑也可以用表單格式送
  if (!req || !req.action) return out({ ok: false, error: '格式錯誤' });
  if (!PASSWORD || PASSWORD === '請改成你自己的密碼') return out({ ok: false, error: '請先在 Apps Script 裡設定密碼並重新部署' });
  if (req.key !== PASSWORD) return out({ ok: false, error: '密碼不對' });
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (req.action === 'ping') return out({ ok: true, name: SpreadsheetApp.getActive().getName() });
    if (req.action === 'backup') return out(backup(req));
    if (req.action === 'list') return out(list());
    if (req.action === 'get') return out(getOne(req.id));
    if (req.action === 'quick') return out(quick(req));
    if (req.action === 'inbox') return out(inbox());
    if (req.action === 'ack') return out(ack(req.ids || []));
    return out({ ok: false, error: '未知的動作' });
  } catch (err) {
    return out({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function dataSheet() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(DATA_SHEET);
  if (!sh) {
    sh = ss.insertSheet(DATA_SHEET);
    sh.getRange(1, 1, 1, 6).setValues([['時間', '編號', '裝置', '版本', '字數', '內容（分段）']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function backup(req) {
  const json = JSON.stringify(req.data || {});
  const sh = dataSheet();
  const id = Utilities.getUuid().slice(0, 8);
  const time = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
  // 每段前面加 ~，避免試算表把內容當成公式或數字
  const parts = [];
  for (let i = 0; i < json.length; i += CHUNK) parts.push('~' + json.slice(i, i + CHUNK));
  const row = ['~' + time, '~' + id, '~' + (req.device || ''), '~' + (req.ver || ''), json.length].concat(parts);
  sh.insertRowAfter(1);
  const rg = sh.getRange(2, 1, 1, row.length);
  rg.setNumberFormat('@');
  rg.setValues([row]);
  const last = sh.getLastRow();
  if (last > KEEP + 1) sh.deleteRows(KEEP + 2, last - KEEP - 1);
  try { writeReadable(req.data || {}); } catch (err) { /* 好讀版失敗不影響備份本身 */ }
  return { ok: true, id: id, time: time, size: json.length };
}

function list() {
  const sh = dataSheet();
  const n = sh.getLastRow() - 1;
  if (n < 1) return { ok: true, items: [] };
  const v = sh.getRange(2, 1, n, 5).getValues();
  return { ok: true, items: v.map(r => ({ time: strip(r[0]), id: strip(r[1]), device: strip(r[2]), ver: strip(r[3]), size: r[4] })) };
}

function getOne(id) {
  const sh = dataSheet();
  const n = sh.getLastRow() - 1;
  if (n < 1) return { ok: false, error: '還沒有任何備份' };
  const ids = sh.getRange(2, 2, n, 1).getValues().map(r => strip(r[0]));
  const i = id ? ids.indexOf(id) : 0;
  if (i < 0) return { ok: false, error: '找不到這份備份' };
  const width = sh.getLastColumn();
  const r = sh.getRange(i + 2, 1, 1, width).getValues()[0];
  const json = r.slice(5).filter(x => x !== '').map(strip).join('');
  return { ok: true, time: strip(r[0]), id: strip(r[1]), data: JSON.parse(json) };
}

/* ---------- 記帳收件匣：iPhone 捷徑 → 試算表 → App ---------- */
function inboxSheet() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(INBOX_SHEET);
  if (!sh) {
    sh = ss.insertSheet(INBOX_SHEET);
    sh.getRange(1, 1, 1, 7).setValues([['時間', '金額', '商店', '卡片', '編號', '狀態', '通知原文']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function quick(req) {
  let amt, m = String(req.m || req.merchant || ''), card = String(req.card || '');
  if (req.text != null || req.title != null) {
    // Android：MacroDroid 送來的是通知標題和內文，從文字裡找金額和店名
    const P = parseNote(String(req.title || ''), String(req.text || ''), card);
    if (P.skip) return { ok: true, skipped: P.skip };
    amt = P.amt; m = m || P.m; card = P.card;
  } else {
    // iPhone 捷徑送來的金額可能是「NT$1,234」這種格式
    amt = parseFloat(String(req.amt || req.amount || '').replace(/[^0-9.]/g, ''));
  }
  if (!(amt > 0)) return { ok: false, error: '找不到金額' };
  const sh = inboxSheet();
  // 同一則通知可能被送兩次：2 分鐘內同金額、同店名就不再記
  const n = sh.getLastRow() - 1, now = new Date();
  if (n > 0) {
    const last = sh.getRange(Math.max(2, n - 3), 1, Math.min(n, 5), 3).getValues();
    if (last.some(r => +r[1] === amt && strip(r[2]) === m && now - new Date(strip(r[0]).replace(' ', 'T') + ':00+08:00') < 120000)) return { ok: true, skipped: '重複的通知' };
  }
  const id = Utilities.getUuid().slice(0, 8);
  const time = Utilities.formatDate(now, TZ, 'yyyy-MM-dd HH:mm');
  sh.appendRow(['~' + time, amt, '~' + m, '~' + card, '~' + id, '~待匯入', '~' + String(req.text || '').slice(0, 200)]);
  return { ok: true, id: id, text: '已記下 ' + amt + ' 元' + (m ? '（' + m + '）' : '') };
}

// 從付款通知的文字找出金額、店名、卡片。寫法不固定，所以多試幾種常見句型
function parseNote(title, text, app) {
  const all = (title + ' ' + text).replace(/\s+/g, ' ');
  if (/退款|退貨|退刷|失敗|未成功|拒絕|取消|refund|declined|failed/i.test(all)) return { skip: '退款或失敗的通知' };
  const num = x => parseFloat(String(x).replace(/,/g, ''));
  let a = all.match(/(?:NT\$|NTD|TWD|新臺幣|新台幣|台幣|臺幣|\$)\s*([\d,]+(?:\.\d{1,2})?)/i) || all.match(/([\d,]+(?:\.\d{1,2})?)\s*元/);
  const amt = a ? num(a[1]) : 0;
  // 店名：「付款給 X」「於 X 消費」「at X」「to X」；Google 錢包常把店名放在通知標題
  const pats = [/(?:付款給|支付給|付給|付款至|消費於)\s*[:：]?\s*([^，,。\n]+?)(?:\s*(?:NT\$|\$|新臺幣|新台幣|消費|付款|$|[，,。]))/,
    /(?:於|在)\s*([^\s，,。\d\/]+?)\s*(?:消費|刷卡|交易|付款)/, /(?:給|至)\s+([^，,。]+?)\s*(?:$|[，,。])/, /\b(?:to|at)\s+(.+?)(?:\s+(?:with|using|on)\b|[.,]|$)/i, /商店[:：]\s*([^，,。\s]+)/];
  let m = '';
  for (const re of pats) { const x = all.match(re); if (x && x[1] && !/^[\d\s$,.]+$/.test(x[1])) { m = x[1].trim(); break; } }
  const generic = /google|錢包|wallet|pay|銀行|信用卡|bank|card|通知|交易|消費|付款/i;
  if (!m && title && !generic.test(title) && !/[\d$]/.test(title)) m = title.trim();
  const last4 = (all.match(/(?:•+|\*+|末四碼|尾數|卡號)\s*(\d{4})/) || [])[1];
  return { amt: amt, m: m.slice(0, 40), card: [app, last4 ? '末四碼 ' + last4 : ''].filter(Boolean).join(' ') };
}

function inbox() {
  const sh = inboxSheet();
  const n = sh.getLastRow() - 1;
  if (n < 1) return { ok: true, items: [] };
  const v = sh.getRange(2, 1, n, 6).getValues();
  return { ok: true, items: v.filter(r => strip(r[5]) === '待匯入').map(r => ({ time: strip(r[0]), amt: +r[1], m: strip(r[2]), card: strip(r[3]), id: strip(r[4]) })) };
}

function ack(ids) {
  const sh = inboxSheet();
  const n = sh.getLastRow() - 1;
  if (n < 1 || !ids.length) return { ok: true, n: 0 };
  const v = sh.getRange(2, 5, n, 2).getValues();
  let k = 0;
  v.forEach((r, i) => { if (ids.indexOf(strip(r[0])) >= 0 && strip(r[1]) === '待匯入') { v[i][1] = '~已匯入'; k++; } });
  sh.getRange(2, 5, n, 2).setValues(v);
  return { ok: true, n: k };
}

function strip(x) {
  x = String(x);
  return x.charAt(0) === '~' ? x.slice(1) : x;
}

// 把常用清單整理成一般表格，方便直接在試算表裡看
function writeReadable(data) {
  const ss = SpreadsheetApp.getActive();
  Object.keys(READABLE).forEach(key => {
    const rows = Array.isArray(data[key]) ? data[key] : [];
    let sh = ss.getSheetByName(READABLE[key]);
    if (!rows.length) { if (sh) sh.clear(); return; }
    if (!sh) sh = ss.insertSheet(READABLE[key]);
    const cols = [];
    rows.forEach(o => Object.keys(o || {}).forEach(k => { if (cols.indexOf(k) < 0) cols.push(k); }));
    const vals = [cols].concat(rows.map(o => cols.map(k => cell(o ? o[k] : ''))));
    sh.clear();
    sh.getRange(1, 1, vals.length, cols.length).setNumberFormat('@').setValues(vals);
    sh.getRange(1, 1, 1, cols.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
}

function cell(v) {
  if (v == null) return '';
  if (typeof v === 'object') v = Array.isArray(v) && v.every(x => typeof x !== 'object') ? v.join('、') : JSON.stringify(v);
  v = String(v);
  if (v.length > CHUNK) v = v.slice(0, CHUNK) + '…';
  return v.charAt(0) === '=' ? "'" + v : v;
}

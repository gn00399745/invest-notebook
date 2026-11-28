/* 懶人記帳：電子發票／帳單 CSV 匯入、Apple Pay 收件匣（iPhone 捷徑 → Google 試算表 → App） */

// 店名關鍵字 → 分類（發票上多是公司全名，Apple Pay 常是英文）
const BK_RULES = [
  ['餐飲', /統一超商|7-?ELEVEN|全家便利|FamilyMart|萊爾富|Hi-?Life|來來超商|OK超商|麥當勞|McDonald|和德昌|肯德基|KFC|摩斯|\bMOS\b|星巴克|Starbucks|路易莎|Louisa|cama|85度C|美食達人|八方雲集|爭鮮|王品|瓦城|鼎泰豐|大苑子|五十嵐|清心|迷客夏|CoCo|可不可|麻古|茶湯會|得正|Uber ?\*? ?Eats|優食|foodpanda|富胖達|拉亞|弘爺|早餐|餐廳|小吃|咖啡|Coffee|Cafe|Restaurant|食品|便當|麵|飯|鍋|燒肉|壽司|披薩|Pizza|必勝客|達美樂|漢堡|Burger|丼/i],
  ['交通', /台灣中油|中油|台塑石化|全國加油|加油站|台灣大車隊|大都會衛星|Uber(?! ?\*? ?Eats)|優步|LINE ?TAXI|悠遊卡|一卡通|iPASS|台灣高速鐵路|高鐵|台鐵|臺鐵|鐵路|捷運|客運|公車|國光|和雲|iRent|GoShare|WeMo|停車|俥亭|嘉新|台灣聯通|車麻吉|eTag|遠通電收|機車|汽車|輪胎|保養廠/i],
  ['居住', /台灣電力|台電|自來水|天然氣|瓦斯|欣隆|欣湖|大台北區瓦斯|管理費|房租|社區/i],
  ['日用', /全聯|PX ?Mart|家樂福|家福|Carrefour|好市多|Costco|美廉社|大潤發|愛買|寶雅|POYA|屈臣氏|Watsons|康是美|COSMED|日藥本舖|松本清|小北百貨|生活工場|大創|DAISO|NITORI|宜得利|IKEA|特力屋|HOLA|中華電信|台灣大哥大|遠傳|亞太電信|台灣之星/i],
  ['購物', /momo|富邦媒體|蝦皮|Shopee|樂購|PChome|網路家庭|Yahoo|雅虎|博客來|誠品|新光三越|遠東百貨|SOGO|微風|統一時代|漢神|Uniqlo|優衣庫|\bGU\b|ZARA|H&M|\bNET\b|Nike|adidas|燦坤|全國電子|順發|STUDIO A|Apple Store|蘋果|小米|百貨|商行|服飾/i],
  ['娛樂', /威秀|秀泰|國賓|影城|電影|Netflix|Spotify|YouTube|Disney|KKBOX|Apple\.com|iTunes|App Store|Google Play|PlayStation|Nintendo|Steam|KTV|錢櫃|好樂迪|健身|World Gym|Anytime|遊樂|門票|展覽/i],
  ['醫療', /醫院|診所|牙醫|藥局|藥房|大樹|杏一|丁丁|躍獅|啄木鳥|眼科|中醫|復健|健保/i],
  ['教育', /書局|文具|金石堂|補習|學費|課程|Hahow|Udemy|Coursera|學校|大學|語言/i],
  ['旅遊', /飯店|酒店|旅館|旅店|民宿|Hotel|Booking|Agoda|Airbnb|Klook|KKday|雄獅|易遊網|長榮航空|中華航空|星宇|虎航|航空|機場|免稅/i],
  ['保險', /人壽|產物保險|保險/],
];
// 公司名稱裡常見、不影響辨識的字
const bkNorm = s => String(s || '').replace(/(股份)?有限公司.+$/, '').replace(/股份有限公司|有限公司|企業社|實業|分公司|門市|營業所|台灣|臺灣|\(.*?\)|（.*?）|\s+/g, '').trim();

function bkGuess(name, items = '') {
  const k = bkNorm(name);
  if (k) {
    // 先看自己以前同一家店記成什麼（改過一次就會記住）
    const prev = [...S.ledger].reverse().find(e => e.type === '支出' && e.cat && (e.shop ? bkNorm(e.shop) === k : bkNorm(e.note) === k));
    if (prev) return prev.cat;
  }
  const txt = `${name} ${items}`;
  return (BK_RULES.find(([, re]) => re.test(txt)) || ['其他'])[0];
}

// 同金額、日期差一天以內、還沒被配對過的支出，視為同一筆
function bkDup(date, amt, used) {
  const t = Date.parse(date);
  return S.ledger.find(e => e.type === '支出' && !used.has(e.id) && Math.abs(num(e.amount) - amt) < 0.5 && Math.abs(Date.parse(e.date) - t) <= 864e5);
}
// 發票上是公司名稱，手機支付通知常是英文品牌：同一家店的不同寫法
const BK_ALIAS = [/統一超商|7-?ELEVEN|7-?11/i, /全家|FamilyMart/i, /萊爾富|Hi-?Life/i, /來來|OK ?mart|OK超商/i, /全聯|PX ?Mart/i, /家樂福|家福|Carrefour/i, /好市多|Costco/i, /美廉社|Simple ?Mart/i, /星巴克|統一星巴克|Starbucks/i, /路易莎|Louisa/i, /麥當勞|McDonald/i, /肯德基|KFC/i, /摩斯|\bMOS\b/i, /屈臣氏|Watsons/i, /康是美|COSMED/i, /寶雅|POYA/i, /大創|DAISO/i, /宜得利|NITORI/i, /台灣中油|中油|CPC/i, /台塑石化|Formosa/i, /優步|Uber/i, /富胖達|foodpanda/i, /網路家庭|PChome/i, /富邦媒體|momo/i, /蝦皮|Shopee/i, /遠東百貨|Far ?Eastern/i, /新光三越|Shin ?Kong/i, /誠品|eslite/i, /博客來|books\.com/i];
function bkSameShop(a, b) {
  const x = bkNorm(a).toLowerCase(), y = bkNorm(b).toLowerCase(); if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  return BK_ALIAS.some(re => re.test(a) && re.test(b));
}
// 金額不同，但同一天前後、同一家店、還沒有發票的支出：可能是同一筆（折抵、優惠、分開付款）
function bkMaybe(x, used) {
  const t = Date.parse(x.date);
  return S.ledger.find(e => e.type === '支出' && !used.has(e.id) && !e.inv && Math.abs(Date.parse(e.date) - t) <= 864e5 && bkSameShop(x.shop, e.shop || e.note));
}
// 把發票資訊補進已經記的那筆（金額、分類、付款方式不動）
function bkAttach(e, r) {
  e.inv = r.inv; e.invd = { ...(r.inv0 || {}), seller: r.shop || '', amt: r.amt, date: r.date };
  if (r.items) e.items = r.items; if (r.ban) e.ban = r.ban;
}

/* ---------- CSV 解析 ---------- */
function bkRows(txt) {
  txt = txt.replace(/^﻿/, '');
  const head = txt.split(/\r?\n/).slice(0, 8).join('\n');
  const cnt = c => head.split(c).length;
  const d = cnt('|') > cnt(',') && cnt('|') > cnt('\t') ? '|' : cnt('\t') > cnt(',') ? '\t' : ',';
  if (d === '|') return txt.split(/\r?\n/).filter(l => l.trim()).map(l => l.split('|').map(x => x.trim()));
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === d) { row.push(cur.trim()); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cur.trim()); if (row.some(Boolean)) rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  row.push(cur.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}
function bkDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})(\d{2})(\d{2})/) || s.match(/^(\d{2,4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/);
  if (!m) return '';
  let y = +m[1]; if (y < 1911) y += 1911; // 民國年
  const p = n => String(n).padStart(2, '0');
  return `${y}-${p(+m[2])}-${p(+m[3])}`;
}
const bkAmt = s => { const v = parseFloat(String(s || '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(v) ? v : 0; };

// 回傳 [{date, shop, amt, items, inv}]；看不懂時回傳 null
function bkParse(txt) {
  const rows = bkRows(txt);
  // 財政部電子發票平台的格式：M＝發票、D＝品項明細
  if (rows.some(r => r[0] === 'M')) {
    const hM = rows.find(r => /^表頭=?M$|^表頭=M/.test(r[0]))?.slice(1) || [];
    const ix = (re, dft) => { const i = hM.findIndex(h => re.test(h)); return i >= 0 ? i + 1 : dft; };
    const iD = ix(/發票日期|日期/, 3), iS = ix(/店名/, 5), iN = ix(/發票號碼/, 6), iA = ix(/總金額|金額/, 7), iT = ix(/狀態/, 8);
    const items = {};
    rows.filter(r => r[0] === 'D').forEach(r => { (items[r[1]] = items[r[1]] || []).push(r[3] || r[2]); });
    const seen = new Set();
    return rows.filter(r => r[0] === 'M').map(r => ({ date: bkDate(r[iD]), shop: r[iS] || '', amt: bkAmt(r[iA]), inv: r[iN] || '', bad: /作廢|退回|折讓/.test(r[iT] || ''), items: (items[r[iN]] || []).join('、') }))
      .filter(x => x.date && x.amt > 0 && !x.bad && !(x.inv && seen.has(x.inv)) && (seen.add(x.inv), true));
  }
  // 財政部「載具消費明細」下載檔：一列一個品項（載具自訂名稱、發票日期、發票號碼、發票金額…賣方名稱…消費明細_品名），同一張發票合成一筆
  const hd = rows.slice(0, 5).findIndex(r => r.includes('發票號碼') && r.some(c => /消費明細.*品名|^品名$/.test(c)));
  if (hd >= 0) {
    const h = rows[hd], at = re => h.findIndex(c => re.test(c));
    const iD = at(/發票日期/), iN = at(/發票號碼/), iA = at(/^發票金額$/), iT = at(/發票狀態|狀態/), iS = at(/賣方名稱/), iB = at(/賣方統一編號|賣方統編/), iQ = at(/消費明細.*數量/), iU = at(/消費明細.*單價/), iL = at(/消費明細.*金額/), iP = at(/消費明細.*品名|^品名$/), iC = at(/載具/), iR = at(/賣方地址/), iX = at(/^折讓$/);
    const M = new Map();
    rows.slice(hd + 1).forEach(r => {
      const inv = (r[iN] || '').trim(), date = bkDate(r[iD]); if (!inv || !date) return;  // 檔尾的說明文字沒有發票號碼
      const g = i => (i >= 0 ? r[i] || '' : '').trim();
      const o = M.get(inv) || M.set(inv, { date, shop: g(iS), ban: g(iB), inv, amt: 0, its: [], lines: [], bad: false, carrier: g(iC), addr: g(iR), status: g(iT), allow: g(iX) }).get(inv);
      o.amt += bkAmt(iL >= 0 ? r[iL] : r[iA]);
      if (iT >= 0 && /作廢|退回/.test(r[iT] || '')) o.bad = true;
      const nm = (r[iP] || '').trim(), q = iQ >= 0 ? bkAmt(r[iQ]) : 1;
      if (nm && !/^(商品)?(折價|折扣|折讓)$|促銷折扣|紅利|點數兌換/.test(nm)) o.its.push(q > 1 ? `${nm}×${q}` : nm);
      if (nm || iL >= 0) o.lines.push([nm, iQ >= 0 ? g(iQ) : '', iU >= 0 ? g(iU) : '', iL >= 0 ? g(iL) : g(iA)]);  // 品名、數量、單價、金額，照 CSV 原樣
    });
    return [...M.values()].map(o => ({ date: o.date, shop: o.shop, ban: o.ban, inv: o.inv, amt: Math.round(o.amt * 100) / 100, items: o.its.join('、'), bad: o.bad, inv0: { carrier: o.carrier, addr: o.addr, status: o.status, allow: o.allow, lines: o.lines } }))
      .filter(x => x.amt > 0 && !x.bad);
  }
  // 一般 CSV（信用卡、銀行帳單）：找有「日期」和「金額」的標題列
  const hi = rows.slice(0, 15).findIndex(r => r.some(c => /日期|^(消費|交易|入帳)日$/.test(c)) && r.some(c => /金額|支出|小計/.test(c)));
  if (hi < 0) return null;
  const h = rows[hi], find = (...res) => { for (const re of res) { const i = h.findIndex(c => re.test(c)); if (i >= 0) return i; } return -1; };
  const iD = find(/消費日|交易日|發票日期/, /日期/, /入帳日/), iA = find(/新臺幣金額|台幣金額|消費金額|交易金額|總金額/, /支出/, /金額/, /小計/);
  const iS = find(/賣方名稱|店名|商店|特店|商家/, /消費明細|摘要|說明|^(?!.*載具).*名稱|項目|備註/), iN = find(/發票號碼/), iT = find(/狀態/);
  if (iD < 0 || iA < 0) return null;
  return rows.slice(hi + 1).map(r => ({ date: bkDate(r[iD]), shop: iS >= 0 ? r[iS] || '' : '', amt: bkAmt(r[iA]), inv: iN >= 0 ? r[iN] || '' : '', items: '', bad: iT >= 0 && /作廢|退回|取消/.test(r[iT] || '') }))
    .filter(x => x.date && x.amt > 0 && !x.bad);
}

/* ---------- 發票明細（點收支明細裡的發票） ---------- */
function bkInvoice(e) {
  const D = e.invd || {}, L = D.lines || [], money0 = v => { const n = bkAmt(v); return String(v ?? '').trim() === '' ? '' : fmt(n); };
  const row = (k, v) => v ? `<tr><th>${k}</th><td>${v}</td></tr>` : '';
  openModal({
    title: '發票明細', noSave: true,
    body: `<div class="inv-sum"><b>${esc(e.shop || e.note || '')}</b><span class="inv-amt">${fmt(num(e.amount))}</span></div>
      <table class="inv-kv">${row('發票日期', esc((D.date || e.date || '').replace(/-/g, '/')))}${D.amt != null && Math.abs(D.amt - num(e.amount)) >= 0.5 ? row('發票金額', `${fmt(D.amt)}<small class="inv-diff">（記帳金額 ${fmt(num(e.amount))}，差 ${fmt(Math.abs(D.amt - num(e.amount)))}）</small>`) : ''}${row('發票號碼', esc(e.inv || ''))}${row('發票狀態', esc(D.status || ''))}${row('折讓', esc(D.allow || ''))}${row('賣方名稱', esc(D.seller || e.shop || ''))}${row('賣方統一編號', esc(e.ban || ''))}${row('賣方地址', esc(D.addr || ''))}${row('載具', esc(D.carrier || ''))}</table>
      ${L.length ? `<h4 class="inv-h">消費明細</h4><table class="inv-it"><thead><tr><th>品名</th><th>數量</th><th>單價</th><th>金額</th></tr></thead><tbody>${L.map(([n, q, p, a]) => `<tr class="${bkAmt(a) < 0 ? 'neg' : ''}"><td>${esc(n || '')}</td><td>${esc(q || '')}</td><td>${money0(p)}</td><td>${money0(a)}</td></tr>`).join('')}</tbody></table>`
        : e.items ? `<h4 class="inv-h">消費明細</h4><p>${esc(e.items)}</p><div class="help">這筆是較早匯入的，只有品名。把同一個 CSV 再匯入一次，就會補上數量、單價與金額。</div>` : ''}
      ${e.src && e.src !== 'csv' ? `<div class="help">這筆原本是${e.src === 'applepay' ? '手機支付自動記' : '手動記'}的，匯入發票時把明細補了上來。</div>` : ''}
      <div class="inv-meta">${esc(e.cat || '')}${typeof payLabel === 'function' && payLabel(e) ? '｜' + esc(payLabel(e)) : ''}${e.noBal ? '｜未動餘額' : ''}</div>
      <button type="button" class="btn-ghost" id="invEdit" style="margin-top:8px">修改分類、金額或付款方式</button>`,
    onDelete: () => { applyLedger(e, -1); S.ledger = S.ledger.filter(y => y.id !== e.id); save(); toast('已刪除'); },
  });
  const b = document.getElementById('invEdit'); if (b) b.onclick = () => openLedger({}, e.id);
}

/* ---------- 匯入畫面 ---------- */
function bkImportHelp() {
  openModal({
    title: '匯入電子發票／帳單', noSave: true,
    body: `<p class="lead">結帳時出示<b>手機條碼載具</b>，消費就會進到財政部的電子發票平台。一個月匯入一次就好。</p>
      <ol class="gas-steps">
        <li>用瀏覽器打開財政部電子發票整合服務平台（einvoice.nat.gov.tw），用手機條碼登入</li>
        <li>到載具的消費明細查詢，選好月份，下載 CSV 檔</li>
        <li>回到這裡按下面的按鈕，選剛下載的檔案</li>
      </ol>
      <div class="help" style="margin-bottom:10px">信用卡、銀行網銀匯出的 CSV 帳單也可以，只要有「日期」和「金額」欄位。已經記過的（同一天、同金額）會自動跳過。</div>
      <label class="btn-primary" style="cursor:pointer;display:inline-block">選擇 CSV 檔<input type="file" accept=".csv,.txt,text/csv,text/plain" id="bkFile" hidden></label>`,
  });
}
function bkPreview(list, fileName) {
  const used = new Set();
  const rows = list.sort((a, b) => a.date.localeCompare(b.date)).map(x => {
    // 舊版把同一張發票拆成好幾筆、店名記成「手機條碼」等載具名稱：這次合成一筆換掉
    const olds = x.inv ? S.ledger.filter(e => e.src === 'csv' && e.inv === x.inv) : [];
    const fix = olds.length && (olds.length > 1 || /載具|手機條碼/.test(olds[0].note || '') || (x.items && !olds[0].items)) ? olds : null;
    const linked = !olds.length && x.inv ? S.ledger.find(e => e.inv === x.inv) : null;
    const dup = fix ? null : (olds[0] || linked || bkDup(x.date, x.amt, used));
    if (dup) used.add(dup.id);
    const maybe = dup || fix ? null : bkMaybe(x, used);
    if (maybe) used.add(maybe.id);
    return { ...x, dup, fix, maybe, cat: fix ? (fix.find(e => e.cat && e.cat !== '其他')?.cat || bkGuess(x.shop, x.items)) : bkGuess(x.shop, x.items) };
  });
  const fresh = rows.filter(r => !r.dup && !r.maybe).length, nFix = rows.filter(r => r.fix).length, nUp = rows.filter(r => r.dup && r.inv && r.dup.inv === r.inv && r.inv0 && !r.dup.invd).length;
  const nMg = rows.filter(r => r.dup && r.inv && !r.dup.inv).length, nMb = rows.filter(r => r.maybe).length;
  const who = e => `${e.src === 'applepay' ? '手機支付' : '已記的'}「${esc(e.note || e.shop || e.cat)}」${fmt(num(e.amount))}`;
  const catSel = (r, i) => `<select name="bkcat${i}">${CATS['支出'].map(([c, ic]) => `<option value="${c}" ${c === r.cat ? 'selected' : ''}>${ic} ${c}</option>`).join('')}</select>`;
  openModal({
    title: `匯入 ${rows.length} 筆`, saveText: fresh ? `記下勾選的 ${fresh} 筆` : '確定',
    body: `<p class="lead">${esc(fileName)}：新的 ${fresh} 筆${rows.length - fresh - nMb ? `，已記過 ${rows.length - fresh - nMb} 筆（沒勾，不會重複記）` : ''}${nFix ? `。其中 ${nFix} 張發票以前被拆成多筆或沒有店名，記下時會換成合併後的一筆` : ''}${nUp ? `。已記過的 ${nUp} 張會補上發票明細` : ''}${nMg ? `。有 ${nMg} 張對到手機支付或手動記的帳，會把發票明細補進那一筆，不另外記` : ''}${nMb ? `。<b>${nMb} 張金額不同，但同一天、同一家店已經有一筆</b>，可能是同一筆消費（折抵、優惠）：預設不勾，只把明細補進那一筆；確定是另一筆消費再勾起來` : ''}。分類是自動猜的，改過一次之後同一家店就會記住。</p>
      ${paySelectHTML({ pay: 'mobile' }, '支出', '付款方式（全部套用）')}
      <label class="tog" style="margin:4px 0 10px"><input type="checkbox" name="noBal" value="1" checked> 只記收支，不改存款餘額</label>
      <div class="bk-list">${rows.map((r, i) => `<div class="bk-r ${r.dup ? 'dup' : r.maybe ? 'maybe' : ''}">
        <label class="bk-ck"><input type="checkbox" data-bki="${i}" ${r.dup || r.maybe ? '' : 'checked'}></label>
        <div class="bk-t"><b>${esc(bkNorm(r.shop) || r.shop || '（沒有店名）')}</b><em>${esc(r.date.slice(5).replace('-', '/'))}${r.items ? '・' + esc(r.items.slice(0, 40)) : ''}${r.dup && !(r.inv && !r.dup.inv) ? '・<span class="bk-tag">已記過</span>' : ''}${r.fix ? `・<span class="bk-tag">換掉舊的 ${r.fix.length} 筆</span>` : ''}</em>${r.dup && r.inv && !r.dup.inv ? `<small class="bk-note">已記過：${who(r.dup)}，會把明細補進那一筆</small>` : ''}${r.maybe ? `<small class="bk-note warn">可能重複：${who(r.maybe)}。不勾＝把明細補進那一筆</small>` : ''}</div>
        ${catSel(r, i)}<span class="bk-a">${fmt(r.amt)}</span></div>`).join('')}</div>`,
    onSave: (d, body) => {
      const P = parsePay(d.pay), a = acctById(P.acct); let n = 0, last = '';
      body.querySelectorAll('[data-bki]').forEach(ck => {
        if (!ck.checked) return;
        const r = rows[+ck.dataset.bki];
        if (r.fix) { const ids = new Set(r.fix.map(e => e.id)); r.fix.forEach(e => applyLedger(e, -1)); S.ledger = S.ledger.filter(e => !ids.has(e.id)); }
        const e = { id: uid(), date: r.date, type: '支出', cat: d['bkcat' + ck.dataset.bki] || r.cat, amount: String(r.amt), ...P, ccy: a?.ccy || 'TWD', note: bkNorm(r.shop) || r.shop || '發票', shop: r.shop, inv: r.inv || '', ...(r.ban ? { ban: r.ban } : {}), ...(r.items ? { items: r.items } : {}), ...(r.inv0 ? { invd: r.inv0 } : {}), src: 'csv', noBal: d.noBal ? 1 : 0 };
        S.ledger.push(e); applyLedger(e, 1); n++; if (r.date > last) last = r.date;
      });
      // 已記過、但當時沒存發票明細的：補上 CSV 的資訊（不改金額、分類）
      let up = 0; rows.forEach(r => { const e = r.dup; if (e && r.inv && e.inv === r.inv && r.inv0 && !e.invd) { e.invd = r.inv0; if (r.items) e.items = r.items; if (r.shop) e.shop = r.shop; if (r.ban) e.ban = r.ban; up++; } });
      // 對到手機支付或手動記的帳（沒勾的）：把發票明細補進那一筆
      const ckd = new Set([...body.querySelectorAll('[data-bki]')].filter(c => c.checked).map(c => +c.dataset.bki));
      let mg = 0; rows.forEach((r, i) => { const e = r.dup || r.maybe; if (e && !ckd.has(i) && r.inv && !e.inv && S.ledger.includes(e)) { bkAttach(e, r); mg++; } });
      if (last) S.ledgerMonth = last.slice(0, 7);
      up += mg;
      toast(n || up ? [n ? `已記下 ${n} 筆` : '', up ? `補上 ${up} 張發票的明細` : ''].filter(Boolean).join('，') : '沒有勾選任何一筆');
    },
  });
}
document.addEventListener('change', e => {
  const t = e.target; if (t.id !== 'bkFile' || !t.files[0]) return;
  const f = t.files[0], fr = new FileReader();
  fr.onload = () => {
    let txt = fr.result;
    // 舊系統匯出的檔案常是 Big5，UTF-8 解不出中文時改用 Big5
    if (/�/.test(txt.slice(0, 2000)) && !t._big5) { t._big5 = 1; const f2 = new FileReader(); f2.onload = () => go2(f2.result); f2.readAsText(f, 'big5'); return; }
    go2(txt);
  };
  const go2 = txt => {
    t._big5 = 0;
    const list = bkParse(txt);
    if (!list) return toast('看不懂這個檔案：需要有「日期」和「金額」欄位');
    if (!list.length) return toast('檔案裡沒有可以匯入的消費');
    bkPreview(list, f.name);
  };
  fr.readAsText(f, 'utf-8');
});

/* ---------- Apple Pay 收件匣 ---------- */
function bkCard(name) {
  if (!name) return null;
  const k = bkNorm(name).toLowerCase(), cs = S.ccards || [];
  // 通知裡有卡號末四碼時，對卡片名稱裡的四位數字（例如「玉山 Pi 卡 1234」）
  const l4 = (String(name).match(/末四碼 ?(\d{4})/) || [])[1];
  if (l4) { const hit = cs.find(c => String(c.name).includes(l4)); if (hit) return hit; }
  return cs.find(c => bkNorm(c.name).toLowerCase() === k) || cs.find(c => { const n = bkNorm(c.name).toLowerCase(); return n && (k.includes(n) || n.includes(k)); }) ||
    cs.find(c => { const b = (bkNorm(c.name).match(/^[一-龥]{2}/) || [])[0]; return b && k.includes(b.toLowerCase()); }) || null;
}
let bkBusy = false, bkLast = 0;
async function bkInbox(manual) {
  const c = gasCfg();
  if (!c.url || !c.key) { if (manual) toast('先到「設定與備份」接上 Google 試算表'); return; }
  if (bkBusy || (!manual && Date.now() - bkLast < 5 * 6e4)) return;
  bkBusy = true; bkLast = Date.now();
  try {
    const o = await gasCall({ action: 'inbox' });
    const used = new Set(), ids = [], added = [];
    o.items.forEach(it => {
      ids.push(it.id);
      const date = String(it.time || '').slice(0, 10) || today(), amt = +it.amt;
      if (!(amt > 0)) return;
      // 同一筆已經手動記過，就不重複記
      const dup = S.ledger.find(e => e.qid === it.id) || bkDup(date, amt, used);
      if (dup) { used.add(dup.id); return; }
      const card = bkCard(it.card);
      const e = { id: uid(), date, type: '支出', cat: bkGuess(it.m), amount: String(amt), pay: card ? 'card' : 'mobile', acct: '', card: card ? card.id : '', ccy: 'TWD', note: bkNorm(it.m) || it.m || 'Apple Pay', shop: it.m || '', src: 'applepay', qid: it.id };
      S.ledger.push(e); applyLedger(e, 1); added.push(e);
    });
    if (ids.length) await gasCall({ action: 'ack', ids });
    if (added.length) { save(); toast(`手機支付自動記了 ${added.length} 筆：${added.slice(0, 3).map(e => `${e.note} ${fmt(num(e.amount))}`).join('、')}${added.length > 3 ? '…' : ''}`); if (['home', 'ledger'].includes(current)) render(); }
    else if (manual) toast(o.items.length ? '都已經記過了' : '收件匣是空的');
  } catch (e) {
    if (manual) toast(/未知的動作/.test(e.message) ? '請把 Apps Script 換成新版程式碼，並重新部署（新版本）' : '讀取失敗：' + e.message);
  }
  bkBusy = false;
}
setTimeout(() => bkInbox(false), 2500);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') bkInbox(false); });

function bkShortcutHelp() {
  const c = gasCfg();
  openModal({
    title: '設定 iPhone：付款後自動記帳', noSave: true,
    body: `<p class="lead">每次用 Apple Pay 付款，iPhone 會自動把<b>金額、店名、卡片</b>送到你的 Google 試算表。下次打開 App 就會自動記好，不用按任何東西。</p>
      ${c.url ? '' : '<p class="lead" style="color:var(--rise)">⚠️ 要先到「設定與備份」接上 Google 試算表。</p>'}
      <ol class="gas-steps">
        <li>打開「<b>捷徑</b>」App → 下方「<b>自動化</b>」→ 右上「＋」→ 選「<b>交易</b>」（Apple Pay 付款時觸發）</li>
        <li>卡片全部勾選 → 選「<b>立即執行</b>」→ 下一步 →「新增空白自動化」</li>
        <li>加入動作「<b>取得 URL 的內容</b>」，網址貼上：<br><button type="button" class="btn-small" id="bkCopyUrl" ${c.url ? '' : 'disabled'}>複製我的 Apps Script 網址</button></li>
        <li>點「顯示更多」：方法選 <b>POST</b>，要求本文選 <b>JSON</b>，新增四個欄位（類型都選「文字」）：
          <div class="bk-kv"><code>key</code>你的備份密碼<br><code>action</code>quick<br><code>amt</code>點欄位 → 選變數「捷徑輸入」→ 點它改成「<b>金額</b>」<br><code>m</code>同上，改成「<b>商家</b>」<br><code>card</code>同上，改成「<b>卡片或票卡</b>」</div></li>
        <li>（選用）再加一個「<b>顯示通知</b>」動作，內容選「URL 的內容」，付款後會看到「已記下 ○○ 元」</li>
      </ol>
      <div class="help">設好後用 Apple Pay 付一筆，再到這頁按「↻ 收進來」確認。卡片名稱和「信用卡」裡的名字相近時，會自動算到那張卡。<br>只抓得到 Apple Pay。LINE Pay、街口等其他 App 付款抓不到，那些請靠每月匯入電子發票補上（已記過的不會重複）。<br>iOS 17 以上才有「交易」這個自動化；選單名稱可能依 iOS 版本略有不同。</div>`,
  });
}

// Android：MacroDroid 讀 Google 錢包（或銀行 App）的付款通知，送到試算表
const bkBody = () => `{"key":"這裡換成你的備份密碼","action":"quick","title":"[notification_title]","text":"[notification]","card":"[app_name]"}`;
function bkAndroidHelp() {
  const c = gasCfg();
  openModal({
    title: '設定 Android：Google Pay 付款後自動記帳', noSave: true,
    body: `<p class="lead">Google 錢包付款後會跳出通知。用免費的 <b>MacroDroid</b> App 把通知內容送到你的 Google 試算表，試算表會從文字裡找出金額和店名，下次打開 App 就自動記好。</p>
      ${c.url ? '' : '<p class="lead" style="color:var(--rise)">⚠️ 要先到「設定與備份」接上 Google 試算表。</p>'}
      <ol class="gas-steps">
        <li>到 Play 商店安裝「<b>MacroDroid</b>」，打開後按「<b>新增巨集</b>」</li>
        <li><b>觸發條件</b>：選「通知」→「已收到通知」→ 應用程式選「<b>Google 錢包</b>」（也可以加選銀行 App，連實體卡刷卡也抓得到）→ 內容選「任何」。第一次會要求開<b>通知存取權</b>，請允許</li>
        <li><b>動作</b>：選「網路」→「<b>HTTP 請求</b>」→ 方法選 <b>POST</b>，網址貼上：<br><button type="button" class="btn-small" id="bkCopyUrl" ${c.url ? '' : 'disabled'}>複製我的 Apps Script 網址</button></li>
        <li>內容類型選 <b>application/json</b>，內容貼上這段，再把「這裡換成你的備份密碼」改成你的密碼：<br><button type="button" class="btn-small" id="bkCopyBody">複製內容</button>
          <div class="bk-kv"><code>[notification_title]</code>通知標題（通常是店名）<br><code>[notification]</code>通知內文（金額、卡號末四碼）<br><code>[app_name]</code>哪個 App 發的通知</div>
          <div class="help">這三個方括號是 MacroDroid 的「魔術文字」。如果你的版本名稱不同，在內容欄按「…」從清單插入標題、內文、App 名稱即可。</div></li>
        <li>儲存巨集。到手機「設定 → 電池」把 MacroDroid 設成<b>不限制</b>，不然手機可能把它關掉</li>
      </ol>
      <div class="help">設好後付一筆，再到這頁按「↻ 收進來」確認。退款、付款失敗的通知會自動略過；同一則通知送兩次也只記一次。<br>在信用卡名稱後面加上卡號末四碼（例如「玉山 Pi 卡 1234」），通知裡有末四碼時就會自動算到那張卡。<br>通知的寫法各家不同，如果金額或店名抓錯，試算表「記帳收件匣」的「通知原文」欄有原始文字，可以貼給我調整。Google 錢包的付款通知不能關掉。</div>`,
  });
}

/* ---------- 收支頁：懶人記帳卡片 ---------- */
{
  const base = PAGES.ledger;
  PAGES.ledger = () => {
    const c = gasCfg(), m = S.ledgerMonth || ym(today());
    const ap = S.ledger.filter(e => e.src === 'applepay' && ym(e.date || '') === m).length, cv = S.ledger.filter(e => e.src === 'csv' && ym(e.date || '') === m).length;
    const card = `<div class="card"><h3 class="gold-bar">⚡ 懶人記帳</h3>
      <div class="bk-two">
        <div class="bk-way"><b>📱 手機支付自動記</b><span>${c.url ? (ap ? `這個月自動記了 ${ap} 筆` : 'Apple Pay、Google Pay 付款後自動送進來') : '要先接上 Google 試算表'}</span>
          <div class="btn-row">${c.url ? '<button class="btn-small" id="bkPull">↻ 收進來</button>' : '<button class="btn-small" data-go="settings">去設定</button>'}<button class="btn-small ghost" id="bkHow">iPhone</button><button class="btn-small ghost" id="bkHowA">Android</button></div></div>
        <div class="bk-way"><b>🧾 匯入電子發票</b><span>${cv ? `這個月匯入了 ${cv} 筆` : '一個月一次，LINE Pay、街口等也補得到'}</span>
          <div class="btn-row"><button class="btn-small" id="bkImport">匯入 CSV</button></div></div>
      </div></div>`;
    // 插在「明細」卡片前面；找不到就放最後，不會整張不見
    const html = base(), at = html.search(/<div class="card"[^>]*><h3 class="gold-bar">明細<\/h3>/);
    return at < 0 ? html + card : html.slice(0, at) + card + html.slice(at);
  };
}
document.addEventListener('click', e => {
  const t = e.target.closest('#bkPull,#bkHow,#bkHowA,#bkImport,#bkCopyUrl,#bkCopyBody'); if (!t) return;
  if (t.id === 'bkHowA') return bkAndroidHelp();
  if (t.id === 'bkCopyBody') return copy(bkBody());
  if (t.id === 'bkPull') return bkInbox(true);
  if (t.id === 'bkHow') return bkShortcutHelp();
  if (t.id === 'bkImport') return bkImportHelp();
  if (t.id === 'bkCopyUrl') return copy(gasCfg().url);
});
if (current === 'ledger') render();

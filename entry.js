/* 進場計畫：手上有一筆錢，要一次買還是分批買？
   回測（scratchpad，加權指數 1997～2026、標普 500 1950～2026，每週一個起點，兩年後比較，閒置現金年息 1.5%）：
   一次買約 6～7 成的時候贏分批，兩年後平均多 1～4 個百分點；分批的好處是第一年的帳面跌幅小 3～5 成。
   市場冷熱對「一次買還是分批」的勝負影響不大，所以方法依「撐得住多少帳面虧損」來選。 */
S.entryPlans = S.entryPlans || [];

const EN_STYLE = {
  lump: { ic: '🚀', n: '一次買進', q: '照樣抱著，反正是長期投資', d: '報酬期望值最高，但買完可能馬上遇到下跌。' },
  mix: { ic: '⚖️', n: '三段式', q: '會很難受，但不會賣', d: '1/3 現在買、1/3 分 6 個月買、1/3 留著等下跌加碼。' },
  slow: { ic: '🐢', n: '分 12 個月', q: '可能會忍不住賣掉', d: '每個月買一樣多，第一年的帳面跌幅最小。' },
};
// 回測數字：[兩年後平均報酬, 第一年最大帳面跌幅平均, 贏一次買的比例]
const EN_BT = {
  tw: { lump: [15.4, -14.0, null], mix: [14.4, -11.2, 42], slow: [13.3, -7.9, 36] },
  us: { lump: [19.4, -9.0, null], mix: [17.4, -6.9, 35], slow: [15.6, -4.9, 30] },
  vol: { lump: [14.7, -21.8, null], mix: [13.6, -17.4, 57], slow: [13.8, -11.7, 51] },
};
const enAdd = (d, m) => {
  const [y, mo, dd] = d.split('-').map(Number), x = new Date(y, mo - 1 + m, 1);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); // 1/31 加一個月 → 2/28，不跳到 3 月
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`;
};
const enRound = v => v >= 10000 ? Math.round(v / 1000) * 1000 : Math.round(v / 100) * 100;

function enBatches(style, amt, p0, start) {
  const B = [], add = (kind, amt, extra) => B.push({ id: uid(), kind, amt: enRound(amt), done: false, ...extra });
  if (style === 'lump') add('now', amt, { date: start });
  else if (style === 'slow') for (let i = 0; i < 12; i++) add(i ? 'month' : 'now', amt / 12, { date: enAdd(start, i) });
  else {
    add('now', amt / 3, { date: start });
    for (let i = 1; i <= 6; i++) add('month', amt / 18, { date: enAdd(start, i) });
    [10, 20].forEach(dd => add('dip', amt / 6, { dd, price: p0 ? Math.round(p0 * (1 - dd / 100) * 100) / 100 : null, until: enAdd(start, 6) }));
  }
  // 四捨五入後的差額補在第一批
  const diff = amt - B.reduce((s, b) => s + b.amt, 0); B[0].amt += diff;
  return B;
}

// 近 20 日波動在過去三年的百分位
function enVol(bars) {
  const c = bars.map(b => b[1]).filter(x => x > 0), v = [];
  for (let i = 21; i < c.length; i++) {
    // 單日超過 15% 是分割、減資造成的價格斷層（台股漲跌幅上限 10%），不算波動
    const r = []; for (let k = i - 19; k <= i; k++) { const x = Math.log(c[k] / c[k - 1]); if (Math.abs(x) < 0.14) r.push(x); }
    const m = r.reduce((s, x) => s + x, 0) / r.length;
    v.push(Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / r.length * 252) * 100);
  }
  if (v.length < 60) return null;
  const now = v[v.length - 1], pct = v.filter(x => x < now).length / v.length * 100;
  return { now: Math.round(now), pct: Math.round(pct), last: c[c.length - 1] };
}

const enInfo = {}; // 代號 → { price, name, vol, busy, err }
async function enLoad(code) {
  const k = code.toUpperCase(); if (!k || enInfo[k]?.busy || (enInfo[k] && !enInfo[k].err && Date.now() - enInfo[k].t < 30 * 60e3)) return;
  enInfo[k] = { busy: true };
  try {
    const [q, h] = await Promise.all([quote(k).catch(() => ({})), fetch('api/stock?history=1&code=' + encodeURIComponent(k), { signal: AbortSignal.timeout(45000) }).then(r => r.json()).catch(() => ({}))]);
    const vol = h.bars?.length ? enVol(h.bars) : null, price = q.price ?? vol?.last ?? null;
    enInfo[k] = price ? { price, name: q.name || S.quotes?.[k]?.name || '', vol, t: Date.now() } : { err: '查不到這個代號的股價', t: Date.now() };
  } catch (e) { enInfo[k] = { err: e.message, t: Date.now() }; }
  if (current === 'entry') { const y = scrollY; render(); scrollTo(0, y); }
}

function enDraft() { S.enDraft = S.enDraft || { code: '0050', amt: '', style: '' }; return S.enDraft; }

function enContextHTML(I) {
  const V = typeof verdict === 'function' ? verdict('tw') : null, vol = I?.vol, hiVol = vol && vol.pct >= 80;
  const temp = V ? `${EXT_Z[V.z].ic} 台股${EXT_Z[V.z].n}（溫度 ${fmt(V.temp, 0)}）` : '台股溫度讀取中';
  const vtxt = vol ? `近 20 日年化波動 ${vol.now}%，${vol.pct >= 99 ? '是過去三年最劇烈的時候' : `比過去三年 ${vol.pct}% 的日子還大`}` : '';
  return `<div class="en-ctx"><div><em>市場現在</em><b>${temp}</b></div>${vol ? `<div><em>這檔的波動</em><b>${hiVol ? '🌊 很大' : vol.pct >= 50 ? '〰️ 偏大' : '😌 正常'}</b><small>${vtxt}</small></div>` : ''}</div>
    <p class="help">回測發現：市場冷熱和波動大小，<b>幾乎不影響一次買和分批哪個賺比較多</b>，影響最大的是「買完之後帳面會跌多深」。${hiVol ? '現在波動大，一次買的話第一年帳面平均可能跌 2 成，要先想清楚撐不撐得住。' : ''}</p>`;
}

function enBtHTML(pick) {
  const cell = (k, src) => { const b = EN_BT[src][k]; return `<span>${b[0] > 0 ? '+' : ''}${b[0]}%</span><span class="neg">${b[1]}%</span>`; };
  return `<details class="en-bt"><summary>📊 歷史上，三種買法差多少？</summary>
    <div class="en-tb"><span></span><span class="h2">台股平常</span><span class="h2">波動大時</span>
    <span></span><i>兩年後</i><i>第一年最慘</i><i>兩年後</i><i>第一年最慘</i>
    ${Object.keys(EN_STYLE).map(k => `<b class="${k === pick ? 'on' : ''}">${EN_STYLE[k].ic} ${EN_STYLE[k].n}</b>${cell(k, 'tw')}${cell(k, 'vol')}`).join('')}</div>
    <div class="help">1997～2026 年每週挑一天投入，看兩年後的平均報酬，以及第一年內帳面最多跌多少（平均）。加權指數不含股息，實際報酬會再高一些。美股標普 500（1950 年起）結果一樣：一次買約 65～70% 的時候贏分批，平均多 2～4 個百分點，但第一年帳面跌幅較大。<br>
    <b>結論：</b>想賺最多就一次買；分批是讓你<b>在下跌時撐得住、不會賣在低點</b>。真正會虧大錢的，通常是跌到受不了而賣掉。</div></details>`;
}

function enPlanHTML(p) {
  const I = enInfo[p.code], px = I?.price, done = p.batches.filter(b => b.done).reduce((s, b) => s + b.amt, 0), td = today();
  const st = b => {
    if (b.done) return ['✅', '已買', 'ok'];
    if (b.kind === 'dip') {
      if (td > b.until) return ['⏰', `沒跌到，${b.until} 前後一起買`, 'due'];
      if (px != null && b.price && px <= b.price) return ['🔔', '跌到了，可以買', 'due'];
      return ['⏳', b.price ? `跌到 ${fmtP(b.price)}${px ? `（還差 ${fmt((1 - b.price / px) * 100, 1)}%）` : ''}` : `跌 ${b.dd}% 時`, ''];
    }
    return b.date <= td ? ['🔔', b.date === td ? '今天' : `${b.date} 該買了`, 'due'] : ['📅', b.date, ''];
  };
  const lbl = b => b.kind === 'now' ? '第一批' : b.kind === 'month' ? '每月買' : `跌 ${b.dd}% 加碼`;
  const hasDip = p.batches.some(b => b.kind === 'dip' && !b.done), mon = p.batches.filter(b => b.kind === 'dip').every(b => S.monitors.some(m => m.status === '啟用' && m.lvl === 'entry' + b.id));
  return `<div class="card en-plan"><div class="card-head"><h3 class="gold-bar">${EN_STYLE[p.style].ic} ${esc(p.code)} ${esc(p.name || '')}</h3><button class="btn-small ghost" data-en-del="${p.id}">刪除</button></div>
    <div class="en-prog"><div style="width:${Math.min(100, done / p.amt * 100)}%"></div></div>
    <div class="help">${EN_STYLE[p.style].n}・總共 ${fmt(p.amt)} 元・已買 ${fmt(done)} 元（${fmt(done / p.amt * 100, 0)}%）・開始於 ${p.start}${p.p0 ? `，當時價格 ${fmtP(p.p0)}` : ''}</div>
    ${(() => {
      const row = b => { const s = st(b); return `<div class="en-b ${s[2]}"><span class="en-i">${s[0]}</span><div><b>${lbl(b)}・${fmt(b.amt)} 元</b>${px && !b.done ? `<small>約 ${fmt(b.amt / px, 0)} 股</small>` : ''}<em>${s[1]}</em></div>
      <button class="btn-small ${b.done ? 'ghost' : ''}" data-en-done="${p.id}|${b.id}">${b.done ? '取消' : '買好了'}</button></div>`; };
      // 只列接下來兩批定期的和等待中的加碼價，其他收起來
      const todo = p.batches.filter(b => !b.done), show = todo.filter(b => b.kind !== 'dip').slice(0, 2).concat(todo.filter(b => b.kind === 'dip'));
      const rest = p.batches.filter(b => !show.includes(b));
      return `<div class="en-list">${show.map(row).join('') || '<div class="help">全部買完了 🎉</div>'}</div>${rest.length ? `<details class="en-more"><summary>全部 ${p.batches.length} 批（已買 ${p.batches.length - todo.length} 批）</summary><div class="en-list">${rest.map(row).join('')}</div></details>` : ''}`;
    })()}
    ${hasDip ? `<div class="btn-row"><button class="btn-small ${mon ? 'ghost' : ''}" data-en-mon="${p.id}">${mon ? '🔔 已設到價提醒' : '🔔 跌到加碼價時提醒我'}</button></div>` : ''}
  </div>`;
}

PAGES.entry = () => {
  const D = enDraft(), code = (D.code || '').trim().toUpperCase(), I = code ? enInfo[code] : null, amt = num(D.amt);
  if (code && !I) setTimeout(() => enLoad(code), 30);
  if (typeof loadExtreme === 'function' && !S.ext?.['^TWII']?.temp) setTimeout(() => loadExtreme('^TWII', false).then(() => { if (current === 'entry') render(); }).catch(() => {}), 50);
  S.entryPlans.forEach(p => { if (!enInfo[p.code]) setTimeout(() => enLoad(p.code), 60); });
  const style = D.style, prev = style && amt > 0 ? enBatches(style, amt, I?.price, today()) : null;
  const active = S.entryPlans.filter(p => p.batches.some(b => !b.done)), finished = S.entryPlans.filter(p => p.batches.every(b => b.done));
  return `<h2>進場計畫</h2><p class="lead">手上有一筆錢想買進，但怕買在高點？三個步驟排好計畫，之後照表操作就好。</p>
    ${active.map(enPlanHTML).join('')}
    <div class="card wide"><h3 class="gold-bar">${active.length ? '➕ 再排一個計畫' : '① 要買什麼、買多少'}</h3>
      <div class="inline">
        <label class="f"><span>代號</span><input type="text" id="en_code" value="${esc(D.code || '')}" autocapitalize="characters" placeholder="0050、009816、2330、VOO"></label>
        <label class="f"><span>總金額（元）</span><input type="text" inputmode="numeric" id="en_amt" value="${esc(D.amt || '')}" placeholder="例如 300000"></label>
      </div>
      <div class="help">${!code ? '' : I?.busy || !I ? '讀取股價中…' : I.err ? `⚠️ ${esc(I.err)}` : `${esc(code)} ${esc(I.name || '')} 現在 ${fmtP(I.price)}`}</div>
      <div class="en-sec">② 現在的狀況</div>${enContextHTML(I && !I.err ? I : null)}
      <div class="en-sec">③ 如果買完一年內，帳面虧了 20%，你會？</div>
      <div class="en-pick">${Object.entries(EN_STYLE).map(([k, s]) => `<button type="button" class="${style === k ? 'on' : ''}" data-en-style="${k}"><span>${s.ic}</span><b>${s.q}</b><em>建議：${s.n}</em><small>${s.d}</small></button>`).join('')}</div>
      ${prev ? `<div class="en-sec">你的計畫：${EN_STYLE[style].ic} ${EN_STYLE[style].n}</div>
        <div class="en-list">${prev.map(b => `<div class="en-b"><span class="en-i">${b.kind === 'dip' ? '📉' : b.kind === 'now' ? '🟢' : '📅'}</span><div><b>${b.kind === 'now' ? '今天' : b.kind === 'month' ? b.date : `跌 ${b.dd}%${b.price ? `（${fmtP(b.price)}）` : ''}`}・${fmt(b.amt)} 元</b>${b.kind === 'dip' ? `<em>6 個月內沒跌到，${b.until} 一起買進</em>` : ''}</div></div>`).join('')}</div>
        <div class="btn-row"><button class="btn-primary" id="enSave" ${I?.price ? '' : 'disabled'}>開始這個計畫</button></div>
        <div class="help">開始後會出現在這頁最上面，該買的那天會提醒你；買好按「買好了」打勾。</div>`
        : `<div class="help" style="margin-top:8px">${amt > 0 ? '選一個最像你的答案。' : '先填金額，再選一個最像你的答案。'}</div>`}
      ${enBtHTML(style)}
    </div>
    ${finished.length ? `<details class="card"><summary>已完成的計畫（${finished.length}）</summary>${finished.map(enPlanHTML).join('')}</details>` : ''}
    <div class="help" style="text-align:center">這是依歷史資料的試算，過去不代表未來，不構成投資建議。個股可能長期下跌，分批買不能保證不虧。</div>`;
};

// 有該買的批次時，選單上顯示數字
function entryDue() {
  const td = today(); let n = 0;
  (S.entryPlans || []).forEach(p => p.batches.forEach(b => {
    if (b.done) return;
    if (b.kind === 'dip') { const px = enInfo[p.code]?.price ?? S.quotes?.[p.code]?.price; if (td > b.until || (px != null && b.price && px <= b.price)) n++; }
    else if (b.date <= td) n++;
  }));
  return n;
}

document.addEventListener('input', e => {
  const t = e.target; if (t.id !== 'en_code' && t.id !== 'en_amt') return;
  const D = enDraft(); if (t.id === 'en_code') D.code = t.value; else D.amt = t.value; save();
});
document.addEventListener('change', e => {
  const t = e.target; if (t.id !== 'en_code' && t.id !== 'en_amt') return;
  if (t.id === 'en_code') enLoad(t.value.trim());
  const y = scrollY; render(); scrollTo(0, y);
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-en-style],[data-en-done],[data-en-del],[data-en-mon],#enSave'); if (!t) return;
  e.preventDefault(); e.stopPropagation();
  const y = scrollY, D = enDraft();
  if (t.dataset.enStyle) {
    const c = $('#en_code'), a = $('#en_amt'); if (c) D.code = c.value; if (a) D.amt = a.value;
    D.style = t.dataset.enStyle;
  } else if (t.id === 'enSave') {
    const code = D.code.trim().toUpperCase(), I = enInfo[code], amt = num(D.amt);
    if (!I?.price || !(amt > 0) || !D.style) return toast('先填代號、金額並選一個買法');
    S.entryPlans.unshift({ id: uid(), code, name: I.name || '', amt, style: D.style, start: today(), p0: I.price, batches: enBatches(D.style, amt, I.price, today()) });
    S.enDraft = { code: '', amt: '', style: '' }; toast('計畫開始了'); save(); render(); return scrollTo(0, 0);
  } else if (t.dataset.enDone) {
    const [pid, bid] = t.dataset.enDone.split('|'), p = S.entryPlans.find(x => x.id === pid), b = p?.batches.find(x => x.id === bid); if (!b) return;
    b.done = !b.done; b.doneAt = b.done ? today() : null;
    if (b.done) S.monitors.forEach(m => { if (m.lvl === 'entry' + b.id) m.status = '停用'; });
    if (b.done && typeof openTradeForm === 'function') { save(); const px = enInfo[p.code]?.price; openTradeForm({ code: p.code, name: p.name, side: '買進', price: px ? String(px) : '', shares: px ? String(Math.floor(b.amt / px)) : '', plan: `進場計畫：${EN_STYLE[p.style].n}` }); return; }
  } else if (t.dataset.enDel) {
    if (!confirmInline()) return;
    const p = S.entryPlans.find(x => x.id === t.dataset.enDel);
    S.monitors = S.monitors.filter(m => !p?.batches.some(b => m.lvl === 'entry' + b.id));
    S.entryPlans = S.entryPlans.filter(x => x.id !== t.dataset.enDel); toast('已刪除');
  } else if (t.dataset.enMon) {
    const p = S.entryPlans.find(x => x.id === t.dataset.enMon); let n = 0;
    p.batches.filter(b => b.kind === 'dip' && !b.done && b.price).forEach(b => {
      if (S.monitors.some(m => m.lvl === 'entry' + b.id && m.status === '啟用')) return;
      S.monitors.push({ id: uid(), target: `${p.code} ${p.name || ''}`.trim(), code: p.code, metric: '收盤價', op: '低於', value: String(b.price), lvl: 'entry' + b.id,
        cond: `進場計畫：收盤跌到 ${fmtP(b.price)}（比開始時跌 ${b.dd}%）`, action: `加碼買進 ${fmt(b.amt)} 元，買好回進場計畫打勾`, notify: '網站內提醒', status: '啟用' }); n++;
    });
    toast(n ? `已設 ${n} 個到價提醒` : '到價提醒已經設好了');
  }
  save(); render(); scrollTo(0, y);
}, true);

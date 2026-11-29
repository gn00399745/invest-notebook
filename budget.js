/* 節流：每月分類預算（含花費速度）＋固定花費與訂閱檢查 */

/* ---------- 共用 ---------- */
const BG_SKIP = ['社保扣繳'];  // 薪資扣繳管不了，不放進預算
const bgDays = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
// 這個月過了多少（看過去的月份＝100%）
function bgPace(m) {
  const t = today(), cur = ym(t);
  if (m < cur) return 1; if (m > cur) return 0;
  return +t.slice(8, 10) / bgDays(m);
}
// 某分類近 3 個完整月的平均支出
function bgAvg(cat) {
  const cur = ym(today()), ms = [1, 2, 3].map(k => shiftMonth(cur, -k));
  const has = ms.filter(m => S.ledger.some(e => ym(e.date || '') === m));
  if (!has.length) return 0;
  return has.reduce((s, m) => s + S.ledger.filter(e => e.type === '支出' && e.cat === cat && ym(e.date || '') === m).reduce((a, e) => a + toTWD(e.amount, e.ccy), 0), 0) / has.length;
}
const bgRound = v => v >= 1000 ? Math.round(v / 500) * 500 : Math.round(v / 100) * 100;

/* ---------- 預算卡片 ---------- */
function bgCardHTML(m) {
  const B = S.budget || {}, cats = Object.keys(B).filter(c => +B[c] > 0);
  const M = monthStats(m), spent = Object.fromEntries(M.cats), pace = bgPace(m), cur = m === ym(today());
  if (!cats.length) {
    return `<div class="card"><div class="card-head"><h3 class="gold-bar">🎯 每月預算</h3><button class="btn-small" id="bgEdit">設定預算</button></div>
      <p class="lead" style="margin:0">幫餐飲、購物、娛樂這些分類各設一個上限。月中就看得出哪一類花太快，不用等到月底才發現超支。</p></div>`;
  }
  const tot = cats.reduce((s, c) => s + +B[c], 0), used = cats.reduce((s, c) => s + (spent[c] || 0), 0);
  const other = M.cats.filter(([c]) => !(+B[c] > 0) && !BG_SKIP.includes(c)).reduce((s, [, v]) => s + v, 0);
  const left = tot - used, daysLeft = cur ? bgDays(m) - +today().slice(8, 10) + 1 : 0;
  const st = (u, b) => u > b ? 'over' : u > b * pace + b * 0.1 && pace < 1 ? 'fast' : 'ok';
  const sAll = st(used, tot);
  const head = left < 0 ? `已經超過 <b class="bad">${fmt(-left)}</b>`
    : cur ? `還可以花 <b>${fmt(left)}</b>，剩 ${daysLeft} 天，平均每天 <b>${fmt(left / daysLeft)}</b>`
    : `剩下 <b class="good">${fmt(left)}</b> 沒花完`;
  const rows = cats.map(c => ({ c, b: +B[c], u: spent[c] || 0 })).sort((a, b) => b.u / b.b - a.u / a.b).map(({ c, b, u }) => {
    const s = st(u, b);
    return `<div class="bg-row cbar-go ${s}" data-lcat="${esc('支出|' + c)}">
      <span class="bg-n">${catIcon('支出', c)} ${esc(c)}</span>
      <span class="bg-bar"><i style="width:${Math.min(100, u / b * 100)}%"></i>${pace > 0 && pace < 1 ? `<u style="left:${pace * 100}%"></u>` : ''}</span>
      <span class="bg-v">${fmt(u)}<small> / ${fmt(b)}</small></span>
      ${s === 'over' ? `<em>超過 ${fmt(u - b)}</em>` : s === 'fast' ? `<em>花太快：照這速度月底約 ${fmt(u / pace)}</em>` : ''}</div>`;
  }).join('');
  return `<div class="card bg-card"><div class="card-head"><h3 class="gold-bar">🎯 ${+m.slice(5)} 月預算</h3><button class="btn-small ghost" id="bgEdit">調整</button></div>
    <div class="bg-sum ${sAll}"><div class="bg-big">${fmt(used)}<small> / ${fmt(tot)}</small></div><div>${head}</div></div>
    <div class="bg-bar bg-total ${sAll}"><i style="width:${Math.min(100, used / tot * 100)}%"></i>${pace > 0 && pace < 1 ? `<u style="left:${pace * 100}%"></u>` : ''}</div>
    ${cur && pace < 1 ? `<div class="help" style="margin:4px 0 8px">細線是今天的位置（這個月過了 ${fmt(pace * 100, 0)}%）。長條超過細線就是花得比預定快。</div>` : ''}
    ${rows}
    ${other ? `<div class="help" style="margin-top:6px">沒設預算的分類這個月花了 ${fmt(other)}${BG_SKIP.some(c => spent[c]) ? '（不含社保扣繳）' : ''}</div>` : ''}</div>`;
}

function bgEdit() {
  const B = S.budget || {};
  const list = CATS['支出'].filter(([c]) => !BG_SKIP.includes(c)).map(([c, ic]) => ({ c, ic, avg: bgAvg(c) }));
  openModal({
    title: '設定每月預算',
    body: `<p class="lead">每個分類一個月最多花多少。留空就是不設。下面的灰字是你近 3 個月的平均。</p>
      <div class="btn-row" style="margin-bottom:10px"><button type="button" class="btn-small" id="bgFill" data-k="1">照平均填入</button><button type="button" class="btn-small ghost" id="bgFill9" data-k="0.9">平均再省一成</button></div>
      <div class="bg-edit">${list.map(({ c, ic, avg }) => `<label class="bg-e"><span>${ic} ${esc(c)}${avg ? `<small>平均 ${fmt(avg)}</small>` : ''}</span>
        <input type="number" inputmode="numeric" min="0" step="100" name="bg_${esc(c)}" value="${+B[c] > 0 ? +B[c] : ''}" data-avg="${Math.round(avg)}" placeholder="不設"></label>`).join('')}</div>
      <div class="help">固定的房租、保費建議照實際金額填，或乾脆不設，只管能省的分類。</div>`,
    onSave: d => {
      const nb = {};
      list.forEach(({ c }) => { const v = num(d['bg_' + c]); if (v > 0) nb[c] = v; });
      S.budget = nb; save();
      toast(Object.keys(nb).length ? `已設定 ${Object.keys(nb).length} 個分類的預算` : '已清除預算');
    },
  });
}

/* ---------- 固定花費與訂閱 ---------- */
const BG_SUB = /netflix|spotify|youtube|disney|apple\.com|icloud|google ?(one|play|storage)|chatgpt|openai|claude|anthropic|kkbox|friday|catchplay|hbo|amazon prime|nintendo|playstation|xbox|adobe|microsoft|dropbox|notion|line ?music|kktv|myvideo|愛奇藝|iqiyi|健身|電信|中華電信|台灣大哥大|遠傳|台灣之星|亞太電信|保險|保費/i;
const bgKey = e => bkNorm(e.shop || e.note || '').toLowerCase();
const bgMed = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };

// 從近 6 個月的紀錄找出「每個月都有、金額差不多」的支出
function bgDetect() {
  const cur = ym(today()), from = shiftMonth(cur, -6), G = {};
  S.ledger.forEach(e => {
    if (e.type !== '支出' || e.auto || !e.date || ym(e.date) < from) return;
    const k = bgKey(e); if (!k || k.length < 2) return;
    (G[k] = G[k] || { k, name: bkNorm(e.shop || e.note) || e.note, cat: e.cat, es: [] }).es.push(e);
  });
  const out = [];
  Object.values(G).forEach(g => {
    const ms = new Set(g.es.map(e => ym(e.date))), amts = g.es.map(e => toTWD(e.amount, e.ccy)), med = bgMed(amts);
    const sub = BG_SUB.test(g.k), tol = sub ? Math.max(30, med * 0.15) : Math.max(10, med * 0.03);  // 一般店家要金額幾乎一模一樣
    const perM = g.es.length / ms.size, near = amts.filter(a => Math.abs(a - med) <= tol).length / amts.length;
    // 一般店家：至少 3 個月、每月大約一筆、金額幾乎一樣；訂閱類關鍵字放寬到 2 個月
    if (ms.size >= (sub ? 2 : 3) && perM <= 1.5 && near >= 0.75 && med >= 30) {
      const last = g.es.reduce((a, e) => e.date > a ? e.date : a, '');
      out.push({ k: g.k, name: g.name, cat: g.cat, mo: med, months: ms.size, last, stale: ym(last) < shiftMonth(cur, -1), sub });
    }
  });
  return out.sort((a, b) => b.mo - a.mo);
}
// 使用者自己設定的固定支出（每月／每年自動記帳）
function bgFixedSet() {
  return S.recurring.filter(r => r.kind === '支出').map(r => ({ k: 'rec:' + r.id, name: r.name, cat: r.cat || '其他', mo: num(r.amount) / (r.freq === '年' ? 12 : 1), yearly: r.freq === '年', set: true }));
}

function bgFixedHTML() {
  const mk = S.fixedMark || {};
  const found = bgDetect().filter(x => mk[x.k] !== 'no' && mk[x.k] !== 'gone'), mine = bgFixedSet();
  const all = [...mine, ...found], avg = avgMonthlyExpense();
  const gone = Object.entries(mk).filter(([, v]) => v === 'gone').map(([k]) => (S.fixedGone || {})[k]).filter(Boolean);
  const saved = gone.reduce((s, g) => s + g.mo, 0);
  if (!all.length && !gone.length) {
    return `<div class="card"><h3 class="gold-bar">🔍 每月固定花費檢查</h3><div class="empty">記帳滿 2～3 個月後，這裡會自動找出每個月都有、金額差不多的扣款（訂閱、電信費、保費…），算出一年總共花多少，方便你檢查哪些可以取消。</div></div>`;
  }
  const totM = all.reduce((s, x) => s + x.mo, 0);
  const row = x => `<div class="fx-row ${x.stale ? 'stale' : ''}">
    <span class="fx-n"><b>${catIcon('支出', x.cat)} ${esc(x.name)}</b><em>${x.set ? (x.yearly ? '你設的固定支出・每年' : '你設的固定支出') : `連續 ${x.months} 個月${x.stale ? `・上次 ${esc(x.last.slice(5).replace('-', '/'))}，可能已經停了` : ''}`}${mk[x.k] === 'keep' ? '・✓ 需要' : ''}</em></span>
    <span class="fx-v">${fmt(x.mo)}<small>/月</small><em>一年 ${fmt(x.mo * 12)}</em></span>
    ${x.set ? '' : `<span class="btn-row fx-act">${mk[x.k] === 'keep' ? '' : `<button class="btn-small ghost" data-fx="keep" data-k="${esc(x.k)}">需要</button>`}<button class="btn-small ghost" data-fx="gone" data-k="${esc(x.k)}" data-mo="${Math.round(x.mo)}" data-n="${esc(x.name)}">已取消</button><button class="btn-small ghost" data-fx="no" data-k="${esc(x.k)}">不是固定的</button></span>`}</div>`;
  const todo = all.filter(x => !x.set && mk[x.k] !== 'keep'), rest = all.filter(x => x.set || mk[x.k] === 'keep');
  return `<div class="card fx-card"><h3 class="gold-bar">🔍 每月固定花費檢查</h3>
    ${all.length ? `<div class="fx-sum"><div><em>每月固定</em><b>${fmt(totM)}</b></div><div><em>一年</em><b class="bad">${fmt(totM * 12)}</b></div>${avg ? `<div><em>佔月支出</em><b>${fmt(totM / avg * 100, 0)}%</b></div>` : ''}</div>` : ''}
    ${todo.length ? `<div class="help" style="margin:8px 0 4px">逐項想想：<b>上個月真的有用到嗎？</b>用不到就去取消，回來按「已取消」，這裡會幫你記下一年省了多少。</div>${todo.map(row).join('')}` : ''}
    ${rest.length ? `<details class="fx-more" ${todo.length ? '' : 'open'}><summary>已確認需要的 ${rest.length} 項</summary>${rest.map(row).join('')}</details>` : ''}
    ${saved ? `<div class="fx-saved">🎉 已取消 ${gone.length} 項，每年省下 <b>${fmt(saved * 12)}</b><small>（${gone.map(g => esc(g.name)).join('、')}）</small> <button class="btn-small ghost" id="fxUndo">復原</button></div>` : ''}
    <div class="help" style="margin-top:6px">從近 6 個月的紀錄自動找出來的，同一家店每月大約一筆、金額差不多才會列入。按「不是固定的」就不再顯示。</div></div>`;
}

/* ---------- 放進收支頁 ---------- */
{
  const base = PAGES.ledger;
  PAGES.ledger = () => {
    const html = base(), m = S.ledgerMonth || ym(today());
    // 預算放在收支總覽下面（懶人記帳、明細之前）
    const marks = [html.search(/<div class="card alert bk-rem/), html.search(/<div class="card"><h3 class="gold-bar">⚡ 懶人記帳/), html.search(/<div class="card"[^>]*><h3 class="gold-bar">明細<\/h3>/)].filter(i => i >= 0);
    const at = marks.length ? Math.min(...marks) : -1, bg = bgCardHTML(m);
    let out = at < 0 ? html + bg : html.slice(0, at) + bg + html.slice(at);
    // 固定花費檢查放在「固定收支與定期定額」前面
    const fx = bgFixedHTML(), at2 = out.search(/<div class="card"><div class="card-head"><h3 class="gold-bar">固定收支與定期定額/);
    out = at2 < 0 ? out + fx : out.slice(0, at2) + fx + out.slice(at2);
    return out;
  };
}

/* ---------- 首頁：超支或花太快時提醒 ---------- */
{
  const base = PAGES.home;
  PAGES.home = () => {
    const html = base(), B = S.budget || {}, m = ym(today()), pace = bgPace(m), sp = Object.fromEntries(monthStats(m).cats);
    const bad = Object.keys(B).filter(c => +B[c] > 0).map(c => ({ c, b: +B[c], u: sp[c] || 0 })).filter(x => x.u > x.b || (pace < 1 && x.u > x.b * pace + x.b * 0.1 && x.u > x.b * 0.3));
    if (!bad.length) return html;
    const card = `<div class="card bg-home" data-go="ledger"><b>🎯 預算提醒</b><span>${bad.slice(0, 3).map(x => `${catIcon('支出', x.c)} ${esc(x.c)} ${x.u > x.b ? `<b class="bad">超過 ${fmt(x.u - x.b)}</b>` : `已用 ${fmt(x.u / x.b * 100, 0)}%`}`).join('　')}</span><em>看預算 →</em></div>`;
    const at = html.indexOf('<div class="hg-pair">');
    return at < 0 ? html : html.slice(0, at) + card + html.slice(at);
  };
}

/* ---------- 事件 ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('#bgEdit,#bgFill,#bgFill9,[data-fx],#fxUndo'); if (!t) return;
  if (t.id === 'bgEdit') return bgEdit();
  if (t.id === 'bgFill' || t.id === 'bgFill9') {
    const k = +t.dataset.k; let n = 0;
    document.querySelectorAll('#modal [name^="bg_"]').forEach(i => { const a = +i.dataset.avg; if (a > 0) { i.value = Math.max(100, bgRound(a * k)); n++; } });
    return toast(n ? `填好 ${n} 個分類，可以再自己調整` : '還沒有近 3 個月的紀錄可以參考');
  }
  if (t.id === 'fxUndo') {
    const mk = S.fixedMark || {}; Object.keys(mk).forEach(k => { if (mk[k] === 'gone') delete mk[k]; }); S.fixedGone = {}; save(); render(); return toast('已復原，取消的項目會重新列出');
  }
  const mk = S.fixedMark = S.fixedMark || {}, k = t.dataset.k, a = t.dataset.fx;
  mk[k] = a;
  if (a === 'gone') { S.fixedGone = S.fixedGone || {}; S.fixedGone[k] = { name: t.dataset.n, mo: +t.dataset.mo, date: today() }; }
  save(); const y = scrollY; render(); scrollTo(0, y);
  toast(a === 'gone' ? `記下來了，一年省 ${fmt(+t.dataset.mo * 12)}` : a === 'keep' ? '好，標成需要' : '不再列出這一項');
});
if (current === 'ledger' || current === 'home') render();

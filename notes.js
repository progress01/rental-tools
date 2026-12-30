/* 住戶備註：送信登記、工作日誌共用。一戶一則，跟著門牌走；存在這台，有設定雲端就跟另一台同步。
   k＝n:門牌（備註表的一列，只在電腦改）、l:門牌|編號（加上去的一句話，一句一筆，所以不會被電腦的修改蓋掉）、d:社區（代管清冊裡的門牌，只有社區和門牌，沒有姓名電話；a＝清冊上的，x＝以前有、最新清冊沒有的，r＝清冊沒有、從催收表補的）、b:info（清冊上次更新）、g:編號（同一個聯絡人：姓名、電話）、m:門牌（這一戶屬於哪一個聯絡人；一戶一筆，兩台各加各的不會互相蓋掉，單獨的車位也可以）。 */
const NOTES = (() => {
  const BETA = /-beta/.test(location.pathname), KEY = 'rental-notes' + (BETA ? '-beta' : ''), SPACE = 'notes' + (BETA ? '-beta' : '');
  const ROLES = [['owner', '登記人'], ['agent', '包租代管'], ['user', '實際使用人']];
  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let N, idx = null, creds = () => null, changed = () => {}, busy = false, again = false, timer = 0, err = '';
  const load = () => { try { N = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { N = null; } N = Object.assign({ r: {}, rev: 0, url: '' }, N || {}); if (!N.gv) { N.gv = 1; N.rev = 0; } idx = null; }; // gv：舊版不認得 g:、m:，更新後要從頭再拿一次
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(N)); idx = null; return true; } catch (e) { err = '這台存不下了'; return false; } };
  load();
  addEventListener('storage', e => { if (e.key === KEY) { load(); changed(); } }); // 同一台開著兩個工具

  /* ---- 門牌 ---- */
  const norm = a => String(a == null ? '' : a).normalize('NFKC').replace(/\s+/g, '').replace(/台/g, '臺').toUpperCase().replace(/(\d)F/g, '$1樓');
  const short = a => norm(a).replace(/^[^市縣\d]{1,3}[市縣][^區鄉鎮市\d]{1,3}[區鄉鎮市]/, ''); // 拿掉縣市、行政區
  const keyOf = a => short(a);
  const TAIL = /(?:\d+巷)?(?:\d+弄)?\d+(?:之\d+)?號(?:之\d+)?(?:(?:地下)?\d+樓)?(?:之\d+)?(?:[A-Z]\d*(?![A-Z\d]))?/;
  const tailOf = k => { const m = k.match(TAIL); return m ? m[0] : ''; };
  const live = p => Object.keys(N.r).filter(k => k.startsWith(p) && !N.r[k].x);
  // 門牌 → 有哪些戶；清冊＋已經寫過備註的
  function index() {
    if (idx) return idx;
    const by = {}, info = {};
    live('d:').forEach(k => { const d = N.r[k].d; const add = (l, f) => (l || []).forEach(a => { if (!info[a] || !f) info[a] = { key: a, c: k.slice(2), s: d.s, ...f }; }); add(d.x, { gone: 1 }); add(d.r, { auto: 1 }); add(d.a); });
    [...live('n:'), ...live('l:')].forEach(k => { const n = N.r[k].d, a = n.a; if (!info[a]) info[a] = { key: a, c: n.c || '', s: '' }; });
    Object.values(info).forEach(x => { const t = tailOf(x.key); if (t) (by[t] = by[t] || []).push(x); });
    const grp = {}, of = {}; live('m:').sort().forEach(k => { const g = rec('g:' + N.r[k].d.g), a = k.slice(2); if (g) (of[a] = grp[N.r[k].d.g] = grp[N.r[k].d.g] || { id: N.r[k].d.g, n: g.n || '', p: g.p || '', a: [] }).a.push(a); });
    return idx = { by, info, of };
  }
  // 從一行字找是哪一戶：0 戶＝沒寫門牌或清冊沒有；1 戶＝就是它；好幾戶＝給他選
  function find(text) {
    const t = norm(text), out = [], I = index(), re = new RegExp(TAIL.source, 'g');
    const pre = (t.match(/^([^\d,，、站]{2,})站/) || [])[1] || t.split(/[\d,，、]/)[0]; // 開頭的站名，例如「新店機廠」
    for (const m of t.matchAll(re)) {
      let l = I.by[m[0]] || []; if (!l.length) continue;
      const road = (t.slice(0, m.index).match(/([^\d\s,，、站市縣區]{1,5}(?:路|街|大道)(?:\d+段)?)$/) || [])[1];
      const lim = f => { const y = l.filter(f); if (y.length) l = y; };
      if (road) lim(x => x.key.startsWith(road));
      lim(x => (x.c && t.includes(norm(x.c))) || (pre.length >= 2 && (norm(x.s).startsWith(pre) || norm(x.c).startsWith(pre))));
      l.forEach(x => { if (!out.includes(x)) out.push(x); });
    }
    return out;
  }

  /* ---- 讀寫 ---- */
  const rec = k => N.r[k] && !N.r[k].x ? N.r[k].d : null;
  // 給畫面看的一戶：備註表那一列，加上手機後來加的每一句。lk＝這次看到了哪幾句
  function join(a, lines) { const n = rec('n:' + a); if (!n && !lines.length) return null;
    const L = lines.map(k => N.r[k].d).sort((p, q) => p.at - q.at);
    return { ...(n || blank(a)), note: [(n || {}).note, ...L.map(x => x.t)].filter(Boolean).join('\n'), ten: (n && n.ten) || (L.map(x => x.ten).filter(Boolean).pop() || ''), lk: lines }; }
  const linesOf = a => live('l:' + a + '|');
  const get = a => join(keyOf(a), linesOf(keyOf(a)));
  function write(k, d, x) { load(); N.r[k] = { d: d || (N.r[k] || {}).d, mt: Math.max(Date.now(), ((N.r[k] || {}).mt || 0) + 1), sy: (N.r[k] || {}).sy, ...(x ? { x: 1 } : {}) }; save(); soon(); }
  const blank = a => ({ a: keyOf(a), c: (index().info[keyOf(a)] || {}).c || '', owner: {}, agent: {}, user: {}, note: '', ten: '' });
  // 改備註的字時，把當時看到的那幾句（seen）收進來；之後才傳到的不在裡面，會照樣留著
  const drop = seen => { (seen || []).forEach(k => { if (N.r[k]) N.r[k] = { ...N.r[k], x: 1, mt: Math.max(Date.now(), N.r[k].mt + 1) }; }); };
  function put(a, patch, seen) { load(); const k = 'n:' + keyOf(a); if (patch.note != null) { drop(seen); save(); } write(k, Object.assign(blank(a), rec(k) || {}, patch)); }
  function addLine(a, line, ten) { line = String(line || '').trim(); if (!line) return; const k = keyOf(a), d = new Date();
    write(`l:${k}|${d.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, { a: k, c: (index().info[k] || {}).c || '', t: `${d.getMonth() + 1}/${d.getDate()} ${line}`, at: d.getTime(), ten: ten || '' }); }
  const del = (a, seen) => { load(); drop(seen); save(); write('n:' + keyOf(a), blank(a), true); };
  const list = () => { const m = {}; live('n:').forEach(k => { m[k.slice(2)] = []; }); live('l:').forEach(k => { const a = N.r[k].d.a; (m[a] = m[a] || []).push(k); }); return Object.keys(m).map(a => join(a, m[a])).sort((p, q) => (p.c + p.a).localeCompare(q.c + q.a, 'zh-Hant', { numeric: true })); };
  const areas = () => live('d:').map(k => ({ c: k.slice(2), s: N.r[k].d.s, a: [...new Set([...N.r[k].d.a, ...(N.r[k].d.r || []), ...(N.r[k].d.x || [])])], n: N.r[k].d.a.length }));
  /* ---- 同一個聯絡人：自己設定哪幾戶是找同一個人 ---- */
  // 比對用的電話：拿掉 -、空格、括號，+886 換成 0；一格有好幾支就分開
  const tels = s => [...new Set((String(s || '').normalize('NFKC').replace(/(^|\D)\+?886[-\s]*(?:\(0\)|0)?/g, '$10').replace(/[()]/g, '').replace(/[ \t]*[-‐-―−.][ \t]*/g, '-').match(/0\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}(?!\d)/g) || []).map(x => x.replace(/\D/g, '')).filter(x => x.length >= 9))];
  const groupOf = a => index().of[keyOf(a)] || null;
  function ungroup(id) { load(); const at = Date.now(), off = k => { N.r[k] = { ...N.r[k], x: 1, mt: Math.max(at, N.r[k].mt + 1) }; }; live('m:').filter(k => N.r[k].d.g === id).forEach(off); if (rec('g:' + id)) off('g:' + id); save(); soon(); }
  // seen＝打開時看到的那幾戶：只動這次加的、拿掉的，另一台同時加的會留著。被搬走後剩不到 2 戶的舊組就拆開
  function setGroup(id, c, keys, seen) { load(); id = id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6); const at = Date.now(), from = new Set(); keys = uniq(keys.map(keyOf));
    setD('g:' + id, { n: c.n || '', p: c.p || '' }, at);
    keys.forEach(a => { const o = rec('m:' + a); if (o && o.g === id) return; if (o) from.add(o.g); setD('m:' + a, { g: id }, at); });
    (seen || []).forEach(a => { const o = rec('m:' + a); if (!keys.includes(a) && o && o.g === id) N.r['m:' + a] = { ...N.r['m:' + a], x: 1, mt: Math.max(at, N.r['m:' + a].mt + 1) }; });
    const ok = save(); from.forEach(g => { if (live('m:').filter(k => N.r[k].d.g === g).length < 2) ungroup(g); }); soon(); return ok; }
  const isEmpty = n => !n || (!n.note && ROLES.every(([r]) => !(n[r] || {}).n && !(n[r] || {}).p));
  // 電話：一格可以有好幾支；備註的字裡面寫到的電話也抓出來，可以直接撥
  const phonesIn = s => [...new Set((String(s || '').normalize('NFKC').match(/0\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}(?:#\d+)?/g) || []).map(x => x.trim()).filter(x => x.replace(/#.*/, '').replace(/\D/g, '').length >= 9))];
  function contacts(a) {
    const n = get(a), out = [], g = groupOf(a); if (g) { const l = phonesIn(g.p); (l.length ? l : tels(g.p)).forEach(p => out.push({ n: g.n, p, src: '同一個聯絡人' })); } if (!n) return out;
    ROLES.forEach(([r, nm]) => { const x = n[r] || {}; phonesIn(x.p).forEach(p => out.push({ n: x.n || '', p, src: nm })); });
    String(n.note || '').split('\n').forEach(l => phonesIn(l).forEach(p => out.push({ n: '', p, src: '備註：' + l.replace(p, '').trim().slice(0, 16) })));
    return out;
  }
  function html(a) { // 卡片上看的那一塊
    const n = get(a); if (isEmpty(n)) return '';
    const tel = p => phonesIn(p).join('、') || p || '';
    return `<div class="nbox">📇 ${ROLES.filter(([r]) => (n[r] || {}).n || (n[r] || {}).p).map(([r, nm]) => `<span><small>${nm}</small> <b>${E(n[r].n || '')}</b> ${E(tel(n[r].p))}</span>`).join('　')}${n.note ? `<div>${E(n.note).replace(/\n/g, '<br>')}</div>` : ''}</div>`;
  }

  /* ---- 代管清冊：只拿站點、社區、門牌三欄 ---- */
  function readBook(sheets) {
    for (const sh of sheets) for (let r = 0; r < Math.min(sh.rows.length, 20); r++) {
      const h = (sh.rows[r] || []).map(x => String(x == null ? '' : x).replace(/\s+/g, '')), i = h.indexOf('建物門牌'), c = h.findIndex(x => /^房舍|建案.*名稱|^社區/.test(x)), s = h.indexOf('站點');
      if (i < 0 || c < 0) continue;
      const m = {}, full = {}; let n = 0, dup = 0;
      sh.rows.slice(r + 1).forEach(row => { const a = row && keyOf(row[i]), cc = row && String(row[c] == null ? '' : row[c]).trim(); if (!a || !cc) return; if (full[a] && full[a] !== norm(row[i])) dup++; full[a] = norm(row[i]); const o = m[cc] = m[cc] || { s: s < 0 ? '' : String(row[s] || '').trim(), a: [] }; if (!o.a.includes(a)) { o.a.push(a); n++; } });
      return { m, n, dup, c: Object.keys(m).length };
    }
    return null;
  }
  // 放入新的清冊：新的加入，不見的不刪、只標「不在最新清冊」，備註不動
  function bookDiff(b) { const now = new Set(Object.values(b.m).flatMap(x => x.a)), had = new Set(live('d:').flatMap(k => N.r[k].d.a)); return { add: [...now].filter(a => !had.has(a)).length, gone: [...had].filter(a => !now.has(a)).length, first: !had.size }; }
  const uniq = l => [...new Set(l)];
  const setD = (k, d, at) => { const o = N.r[k]; if (!o || o.x || JSON.stringify(o.d) !== JSON.stringify(d)) N.r[k] = { d, mt: Math.max(at, ((o || {}).mt || 0) + 1), sy: (o || {}).sy }; };
  function takeBook(b) { load(); const at = Date.now(), now = new Set(Object.values(b.m).flatMap(x => x.a));
    new Set([...live('d:').map(k => k.slice(2)), ...Object.keys(b.m)]).forEach(c => { const k = 'd:' + c, o = rec(k) || { s: '', a: [] }, nw = b.m[c] || { s: o.s, a: [] };
      setD(k, { s: nw.s || o.s, a: nw.a, x: uniq([...(o.x || []), ...o.a]).filter(a => !now.has(a)), r: (o.r || []).filter(a => !now.has(a)) }, at); });
    setD('b:info', { at, n: b.n, c: b.c }, at); const ok = save(); soon(); return ok; }
  const bookInfo = () => rec('b:info');
  // 催收表上有、清冊沒有的房屋：先補進去。l＝[{ addr, base }]
  function fillDoors(l) { load(); const at = Date.now(), by = {}; let n = 0;
    l.forEach(o => { const a = keyOf(o.addr), i = index().info[a]; if (!tailOf(a) || (i && live('d:').some(k => k === 'd:' + i.c))) return; const b = norm(o.base).replace(/\(.*?\)/g, '') || '其他', c = live('d:').map(k => k.slice(2)).find(x => norm(x) === b || (b.length > 1 && (norm(x).includes(b) || b.includes(norm(x))))) || b; (by[c] = by[c] || []).push(a); n++; });
    for (const c in by) { const o = rec('d:' + c) || { s: '', a: [], x: [], r: [] }; setD('d:' + c, { ...o, r: uniq([...(o.r || []), ...by[c]]) }, at); }
    if (n) { save(); soon(); } return n; }

  /* ---- 選一戶：社區 → 門牌 ---- */
  function picker(box, onPick, opt = {}) {
    const A = areas(); let c = opt.c || (A[0] || {}).c || '';
    if (!A.length) { box.innerHTML = '<div class="hint">還沒有社區和門牌的資料。請在電腦的送信登記按「🏠 放入代管清冊」，放一次就好。</div>'; return; }
    box.innerHTML = `<div class="hint">哪個社區</div><select class="npC" style="width:100%;font-size:17px;padding:10px">${A.map(x => `<option ${x.c === c ? 'selected' : ''} value="${E(x.c)}">${E(x.c)}（${E(x.s)}）</option>`).join('')}</select><input class="npQ" placeholder="門牌，例：153 29" style="width:100%;margin:8px 0;font-size:17px"><div class="npL" style="display:flex;flex-direction:column;gap:6px;max-height:38vh;overflow:auto"></div>`;
    const sel = box.querySelector('.npC'), q = box.querySelector('.npQ'), L = box.querySelector('.npL');
    const draw = () => { const w = norm(q.value.replace(/[\s之-]+/g, ' ')).length ? q.value.normalize('NFKC').split(/[\s之-]+/).filter(Boolean).map(norm) : [], all = (A.find(x => x.c === sel.value) || { a: [] }).a.filter(a => { const nums = a.match(/\d+/g) || []; return w.every(t => /^\d+$/.test(t) ? nums.includes(t) : a.includes(t)); });
      L.innerHTML = all.slice(0, 60).map(a => `<button data-a="${E(a)}">${E(a)}${get(a) ? ' 📇' : ''}${(index().info[a] || {}).gone ? ' <small>不在最新清冊</small>' : ''}</button>`).join('') + (all.length > 60 ? `<div class="hint">還有 ${all.length - 60} 戶，打門牌數字找</div>` : all.length ? '' : '<div class="hint">找不到</div>');
      L.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { onPick(b.dataset.a); if (opt.stay) draw(); }); };
    sel.onchange = draw; q.oninput = draw; draw();
  }

  /* ---- 同步（雲端程式要第 2 版） ---- */
  async function call(c, op, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
    try { const j = await (await fetch(c.url, { method: 'POST', body: JSON.stringify({ key: c.key, space: SPACE, op, ...body }), redirect: 'follow', signal: ctl.signal })).json();
      if (!j.ok) throw new Error(j.err || '雲端回傳錯誤'); if (!(j.v >= 2) || j.space !== SPACE) throw new Error('雲端程式還是舊版，請先更新'); return j; } finally { clearTimeout(t); }
  }
  const dirty = () => Object.keys(N.r).filter(k => N.r[k].mt !== N.r[k].sy);
  function take(rs) { let ch = false; rs.forEach(r => { if (!/^[ndlbgm]:/.test(r.k)) return; const o = N.r[r.k]; if (o && o.mt > r.updatedAt) return; if (o && o.mt === r.updatedAt) { o.sy = o.mt; return; } N.r[r.k] = { d: r.data || (o || {}).d, mt: r.updatedAt, sy: r.updatedAt, ...(r.deleted ? { x: 1 } : {}) }; ch = true; }); return ch; }
  function soon() { clearTimeout(timer); timer = setTimeout(sync, 1500); }
  const rowV = (k, d) => k[0] === 'g' ? ['同一個聯絡人', '', '', [d.n, d.p].filter(Boolean).join(' '), '', ''] : k[0] === 'm' ? [k.slice(2), '', '', ((rec('g:' + d.g) || {}).n || ''), '設成同一個聯絡人', ''] : k[0] === 'b' ? ['代管清冊上次更新', new Date(d.at).toLocaleDateString('zh-TW'), '', '', `${d.c} 個社區、${d.n} 戶`, ''] : k[0] === 'd' ? [d.s + ' ' + k.slice(2), '', '', '', `代管清冊 ${d.a.length} 戶`, ''] : k[0] === 'l' ? [d.c + ' ' + d.a, '', '', '', d.t, '加一句話'] : [d.c + ' ' + d.a, ...ROLES.map(([r]) => [(d[r] || {}).n, (d[r] || {}).p].filter(Boolean).join(' ')), d.note, ''];
  async function sync() {
    const c = creds(); if (!c || !c.url) return false; if (busy) { again = true; return false; }
    busy = true; let ch = false, ok = false;
    try {
      load(); if (N.url !== c.url) { N.url = c.url; N.rev = 0; Object.values(N.r).forEach(x => { delete x.sy; }); save(); }
      const p = await call(c, 'pull', { since: N.rev }); load(); ch = take(p.records || []); N.rev = p.rev; save();
      const ks = dirty();
      for (let i = 0; i < ks.length; i += 100) {
        const part = ks.slice(i, i + 100), sent = part.map(k => N.r[k].mt);
        const r = await call(c, 'push', { records: part.map(k => N.r[k].x ? { k, updatedAt: N.r[k].mt, deleted: true } : { k, updatedAt: N.r[k].mt, data: N.r[k].d, view: { row: rowV(k, N.r[k].d) } }) });
        load(); part.forEach((k, j) => { if (N.r[k] && N.r[k].mt === sent[j]) N.r[k].sy = sent[j]; }); if (take(r.newer || [])) ch = true; save();
      }
      err = ''; ok = true;
    } catch (e) { err = e.name === 'AbortError' ? '雲端太久沒回應' : e.message; }
    busy = false; if (ch) changed(); if (again) { again = false; soon(); } return ok;
  }
  const clear = () => { try { localStorage.removeItem(KEY); } catch (e) {} load(); };
  return { ROLES, keyOf, find, get, put, addLine, del, list, areas, isEmpty, contacts, tels, groupOf, setGroup, ungroup, html, readBook, takeBook, bookDiff, bookInfo, fillDoors, picker, sync, clear, phonesIn, info: a => index().info[keyOf(a)], error: () => err, dirty: () => dirty().length, setup(o) { creds = o.creds; changed = o.changed; } };
})();

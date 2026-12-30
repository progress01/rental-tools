/* 住戶資料頁自己用的一份（送信登記、工作日誌用的是 notes.js，兩邊分開維護）。讀寫的是同一份資料，所以 notes.js 認得的寫法一律照舊：
   包租代管、實際使用人的第一位寫在 n: 的格子，聯絡人寫在 m:；格子放不下的（家屬、第二位…）才寫 t:，那邊看不到但不會弄丟。
   一戶一則，跟著門牌走；存在這台，有設定雲端就跟另一台同步。
   k＝n:門牌（備註表的一列，只在電腦改）、l:門牌|編號（加上去的一句話，一句一筆，所以不會被電腦的修改蓋掉）、d:社區（代管清冊裡的門牌，只有社區和門牌，沒有姓名電話；a＝清冊上的，x＝以前有、最新清冊沒有的，r＝清冊沒有、從催收表補的）、b:info（清冊上次更新）、g:編號（一個人：姓名、電話；to＝併到哪個人）、m:門牌（這一戶找哪個人；一戶一筆，兩台各加各的不會互相蓋掉，單獨的車位也可以）、q:甲~乙（他說這兩個不是同一人）、o:門牌（公司資料：當月催收表上的登記人、電話；換月就換，不能手改，n: 的內容不受影響）、w:社區|段（代管清冊上的登記人、電話，一段最多 200 戶）、t:門牌|人（格子放不下的身份，r 可以自己打、好幾個用、隔開）、h:門牌（自己新增的地址，清冊沒有）、c:門牌|編號（從這裡打的電話）。 */
const NOTES = (() => {
  const BETA = /-beta/.test(location.pathname), KEY = 'rental-notes' + (BETA ? '-beta' : ''), SPACE = 'notes' + (BETA ? '-beta' : '');
  const ROLES = [['owner', '登記人'], ['agent', '包租代管'], ['user', '實際使用人']];
  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let N, ver = 0, idx = null, creds = () => null, changed = () => {}, busy = false, again = false, timer = 0, err = '';
  let hold = 0, last = null;
  const load = () => { if (hold) return; try { N = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { N = null; } N = Object.assign({ r: {}, rev: 0, url: '' }, N || {}); idx = null; }; // rev3、url3＝這一頁自己拿到哪裡；rev、gr2 是 notes.js 的，不碰
  const save = () => { if (hold) { idx = null; ver++; return true; } try { localStorage.setItem(KEY, JSON.stringify(N)); idx = null; ver++; return true; } catch (e) { err = '這台存不下了'; return false; } };
  load();
  addEventListener('storage', e => { if (e.key === KEY) { load(); ver++; changed(); } }); // 同一台開著兩個工具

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
    live('h:').forEach(k => { const a = k.slice(2); if (!info[a]) info[a] = { key: a, c: '自己新增', s: '', own: 1 }; });
    live('t:').forEach(k => { const a = k.slice(2).split('|')[0]; if (!info[a]) info[a] = { key: a, c: '', s: '' }; });
    Object.values(info).forEach(x => { const t = tailOf(x.key); if (t) (by[t] = by[t] || []).push(x); });
    const grp = {}, of = {}; live('m:').sort().forEach(k => { const g = personOf(N.r[k].d.g), a = k.slice(2); if (g) (of[a] = grp[g.id] = grp[g.id] || { ...g, a: [] }).a.push(a); });
    // 公司資料：催收表（o:）和代管清冊（w:），比較新的那份為準；同一個人、新的那份沒電話就用另一份的
    const co = {}, ln = {}; live('w:').forEach(k => { const d = N.r[k].d; Object.keys(d.m).forEach(a => { const e = d.m[a], x = { n: e[0], p: e[1], t: e[3] || d.t, at: e[4] || d.at, ...(e[2] ? { pn: e[2] } : {}) }; if (!co[a] || co[a].at < x.at) co[a] = x; }); });
    live('o:').forEach(k => { const a = k.slice(2), o = N.r[k].d, w = co[a], [x, y] = !w || o.at >= w.at ? [o, w] : [w, o]; co[a] = y && !x.p && y.p && (!x.n || nmOf(x.n) === nmOf(y.n)) ? { ...x, p: y.p } : x; });
    live('l:').forEach(k => { const a = N.r[k].d.a; (ln[a] = ln[a] || []).push(k); });
    const calls = {}; live('c:').forEach(k => { const d = N.r[k].d; (calls[d.a] = calls[d.a] || []).push({ k, ...d }); });
    return idx = { calls, by, info, of, co, ln };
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
  function join(a, lines) { const n = rec('n:' + a); if (!n && !lines.length && !(links().H[a] || []).length) return null;
    const L = lines.map(k => N.r[k].d).sort((p, q) => p.at - q.at);
    const cell = r => { const e = r !== 'owner' && roleUse(a, r); return e ? { n: e.n, p: e.p, id: e.id } : r === 'owner' ? roleNow((n || {})[r]) : {}; };
    return { ...(n || blank(a)), ...Object.fromEntries(ROLES.map(([r]) => [r, cell(r)])), note: [(n || {}).note, ...L.map(x => x.t)].filter(Boolean).join('\n'), ten: (n && n.ten) || (L.map(x => x.ten).filter(Boolean).pop() || ''), lk: lines }; }
  const linesOf = a => (index().ln[a] || []).filter(k => N.r[k] && !N.r[k].x);
  const get = a => join(keyOf(a), linesOf(keyOf(a)));
  // 備註一句一句：以前整格寫的算一段（沒有 k），加上去的每一句可以單獨改
  const notesOf = a => { a = keyOf(a); const n = rec('n:' + a); return [...(n && n.note ? [{ t: n.note }] : []), ...linesOf(a).map(k => ({ k, t: N.r[k].d.t, at: N.r[k].d.at })).sort((p, q) => p.at - q.at)]; };
  const editNote = (a, k, t) => tx(() => { t = String(t || '').trim(); if (!k) put(a, { note: t }); else if (t) S1(k, { ...rec(k), t }); else X1(k); });
  // 一個動作包成一次：全部存好才算，也記得動了哪幾筆，可以復原
  function tx(f) { if (hold) return f(Date.now()); load(); const b = { ...N.r }; let r; hold++; try { r = f(Date.now()); } finally { hold--; idx = null; }
    if (!save()) { load(); return false; } last = Object.keys(N.r).filter(k => N.r[k] !== b[k]).map(k => [k, b[k], N.r[k].mt]); soon(); return r === undefined ? true : r; }
  function undo() { const l = last; if (!l) return false; const ok = tx(at => { l.forEach(([k, o, mt]) => { const c = N.r[k]; if (!c || c.mt !== mt) return; const m = { mt: Math.max(at, c.mt + 1), sy: c.sy, ...based(k, c) }; N.r[k] = o ? { d: o.d, ...(o.x ? { x: 1 } : {}), ...m } : { d: c.d, x: 1, ...m }; }); }); last = null; return ok; }
  // 備註表的一列手機電腦都會改：記著上次跟雲端一樣時的樣子（b），兩邊改不同格就都留
  const based = (k, o) => k[0] !== 'n' ? {} : { b: !o ? {} : o.mt === o.sy ? (o.x ? {} : o.d) : o.b || {} };
  function both(o, d) { const b = o.b, out = { ...d }; ROLES.forEach(([r]) => { if (sig(o.d[r] || {}) !== sig(b[r] || {}) || (o.d[r] || {}).id !== (b[r] || {}).id) out[r] = o.d[r]; }); if ((o.d.ten || '') !== (b.ten || '')) out.ten = o.d.ten;
    const [x, y, z] = [o.d.note || '', d.note || '', b.note || '']; out.note = x === z || x === y ? y : y === z ? x : uniq([...y.split('\n'), ...x.split('\n')]).join('\n'); return out; }
  function write(k, d, x) { load(); N.r[k] = { d: d || (N.r[k] || {}).d, mt: Math.max(Date.now(), ((N.r[k] || {}).mt || 0) + 1), sy: (N.r[k] || {}).sy, ...based(k, N.r[k]), ...(x ? { x: 1 } : {}) }; save(); soon(); }
  const blank = a => ({ a: keyOf(a), c: (index().info[keyOf(a)] || {}).c || '', owner: {}, agent: {}, user: {}, note: '', ten: '' });
  // 改備註的字時，把當時看到的那幾句（seen）收進來；之後才傳到的不在裡面，會照樣留著
  const drop = seen => { (seen || []).forEach(k => { if (N.r[k]) N.r[k] = { ...N.r[k], x: 1, mt: Math.max(Date.now(), N.r[k].mt + 1) }; }); };
  function put(a, patch, seen) { load(); patch = { ...patch }; ROLES.forEach(([r]) => { const x = patch[r]; if (!x) return; const p = x.id && personOf(x.id); patch[r] = p && p.n === (x.n || '') && p.p === (x.p || '') ? { n: p.n, p: p.p, id: p.id, v: sig(p) } : { n: x.n || '', p: x.p || '' }; }); const k = 'n:' + keyOf(a); if (patch.note != null) { drop(seen); save(); } write(k, Object.assign(blank(a), rec(k) || {}, patch)); }
  function addLine(a, line, ten) { line = String(line || '').trim(); if (!line) return; return tx(() => { const k = keyOf(a), d = new Date(); mark(k);
    write(`l:${k}|${d.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, { a: k, c: (index().info[k] || {}).c || '', t: `${d.getMonth() + 1}/${d.getDate()} ${line}`, at: d.getTime(), ten: (company(a) || {}).n || ten || '' }); }); }
  const del = (a, seen) => { load(); drop(seen); save(); write('n:' + keyOf(a), blank(a), true); };
  const list = () => { const m = {}; live('n:').forEach(k => { m[k.slice(2)] = []; }); live('l:').forEach(k => { const a = N.r[k].d.a; (m[a] = m[a] || []).push(k); }); return Object.keys(m).map(a => join(a, m[a])).sort((p, q) => (p.c + p.a).localeCompare(q.c + q.a, 'zh-Hant', { numeric: true })); };
  const areas = () => live('d:').map(k => ({ c: k.slice(2), s: N.r[k].d.s, a: [...new Set([...N.r[k].d.a, ...(N.r[k].d.r || []), ...(N.r[k].d.x || [])])], n: N.r[k].d.a.length }));
  /* ---- 同一個聯絡人：自己設定哪幾戶是找同一個人 ---- */
  // 比對用的電話：拿掉 -、空格、括號，+886 換成 0；一格有好幾支就分開
  const tels = s => [...new Set((String(s || '').normalize('NFKC').replace(/(^|\D)\+?886[-\s]*(?:\(0\)|0)?/g, '$10').replace(/[()]/g, '').replace(/[ \t]*[-‐-―−.][ \t]*/g, '-').match(/0\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}(?!\d)/g) || []).map(x => x.replace(/\D/g, '')).filter(x => x.length >= 9))];
  // 人只存一份（g:編號）。備註表的登記人／包租代管／實際使用人記著 id 指到他；格子裡同時留一份當時的字（v＝連結那時的樣子），
  // 所以舊版也看得到電話；舊版改了格子的字，跟 v 對不上，就當成另一個人留著給他選，不會自己併掉
  const nmOf = s => String(s || '').normalize('NFKC').replace(/\s+/g, '').toUpperCase(), sig = x => (x.n || '') + '|' + (x.p || '');
  const cid = (n, p) => { const s = nmOf(n) + '|' + (tels(p).sort().join() || nmOf(p)); let a = 2166136261, b = 5381; for (const c of s) { const x = c.codePointAt(0); a = Math.imul(a ^ x, 16777619); b = (Math.imul(b, 33) + x) | 0; } return 'h' + (a >>> 0).toString(36) + (b >>> 0).toString(36); }; // 兩台各自算，同一個人編號會一樣
  const follow = id => { let k = 0; while (id && k++ < 20) { const g = rec('g:' + id); if (!g) return null; if (!g.to) return id; id = g.to; } return null; }; // 併到別人的，跟著找到最後那個
  const personOf = id => { const f = follow(id), g = f && rec('g:' + f); return g ? { id: f, n: g.n || '', p: g.p || '' } : null; };
  const linked = x => x && x.id && x.v === sig(x) ? personOf(x.id) : null;
  const roleNow = x => { x = x || {}; const p = linked(x); return p ? { n: p.n, p: p.p, id: p.id, v: sig(p) } : x.n || x.p ? { n: x.n || '', p: x.p || '' } : {}; };
  const byContent = () => { const m = {}; live('g:').sort().forEach(k => { const g = N.r[k].d, c = cid(g.n, g.p); if (!g.to && !m[c]) m[c] = k.slice(2); }); return m; };
  const current = (n, p) => personOf(cid(n, p)); // 以前帶進來、後來改過電話的，用現在的
  const groupOf = a => index().of[keyOf(a)] || null;
  // 一戶的人、一個人的戶：備註表的格子（n:）＋聯絡人（m:）＋格子放不下的（t:）合起來
  const OLD = '以前手填的登記人', rolesOf = s => uniq(String(s || '').split(/[、,，]/).map(x => x.trim()).filter(Boolean));
  const cellId = (x, C) => x.id || C[cid(x.n, x.p)] || (rec('g:' + cid(x.n, x.p)) ? cid(x.n, x.p) + 'x' : cid(x.n, x.p));
  function links() {
    const I = index(); if (I.pp) return I.pp;
    const C = byContent(), P = {}, H = {}, mk = (id, n, p, real) => P[id] = P[id] || { id, n, p, real, main: [], uses: [], u: [] };
    live('g:').forEach(k => { const g = N.r[k].d; if (!g.to) mk(k.slice(2), g.n || '', g.p || '', true).u = g.u || []; });
    const at = (a, id) => { const l = H[a] = H[a] || []; let e = l.find(y => y.id === id); if (!e) l.push(e = { id, rs: [], at: 0 }); return e; }, add = (a, id, nm, r) => { const e = at(a, id); if (!e.rs.includes(nm)) { e.rs.push(nm); P[id].uses.push({ a, r, nm }); } return e; };
    live('n:').sort().forEach(k => { const a = k.slice(2), d = N.r[k].d; ROLES.forEach(([r, nm]) => { const x = roleNow(d[r]); if (!x.n && !x.p) return; if (r === 'owner' && company(a)) { if (!handOwner(a)) return; nm = OLD; } const id = cellId(x, C); mk(id, x.n, x.p, false); add(a, id, nm, r); }); });
    live('t:').sort().forEach(k => { const d = N.r[k].d, a = k.slice(2).split('|')[0], id = follow(d.g); if (id && P[id]) rolesOf(d.r || '聯絡人').forEach(nm => { const e = add(a, id, nm, 't'); e.t = 1; e.at = e.at || d.at || 0; }); });
    live('m:').sort().forEach(k => { const a = k.slice(2), id = follow(N.r[k].d.g); if (!id || !P[id]) return; const e = at(a, id); e.main = 1; P[id].main.push(a); if (!e.rs.length) e.rs.push('聯絡人'); });
    Object.values(P).forEach(x => { x.a = uniq([...x.main, ...x.uses.map(y => y.a)]); });
    Object.values(H).forEach(l => l.sort((x, y) => (y.main || 0) - (x.main || 0) || x.at - y.at));
    return I.pp = { P, H };
  }
  // 一戶的其他人（公司的登記人不在裡面）：[{ id, n, p, r:'身份', k:他共有幾戶 }]
  const peopleOf = a => (links().H[keyOf(a)] || []).map(e => { const p = links().P[e.id]; return { id: e.id, n: p.n, p: p.p, r: e.rs.join('、'), rs: e.rs, main: e.main, k: p.a.length }; });
  const person = id => links().P[id] || links().P[follow(id)] || null;
  const roleIn = (a, id) => (peopleOf(a).find(x => x.id === id) || { r: '' }).r;
  const persons = () => Object.values(links().P).map(x => ({ ...x })).sort((x, y) => (x.n || '～').localeCompare(y.n || '～', 'zh-Hant') || x.id.localeCompare(y.id));
  /* 加人、改身份、移出。手機電腦都可以 */
  const S1 = (k, d) => { setD(k, d, Date.now()); idx = null; }, X1 = k => { off(k, Date.now()); idx = null; };
  const keep = id => { const p = person(id); if (!p) return id; if (!rec('g:' + p.id)) S1('g:' + p.id, { n: p.n, p: p.p }); link(Date.now(), pc ? '' : p.id); idx = null; return p.id; };
  // 第一次在這一戶寫東西：記下現在的登記人，之後換人才知道要提醒
  const mark = a => { const c = company(a); if (c && c.n && !(get(a) || {}).ten && !tenantChanged(a)) put(a, { ten: c.n }); };
  const newPerson = (n, p) => tx(at => { const h = cid(n, p), id = byContent()[h] || (N.r['g:' + h] ? at.toString(36) + Math.random().toString(36).slice(2, 6) : h); S1('g:' + id, { ...(rec('g:' + id) || {}), n: n || '', p: p || '' }); return id; });
  // 他在這一戶的身份改成 r；'' ＝移出。包租代管、實際使用人優先放格子，工作日誌、送信登記才看得到
  function place(a, id, r) { let want = rolesOf(r); const n = rec('n:' + a), patch = {}, p = person(id), co = company(a);
    ROLES.forEach(([q, nm]) => { const x = roleNow((n || {})[q]), full = x.n || x.p, his = full && cellId(x, byContent()) === id, on = want.includes(nm) || (q === 'owner' && want.includes(OLD));
      if (on && (his || (!full && !(q === 'owner' && co)))) { want = want.filter(y => y !== nm && !(q === 'owner' && y === OLD)); if (!his) patch[q] = { n: p.n, p: p.p, id }; } else if (his && !on) patch[q] = {}; });
    if (Object.keys(patch).length) put(a, patch); const m = rec('m:' + a), main = m && follow(m.g) === id; if (main) want = want.filter(x => x !== '聯絡人');
    const old = rec(`t:${a}|${id}`); live(`t:${a}|`).forEach(k => { const g = k.split('|')[1]; if (follow(g) === id && (g !== id || !want.length)) X1(k); }); if (want.length) S1(`t:${a}|${id}`, { g: id, r: want.join('、'), at: (old || {}).at || Date.now() }); }
  // 掛一個人到一戶。他有兩戶以上時，送信登記會排在一起；那一戶本來就跟別人排在一起的不動
  function linkTo(a, id, r) { return tx(() => { a = keyOf(a); if (!index().info[a] && !index().co[a]) S1('h:' + a, {}); mark(a); id = keep(id); const was = rolesOf(roleIn(a, id)), mine = uniq([a, ...person(id).a]);
      place(a, id, uniq([...was, ...rolesOf(r)]).filter((x, i, l) => x !== '聯絡人' || l.length < 2).join('、') || '聯絡人');
      mine.forEach(x => { const g = groupOf(x); if (g && (g.id === id || mine.length < 2 || g.a.length > 1)) return; if (g && roleIn(x, g.id) === '聯絡人') S1(`t:${x}|${g.id}`, { g: g.id, r: '聯絡人', at: Date.now() }); S1('m:' + x, { g: id, ...((company(x) || {}).n ? { ten: (get(x) || {}).ten || company(x).n } : {}) }); });
      if (roleIn(a, id) === '聯絡人') place(a, id, '聯絡人'); return id; }); }
  function unlink(a, id) { return tx(() => { a = keyOf(a); place(a, id, ''); const m = rec('m:' + a); if (m && follow(m.g) === id) { X1('m:' + a); const nx = (links().H[a] || []).find(e => e.t); if (nx) S1('m:' + a, { ...m, g: nx.id }); } }); }
  const setRole = (a, id, r) => tx(() => { a = keyOf(a); mark(a); id = keep(id); place(a, id, r || '聯絡人'); });
  const addHouse = a => tx(() => { a = keyOf(a); if (!index().info[a] && !index().co[a]) S1('h:' + a, {}); return a; });
  /* 從這一頁打的電話：一戶一筆 */
  const addCall = (l, c) => tx(at => l.map(a => { const k = `c:${keyOf(a)}|${at.toString(36)}${Math.random().toString(36).slice(2, 5)}`; S1(k, { a: keyOf(a), at, ...c }); return k; }));
  const setCall = (k, c) => tx(() => { if (rec(k)) S1(k, { ...rec(k), ...c }); }), delCall = k => tx(() => { if (rec(k)) X1(k); }), callsOf = a => index().calls[keyOf(a)] || [];
  // 可能是同一個人：電話相同名字不同、名字相同電話不同。只列出來，不會自己併
  const pairKey = (a, b) => 'q:' + [a, b].sort().join('~');
  function doubts() { const P = persons(), out = [], seen = new Set(), by = {}; const add = (x, y, why) => { const k = pairKey(x.id, y.id); if (x.id === y.id || seen.has(k) || rec(k)) return; seen.add(k); out.push({ a: x, b: y, why }); };
    P.forEach(x => { x.t = tels(x.p); x.t.forEach(t => (by['t' + t] = by['t' + t] || []).push(x)); if (nmOf(x.n).length > 1) (by['n' + nmOf(x.n)] = by['n' + nmOf(x.n)] || []).push(x); });
    Object.keys(by).sort().reverse().forEach(k => by[k].slice(1).forEach(y => add(by[k][0], y, nmOf(by[k][0].n) === nmOf(y.n) ? (k[0] === 't' ? '姓名相同，電話有一支一樣' : '姓名相同，電話不同') : '電話相同，姓名不同'))); return out; }
  const notSame = (a, b) => write(pairKey(a, b), { at: Date.now() });
  // 把還沒存的人存成一份，備註表裡內容一樣的格子都指過去（只在電腦做）
  const real = per => keep(per.id);
  function link(at, only) { const C = byContent(); let ch = false; // only＝手機：只動這個人的格子
    live('n:').forEach(k => { const d = N.r[k].d, nw = { ...d }; ROLES.forEach(([r]) => { const x = roleNow(d[r]); if (!x.n && !x.p) return; const id = x.id || C[cid(x.n, x.p)]; if (only && id !== only) return; nw[r] = id ? { ...(({ n, p }) => ({ n, p }))(personOf(id)), id, v: sig(personOf(id)) } : { n: x.n, p: x.p }; });
      if (ROLES.some(([r]) => JSON.stringify(nw[r]) !== JSON.stringify(d[r]) && ((d[r] || {}).n || (d[r] || {}).p))) { setD(k, nw, at); ch = true; } });
    return ch; }
  let pc = false; // 只有電腦會改備註表那幾列
  const settle = () => { load(); if (pc && link(Date.now())) { save(); return true; } return false; }; // 人改了電話，備註表格子裡那一份跟著更新
  function editPerson(per, c) { return tx(at => { const id = keep(per.id); S1('g:' + id, { ...(rec('g:' + id) || {}), n: c.n || '', p: c.p || '' }); link(at, pc ? '' : id); return id; }); }
  function merge(stay, gone, c) { return tx(at => { const a = real(stay), b = real(gone); if (a === b) return a; const u = uniq([...((rec('g:' + a) || {}).u || []), ...((rec('g:' + b) || {}).u || [])]);
    S1('g:' + a, { ...rec('g:' + a), n: c.n || '', p: c.p || '', ...(u.length ? { u } : {}) }); S1('g:' + b, { ...rec('g:' + b), to: a }); link(at, pc ? '' : a); return a; }); }
  // 整張表改一格。這個人有好幾戶時由畫面先問：all＝每一戶都改；不然只有這一戶換人
  const roleUse = (a, r) => { a = keyOf(a); const nm = (ROLES.find(x => x[0] === r) || [])[1], e = (links().H[a] || []).filter(x => x.rs.includes(nm)).sort((x, y) => (links().P[y.id].uses.some(z => z.a === a && z.r === r) ? 1 : 0) - (links().P[x.id].uses.some(z => z.a === a && z.r === r) ? 1 : 0))[0]; return e ? { ...links().P[e.id] } : null; };
  function putRole(a, r, c, all) { return tx(() => { a = keyOf(a); const per = roleUse(a, r), nm = (ROLES.find(x => x[0] === r) || [])[1]; if (all && per && (c.n || c.p)) return editPerson(per, c); mark(a);
    if (per) { const e = peopleOf(a).find(x => x.id === per.id), left = e.rs.filter(x => x !== nm); if (left.length || e.main) place(a, per.id, left.join('、') || '聯絡人'); else unlink(a, per.id); }
    if (c.n || c.p) put(a, { [r]: { n: c.n || '', p: c.p || '' } }); }); }
  // seen＝打開時看到的那幾戶：只動這次加的、拿掉的，另一台同時加的會留著
  function setGroup(id, c, keys, seen) { return tx(at => { const n = c.n || '', p = c.p || ''; keys = uniq(keys.map(keyOf));
    if (id) keep(id); else { const h = cid(n, p); id = byContent()[h] || (N.r['g:' + h] ? Date.now().toString(36) + Math.random().toString(36).slice(2, 6) : h); }
    setD('g:' + id, { ...(rec('g:' + id) || {}), n, p, ...(c.u ? { u: c.u } : {}) }, at);
    keys.forEach(a => { const o = rec('m:' + a); if (!o || follow(o.g) !== id) setD('m:' + a, { g: id, ...((company(a) || {}).n ? { ten: company(a).n } : {}) }, at); });
    (seen || []).forEach(a => { const o = rec('m:' + a); if (!keys.includes(a) && o && follow(o.g) === id) off('m:' + a, at); });
    link(at, pc ? '' : id); return id; }); }
  const off = (k, at) => { N.r[k] = { ...N.r[k], x: 1, mt: Math.max(at, N.r[k].mt + 1) }; };
  function ungroup(id) { load(); const at = Date.now(); live('m:').filter(k => follow(N.r[k].d.g) === id).forEach(k => off(k, at)); save(); soon(); } // 人還在，只是不管這幾戶
  function delPerson(id) { return tx(() => { const p = person(id); if (!p) return false; keep(p.id); person(id).a.forEach(a => unlink(a, p.id)); if (rec('g:' + p.id)) X1('g:' + p.id); }); } // 從每一戶移出，再刪掉這個人
  // 工作日誌的住戶通訊錄（門牌＋名字＋電話）。l＝[{ n, p, keys:[門牌對到的戶], u }]；已經有聯絡人的戶不換，留在 u 給他看
  const bookLeft = l => { const C = byContent(); return l.filter(x => !N.r['g:' + cid(x.n, x.p)] && !C[cid(x.n, x.p)]); };
  function takeContacts(l) { return tx(at => { let hung = 0; bookLeft(l).forEach(x => { const id = cid(x.n, x.p), one = x.keys.length === 1 && !(rec('m:' + x.keys[0]) && personOf(rec('m:' + x.keys[0]).g)); setD('g:' + id, { n: x.n, p: x.p }, at); if (one) { setD('m:' + x.keys[0], { g: id }, at); hung++; } else setD('g:' + id, { n: x.n, p: x.p, u: [x.u] }, at); });
    // 同一個人在通訊錄有好幾戶
    l.forEach(x => { const id = byContent()[cid(x.n, x.p)]; if (!id) return; const k = x.keys.length === 1 && x.keys[0], o = k && rec('m:' + k); if (k && !o) { setD('m:' + k, { g: id }, at); hung++; } else if (!(k && follow(o.g) === id)) { const g = rec('g:' + id); if (!(g.u || []).includes(x.u)) setD('g:' + id, { ...g, u: [...(g.u || []), x.u] }, at); } });
    if (pc) link(at); return hung; }); }
  /* ---- 公司資料：登記人、電話跟著當月催收表和代管清冊走，後面的（包租代管、實際使用人、備註、聯絡人）綁門牌 ---- */
  const company = a => index().co[keyOf(a)] || null; // { n, p, t:哪個月的表, at, pn:上一位登記人 }
  // l＝當月名單。沒在名單上的不動，留著上次的；月份用 at 比，舊月份蓋不掉新的
  function takeOwners(l, t, at) { load(); let ch = false; const seen = new Set();
    l.forEach(o => { const a = keyOf(o.addr), k = 'o:' + a, own = rec(k), old = company(a); if (!a || seen.has(a) || (own && own.at > at)) return; seen.add(a);
      const n = String(o.tenant || '').trim(), pn = old && old.n && n && nmOf(old.n) !== nmOf(n) ? old.n : (old || {}).pn, d = { n, p: (o.phones || []).join('、'), t: String(t || '').replace(/催收.*$/, ''), at, ...(pn ? { pn } : {}) };
      if (!own || own.at !== at || own.n !== d.n || own.p !== d.p || own.t !== d.t) { setD(k, d, at); ch = true; } });
    if (ch) { save(); soon(); } return ch; }
  // 登記人換了、還沒確認過：回傳 { from, to }。綁在這一戶的東西都還在，只是請他看一下。now＝沒有公司資料時，用這台名單上的名字
  function tenantChanged(a, now) { a = keyOf(a); const c = company(a), to = (c && c.n) || now; if (!to) return null; const m = rec('m:' + a), n = get(a); if (!m && isEmpty(n) && !(links().H[a] || []).length) return null;
    const base = [n && n.ten, m && m.ten].filter(Boolean), from = base.length ? base.find(x => nmOf(x) !== nmOf(to)) : c && c.pn && nmOf(c.pn) !== nmOf(to) ? c.pn : ''; return from ? { from, to } : null; }
  const tenantOk = (a, to) => tx(() => { a = keyOf(a); const m = rec('m:' + a); if (m) S1('m:' + a, { ...m, ten: to }); if (get(a)) put(a, { ten: to }); });
  // 手填的登記人和公司的不一樣：留著給他看
  const handOwner = a => { const c = company(a), n = rec('n:' + keyOf(a)), o = n && roleNow(n.owner); return c && o && (o.n || o.p) && cid(o.n, o.p) !== cid(c.n, c.p) && !(nmOf(o.n) === nmOf(c.n) && tels(o.p).every(x => tels(c.p).includes(x))) ? o : null; };
  // 備註表的一列。填了東西（或有聯絡人）才算「有備註」；其他的戶搜尋得到，直接在那一列填
  const rowOf = a => { const x = get(a); return x ? { ...x, c: x.c || (index().info[a] || {}).c || '' } : { ...blank(a), lk: [], bare: 1 }; };
  const noted = () => uniq([...list().filter(x => !isEmpty(x)).map(x => x.a), ...Object.keys(links().H)]);
  /* ---- 找戶：送信登記、住戶資料用同一套。ros＝這個月名單 { 門牌: 那一戶 }，加上清冊的門牌 ---- */
  function finder(ros) {
    const role = peopleOf, own = a => ros[a] ? ros[a].phones || [] : [(company(a) || {}).p].filter(Boolean);
    const keys = uniq([...Object.keys(ros), ...Object.keys(index().co), ...Object.keys(index().info), ...live('m:').map(k => k.slice(2))]), memo = {};
    const D = a => memo[a] = memo[a] || (() => { const o = ros[a] || {}, g = groupOf(a), R = role(a), t = new Set([...own(a), ...R.map(x => x.p), g ? g.p : ''].flatMap(tels)), ns = [o.tenant || (company(a) || {}).n, ...R.map(x => x.n), g ? g.n : ''].filter(Boolean).map(nmOf); const nt = notesOf(a).map(x => x.t).join('\n'); tels(nt).forEach(x => t.add(x)); return { t, ns, nums: a.match(/\d+/g) || [], hay: nmOf(nt).replace(/台/g, '臺') + ' ' + nmOf(a + (o.base || '') + (index().info[a] || { c: '' }).c + (index().info[a] || { s: '' }).s).replace(/台/g, '臺') + ' ' + ns.join(' ').replace(/台/g, '臺') }; })();
    // 數字：門牌要整個一樣（打 6 不會跑出 16），或是電話裡有（3 碼以上；有沒有打 - 都可以）；其他字：姓名、社區、門牌有包含
    const words = q => { const s = String(q || '').normalize('NFKC').toUpperCase().replace(/台/g, '臺'), whole = tels(s); return whole.length && !s.replace(/[-\d\s()+.#]/g, '') ? whole : s.split(/[\s,，、]+/).map(w => /^[\d-]+$/.test(w) && w.replace(/-/g, '').length >= 5 ? w.replace(/-/g, '') : w).filter(Boolean); };
    const hit = (a, w) => { const x = D(a); return w.every(v => /^\d+$/.test(v) ? x.nums.includes(v) || (v.length > 2 && [...x.t].some(t => t.includes(v))) : /^\d+(-\d+)+$/.test(v) ? v.split('-').every(y => x.nums.includes(y)) : x.hay.includes(v)); };
    // 可能是同一個人：電話相同的在前，再來是姓名相同的
    const like = (on, p) => { const T = new Set([...[...on].flatMap(a => [...D(a).t]), ...tels(p)]), M = new Set([...on].flatMap(a => D(a).ns).filter(x => x.length > 1)); const l = keys.filter(a => !on.has(a)).map(a => [a, [...D(a).t].some(t => T.has(t)) ? '電話相同' : D(a).ns.some(x => M.has(x)) ? '姓名相同' : '']).filter(x => x[1]); return [...l.filter(x => x[1] === '電話相同'), ...l.filter(x => x[1] !== '電話相同')]; };
    const people = on => { const out = [], add = (n, p) => { const x = { n: n || '', p: p || '' }; if ((x.n || x.p) && !out.some(y => y.n === x.n && y.p === x.p)) out.push(x); }; on.forEach(a => { const g = groupOf(a); if (g) add(g.n, g.p); }); on.forEach(a => { role(a).forEach(x => add(x.n, x.p)); if (ros[a]) add(ros[a].tenant, own(a)[0]); }); return out; };
    // 打字找：電話、姓名相同之類的排序由各畫面決定，這裡照社區、門牌排
    const cOf = a => (index().info[a] || {}).c || (ros[a] || {}).base || '其他'; let sorted = false;
    const search = q => { const w = words(q); if (!w.length) return []; if (!sorted) { sorted = true; keys.sort((a, b) => cOf(a).localeCompare(cOf(b), 'zh-Hant') || a.localeCompare(b, 'zh-Hant', { numeric: true })); } return keys.filter(a => hit(a, w)); };
    return { keys, words, hit, like, people, search, cOf };
  }
  /* 先打字，再用「有符合的社區」縮小。st＝{ c 選了哪個社區, q }；換了字、那個社區沒有符合的就自動取消 */
  function narrow(st, l, F) { const by = {}, mx = innerWidth < 600 ? 8 : 16; l.forEach(a => { const c = F.cOf(a); by[c] = (by[c] || 0) + 1; }); if (st.c && !by[st.c]) st.c = ''; const cs = Object.keys(by).sort((a, b) => by[b] - by[a]);
    return { l: st.c ? l.filter(a => F.cOf(a) === st.c) : l, html: cs.length < 2 && !st.c ? '' : `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">${cs.slice(0, mx).map(c => `<button type="button" class="chip ${st.c === c ? 'on sel' : ''}" data-ac="${E(c)}">${st.c === c ? '✓ ' : ''}${E(c)} ${by[c]}</button>`).join('')}${cs.length > mx ? `<span class="hint">還有 ${cs.length - mx} 個社區，再多打一點</span>` : ''}</div>` }; }
  const bindNarrow = (box, st, draw) => box.querySelectorAll('[data-ac]').forEach(b => b.onclick = () => { st.c = st.c === b.dataset.ac ? '' : b.dataset.ac; draw(); });
  const brief = a => { const c = company(a); return [(index().info[a] || {}).c, c && c.n].filter(Boolean).join('　'); };
  const isEmpty = n => !n || (!n.note && ROLES.every(([r]) => !(n[r] || {}).n && !(n[r] || {}).p));
  // 電話：一格可以有好幾支；備註的字裡面寫到的電話也抓出來，可以直接撥
  const phonesIn = s => [...new Set((String(s || '').normalize('NFKC').match(/0\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}(?:#\d+)?/g) || []).map(x => x.trim()).filter(x => x.replace(/#.*/, '').replace(/\D/g, '').length >= 9))];
  /* ---- 代管清冊：只拿站點、社區、門牌三欄 ---- */
  function readBook(sheets) {
    for (const sh of sheets) for (let r = 0; r < Math.min(sh.rows.length, 20); r++) {
      const h = (sh.rows[r] || []).map(x => String(x == null ? '' : x).replace(/\s+/g, '')), i = h.indexOf('建物門牌'), c = h.findIndex(x => /^房舍|建案.*名稱|^社區/.test(x)), s = h.indexOf('站點');
      if (i < 0 || c < 0) continue;
      const tn = h.indexOf('承租人'), tp = h.indexOf('連絡電話'), o = {}; const m = {}, full = {}; let n = 0, dup = 0;
      sh.rows.slice(r + 1).forEach(row => { const a = row && keyOf(row[i]), cc = row && String(row[c] == null ? '' : row[c]).trim(); if (!a || !cc) return; if (full[a] && full[a] !== norm(row[i])) dup++; full[a] = norm(row[i]); const x = m[cc] = m[cc] || { s: s < 0 ? '' : String(row[s] || '').trim(), a: [] }, tx = i => i < 0 || row[i] == null ? '' : String(row[i]).trim(); if (!x.a.includes(a)) { x.a.push(a); n++; } if (!o[a] && (tx(tn) || tx(tp))) o[a] = [tx(tn), tx(tp).split(/\s*\n\s*/).filter(Boolean).join('、')]; });
      return { m, n, dup, c: Object.keys(m).length, o, on: Object.values(o).filter(x => x[0]).length, op: Object.values(o).filter(x => x[1]).length };
    }
    return null;
  }
  // 放入新的清冊：新的加入，不見的不刪、只標「不在最新清冊」，備註不動
  function bookDiff(b) { const now = new Set(Object.values(b.m).flatMap(x => x.a)), had = new Set(live('d:').flatMap(k => N.r[k].d.a)); return { add: [...now].filter(a => !had.has(a)).length, gone: [...had].filter(a => !now.has(a)).length, first: !had.size }; }
  const uniq = l => [...new Set(l)];
  const setD = (k, d, at) => { const o = N.r[k]; if (!o || o.x || JSON.stringify(o.d) !== JSON.stringify(d)) N.r[k] = { d, mt: Math.max(at, ((o || {}).mt || 0) + 1), sy: (o || {}).sy, ...based(k, o) }; };
  // 清冊的日期：檔名有寫（2026-12-27）就用檔名的，不然用檔案時間。這樣舊清冊不會蓋掉比較新的催收表
  const bookAt = f => { const m = String((f || {}).name || '').match(/(20\d\d)[-_.年]?(\d\d)[-_.月]?(\d\d)/), t = m ? new Date(+m[1], m[2] - 1, +m[3]).getTime() : (f || {}).lastModified; return t && t <= Date.now() ? t : Date.now(); };
  function takeTenants(b, at) { if (!b.o) return; const by = {}, now = Date.now(), D = new Date(at), t = `代管清冊 ${D.getMonth() + 1}/${D.getDate()}`, old = {};
    live('w:').forEach(k => { const d = N.r[k].d; Object.keys(d.m).forEach(a => { const e = d.m[a]; old[a] = [e[0], e[1], e[2] || '', e[3] || d.t, e[4] || d.at, k.slice(2).split('|')[0]]; }); });
    const put1 = (c, a, e) => (by[c] = by[c] || []).push([a, e]);
    Object.keys(b.m).forEach(c => b.m[c].a.forEach(a => { const e = b.o[a], o = old[a]; delete old[a]; if (o && o[4] > at) return put1(c, a, o.slice(0, 5)); if (!e) return o && put1(c, a, o.slice(0, 5)); // 清冊這次空白的，留著上次的並標日期
      const c0 = company(a), pn = c0 && c0.at <= at && c0.n && e[0] && nmOf(c0.n) !== nmOf(e[0]) ? c0.n : (c0 || {}).pn || ''; put1(c, a, pn ? [e[0], e[1], pn] : e); }));
    Object.keys(old).forEach(a => put1(old[a][5], a, old[a].slice(0, 5)));
    const keep = new Set(); Object.keys(by).forEach(c => { for (let i = 0; i < by[c].length; i += 200) { const k = `w:${c}|${i / 200}`; keep.add(k); setD(k, { t, at, m: Object.fromEntries(by[c].slice(i, i + 200)) }, now); } });
    live('w:').forEach(k => { if (!keep.has(k)) N.r[k] = { ...N.r[k], x: 1, mt: Math.max(now, N.r[k].mt + 1) }; }); }
  function takeBook(b, date) { load(); takeTenants(b, date || Date.now()); const at = Date.now(), now = new Set(Object.values(b.m).flatMap(x => x.a));
    new Set([...live('d:').map(k => k.slice(2)), ...Object.keys(b.m)]).forEach(c => { const k = 'd:' + c, o = rec(k) || { s: '', a: [] }, nw = b.m[c] || { s: o.s, a: [] };
      setD(k, { s: nw.s || o.s, a: nw.a, x: uniq([...(o.x || []), ...o.a]).filter(a => !now.has(a)), r: (o.r || []).filter(a => !now.has(a)) }, at); });
    setD('b:info', { at, n: b.n, c: b.c }, at); const ok = save(); soon(); return ok; }
  const bookInfo = () => rec('b:info');
  // 催收表上有、清冊沒有的房屋：先補進去。l＝[{ addr, base }]
  function fillDoors(l) { load(); const at = Date.now(), by = {}; let n = 0;
    l.forEach(o => { const a = keyOf(o.addr), i = index().info[a]; if (!tailOf(a) || (i && live('d:').some(k => k === 'd:' + i.c))) return; const b = norm(o.base).replace(/\(.*?\)/g, '') || '其他', c = live('d:').map(k => k.slice(2)).find(x => norm(x) === b || (b.length > 1 && (norm(x).includes(b) || b.includes(norm(x))))) || b; (by[c] = by[c] || []).push(a); n++; });
    for (const c in by) { const o = rec('d:' + c) || { s: '', a: [], x: [], r: [] }; setD('d:' + c, { ...o, r: uniq([...(o.r || []), ...by[c]]) }, at); }
    if (n) { save(); soon(); } return n; }

  /* ---- 同步（雲端程式要第 2 版） ---- */
  async function call(c, op, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
    try { const j = await (await fetch(c.url, { method: 'POST', body: JSON.stringify({ key: c.key, space: SPACE, op, ...body }), redirect: 'follow', signal: ctl.signal })).json();
      if (!j.ok) throw new Error(j.err || '雲端回傳錯誤'); if (!(j.v >= 2) || j.space !== SPACE) throw new Error('雲端程式還是舊版，請先更新'); return j; } finally { clearTimeout(t); }
  }
  const dirty = () => Object.keys(N.r).filter(k => N.r[k].mt !== N.r[k].sy);
  function take(rs) { let ch = false; rs.forEach(r => { if (!/^[ndlbgmqowthc]:/.test(r.k)) return; const o = N.r[r.k]; if (o && r.k[0] === 'n' && o.b && o.mt !== o.sy && !o.x && !r.deleted && r.data && o.mt !== r.updatedAt) { N.r[r.k] = { d: both(o, r.data), mt: Math.max(o.mt, r.updatedAt) + 1, sy: r.updatedAt, b: r.data }; ch = true; return; } if (o && o.mt > r.updatedAt) return; if (o && o.mt === r.updatedAt) { o.sy = o.mt; return; } N.r[r.k] = { d: r.data || (o || {}).d, mt: r.updatedAt, sy: r.updatedAt, ...(r.deleted ? { x: 1 } : {}) }; ch = true; }); return ch; }
  function soon() { if (hold) return; const c = creds(); if (!c || !c.url) return; clearTimeout(timer); timer = setTimeout(sync, 1500); }
  const rowV = (k, d) => k[0] === 't' ? [k.slice(2).split('|')[0], '', '', (personOf(d.g) || {}).n || '', d.r, ''] : k[0] === 'h' ? [k.slice(2), '', '', '', '自己新增的地址', ''] : k[0] === 'c' ? [d.a, '', '', d.n || '', ['電話', d.p, d.res].filter(Boolean).join(' '), new Date(d.at).toLocaleDateString('zh-TW')] : k[0] === 'g' ? ['聯絡人：' + (d.n || ''), '', '', '', d.p || '', d.to ? '已併到' + ((rec('g:' + d.to) || {}).n || '另一位') : '聯絡人'] : k[0] === 'q' ? ['（標記過不是同一人）', '', '', '', '', ''] : k[0] === 'w' ? [k.slice(2).split('|')[0] + ' 登記人', '', '', '', Object.keys(d.m).length + ' 戶', d.t] : k[0] === 'o' ? [k.slice(2), [d.n, d.p].filter(Boolean).join(' '), '', '', '', '公司資料 ' + d.t] : k[0] === 'm' ? [k.slice(2), '', '', (personOf(d.g) || {}).n || '', '這一戶的聯絡人', ''] : k[0] === 'b' ? ['代管清冊上次更新', new Date(d.at).toLocaleDateString('zh-TW'), '', '', `${d.c} 個社區、${d.n} 戶`, ''] : k[0] === 'd' ? [d.s + ' ' + k.slice(2), '', '', '', `代管清冊 ${d.a.length} 戶`, ''] : k[0] === 'l' ? [d.c + ' ' + d.a, '', '', '', d.t, '加一句話'] : [d.c + ' ' + d.a, ...ROLES.map(([r]) => [(d[r] || {}).n, (d[r] || {}).p].filter(Boolean).join(' ')), d.note, ''];
  async function sync() {
    const c = creds(); if (!c || !c.url) return false; if (busy) { again = true; return false; }
    busy = true; let ch = false, ok = false;
    try {
      load(); if (N.url3 !== c.url) { N.url3 = c.url; N.rev3 = 0; } if (N.url !== c.url) { N.url = c.url; N.rev = N.gr2 = 0; Object.values(N.r).forEach(x => { delete x.sy; }); save(); }
      const p = await call(c, 'pull', { since: N.rev3 || 0 }); load(); ch = take(p.records || []); N.rev3 = p.rev; save();
      const ks = dirty();
      for (let i = 0; i < ks.length; i += 100) {
        const part = ks.slice(i, i + 100), sent = part.map(k => N.r[k].mt);
        const r = await call(c, 'push', { records: part.map(k => N.r[k].x ? { k, updatedAt: N.r[k].mt, deleted: true } : { k, updatedAt: N.r[k].mt, data: N.r[k].d, view: { row: rowV(k, N.r[k].d) } }) });
        load(); part.forEach((k, j) => { if (N.r[k] && N.r[k].mt === sent[j]) N.r[k].sy = sent[j]; }); if (take(r.newer || [])) ch = true; save();
      }
      err = ''; ok = true; if (settle()) { ch = true; again = true; }
    } catch (e) { err = e.name === 'AbortError' ? '雲端太久沒回應' : e.message; }
    busy = false; if (ch) changed(); if (again) { again = false; soon(); } return ok;
  }
  const clear = () => { try { localStorage.removeItem(KEY); } catch (e) {} load(); };
  return { peopleOf, person, roleIn, rolesOf, linkTo, unlink, setRole, newPerson, addHouse, notesOf, editNote, addCall, setCall, delCall, callsOf, tx, undo, nmOf, ROLES, keyOf, find, get, put, addLine, del, list, areas, isEmpty, tels, groupOf, setGroup, ungroup, persons, doubts, notSame, editPerson, merge, roleUse, putRole, delPerson, bookLeft, takeContacts, ver: () => ver, current, company, takeOwners, tenantChanged, tenantOk, handOwner, noted, rowOf, finder, narrow, bindNarrow, brief, readBook, takeBook, bookAt, bookDiff, bookInfo, fillDoors, sync, clear, phonesIn, info: a => index().info[keyOf(a)], error: () => err, dirty: () => dirty().length, setup(o) { creds = o.creds; changed = o.changed; pc = !!o.pc; } };
})();

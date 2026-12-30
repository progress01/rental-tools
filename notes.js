/* 住戶備註：送信登記、工作日誌共用。一戶一則，跟著門牌走；存在這台，有設定雲端就跟另一台同步。
   k＝n:門牌（備註表的一列，只在電腦改）、l:門牌|編號（加上去的一句話，一句一筆，所以不會被電腦的修改蓋掉）、d:社區（代管清冊裡的門牌，只有社區和門牌，沒有姓名電話；a＝清冊上的，x＝以前有、最新清冊沒有的，r＝清冊沒有、從催收表補的）、b:info（清冊上次更新）、g:編號（一個人：姓名、電話；to＝併到哪個人）、m:門牌（這一戶找哪個人；一戶一筆，兩台各加各的不會互相蓋掉，單獨的車位也可以）、q:甲~乙（他說這兩個不是同一人）、o:門牌（公司資料：當月催收表上的登記人、電話；換月就換，不能手改，n: 的內容不受影響）、w:社區|段（代管清冊上的登記人、電話，一段最多 200 戶）。 */
const NOTES = (() => {
  const BETA = /-beta/.test(location.pathname), KEY = 'rental-notes' + (BETA ? '-beta' : ''), SPACE = 'notes' + (BETA ? '-beta' : '');
  const ROLES = [['owner', '登記人'], ['agent', '包租代管'], ['user', '實際使用人']];
  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let N, ver = 0, idx = null, creds = () => null, changed = () => {}, busy = false, again = false, timer = 0, err = '';
  const load = () => { try { N = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { N = null; } N = Object.assign({ r: {}, rev: 0, url: '' }, N || {}); if (N.gr2 !== N.rev) { N.rev = 0; N.gr2 = 0; } idx = null; }; // gr2＝這一版拿到哪裡。舊版不認得新的種類，中間用過舊版就從頭再拿一次
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(N)); idx = null; ver++; return true; } catch (e) { err = '這台存不下了'; return false; } };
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
    Object.values(info).forEach(x => { const t = tailOf(x.key); if (t) (by[t] = by[t] || []).push(x); });
    const grp = {}, of = {}; live('m:').sort().forEach(k => { const g = personOf(N.r[k].d.g), a = k.slice(2); if (g) (of[a] = grp[g.id] = grp[g.id] || { ...g, a: [] }).a.push(a); });
    // 公司資料：催收表（o:）和代管清冊（w:），比較新的那份為準；同一個人、新的那份沒電話就用另一份的
    const co = {}, ln = {}; live('w:').forEach(k => { const d = N.r[k].d; Object.keys(d.m).forEach(a => { const e = d.m[a], x = { n: e[0], p: e[1], t: e[3] || d.t, at: e[4] || d.at, ...(e[2] ? { pn: e[2] } : {}) }; if (!co[a] || co[a].at < x.at) co[a] = x; }); });
    live('o:').forEach(k => { const a = k.slice(2), o = N.r[k].d, w = co[a], [x, y] = !w || o.at >= w.at ? [o, w] : [w, o]; co[a] = y && !x.p && y.p && (!x.n || nmOf(x.n) === nmOf(y.n)) ? { ...x, p: y.p } : x; });
    live('l:').forEach(k => { const a = N.r[k].d.a; (ln[a] = ln[a] || []).push(k); });
    return idx = { by, info, of, co, ln };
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
    return { ...(n || blank(a)), ...Object.fromEntries(ROLES.map(([r]) => [r, roleNow((n || {})[r])])), note: [(n || {}).note, ...L.map(x => x.t)].filter(Boolean).join('\n'), ten: (n && n.ten) || (L.map(x => x.ten).filter(Boolean).pop() || ''), lk: lines }; }
  const linesOf = a => (index().ln[a] || []).filter(k => N.r[k] && !N.r[k].x);
  const get = a => join(keyOf(a), linesOf(keyOf(a)));
  function write(k, d, x) { load(); N.r[k] = { d: d || (N.r[k] || {}).d, mt: Math.max(Date.now(), ((N.r[k] || {}).mt || 0) + 1), sy: (N.r[k] || {}).sy, ...(x ? { x: 1 } : {}) }; save(); soon(); }
  const blank = a => ({ a: keyOf(a), c: (index().info[keyOf(a)] || {}).c || '', owner: {}, agent: {}, user: {}, note: '', ten: '' });
  // 改備註的字時，把當時看到的那幾句（seen）收進來；之後才傳到的不在裡面，會照樣留著
  const drop = seen => { (seen || []).forEach(k => { if (N.r[k]) N.r[k] = { ...N.r[k], x: 1, mt: Math.max(Date.now(), N.r[k].mt + 1) }; }); };
  function put(a, patch, seen) { load(); patch = { ...patch }; ROLES.forEach(([r]) => { const x = patch[r]; if (!x) return; const p = x.id && personOf(x.id); patch[r] = p && p.n === (x.n || '') && p.p === (x.p || '') ? { n: p.n, p: p.p, id: p.id, v: sig(p) } : { n: x.n || '', p: x.p || '' }; }); const k = 'n:' + keyOf(a); if (patch.note != null) { drop(seen); save(); } write(k, Object.assign(blank(a), rec(k) || {}, patch)); }
  function addLine(a, line, ten) { line = String(line || '').trim(); if (!line) return; const k = keyOf(a), d = new Date();
    write(`l:${k}|${d.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, { a: k, c: (index().info[k] || {}).c || '', t: `${d.getMonth() + 1}/${d.getDate()} ${line}`, at: d.getTime(), ten: (company(a) || {}).n || ten || '' }); }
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
  // 所有的人：已經存成一份的，加上備註表裡還沒存的（virtual，內容一樣的算同一個，還沒寫進任何東西）
  function persons() {
    const C = byContent(), m = {}, mk = (id, n, p, real) => m[id] = m[id] || { id, n, p, real, main: [], uses: [], u: [] };
    live('g:').forEach(k => { const g = N.r[k].d; if (!g.to) { const x = mk(k.slice(2), g.n || '', g.p || '', true); x.u = g.u || []; } });
    live('m:').sort().forEach(k => { const f = follow(N.r[k].d.g); if (f && m[f]) m[f].main.push(k.slice(2)); });
    live('n:').sort().forEach(k => ROLES.forEach(([r, nm]) => { const x = roleNow(N.r[k].d[r]); if (!x.n && !x.p) return; const c = cid(x.n, x.p), id = x.id || C[c] || (rec('g:' + c) ? c + 'x' : c); mk(id, x.n, x.p, false).uses.push({ a: k.slice(2), r, nm }); }));
    return Object.values(m).map(x => ({ ...x, a: uniq([...x.main, ...x.uses.map(y => y.a)]) })).sort((x, y) => (x.n || '～').localeCompare(y.n || '～', 'zh-Hant') || x.id.localeCompare(y.id));
  }
  // 可能是同一個人：電話相同名字不同、名字相同電話不同。只列出來，不會自己併
  const pairKey = (a, b) => 'q:' + [a, b].sort().join('~');
  function doubts() { const P = persons(), out = [], seen = new Set(), by = {}; const add = (x, y, why) => { const k = pairKey(x.id, y.id); if (x.id === y.id || seen.has(k) || rec(k)) return; seen.add(k); out.push({ a: x, b: y, why }); };
    P.forEach(x => { x.t = tels(x.p); x.t.forEach(t => (by['t' + t] = by['t' + t] || []).push(x)); if (nmOf(x.n).length > 1) (by['n' + nmOf(x.n)] = by['n' + nmOf(x.n)] || []).push(x); });
    Object.keys(by).sort().reverse().forEach(k => by[k].slice(1).forEach(y => add(by[k][0], y, nmOf(by[k][0].n) === nmOf(y.n) ? (k[0] === 't' ? '姓名相同，電話有一支一樣' : '姓名相同，電話不同') : '電話相同，姓名不同'))); return out; }
  const notSame = (a, b) => write(pairKey(a, b), { at: Date.now() });
  // 把還沒存的人存成一份，備註表裡內容一樣的格子都指過去（只在電腦做）
  function real(per) { if (rec('g:' + per.id)) return per.id; const at = Date.now(); setD('g:' + per.id, { n: per.n, p: per.p }, at); link(at); return per.id; }
  function link(at) { const C = byContent(); let ch = false;
    live('n:').forEach(k => { const d = N.r[k].d, nw = { ...d }; ROLES.forEach(([r]) => { const x = roleNow(d[r]); if (!x.n && !x.p) return; const id = x.id || C[cid(x.n, x.p)]; nw[r] = id ? { ...(({ n, p }) => ({ n, p }))(personOf(id)), id, v: sig(personOf(id)) } : { n: x.n, p: x.p }; });
      if (ROLES.some(([r]) => JSON.stringify(nw[r]) !== JSON.stringify(d[r]) && ((d[r] || {}).n || (d[r] || {}).p))) { setD(k, nw, at); ch = true; } });
    return ch; }
  let pc = false; // 只有電腦會改備註表那幾列
  const settle = () => { load(); if (pc && link(Date.now())) { save(); return true; } return false; }; // 人改了電話，備註表格子裡那一份跟著更新
  function editPerson(per, c) { load(); const id = pc ? real(per) : per.id; setD('g:' + id, { ...(rec('g:' + id) || {}), n: c.n || '', p: c.p || '' }, Date.now()); if (pc) link(Date.now()); const ok = save(); soon(); return ok && id; }
  function merge(keep, gone, c) { load(); const a = real(keep), b = real(gone); if (a === b) return; const at = Date.now(), u = uniq([...((rec('g:' + a) || {}).u || []), ...((rec('g:' + b) || {}).u || [])]);
    setD('g:' + a, { ...rec('g:' + a), n: c.n || '', p: c.p || '', ...(u.length ? { u } : {}) }, at); setD('g:' + b, { ...rec('g:' + b), to: a }, at); link(at); save(); soon(); }
  // 備註表改一格。這個人有好幾戶時由畫面先問：all＝每一戶都改；不然只有這一戶換人
  const roleUse = (a, r) => { const x = persons().find(y => y.uses.some(z => z.a === keyOf(a) && z.r === r)); return x || null; };
  function putRole(a, r, c, all) { const per = roleUse(a, r); if (all && per && (c.n || c.p)) return editPerson(per, c); put(a, { [r]: c.n || c.p ? { n: c.n || '', p: c.p || '' } : {} }); }
  // seen＝打開時看到的那幾戶：只動這次加的、拿掉的，另一台同時加的會留著
  function setGroup(id, c, keys, seen) { load(); const at = Date.now(), n = c.n || '', p = c.p || ''; keys = uniq(keys.map(keyOf));
    if (!id) { const h = cid(n, p); id = byContent()[h] || (N.r['g:' + h] ? Date.now().toString(36) + Math.random().toString(36).slice(2, 6) : h); }
    setD('g:' + id, { ...(rec('g:' + id) || {}), n, p, ...(c.u ? { u: c.u } : {}) }, at);
    keys.forEach(a => { const o = rec('m:' + a); if (!o || follow(o.g) !== id) setD('m:' + a, { g: id, ...((company(a) || {}).n ? { ten: company(a).n } : {}) }, at); });
    (seen || []).forEach(a => { const o = rec('m:' + a); if (!keys.includes(a) && o && follow(o.g) === id) off('m:' + a, at); });
    if (pc) link(at); const ok = save(); soon(); return ok && id; }
  const off = (k, at) => { N.r[k] = { ...N.r[k], x: 1, mt: Math.max(at, N.r[k].mt + 1) }; };
  function ungroup(id) { load(); const at = Date.now(); live('m:').filter(k => follow(N.r[k].d.g) === id).forEach(k => off(k, at)); save(); soon(); } // 人還在，只是不管這幾戶
  function delPerson(id) { load(); if (persons().some(x => x.id === id && x.uses.length)) return false; const at = Date.now(); live('m:').filter(k => follow(N.r[k].d.g) === id).forEach(k => off(k, at)); if (rec('g:' + id)) off('g:' + id, at); save(); soon(); return true; }
  // 工作日誌的住戶通訊錄（門牌＋名字＋電話）。l＝[{ n, p, keys:[門牌對到的戶], u }]；已經有聯絡人的戶不換，留在 u 給他看
  const bookLeft = l => { const C = byContent(); return l.filter(x => !N.r['g:' + cid(x.n, x.p)] && !C[cid(x.n, x.p)]); };
  function takeContacts(l) { load(); const at = Date.now(); let hung = 0; bookLeft(l).forEach(x => { const id = cid(x.n, x.p), one = x.keys.length === 1 && !(rec('m:' + x.keys[0]) && personOf(rec('m:' + x.keys[0]).g)); setD('g:' + id, { n: x.n, p: x.p }, at); if (one) { setD('m:' + x.keys[0], { g: id }, at); hung++; } else setD('g:' + id, { n: x.n, p: x.p, u: [x.u] }, at); });
    // 同一個人在通訊錄有好幾戶
    l.forEach(x => { const id = byContent()[cid(x.n, x.p)]; if (!id) return; const k = x.keys.length === 1 && x.keys[0], o = k && rec('m:' + k); if (k && !o) { setD('m:' + k, { g: id }, at); hung++; } else if (!(k && follow(o.g) === id)) { const g = rec('g:' + id); if (!(g.u || []).includes(x.u)) setD('g:' + id, { ...g, u: [...(g.u || []), x.u] }, at); } });
    if (pc) link(at); save(); soon(); return hung; }
  /* ---- 公司資料：登記人、電話跟著當月催收表和代管清冊走，後面的（包租代管、實際使用人、備註、聯絡人）綁門牌 ---- */
  const company = a => index().co[keyOf(a)] || null; // { n, p, t:哪個月的表, at, pn:上一位登記人 }
  // l＝當月名單。沒在名單上的不動，留著上次的；月份用 at 比，舊月份蓋不掉新的
  function takeOwners(l, t, at) { load(); let ch = false; const seen = new Set();
    l.forEach(o => { const a = keyOf(o.addr), k = 'o:' + a, own = rec(k), old = company(a); if (!a || seen.has(a) || (own && own.at > at)) return; seen.add(a);
      const n = String(o.tenant || '').trim(), pn = old && old.n && n && nmOf(old.n) !== nmOf(n) ? old.n : (old || {}).pn, d = { n, p: (o.phones || []).join('、'), t: String(t || '').replace(/催收.*$/, ''), at, ...(pn ? { pn } : {}) };
      if (!own || own.at !== at || own.n !== d.n || own.p !== d.p || own.t !== d.t) { setD(k, d, at); ch = true; } });
    if (ch) { save(); soon(); } return ch; }
  // 登記人換了、還沒確認過：回傳 { from, to }。綁在這一戶的東西都還在，只是請他看一下。now＝沒有公司資料時，用這台名單上的名字
  function tenantChanged(a, now) { a = keyOf(a); const c = company(a), to = (c && c.n) || now; if (!to) return null; const m = rec('m:' + a), n = get(a); if (!m && isEmpty(n)) return null;
    const base = [n && n.ten, m && m.ten].filter(Boolean), from = base.length ? base.find(x => nmOf(x) !== nmOf(to)) : c && c.pn && nmOf(c.pn) !== nmOf(to) ? c.pn : ''; return from ? { from, to } : null; }
  function tenantOk(a, to) { a = keyOf(a); load(); const at = Date.now(), m = rec('m:' + a); if (m) setD('m:' + a, { ...m, ten: to }, at); save(); if (get(a)) put(a, { ten: to }); else soon(); }
  // 手填的登記人和公司的不一樣：留著給他看
  const handOwner = a => { const c = company(a), n = rec('n:' + keyOf(a)), o = n && roleNow(n.owner); return c && o && (o.n || o.p) && cid(o.n, o.p) !== cid(c.n, c.p) && !(nmOf(o.n) === nmOf(c.n) && tels(o.p).every(x => tels(c.p).includes(x))) ? o : null; };
  // 備註表的一列。填了東西（或有聯絡人）才算「有備註」；其他的戶搜尋得到，直接在那一列填
  const rowOf = a => { const x = get(a); return x ? { ...x, c: x.c || (index().info[a] || {}).c || '' } : { ...blank(a), lk: [], bare: 1 }; };
  const noted = () => uniq([...list().filter(x => !isEmpty(x)).map(x => x.a), ...Object.keys(index().of)]).filter(a => !/車位|地下.*層/.test(a));
  /* ---- 找戶：送信登記、住戶資料用同一套。ros＝這個月名單 { 門牌: 那一戶 }，加上清冊的門牌 ---- */
  function finder(ros) {
    const role = a => { const n = get(a) || {}; return ROLES.map(([r]) => n[r] || {}).filter(x => x.n || x.p); }, own = a => ros[a] ? ros[a].phones || [] : [(company(a) || {}).p].filter(Boolean);
    const keys = uniq([...Object.keys(ros), ...Object.keys(index().co), ...areas().flatMap(x => x.a), ...live('m:').map(k => k.slice(2))]), memo = {};
    const D = a => memo[a] = memo[a] || (() => { const o = ros[a] || {}, g = groupOf(a), R = role(a), t = new Set([...own(a), ...R.map(x => x.p), g ? g.p : ''].flatMap(tels)), ns = [o.tenant || (company(a) || {}).n, ...R.map(x => x.n), g ? g.n : ''].filter(Boolean).map(nmOf); const nt = (get(a) || {}).note || ''; tels(nt).forEach(x => t.add(x)); return { t, ns, nums: a.match(/\d+/g) || [], hay: nmOf(nt).replace(/台/g, '臺') + ' ' + nmOf(a + (o.base || '') + (index().info[a] || { c: '' }).c + (index().info[a] || { s: '' }).s).replace(/台/g, '臺') + ' ' + ns.join(' ').replace(/台/g, '臺') }; })();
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
  function contacts(a) {
    const n = get(a), out = [], g = groupOf(a), c = company(a), h = handOwner(a); if (g) { const l = phonesIn(g.p); (l.length ? l : tels(g.p)).forEach(p => out.push({ n: g.n, p, src: '聯絡人' })); }
    const co = () => { if (c) (phonesIn(c.p).length ? phonesIn(c.p) : tels(c.p)).forEach(p => out.push({ n: c.n, p, src: '登記人' })); return out; }; if (!n) return co();
    ROLES.forEach(([r, nm]) => { if (r === 'owner' && c) { if (!h) return; nm = '以前手填的登記人'; } const x = n[r] || {}; phonesIn(x.p).forEach(p => out.push({ n: x.n || '', p, src: nm })); });
    String(n.note || '').split('\n').forEach(l => phonesIn(l).forEach(p => out.push({ n: '', p, src: '備註：' + l.replace(p, '').trim().slice(0, 16) })));
    return co();
  }
  function html(a, noMain) { // 卡片上看的那一塊
    const n = { ...(get(a) || blank(a)) }, g = noMain ? null : groupOf(a); if (company(a) && !handOwner(a)) n.owner = {}; if (isEmpty(n) && !g) return '';
    const tel = p => phonesIn(p).join('、') || p || '';
    return `<div class="nbox">📇 ${g ? `<span><small>聯絡人</small> <b>${E(g.n)}</b> ${E(g.p)}</span>　` : ''}${ROLES.filter(([r]) => (n[r] || {}).n || (n[r] || {}).p).map(([r, nm]) => `<span><small>${r === 'owner' && company(a) ? '以前手填的登記人' : nm}</small> <b>${E(n[r].n || '')}</b> ${E(tel(n[r].p))}</span>`).join('　')}${n.note ? `<div>${E(n.note).replace(/\n/g, '<br>')}</div>` : ''}</div>`;
  }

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
  const setD = (k, d, at) => { const o = N.r[k]; if (!o || o.x || JSON.stringify(o.d) !== JSON.stringify(d)) N.r[k] = { d, mt: Math.max(at, ((o || {}).mt || 0) + 1), sy: (o || {}).sy }; };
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

  /* ---- 選一戶：直接打字找全部的戶，再用社區縮小。opt.c＝現在的地點，還沒打字時先列那裡的 ---- */
  function picker(box, onPick, opt = {}) {
    if (!areas().length) { box.innerHTML = '<div class="hint">還沒有社區和門牌的資料。請在電腦的「🗂 住戶資料」放入代管清冊，放一次就好。</div>'; return; }
    box.innerHTML = `<input class="npQ" type="search" placeholder="門牌、姓名、電話，例：153 29" style="width:100%;margin:8px 0;font-size:17px"><div class="npC"></div><div class="npL" style="display:flex;flex-direction:column;gap:6px;max-height:42vh;overflow:auto"></div>`;
    const q = box.querySelector('.npQ'), C = box.querySelector('.npC'), L = box.querySelector('.npL'), F = finder({}), st = { c: '' };
    const draw = () => { const v = q.value.trim(), near = !v && opt.c ? (areas().find(x => x.c === opt.c) || { a: [] }).a : [], x = narrow(st, v ? F.search(v) : [], F), l = v ? x.l : near;
      C.innerHTML = v ? x.html : near.length ? `<div class="hint">${E(opt.c)}的，其他地方直接打字找</div>` : '<div class="hint">打門牌的數字、姓名或電話，用空白隔開。</div>'; bindNarrow(C, st, draw);
      L.innerHTML = l.slice(0, 60).map(a => `<button data-a="${E(a)}" style="text-align:left;white-space:normal;justify-content:flex-start"><span><b>${E(a)}</b>${get(a) ? ' 📇' : ''}<br><small>${E(brief(a))}${(index().info[a] || {}).gone ? '　不在最新清冊' : ''}</small></span></button>`).join('') + (l.length > 60 ? `<div class="hint">還有 ${l.length - 60} 戶，再多打一點${v ? '，或點上面的社區' : ''}</div>` : l.length || !v ? '' : '<div class="hint">找不到</div>');
      L.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { onPick(b.dataset.a); if (opt.stay) draw(); }); };
    q.oninput = ev => { if (!ev.isComposing) draw(); }; q.addEventListener('compositionend', draw); draw();
  }

  /* ---- 同步（雲端程式要第 2 版） ---- */
  async function call(c, op, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
    try { const j = await (await fetch(c.url, { method: 'POST', body: JSON.stringify({ key: c.key, space: SPACE, op, ...body }), redirect: 'follow', signal: ctl.signal })).json();
      if (!j.ok) throw new Error(j.err || '雲端回傳錯誤'); if (!(j.v >= 2) || j.space !== SPACE) throw new Error('雲端程式還是舊版，請先更新'); return j; } finally { clearTimeout(t); }
  }
  const dirty = () => Object.keys(N.r).filter(k => N.r[k].mt !== N.r[k].sy);
  function take(rs) { let ch = false; rs.forEach(r => { if (!/^[ndlbgmqow]:/.test(r.k)) return; const o = N.r[r.k]; if (o && o.mt > r.updatedAt) return; if (o && o.mt === r.updatedAt) { o.sy = o.mt; return; } N.r[r.k] = { d: r.data || (o || {}).d, mt: r.updatedAt, sy: r.updatedAt, ...(r.deleted ? { x: 1 } : {}) }; ch = true; }); return ch; }
  function soon() { const c = creds(); if (!c || !c.url) return; clearTimeout(timer); timer = setTimeout(sync, 1500); }
  const rowV = (k, d) => k[0] === 'g' ? ['聯絡人：' + (d.n || ''), '', '', '', d.p || '', d.to ? '已併到' + ((rec('g:' + d.to) || {}).n || '另一位') : '聯絡人'] : k[0] === 'q' ? ['（標記過不是同一人）', '', '', '', '', ''] : k[0] === 'w' ? [k.slice(2).split('|')[0] + ' 登記人', '', '', '', Object.keys(d.m).length + ' 戶', d.t] : k[0] === 'o' ? [k.slice(2), [d.n, d.p].filter(Boolean).join(' '), '', '', '', '公司資料 ' + d.t] : k[0] === 'm' ? [k.slice(2), '', '', (personOf(d.g) || {}).n || '', '這一戶的聯絡人', ''] : k[0] === 'b' ? ['代管清冊上次更新', new Date(d.at).toLocaleDateString('zh-TW'), '', '', `${d.c} 個社區、${d.n} 戶`, ''] : k[0] === 'd' ? [d.s + ' ' + k.slice(2), '', '', '', `代管清冊 ${d.a.length} 戶`, ''] : k[0] === 'l' ? [d.c + ' ' + d.a, '', '', '', d.t, '加一句話'] : [d.c + ' ' + d.a, ...ROLES.map(([r]) => [(d[r] || {}).n, (d[r] || {}).p].filter(Boolean).join(' ')), d.note, ''];
  async function sync() {
    const c = creds(); if (!c || !c.url) return false; if (busy) { again = true; return false; }
    busy = true; let ch = false, ok = false;
    try {
      load(); if (N.url !== c.url) { N.url = c.url; N.rev = N.gr2 = 0; Object.values(N.r).forEach(x => { delete x.sy; }); save(); }
      const p = await call(c, 'pull', { since: N.rev }); load(); ch = take(p.records || []); N.rev = N.gr2 = p.rev; save();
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
  return { ROLES, keyOf, find, get, put, addLine, del, list, areas, isEmpty, contacts, tels, groupOf, setGroup, ungroup, persons, doubts, notSame, editPerson, merge, roleUse, putRole, delPerson, bookLeft, takeContacts, ver: () => ver, current, company, takeOwners, tenantChanged, tenantOk, handOwner, noted, rowOf, finder, narrow, bindNarrow, brief, html, readBook, takeBook, bookAt, bookDiff, bookInfo, fillDoors, picker, sync, clear, phonesIn, info: a => index().info[keyOf(a)], error: () => err, dirty: () => dirty().length, setup(o) { creds = o.creds; changed = o.changed; pc = !!o.pc; } };
})();

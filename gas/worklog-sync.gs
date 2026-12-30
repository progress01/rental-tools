/**
 * 工作日誌、送信登記 雲端同步服務（Google Apps Script）　第 2 版
 * 放在一份 Google 試算表裡：擴充功能 → Apps Script → 把這整個檔案貼進 Code.gs。
 *
 * 第一次：
 *   1. 上面的函式選單選「setup」→ 執行 → 照畫面授權 → 下面「執行記錄」會印出同步密碼。
 *   2. 部署 → 新增部署作業 → 類型「網頁應用程式」→ 執行身分「我」、誰可以存取「所有人」→ 部署 → 複製網址。
 *   3. 工作日誌「⚙ 設定 → ☁ 雲端同步」貼上網址和密碼。
 * 更新程式：貼上新版 → 部署 → 管理部署作業 → ✎ 編輯 → 版本選「新版本」→ 部署（網址不變）。
 *
 * 試算表：
 *   「看這裡」：給人看的，只列紀錄和案子，新的在上面（自動產生，不要在這頁打字）。
 *   「紀錄」：工作日誌。「送信登記」：當月名單和催收紀錄。「住戶備註」：每一戶的聯絡人和備註。後面加「_試用」的是試用版。
 *   這些分頁第一次用到時會自己建立。一筆一列，前六欄給人看，後面隱藏的欄位是程式用的，請不要改。
 * 要改內容請在工作日誌裡改；直接改試算表，下次同步不會帶回手機。
 */

const HEAD = ['日期', '內容', '完成', '完成日', '案子', '種類', 'k', 'rev', 'updatedAt', 'deleted', 'data'];
const C = { k: 6, rev: 7, upd: 8, del: 9, data: 10 }; // 從 0 起算
const VERSION = 2;
const SPACES = { main: '紀錄', beta: '紀錄_試用', send: '送信登記', 'send-beta': '送信登記_試用', notes: '住戶備註', 'notes-beta': '住戶備註_試用' };
const VIEW_SEND = ['日期', '地址', '承租人', '動作', '結果', '備註'], VIEW_NOTES = ['地址', '登記人', '包租代管', '實際使用人', '備註', '更新'];
function headOf_(space) { const v = /^send/.test(space) ? VIEW_SEND : /^notes/.test(space) ? VIEW_NOTES : HEAD.slice(0, 6); return v.concat(HEAD.slice(6)); }

/* ---------- 純邏輯（不碰試算表，方便測試） ---------- */

// 試算表會把 = + - @ 開頭的字當公式，前面加 ' 讓它保持文字
function safe_(x) { x = String(x == null ? '' : x); return /^[=+\-@]/.test(x) ? "'" + x : x; }
// 給人看的六欄
function viewOf_(r) { return viewRaw_(r).map(safe_); }
function viewRaw_(r) {
  if (r.deleted) return ['', '', '', '', '', '已刪除'];
  const d = r.data || {}, v = r.view || {};
  if (Array.isArray(v.row)) return [0, 1, 2, 3, 4, 5].map(i => v.row[i] == null ? '' : v.row[i]); // 送信登記、住戶備註：前六欄由工具給
  if (r.kind === 'entry') return [d.d || '', (d.text || '') + (d.ok ? '_OK' : ''), d.ok ? '✓' : '', d.ok ? (d.okAt || d.d || '') : '', v.caseTitle || '', '紀錄'];
  if (r.kind === 'case') return [d.created || '', d.title || '', v.done ? '✓' : '', '', v.progress || '', '案子'];
  return ['', '', '', '', '', '設定'];
}
function rowOf_(r, rev) {
  return viewOf_(r).concat([r.k, rev, Number(r.updatedAt) || 0, r.deleted ? true : false, r.deleted ? '' : JSON.stringify(r.data || null)]);
}
const KINDS = { e: 'entry', c: 'case', r: 'roster', v: 'event', n: 'note' };
function recOf_(row) {
  const k = String(row[C.k]), m = k.match(/^([a-z]):/);
  return { k, kind: (m && KINDS[m[1]]) || 'conf', id: k.replace(/^[a-z]:/, ''), rev: Number(row[C.rev]) || 0, updatedAt: Number(row[C.upd]) || 0,
    deleted: row[C.del] === true || row[C.del] === 'TRUE', data: row[C.data] ? JSON.parse(row[C.data]) : null };
}
// rows：不含標題列的資料。回傳 { rows, rev, newer }；newer 是雲端比較新、沒有被蓋掉的
function pushRows_(rows, records, rev) {
  const at = {}; rows.forEach((row, i) => { at[String(row[C.k])] = i; });
  const newer = [];
  records.forEach(r => {
    if (!r || !r.k) return;
    const i = at[r.k];
    if (i !== undefined && (Number(rows[i][C.upd]) || 0) > (Number(r.updatedAt) || 0)) { newer.push(recOf_(rows[i])); return; }
    rev += 1;
    const row = rowOf_(r, rev);
    if (i === undefined) { at[r.k] = rows.length; rows.push(row); } else rows[i] = row;
  });
  return { rows, rev, newer };
}
function pullRows_(rows, since) {
  return rows.filter(row => (Number(row[C.rev]) || 0) > since).map(recOf_);
}

// 送信登記：換成新的月份（或同一個月重新放名單）。r:月份:地址＝名單，v:月份:編號＝催收紀錄
// 舊月份的列整個拿掉；電腦還沒收過的舊紀錄放在 left 回給它，不會不見
function periodRows_(rows, cur, period, records, since, rev) {
  if (cur && Number(cur.id) > Number(period.id)) return { rows, rev, period: cur, left: [], stale: true };
  const pid = row => String(row[C.k]).split(':')[1], isRow = row => /^[rv]:/.test(String(row[C.k])), now = String(period.id);
  const left = rows.filter(row => /^v:/.test(String(row[C.k])) && pid(row) !== now && (Number(row[C.rev]) || 0) > since).map(recOf_);
  rows = rows.filter(row => !isRow(row) || pid(row) === now);
  const has = {}; records.forEach(r => { has[r.k] = 1; });
  rows = rows.map(row => { // 同一個月重新放名單，新表沒有的那幾戶標成刪除
    if (!/^r:/.test(String(row[C.k])) || has[String(row[C.k])] || row[C.del] === true || row[C.del] === 'TRUE') return row;
    rev += 1; return rowOf_({ k: String(row[C.k]), updatedAt: (Number(row[C.upd]) || 0) + 1, deleted: true }, rev);
  });
  const res = pushRows_(rows, records, rev);
  return { rows: res.rows, rev: res.rev, period, left };
}

/* ---------- 試算表 ---------- */

function sheet_(space) {
  const ss = SpreadsheetApp.getActive(), name = SPACES[space] || SPACES.main;
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, HEAD.length).setValues([headOf_(space)]).setFontWeight('bold').setBackground('#e1efe7');
    sh.setFrozenRows(1);
    sh.hideColumns(C.k + 1, HEAD.length - C.k);
    sh.setColumnWidth(/^(send|notes)/.test(space) ? 1 : 2, /^(send|notes)/.test(space) ? 260 : 420);
    if (/^send/.test(space)) sh.setColumnWidth(2, 260);
  }
  return sh;
}
function viewSheet_() {
  const ss = SpreadsheetApp.getActive();
  let v = ss.getSheetByName('看這裡');
  if (!v) {
    v = ss.insertSheet('看這裡', 0);
    v.getRange('A1').setFormula("=QUERY('紀錄'!A:F,\"select A,B,C,D,E,F where F='紀錄' or F='案子' order by A desc\",1)");
    v.setFrozenRows(1); v.setColumnWidth(2, 420);
  }
}
function rows_(sh) {
  const n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, HEAD.length).getValues() : [];
}
// 整頁寫回去；比原本少的列清空
function write_(sh, rows, before) {
  if (rows.length) sh.getRange(2, 1, rows.length, HEAD.length).setValues(rows);
  if (before > rows.length) sh.getRange(2 + rows.length, 1, before - rows.length, HEAD.length).clearContent();
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function revKey_(space) { return 'REV_' + (SPACES[space] ? space : 'main'); }

function setup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('KEY')) p.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40));
  sheet_('main'); viewSheet_();
  Logger.log('同步密碼（貼到工作日誌的設定）：' + p.getProperty('KEY'));
}
// 密碼外流時執行這個，換一組新的，再到兩台工作日誌重新貼
function newKey() {
  PropertiesService.getScriptProperties().deleteProperty('KEY'); setup();
}

// 送信登記才有：現在是哪個月、手機和電腦上次同步的時間
function extra_(p, space, dev) {
  if (!/^send/.test(space)) return {};
  const get = k => { try { return JSON.parse(p.getProperty(k + space) || 'null'); } catch (x) { return null; } };
  const seen = get('SEEN_') || {};
  if (dev === 'phone' || dev === 'pc') { seen[dev] = Date.now(); p.setProperty('SEEN_' + space, JSON.stringify(seen)); }
  return { period: get('PERIOD_'), seen };
}

function doGet() { return out_({ ok: true, v: VERSION, msg: '同步服務在運作' }); }

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, err: '資料格式不對' }); }
  const p = PropertiesService.getScriptProperties();
  if (!req.key || req.key !== p.getProperty('KEY')) return out_({ ok: false, err: '同步密碼不對' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return out_({ ok: false, err: '雲端忙碌中，等一下會再試' });
  try {
    if (req.space && !SPACES[req.space]) return out_({ ok: false, err: '雲端程式不認得這個工具，請更新雲端程式' });
    const space = req.space || 'main', sh = sheet_(space), rk = revKey_(space);
    let rev = Number(p.getProperty(rk)) || 0;
    const done = o => out_(Object.assign({ ok: true, v: VERSION, space, rev }, extra_(p, space, req.dev), o));
    if (req.op === 'push') {
      const rows = rows_(sh), n = rows.length, res = pushRows_(rows, req.records || [], rev);
      write_(sh, res.rows, n);
      p.setProperty(rk, String(res.rev));
      return done({ rev: res.rev, newer: res.newer });
    }
    if (req.op === 'period' && /^send/.test(space) && req.period && Number(req.period.id)) {
      const rows = rows_(sh), n = rows.length, res = periodRows_(rows, extra_(p, space).period, req.period, req.records || [], Number(req.since) || 0, rev);
      if (!res.stale) {
        write_(sh, res.rows, n);
        p.setProperty(rk, String(res.rev)); p.setProperty('PERIOD_' + space, JSON.stringify(res.period));
      }
      return done({ rev: res.rev, period: res.period, left: res.left, stale: !!res.stale });
    }
    if (req.op === 'pull') return done({ records: pullRows_(rows_(sh), Number(req.since) || 0) });
    return done({});
  } catch (x) {
    return out_({ ok: false, err: String(x && x.message || x) });
  } finally { lock.releaseLock(); }
}

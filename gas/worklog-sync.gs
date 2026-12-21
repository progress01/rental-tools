/**
 * 工作日誌 雲端同步服務（Google Apps Script）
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
 *   「紀錄」／「紀錄_試用」：同步用的資料，一筆一列。前六欄給人看，後面隱藏的欄位是程式用的，請不要改。
 * 要改內容請在工作日誌裡改；直接改試算表，下次同步不會帶回手機。
 */

const HEAD = ['日期', '內容', '完成', '完成日', '案子', '種類', 'k', 'rev', 'updatedAt', 'deleted', 'data'];
const C = { k: 6, rev: 7, upd: 8, del: 9, data: 10 }; // 從 0 起算
const SPACES = { main: '紀錄', beta: '紀錄_試用' };

/* ---------- 純邏輯（不碰試算表，方便測試） ---------- */

// 試算表會把 = + - @ 開頭的字當公式，前面加 ' 讓它保持文字
function safe_(x) { x = String(x == null ? '' : x); return /^[=+\-@]/.test(x) ? "'" + x : x; }
// 給人看的六欄
function viewOf_(r) { return viewRaw_(r).map(safe_); }
function viewRaw_(r) {
  if (r.deleted) return ['', '', '', '', '', '已刪除'];
  const d = r.data || {}, v = r.view || {};
  if (r.kind === 'entry') return [d.d || '', (d.text || '') + (d.ok ? '_OK' : ''), d.ok ? '✓' : '', d.ok ? (d.okAt || d.d || '') : '', v.caseTitle || '', '紀錄'];
  if (r.kind === 'case') return [d.created || '', d.title || '', v.done ? '✓' : '', '', v.progress || '', '案子'];
  return ['', '', '', '', '', '設定'];
}
function rowOf_(r, rev) {
  return viewOf_(r).concat([r.k, rev, Number(r.updatedAt) || 0, r.deleted ? true : false, r.deleted ? '' : JSON.stringify(r.data || null)]);
}
function recOf_(row) {
  return { k: String(row[C.k]), kind: String(row[C.k]).startsWith('e:') ? 'entry' : String(row[C.k]).startsWith('c:') ? 'case' : 'conf',
    id: String(row[C.k]).replace(/^[ec]:/, ''), rev: Number(row[C.rev]) || 0, updatedAt: Number(row[C.upd]) || 0,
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

/* ---------- 試算表 ---------- */

function sheet_(space) {
  const ss = SpreadsheetApp.getActive(), name = SPACES[space] || SPACES.main;
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#e1efe7');
    sh.setFrozenRows(1);
    sh.hideColumns(C.k + 1, HEAD.length - C.k);
    sh.setColumnWidth(2, 420);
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

function doGet() { return out_({ ok: true, msg: '工作日誌同步服務在運作' }); }

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, err: '資料格式不對' }); }
  const p = PropertiesService.getScriptProperties();
  if (!req.key || req.key !== p.getProperty('KEY')) return out_({ ok: false, err: '同步密碼不對' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return out_({ ok: false, err: '雲端忙碌中，等一下會再試' });
  try {
    const space = SPACES[req.space] ? req.space : 'main', sh = sheet_(space), rk = revKey_(space);
    let rev = Number(p.getProperty(rk)) || 0;
    if (req.op === 'push') {
      const res = pushRows_(rows_(sh), req.records || [], rev);
      if (res.rows.length) sh.getRange(2, 1, res.rows.length, HEAD.length).setValues(res.rows);
      p.setProperty(rk, String(res.rev));
      return out_({ ok: true, rev: res.rev, newer: res.newer });
    }
    if (req.op === 'pull') return out_({ ok: true, rev, records: pullRows_(rows_(sh), Number(req.since) || 0) });
    return out_({ ok: true, rev });
  } catch (x) {
    return out_({ ok: false, err: String(x && x.message || x) });
  } finally { lock.releaseLock(); }
}

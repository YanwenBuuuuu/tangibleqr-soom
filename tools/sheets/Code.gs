/**
 * TangibleQR card server: a Google Apps Script web app on a Google Sheet.
 *
 * The generator sends each meeting here when its card is exported; the scanner and the app read it back. Everything is
 * encrypted in the browser before it is sent (see CARD_SERVER in generator/index.html), so this script only stores and
 * returns ciphertext by id. It never sees names, dates or recordings.
 *
 *   GET  ?action=info              -> {salt, iter}          (public: browsers need them to work out an id)
 *   GET  ?action=item&id=<hex>     -> {blob} or {}          (one sealed meeting group)
 *   GET  ?action=audio&id=<hex>    -> {data} or {}          (one sealed recording, base64)
 *   POST {action:"put",   key, id, blob}                    (needs the team write key)
 *   POST {action:"audio", key, id, data}
 *
 * Set up (once, by the account that will own the data):
 *   1. Create a Google Sheet. Extensions -> Apps Script. Paste this file as Code.gs.
 *   2. Run setup() once and allow access. It makes the "cards" sheet, a Drive folder for recordings, the salt, and a
 *      team write key, and prints the key in the execution log.
 *   3. Deploy -> New deployment -> Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
 *   4. Put the URL in CARD_SERVER in generator/index.html and run node tools/build.js. Give the write key to the team
 *      privately; each team member enters it once in the generator (Archive -> Card server).
 */
const CELL = 45000; // a sheet cell holds 50,000 characters; long groups span several cells

function setup() {
  const props = PropertiesService.getScriptProperties();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName('cards')) ss.insertSheet('cards').appendRow(['id', 'updated', 'parts', 'blob…']);
  if (!props.getProperty('SALT')) props.setProperty('SALT', Utilities.base64Encode(randomBytes(16)));
  if (!props.getProperty('ITER')) props.setProperty('ITER', '200000');
  if (!props.getProperty('FOLDER')) props.setProperty('FOLDER', DriveApp.createFolder('TangibleQR recordings').getId());
  if (!props.getProperty('WRITE_KEY')) props.setProperty('WRITE_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 20));
  Logger.log('Team write key: ' + props.getProperty('WRITE_KEY'));
}

function randomBytes(n) {
  const out = [];
  while (out.length < n) out.push(...Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Math.random()));
  return out.slice(0, n);
}

function json(v) {
  return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON);
}

const validId = id => /^[0-9a-f]{32}$/.test(String(id || ''));

function findRow(sheet, id) {
  const last = sheet.getLastRow();
  if (last < 2) return 0;
  const ids = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === id) return i + 2;
  return 0;
}

function doGet(e) {
  const p = e.parameter || {}, props = PropertiesService.getScriptProperties();
  if (p.action === 'info') return json({ salt: props.getProperty('SALT'), iter: +props.getProperty('ITER') });
  if (p.action === 'item' && validId(p.id)) {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('cards'), row = findRow(sheet, p.id);
    if (!row) return json({});
    const parts = +sheet.getRange(row, 3).getValue();
    return json({ blob: sheet.getRange(row, 4, 1, parts).getValues()[0].join('') });
  }
  if (p.action === 'audio' && validId(p.id)) {
    const files = DriveApp.getFolderById(props.getProperty('FOLDER')).getFilesByName(p.id + '.bin');
    return files.hasNext() ? json({ data: Utilities.base64Encode(files.next().getBlob().getBytes()) }) : json({});
  }
  return json({ error: 'action' });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json({ error: 'json' }); }
  const props = PropertiesService.getScriptProperties();
  if (!b.key || b.key !== props.getProperty('WRITE_KEY')) return json({ error: 'key' });
  if (!validId(b.id)) return json({ error: 'id' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (b.action === 'put' && typeof b.blob === 'string' && b.blob.length < 2000000) {
      const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('cards');
      const parts = [];
      for (let i = 0; i < b.blob.length; i += CELL) parts.push(b.blob.slice(i, i + CELL));
      const row = findRow(sheet, b.id) || sheet.getLastRow() + 1;
      const old = sheet.getRange(row, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
      if (old.length > 3) sheet.getRange(row, 4, 1, old.length - 3).clearContent();
      sheet.getRange(row, 1, 1, 3 + parts.length).setValues([[b.id, new Date(), parts.length].concat(parts)]);
      return json({ ok: true });
    }
    if (b.action === 'audio' && typeof b.data === 'string' && b.data.length < 30000000) {
      const folder = DriveApp.getFolderById(props.getProperty('FOLDER'));
      const old = folder.getFilesByName(b.id + '.bin');
      while (old.hasNext()) old.next().setTrashed(true);
      folder.createFile(Utilities.newBlob(Utilities.base64Decode(b.data), 'application/octet-stream', b.id + '.bin'));
      return json({ ok: true });
    }
    return json({ error: 'action' });
  } finally {
    lock.releaseLock();
  }
}

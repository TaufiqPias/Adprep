/**
 * Exam results service (Google Apps Script)
 *
 * - POST  -> saves one result row into a tab named after the TEST TITLE.
 *            A new test title automatically gets a fresh, empty tab.
 * - GET   ?action=results&test=<test title>
 *         -> returns everyone's results for that test, sorted by
 *            highest score first; same score -> less time first.
 *
 * Setup: open your Google Sheet -> Extensions -> Apps Script -> paste this
 * whole file -> Deploy -> Manage deployments -> pencil icon -> Version:
 * "New version" -> Deploy. (Execute as: Me. Who has access: Anyone.)
 * The Web App URL stays the same, so CONFIG.sheetUrl needs no change.
 */

const HEADERS = [
  "Timestamp", "Submission ID", "Name", "Class", "Set", "Score",
  "Total Marks", "Correct", "Wrong", "Unanswered", "Percentage",
  "Time (sec)", "Time", "Answers",
];

function sheetNameFor_(test) {
  const name = String(test || "Untitled")
    .replace(/[\[\]\*\/\\\?:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  return name || "Untitled";
}

function getSheet_(test, create) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = sheetNameFor_(test);
  let sh = ss.getSheetByName(name);
  if (!sh && create) {
    sh = ss.insertSheet(name);
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
  }
  return sh;
}

// Stops names like "=HYPERLINK(...)" from being treated as formulas
function text_(v, max) {
  let t = String(v == null ? "" : v).trim().slice(0, max || 80);
  if (/^[=+\-@]/.test(t)) t = "'" + t;
  return t;
}

function num_(v) {
  const n = Number(v);
  return isFinite(n) ? n : 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function cacheKey_(test) {
  return "results3:" + sheetNameFor_(test);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const d = JSON.parse(e.postData.contents);
    if (!d.test || !d.name || !d.class) throw new Error("Missing fields");

    const sh = getSheet_(d.test, true);
    const id = text_(d.submissionId, 40);

    // Ignore duplicates (e.g. "Try sending again" after a slow network)
    const last = sh.getLastRow();
    const ids = last > 1 ? sh.getRange(2, 2, last - 1, 1).getValues().flat() : [];
    if (!id || ids.indexOf(id) === -1) {
      sh.appendRow([
        new Date(), id, text_(d.name, 60), text_(d.class, 40),
        text_(d.set, 2), num_(d.score), num_(d.totalMarks), num_(d.correct),
        num_(d.wrong), num_(d.unanswered), num_(d.percentage),
        num_(d.timeSeconds), text_(d.time, 10), text_(d.answers, 1000),
      ]);
    }
    CacheService.getScriptCache().remove(cacheKey_(d.test));
    return json_({ status: "ok" });
  } catch (err) {
    return json_({ status: "error", message: String(err) });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === "results") {
    try {
      return json_(getResults_(p.test));
    } catch (err) {
      return json_({ status: "error", message: String(err) });
    }
  }
  return json_({ status: "ok", message: "Exam results service is running." });
}

function getResults_(test) {
  const cache = CacheService.getScriptCache();
  const key = cacheKey_(test);
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  const sh = getSheet_(test, false);
  let rows = [];
  if (sh && sh.getLastRow() > 1) {
    const vals = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues();
    rows = vals
      .filter((r) => r[2] !== "")
      .map((r) => ({
        ts: r[0] instanceof Date ? r[0].getTime() : 0,
        submissionId: String(r[1]),
        name: String(r[2]),
        class: String(r[3]),
        set: String(r[4]),
        score: num_(r[5]),
        totalMarks: num_(r[6]),
        correct: num_(r[7]),
        wrong: num_(r[8]),
        unanswered: num_(r[9]),
        percentage: num_(r[10]),
        timeSeconds: num_(r[11]),
        time: String(r[12]),
      }));
  }
  rows.sort((a, b) => b.score - a.score || a.timeSeconds - b.timeSeconds || a.ts - b.ts);

  const out = { status: "ok", test: String(test || ""), results: rows };
  try {
    cache.put(key, JSON.stringify(out), 30);
  } catch (e) {
    /* too large to cache: fine */
  }
  return out;
}

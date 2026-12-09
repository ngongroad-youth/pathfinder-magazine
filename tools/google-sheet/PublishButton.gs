/**
 * "Magazines" menu for the library Google Sheet.
 *
 *   Magazines > Publish now          sends the sheet to GitHub and rebuilds the site straight away
 *   Magazines > Auto-publish on edit  publishes by itself about a minute after people stop editing
 *
 * The rows are sent directly with the request, so there is no waiting for
 * Google's "Publish to web" copy to refresh (that can lag by 5 minutes).
 *
 * Setup (once): see tools/google-sheet/README.md
 */
var REPO = "ngongroad-youth/pathfinder-magazine";
var EVENT = "sheet-updated";

function onOpen() {
  SpreadsheetApp.getUi().createMenu("📚 Magazines")
    .addItem("Publish now", "publishNow")
    .addSeparator()
    .addItem("Turn ON auto-publish on edit", "autoOn")
    .addItem("Turn OFF auto-publish", "autoOff")
    .addSeparator()
    .addItem("Set GitHub token…", "setToken")
    .addToUi();
}

/** Sends the magazine rows (first tab) and the photo galleries (tab named "Galleries") as CSV to GitHub,
 *  which rebuilds the site (about 1-2 minutes). */
function publishNow() {
  var token = PropertiesService.getScriptProperties().getProperty("GITHUB_TOKEN");
  if (!token) { toast_("No GitHub token yet: use Magazines > Set GitHub token"); return; }
  var book = SpreadsheetApp.getActive();
  var galleries = book.getSheets().filter(function (s) { return /^galleries$/i.test(s.getName().trim()); })[0];
  var magazines = book.getSheets().filter(function (s) { return s !== galleries; })[0];
  var payload = { csv: toCsv_(magazines) };
  if (galleries) payload.galleries_csv = toCsv_(galleries);
  var res = UrlFetchApp.fetch("https://api.github.com/repos/" + REPO + "/dispatches", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" },
    payload: JSON.stringify({ event_type: EVENT, client_payload: payload }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() === 204) {
    toast_("Publishing… the website updates in about 1–2 minutes.");
  } else {
    toast_("GitHub said " + res.getResponseCode() + ": " + res.getContentText().slice(0, 200));
  }
}

function setToken() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt("GitHub token", "Paste the fine-grained token for " + REPO + " (it is stored only in this sheet's script):", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() === ui.Button.OK && r.getResponseText().trim()) {
    PropertiesService.getScriptProperties().setProperty("GITHUB_TOKEN", r.getResponseText().trim());
    toast_("Token saved.");
  }
}

// ---- auto-publish: each edit restarts a 1-minute timer, so a burst of edits makes one publish
function autoOn() {
  autoOff();
  ScriptApp.newTrigger("onEditAuto_").forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
  toast_("Auto-publish is ON: the site updates about a minute after the last edit.");
}

function autoOff() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === "onEditAuto_" || f === "delayedPublish_") ScriptApp.deleteTrigger(t);
  });
  toast_("Auto-publish is OFF.");
}

function onEditAuto_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "delayedPublish_") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("delayedPublish_").timeBased().after(60 * 1000).create();
}

function delayedPublish_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "delayedPublish_") ScriptApp.deleteTrigger(t);
  });
  publishNow();
}

function toCsv_(sheet) {
  return sheet.getDataRange().getDisplayValues().map(function (r) {
    return r.map(function (c) { return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(",");
  }).join("\n");
}

function toast_(msg) {
  try { SpreadsheetApp.getActive().toast(msg, "Magazines", 8); } catch (e) { Logger.log(msg); }
}

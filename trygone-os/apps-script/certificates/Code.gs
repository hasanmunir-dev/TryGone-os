/**
 * TryGone OS certificate storage.
 *
 * Saves certificate PNGs to your Google Drive and gives them back to the app.
 * Setup: docs/certificates.md.
 *
 *  1. Paste this file into a new project at script.google.com.
 *  2. Run `setup` once, allow access, and copy the secret it logs.
 *  3. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone.
 *
 * "Anyone" lets the app's server reach the script; every request must still
 * carry the secret.
 */

const ROOT_NAME = "TryGone OS Certificates";
const MAX_BYTES = 8 * 1024 * 1024;

/** Run once from the editor. */
function setup() {
  const properties = PropertiesService.getScriptProperties();
  let secret = properties.getProperty("SECRET");
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
    properties.setProperty("SECRET", secret);
  }
  const folder = rootFolder();
  Logger.log("CERTIFICATES_SCRIPT_SECRET=" + secret);
  Logger.log("Files are saved in: " + folder.getUrl());
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty("SECRET");
    if (!secret || body.secret !== secret) return reply({ ok: false, error: "unauthorized" });
    if (body.action === "upload") return reply(upload(body));
    if (body.action === "download") return reply(download(body));
    if (body.action === "trash") return reply(trash(body));
    return reply({ ok: false, error: "unknown action" });
  } catch (error) {
    return reply({ ok: false, error: String((error && error.message) || error) });
  }
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function rootFolder() {
  const properties = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const id = properties.getProperty("FOLDER_ID");
    if (id) {
      const folder = DriveApp.getFolderById(id);
      if (!folder.isTrashed()) return folder;
    }
    const folder = DriveApp.createFolder(ROOT_NAME);
    properties.setProperty("FOLDER_ID", folder.getId());
    return folder;
  } finally {
    lock.releaseLock();
  }
}

/** One folder per organization inside the root folder. */
function childFolder(parent, name) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const found = parent.getFoldersByName(name);
    return found.hasNext() ? found.next() : parent.createFolder(name);
  } finally {
    lock.releaseLock();
  }
}

function clean(name, fallback) {
  const value = String(name || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 180);
  return value || fallback;
}

function upload(body) {
  const bytes = Utilities.base64Decode(body.base64);
  if (bytes.length > MAX_BYTES) return { ok: false, error: "file too large" };
  const name = clean(body.fileName, "certificate") + ".png";
  const folder = childFolder(rootFolder(), clean(body.folder, "Organization"));
  const file = folder.createFile(Utilities.newBlob(bytes, "image/png", name));
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (error) {
    file.setTrashed(true);
    return { ok: false, error: "this Google account doesn't allow link sharing: " + error.message };
  }
  return { ok: true, fileId: file.getId(), url: file.getUrl() };
}

/** Only files inside our folder can be read or removed. */
function ownFile(fileId) {
  const file = DriveApp.getFileById(String(fileId));
  const rootId = PropertiesService.getScriptProperties().getProperty("FOLDER_ID");
  const parents = file.getParents();
  while (parents.hasNext()) {
    const parent = parents.next();
    if (parent.getId() === rootId) return file;
    const above = parent.getParents();
    while (above.hasNext()) {
      if (above.next().getId() === rootId) return file;
    }
  }
  throw new Error("not a certificate file");
}

function download(body) {
  const file = ownFile(body.fileId);
  if (file.isTrashed()) return { ok: false, error: "the file was removed from Drive" };
  return { ok: true, base64: Utilities.base64Encode(file.getBlob().getBytes()) };
}

function trash(body) {
  ownFile(body.fileId).setTrashed(true);
  return { ok: true };
}

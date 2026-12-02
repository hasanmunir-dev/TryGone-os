/**
 * TryGone OS certificate storage.
 *
 * Saves certificate PNGs and applicants' CVs to your Google Drive and gives them
 * back to the app. CVs are kept private: no sharing link, only the app can read them.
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
    if (body.action === "upload_private") return reply(uploadPrivate(body));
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

const PRIVATE_TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const MAX_PRIVATE_BYTES = 5 * 1024 * 1024;

/**
 * Applicants' files. Saved in Applications / <organization> / <listing>, never
 * shared: only this script (and so the app) can open them.
 * body: { fileName, folder: ["Organization", "Listing"], mimeType, base64 }
 */
function uploadPrivate(body) {
  const extension = String(body.fileName || "").split(".").pop().toLowerCase();
  const mimeType = PRIVATE_TYPES[extension];
  if (!mimeType) return { ok: false, error: "only PDF, DOC and DOCX files can be saved" };
  const bytes = Utilities.base64Decode(body.base64);
  if (bytes.length > MAX_PRIVATE_BYTES) return { ok: false, error: "file too large" };
  let folder = childFolder(rootFolder(), "Applications");
  const path = Array.isArray(body.folder) ? body.folder.slice(0, 3) : [];
  for (let i = 0; i < path.length; i++) folder = childFolder(folder, clean(path[i], "Other"));
  const file = folder.createFile(Utilities.newBlob(bytes, mimeType, clean(body.fileName, "cv." + extension)));
  return { ok: true, fileId: file.getId(), url: file.getUrl() };
}

/** Only files inside our folder, at any depth, can be read or removed. */
function ownFile(fileId) {
  const file = DriveApp.getFileById(String(fileId));
  const rootId = PropertiesService.getScriptProperties().getProperty("FOLDER_ID");
  let level = [file];
  for (let depth = 0; depth < 6 && level.length; depth++) {
    const next = [];
    for (let i = 0; i < level.length; i++) {
      const parents = level[i].getParents();
      while (parents.hasNext()) {
        const parent = parents.next();
        if (parent.getId() === rootId) return file;
        next.push(parent);
      }
    }
    level = next;
  }
  throw new Error("not one of our files");
}

function download(body) {
  const file = ownFile(body.fileId);
  if (file.isTrashed()) return { ok: false, error: "the file was removed from Drive" };
  return {
    ok: true,
    base64: Utilities.base64Encode(file.getBlob().getBytes()),
    name: file.getName(),
    mimeType: file.getMimeType(),
  };
}

function trash(body) {
  ownFile(body.fileId).setTrashed(true);
  return { ok: true };
}

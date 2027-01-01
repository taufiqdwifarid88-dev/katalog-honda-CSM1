/**
 * Template Google Apps Script Web App untuk Katalog Honda CSM1
 *
 * Cara pakai singkat:
 * 1. Buka Google Spreadsheet Anda -> Extensions -> Apps Script.
 * 2. Tempel seluruh isi file ini ke Code.gs, lalu simpan.
 * 3. (Opsional) Tambahkan Script Property bernama ADMIN_TOKEN
 *    di Project Settings -> Script properties untuk memproteksi penulisan (POST).
 * 4. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin URL Web App (/exec) ke admin.html (menu Integrasi Database)
 *    dan/atau ke config.js agar sinkron ke semua pengunjung.
 */

var SHEET_SETTINGS = 'Settings';
var SHEET_UNITS = 'Units';
var SHEET_CREDIT = 'CreditSchemes';
var MAX_CELL_CHARS = 49000;
var DEFAULT_DRIVE_FOLDER_ID = '1KPoBMA8TpYo1kQEdNgRWNPW9_ShwS5KP';
var MAX_DRIVE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
var ALLOWED_IMAGE_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

// Opsional: bisa isi token di sini atau lebih aman lewat Script Properties (key: ADMIN_TOKEN)
var FALLBACK_ADMIN_TOKEN = '';

function getDriveFolderId_() {
  try {
    var propFolder = PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID');
    if (propFolder && String(propFolder).trim()) {
      return String(propFolder).trim();
    }
  } catch (err) {
    // Abaikan jika ScriptProperties belum tersedia
  }
  return String(DEFAULT_DRIVE_FOLDER_ID || '').trim();
}

function sanitizeFileSlug_(value, fallback) {
  var slug = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || (fallback || 'image');
}

function uploadImageToDrive_(body) {
  var folderId = getDriveFolderId_();
  if (!folderId) {
    return { ok: false, error: 'DRIVE_FOLDER_ID belum dikonfigurasi.' };
  }

  var rawMime = String(body.mimeType || '').trim().toLowerCase();
  if (rawMime === 'image/jpg') rawMime = 'image/jpeg';
  var ext = ALLOWED_IMAGE_MIME[rawMime];
  if (!ext) {
    return {
      ok: false,
      error: 'Format gambar tidak didukung (' + (rawMime || 'kosong') + '). Gunakan JPEG, PNG, atau WebP.'
    };
  }

  var rawBase64 = String(body.base64Data || '').trim();
  if (!rawBase64) {
    return { ok: false, error: 'Data gambar (base64Data) kosong.' };
  }
  // Hapus prefix data URL jika dikirim bersama header
  var commaIdx = rawBase64.indexOf(',');
  if (rawBase64.indexOf('data:') === 0 && commaIdx > 0) {
    rawBase64 = rawBase64.slice(commaIdx + 1);
  }
  rawBase64 = rawBase64.replace(/\s+/g, '');

  // Cek estimasi ukuran sebelum decode (base64 ~4/3 ukuran byte asli)
  if (rawBase64.length > Math.ceil(MAX_DRIVE_IMAGE_BYTES * 4 / 3) + 1024) {
    return { ok: false, error: 'Ukuran gambar melebihi batas maksimal 10 MB.' };
  }

  var bytes;
  try {
    bytes = Utilities.base64Decode(rawBase64);
  } catch (err) {
    return { ok: false, error: 'Data base64 gambar tidak valid.' };
  }
  if (!bytes || !bytes.length) {
    return { ok: false, error: 'File gambar kosong.' };
  }
  if (bytes.length > MAX_DRIVE_IMAGE_BYTES) {
    return { ok: false, error: 'Ukuran gambar melebihi batas maksimal 10 MB.' };
  }

  var unitSlug = body.unitName ? sanitizeFileSlug_(body.unitName, 'unit') : '';
  var variantSlug = body.variantName ? sanitizeFileSlug_(body.variantName, '') : '';
  var baseFromFile = body.fileName ? sanitizeFileSlug_(String(body.fileName).replace(/\.[^.]+$/, ''), 'motor') : 'motor';
  var nameParts = [];
  if (unitSlug) nameParts.push(unitSlug);
  if (variantSlug) nameParts.push(variantSlug);
  if (!nameParts.length) nameParts.push(baseFromFile);
  nameParts.push(String(new Date().getTime()));
  var finalName = nameParts.join('-') + ext;

  var folder = DriveApp.getFolderById(folderId);
  var blob = Utilities.newBlob(bytes, rawMime, finalName);
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var fileId = file.getId();
  return {
    ok: true,
    fileId: fileId,
    fileName: finalName,
    url: 'https://lh3.googleusercontent.com/d/' + fileId,
    viewUrl: file.getUrl(),
    fallbackUrl: 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1200'
  };
}

function getAdminToken_() {
  try {
    var propToken = PropertiesService.getScriptProperties().getProperty('ADMIN_TOKEN');
    if (propToken && String(propToken).trim()) {
      return String(propToken).trim();
    }
  } catch (err) {
    // Abaikan jika ScriptProperties belum tersedia
  }
  return String(FALLBACK_ADMIN_TOKEN || '').trim();
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  }
  return sheet;
}

function parseJsonSafe_(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch (err) {
    return fallback;
  }
}

function parseBoolean_(value) {
  if (value === true || value === 1) return true;
  if (typeof value === 'string') {
    var normalized = value.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'ya' || normalized === 'yes';
  }
  return false;
}

function readSettings_(ss) {
  var sheet = ss.getSheetByName(SHEET_SETTINGS);
  var out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < values.length; i++) {
    var key = String(values[i][0] || '').trim();
    if (key) out[key] = values[i][1];
  }
  return out;
}

function readCatalogData_(ss) {
  var settings = readSettings_(ss);
  var unitsSheet = ss.getSheetByName(SHEET_UNITS);
  var creditSheet = ss.getSheetByName(SHEET_CREDIT);

  if (!unitsSheet || unitsSheet.getLastRow() < 2) {
    return { empty: true, data: null };
  }

  var creditMap = {};
  if (creditSheet && creditSheet.getLastRow() >= 2) {
    var creditRows = creditSheet.getRange(2, 1, creditSheet.getLastRow() - 1, 5).getValues();
    for (var c = 0; c < creditRows.length; c++) {
      var unitId = Number(creditRows[c][0]);
      var dpAmount = Number(creditRows[c][2]);
      var tenor = Number(creditRows[c][3]);
      var installment = Number(creditRows[c][4]);
      if (!unitId || !dpAmount || !tenor || !installment) continue;
      if (!creditMap[unitId]) creditMap[unitId] = {};
      if (!creditMap[unitId][dpAmount]) creditMap[unitId][dpAmount] = {};
      creditMap[unitId][dpAmount][tenor] = installment;
    }
  }

  var lastCol = unitsSheet.getLastColumn();
  var unitColCount = lastCol >= 8 ? 8 : 7;
  var unitRows = unitsSheet.getRange(2, 1, unitsSheet.getLastRow() - 1, unitColCount).getValues();
  var units = [];
  for (var u = 0; u < unitRows.length; u++) {
    var row = unitRows[u];
    var id = Number(row[0]);
    var name = String(row[1] || '').trim();
    if (!id || !name) continue;
    var dpByAmount = creditMap[id] || {};
    var downPayments = Object.keys(dpByAmount)
      .map(function (dpKey) {
        return {
          amount: Number(dpKey),
          payments: dpByAmount[dpKey]
        };
      })
      .sort(function (a, b) { return a.amount - b.amount; });

    units.push({
      id: id,
      name: name,
      price: Number(row[2]) || 0,
      category: String(row[3] || 'Matic'),
      img: String(row[4] || ''),
      tenors: parseJsonSafe_(String(row[5] || ''), [11, 17, 23, 29, 35, 47]),
      variants: parseJsonSafe_(String(row[6] || ''), []),
      hidden: unitColCount >= 8 ? parseBoolean_(row[7]) : false,
      downPayments: downPayments
    });
  }

  if (!units.length) {
    return { empty: true, data: null };
  }

  return {
    empty: false,
    data: {
      dealerName: String(settings.dealerName || 'AutoDealer'),
      whatsapp: String(settings.whatsapp || '6281234567890'),
      heroTitle: String(settings.heroTitle || 'Katalog Pricelist Terbaru'),
      heroSubtitle: String(settings.heroSubtitle || ''),
      logoUrl: String(settings.logoUrl || ''),
      accentColor: String(settings.accentColor || '#cc0000'),
      heroStyle: String(settings.heroStyle || 'dark'),
      tenors: parseJsonSafe_(String(settings.tenorsJson || ''), [11, 17, 23, 29, 35, 47]),
      updatedAt: String(settings.updatedAt || ''),
      units: units
    }
  };
}

function setUnitHidden_(ss, unitId, hiddenValue) {
  var targetId = Number(unitId);
  if (!isFinite(targetId) || targetId <= 0) {
    return { ok: false, code: 'INVALID_UNIT_ID', error: 'ID unit tidak valid.' };
  }

  var unitsSheet = ss.getSheetByName(SHEET_UNITS);
  if (!unitsSheet || unitsSheet.getLastRow() < 2) {
    return {
      ok: false,
      code: 'UNIT_NOT_FOUND',
      error: 'Sheet Units belum berisi data. Gunakan "Publish ke GAS" terlebih dahulu.'
    };
  }

  if (String(unitsSheet.getRange(1, 8).getValue() || '').trim() === '') {
    unitsSheet.getRange(1, 8).setValue('hidden');
  }

  var rowCount = unitsSheet.getLastRow() - 1;
  var idRows = unitsSheet.getRange(2, 1, rowCount, 1).getValues();
  var foundRowIndex = -1;
  for (var i = 0; i < idRows.length; i++) {
    if (Number(idRows[i][0]) === targetId) {
      foundRowIndex = i + 2;
      break;
    }
  }

  if (foundRowIndex < 0) {
    return {
      ok: false,
      code: 'UNIT_NOT_FOUND',
      error: 'Unit ID ' + targetId + ' belum ditemukan di Google Sheets.'
    };
  }

  var nextHidden = parseBoolean_(hiddenValue);
  unitsSheet.getRange(foundRowIndex, 8).setValue(nextHidden);

  var updatedAt = new Date().toISOString();
  var settingsSheet = getOrCreateSheet_(ss, SHEET_SETTINGS, ['key', 'value']);
  var updatedAtWritten = false;
  if (settingsSheet.getLastRow() >= 2) {
    var settingsRows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 1).getValues();
    for (var s = 0; s < settingsRows.length; s++) {
      if (String(settingsRows[s][0] || '').trim() === 'updatedAt') {
        settingsSheet.getRange(s + 2, 2).setValue(updatedAt);
        updatedAtWritten = true;
        break;
      }
    }
  }
  if (!updatedAtWritten) {
    settingsSheet.getRange(Math.max(2, settingsSheet.getLastRow() + 1), 1, 1, 2).setValues([['updatedAt', updatedAt]]);
  }

  return {
    ok: true,
    id: targetId,
    hidden: nextHidden,
    updatedAt: updatedAt,
    supportsHidden: true,
    schemaVersion: 2,
    message: nextHidden ? 'Unit disembunyikan di Google Sheets.' : 'Unit ditampilkan kembali di Google Sheets.'
  };
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'getCatalog';
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var hasToken = Boolean(getAdminToken_());

    if (action === 'ping') {
      var unitsSheet = ss.getSheetByName(SHEET_UNITS);
      var unitCount = unitsSheet && unitsSheet.getLastRow() >= 2 ? unitsSheet.getLastRow() - 1 : 0;
      var settings = readSettings_(ss);
      return jsonResponse_({
        ok: true,
        status: 'connected',
        unitCount: unitCount,
        updatedAt: settings.updatedAt || null,
        requiresToken: hasToken,
        driveFolderConfigured: Boolean(getDriveFolderId_()),
        supportsHidden: true,
        schemaVersion: 2
      });
    }

    var catalog = readCatalogData_(ss);
    if (catalog.empty) {
      return jsonResponse_({
        ok: true,
        empty: true,
        data: null,
        supportsHidden: true,
        schemaVersion: 2,
        message: 'Sheet belum berisi data katalog. Silakan Publish dari Admin Panel.'
      });
    }

    return jsonResponse_({
      ok: true,
      empty: false,
      supportsHidden: true,
      schemaVersion: 2,
      data: catalog.data
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);
    var requiredToken = getAdminToken_();

    if (requiredToken && String(body.token || '').trim() !== requiredToken) {
      return jsonResponse_({
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Token/PIN admin tidak valid atau kosong.'
      });
    }

    var action = body.action || 'syncAll';
    if (action === 'verifyToken') {
      return jsonResponse_({ ok: true, message: 'Token valid.' });
    }

    if (action === 'uploadImage') {
      return jsonResponse_(uploadImageToDrive_(body));
    }

    if (action === 'saveWebSettings') {
      lock.waitLock(15000);
      lockAcquired = true;
      var webSettings = body.data || {};
      var webSs = SpreadsheetApp.getActiveSpreadsheet();
      var webSheet = getOrCreateSheet_(webSs, SHEET_SETTINGS, ['key', 'value']);
      var webRows = [
        ['dealerName', String(webSettings.dealerName || 'AutoDealer')],
        ['whatsapp', String(webSettings.whatsapp || '6281234567890')],
        ['heroTitle', String(webSettings.heroTitle || 'Katalog Pricelist Terbaru')],
        ['heroSubtitle', String(webSettings.heroSubtitle || '')],
        ['logoUrl', String(webSettings.logoUrl || '')],
        ['accentColor', /^#[0-9a-f]{6}$/i.test(String(webSettings.accentColor || '')) ? String(webSettings.accentColor) : '#cc0000'],
        ['heroStyle', ['dark', 'brand', 'light'].indexOf(String(webSettings.heroStyle || 'dark')) >= 0 ? String(webSettings.heroStyle || 'dark') : 'dark'],
        ['updatedAt', new Date().toISOString()]
      ];
      var webLastRow = webSheet.getLastRow();
      var webExisting = webLastRow > 1 ? webSheet.getRange(2, 1, webLastRow - 1, 2).getValues() : [];
      var webRowByKey = {};
      for (var w = 0; w < webExisting.length; w++) {
        var webKey = String(webExisting[w][0] || '').trim();
        if (webKey) webRowByKey[webKey] = w + 2;
      }
      for (var s = 0; s < webRows.length; s++) {
        var settingRow = webRows[s];
        if (webRowByKey[settingRow[0]]) webSheet.getRange(webRowByKey[settingRow[0]], 2).setValue(settingRow[1]);
        else webSheet.getRange(Math.max(2, webSheet.getLastRow() + 1), 1, 1, 2).setValues([settingRow]);
      }
      return jsonResponse_({ ok: true, updatedAt: webRows[webRows.length - 1][1], message: 'Pengaturan web tersimpan tanpa menulis ulang katalog/skema kredit.' });
    }

    if (action === 'setUnitHidden') {
      lock.waitLock(15000);
      lockAcquired = true;
      var ssHidden = SpreadsheetApp.getActiveSpreadsheet();
      return jsonResponse_(setUnitHidden_(ssHidden, body.id, body.hidden));
    }

    if (action !== 'syncAll') {
      return jsonResponse_({ ok: false, error: 'Action tidak dikenali: ' + action });
    }

    lock.waitLock(15000);
    lockAcquired = true;

    var payload = body.data || {};
    var units = Array.isArray(payload.units) ? payload.units : [];
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    var settingsSheet = getOrCreateSheet_(ss, SHEET_SETTINGS, ['key', 'value']);
    var unitsSheet = getOrCreateSheet_(ss, SHEET_UNITS, ['id', 'name', 'price', 'category', 'img', 'tenorsJson', 'variantsJson', 'hidden']);
    var creditSheet = getOrCreateSheet_(ss, SHEET_CREDIT, ['unit_id', 'nama_unit', 'uang_muka', 'tenor_bulan', 'angsuran_per_bulan']);

    // Upgrade header sheet Units lama (7 kolom) agar mendukung kolom ke-8 (hidden)
    if (String(unitsSheet.getRange(1, 8).getValue() || '').trim() === '') {
      unitsSheet.getRange(1, 8).setValue('hidden');
    }

    var updatedAt = payload.updatedAt || new Date().toISOString();

    var unitRows = [];
    var creditRows = [];

    for (var i = 0; i < units.length; i++) {
      var unit = units[i];
      var imgStr = String(unit.img || '');
      var variantsStr = JSON.stringify(unit.variants || []);
      if (imgStr.length > MAX_CELL_CHARS) {
        return jsonResponse_({
          ok: false,
          error: 'Foto unit "' + unit.name + '" melebihi batas 50.000 karakter sel Google Sheets. Gunakan foto lebih kecil atau URL statis.'
        });
      }
      if (variantsStr.length > MAX_CELL_CHARS) {
        return jsonResponse_({
          ok: false,
          error: 'Data varian warna "' + unit.name + '" melebihi batas 50.000 karakter sel Google Sheets. Gunakan URL gambar untuk foto varian.'
        });
      }

      unitRows.push([
        Number(unit.id),
        String(unit.name || ''),
        Number(unit.price) || 0,
        String(unit.category || 'Matic'),
        imgStr,
        JSON.stringify(unit.tenors || payload.tenors || []),
        variantsStr,
        parseBoolean_(unit.hidden)
      ]);

      var plans = Array.isArray(unit.downPayments) ? unit.downPayments : [];
      for (var p = 0; p < plans.length; p++) {
        var plan = plans[p];
        var payments = plan.payments || {};
        var tenorKeys = Object.keys(payments);
        for (var t = 0; t < tenorKeys.length; t++) {
          var tenorKey = tenorKeys[t];
          var installment = Number(payments[tenorKey]);
          if (Number(plan.amount) > 0 && Number(tenorKey) > 0 && installment > 0) {
            creditRows.push([
              Number(unit.id),
              String(unit.name || ''),
              Number(plan.amount),
              Number(tenorKey),
              installment
            ]);
          }
        }
      }
    }

    var settingsRows = [
      ['dealerName', String(payload.dealerName || 'AutoDealer')],
      ['whatsapp', String(payload.whatsapp || '6281234567890')],
      ['heroTitle', String(payload.heroTitle || 'Katalog Pricelist Terbaru')],
      ['heroSubtitle', String(payload.heroSubtitle || '')],
      ['logoUrl', String(payload.logoUrl || '')],
      ['accentColor', /^#[0-9a-f]{6}$/i.test(String(payload.accentColor || '')) ? String(payload.accentColor) : '#cc0000'],
      ['heroStyle', ['dark', 'brand', 'light'].indexOf(String(payload.heroStyle || 'dark')) >= 0 ? String(payload.heroStyle || 'dark') : 'dark'],
      ['tenorsJson', JSON.stringify(payload.tenors || [])],
      ['updatedAt', updatedAt]
    ];

    // Tulis Settings
    if (settingsSheet.getLastRow() > 1) {
      settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 2).clearContent();
    }
    settingsSheet.getRange(2, 1, settingsRows.length, 2).setValues(settingsRows);

    // Tulis Units
    if (unitsSheet.getLastRow() > 1) {
      unitsSheet.getRange(2, 1, unitsSheet.getLastRow() - 1, 8).clearContent();
    }
    if (unitRows.length) {
      unitsSheet.getRange(2, 1, unitRows.length, 8).setValues(unitRows);
    }

    // Tulis CreditSchemes secara batch
    if (creditSheet.getLastRow() > 1) {
      creditSheet.getRange(2, 1, creditSheet.getLastRow() - 1, 5).clearContent();
    }
    if (creditRows.length) {
      creditSheet.getRange(2, 1, creditRows.length, 5).setValues(creditRows);
    }

    return jsonResponse_({
      ok: true,
      unitCount: unitRows.length,
      schemeCount: creditRows.length,
      updatedAt: updatedAt,
      supportsHidden: true,
      schemaVersion: 2,
      message: 'Data berhasil disinkronkan ke Google Sheets (' + unitRows.length + ' unit).'
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    if (lockAcquired) {
      try {
        lock.releaseLock();
      } catch (ignore) {}
    }
  }
}

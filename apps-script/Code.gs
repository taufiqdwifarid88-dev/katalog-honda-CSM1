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

// Opsional: bisa isi token di sini atau lebih aman lewat Script Properties (key: ADMIN_TOKEN)
var FALLBACK_ADMIN_TOKEN = '';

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
      tenors: parseJsonSafe_(String(settings.tenorsJson || ''), [11, 17, 23, 29, 35, 47]),
      updatedAt: String(settings.updatedAt || ''),
      units: units
    }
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
        requiresToken: hasToken
      });
    }

    var catalog = readCatalogData_(ss);
    if (catalog.empty) {
      return jsonResponse_({
        ok: true,
        empty: true,
        data: null,
        message: 'Sheet belum berisi data katalog. Silakan Publish dari Admin Panel.'
      });
    }

    return jsonResponse_({
      ok: true,
      empty: false,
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
  try {
    lock.waitLock(15000);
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

    if (action !== 'syncAll') {
      return jsonResponse_({ ok: false, error: 'Action tidak dikenali: ' + action });
    }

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
      message: 'Data berhasil disinkronkan ke Google Sheets (' + unitRows.length + ' unit).'
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

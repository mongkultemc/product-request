/* Telegram Product Request — Mini App front end. */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG;
  var BC = window.Barcode;
  var tg = window.Telegram && window.Telegram.WebApp;
  var inTelegram = !!(tg && tg.initData);

  var DRAFT_KEY = 'pr_draft_v1';
  var PROFILE_KEY = 'pr_profile_v1';
  var PRODUCT_FIELDS = ['nameEn', 'nameKh', 'brand', 'size', 'productType', 'storage', 'supplierName',
    'unitType', 'currency', 'costPrice', 'sellPrice', 'packType', 'unitsPerPack', 'packBarcode', 'packSellPrice',
    'pack2Type', 'pack2Units', 'pack2Barcode', 'pack2SellPrice', 'currentPrice', 'packCurrentPrice', 'pack2CurrentPrice'];
  // Fields hidden (and not sent) in Price update mode
  var NEW_ONLY_FIELDS = ['nameKh', 'brand', 'size', 'productType', 'storage'];
  var UPDATE_ONLY_FIELDS = ['currentPrice', 'packCurrentPrice', 'pack2CurrentPrice'];

  var $ = function (sel) { return document.querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var form = $('#formScreen');

  var state = {
    stations: [],
    vendors: [],
    station: '',        // chosen station from the list
    stationIsOther: false,
    profile: null,      // {name, phone, station}
    photos: [],         // data URLs (compressed JPEG)
    dupMatches: {},     // barcode -> matches[]
    submitting: false,
    edit: null,         // {id, photoCount, status} while editing a request from My requests
  };

  // ---------- small helpers ----------
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  function field(name) { return form.querySelector('[name="' + name + '"]'); }
  function val(name) { var el = field(name); return el ? String(el.value || '').trim() : ''; }
  function isUpdate() { var r = form.querySelector('input[name="reqType"]:checked'); return !!r && r.value === 'Update'; }
  function hasPack2() { return hasPack() && !$('#pack2Wrap').hidden; }
  function showPack2(on) { $('#pack2Wrap').hidden = !on; $('#pack2Add').hidden = !!on; }
  function hasPack() { var r = form.querySelector('input[name="hasPack"]:checked'); return !!r && r.value === 'yes'; }
  function showMsg(el, text, kind) { el.textContent = text; el.className = 'msg ' + (kind || ''); el.hidden = !text; }
  function alertBox(text) { if (inTelegram && tg.showAlert) tg.showAlert(text); else window.alert(text); }
  function confirmBox(text) {
    return new Promise(function (resolve) {
      if (inTelegram && tg.showConfirm) tg.showConfirm(text, function (ok) { resolve(!!ok); });
      else resolve(window.confirm(text));
    });
  }
  function haptic(kind) { try { tg.HapticFeedback.notificationOccurred(kind); } catch (e) { /* not in Telegram */ } }
  function busy(on, text) { $('#busy').hidden = !on; $('#busyText').textContent = text || ''; }
  function parseNum(s) { s = String(s || '').replace(/,/g, '').trim(); if (!/^\d*\.?\d+$/.test(s)) return NaN; return parseFloat(s); }

  // ---------- API ----------
  function api(action, data) {
    if (!CFG.APPS_SCRIPT_URL || CFG.APPS_SCRIPT_URL.indexOf('PASTE') === 0) {
      return Promise.reject(new Error('APPS_SCRIPT_URL is not set in config.js'));
    }
    var payload = Object.assign({ action: action, initData: inTelegram ? tg.initData : '' }, data || {});
    // No Content-Type header on purpose: text/plain avoids a CORS preflight that Apps Script can't answer.
    return fetch(CFG.APPS_SCRIPT_URL, { method: 'POST', body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) throw new Error(j.error || 'Server error'); return j; });
  }

  // ---------- dropdowns ----------
  function fillSelects() {
    $$('select[data-options]').forEach(function (sel) {
      var opts = CFG[sel.getAttribute('data-options')] || [];
      var blank = sel.hasAttribute('data-no-blank') ? '' : '<option value="">— choose · ជ្រើសរើស —</option>';
      sel.innerHTML = blank + opts.map(function (o) {
        return '<option value="' + o[0] + '">' + o[0] + ' · ' + o[1] + '</option>';
      }).join('');
    });
  }

  // ---------- station / profile ----------
  // ---------- pick lists: closing ----------
  function closeButton(onClose) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'close'; b.textContent = '✕ Close · បិទ';
    b.addEventListener('click', function (e) { e.stopPropagation(); onClose(); });
    return b;
  }
  function exactMatch(list, text) {
    text = text.trim().toLowerCase();
    if (!text) return '';
    for (var i = 0; i < list.length; i++) if (list[i].toLowerCase() === text) return list[i];
    return '';
  }
  // Closing keeps what was chosen; if the typed text is exactly a list item, that item is chosen.
  function closeStationList() {
    if ($('#stationList').hidden) return;
    $('#stationList').hidden = true;
    if (!state.station && !state.stationIsOther) {
      var m = exactMatch(state.stations, $('#stationSearch').value);
      if (m) chooseStation(m, false);
    }
  }
  function closeVendorList() {
    if ($('#vendorList').hidden) return;
    $('#vendorList').hidden = true;
    if (!state.vendorChosen && $('#vendorOtherWrap').hidden) {
      var m = exactMatch(state.vendors, $('#vendorSearch').value);
      if (m) chooseVendor(m, false);
    }
  }

  function renderStationList() {
    var q = $('#stationSearch').value.trim().toLowerCase();
    var list = $('#stationList');
    var matches = state.stations.filter(function (s) { return !q || s.toLowerCase().indexOf(q) >= 0; }).slice(0, 40);
    list.innerHTML = '';
    list.appendChild(closeButton(closeStationList));
    matches.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = s;
      b.addEventListener('click', function () { chooseStation(s, false); });
      list.appendChild(b);
    });
    var other = document.createElement('button');
    other.type = 'button'; other.className = 'other';
    other.textContent = '➕ Other: type name · ផ្សេងទៀត';
    other.addEventListener('click', function () { chooseStation('', true); });
    list.appendChild(other);
    list.hidden = false;
  }
  function chooseStation(name, isOther) {
    state.station = name; state.stationIsOther = isOther;
    $('#stationSearch').value = isOther ? 'Other · ផ្សេងទៀត' : name;
    $('#stationOtherWrap').hidden = !isOther;
    $('#stationList').hidden = true;
    $('#stationSearch').classList.remove('invalid');
    if (isOther) $('#stationOther').focus();
    saveDraft();
  }
  // ---------- vendor picker (same idea as the station list) ----------
  var NEW_VENDOR_LABEL = '➕ New vendor · អ្នកលក់ថ្មី';
  function setVendorValue() {
    var other = !$('#vendorOtherWrap').hidden;
    var o = $('#vendorOther').value.trim();
    field('supplierName').value = other ? (o ? 'Other: ' + o : '') : (state.vendorChosen || '');
  }
  function renderVendorList() {
    var q = $('#vendorSearch').value.trim().toLowerCase();
    var list = $('#vendorList');
    var matches = state.vendors.filter(function (v) { return !q || v.toLowerCase().indexOf(q) >= 0; }).slice(0, 40);
    list.innerHTML = '';
    list.appendChild(closeButton(closeVendorList));
    matches.forEach(function (v) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = v;
      b.addEventListener('click', function () { chooseVendor(v, false); });
      list.appendChild(b);
    });
    var other = document.createElement('button');
    other.type = 'button'; other.className = 'other';
    other.textContent = NEW_VENDOR_LABEL + ': type name · វាយឈ្មោះ';
    other.addEventListener('click', function () { chooseVendor('', true); });
    list.appendChild(other);
    list.hidden = false;
  }
  function chooseVendor(name, isOther) {
    state.vendorChosen = isOther ? '' : name;
    $('#vendorSearch').value = isOther ? NEW_VENDOR_LABEL : name;
    $('#vendorOtherWrap').hidden = !isOther;
    $('#vendorList').hidden = true;
    $('#vendorSearch').classList.remove('invalid');
    setVendorValue();
    if (isOther) $('#vendorOther').focus();
    saveDraft();
  }
  /** Shows a saved value ("NAME" or "Other: NAME") in the picker. */
  function showVendor(value) {
    value = value || '';
    var other = value.indexOf('Other: ') === 0;
    state.vendorChosen = other ? '' : value;
    $('#vendorSearch').value = other ? NEW_VENDOR_LABEL : value;
    $('#vendorOther').value = other ? value.slice(7) : '';
    $('#vendorOtherWrap').hidden = !other;
    field('supplierName').value = value;
  }

  function currentStation() {
    if (state.stationIsOther) { var o = $('#stationOther').value.trim(); return o ? 'Other: ' + o : ''; }
    return state.station;
  }
  function showProfile(p) {
    state.profile = p;
    var complete = p && p.station && p.name && p.position && p.phone;
    $('#profileView').hidden = !complete;
    $('#profileEdit').hidden = !!complete;
    if (complete) {
      $('#profileStation').textContent = p.station;
      $('#profileWho').textContent = p.name + ' · ' + p.position + ' · ' + p.phone;
    }
    if (p) {
      $('#dealerName').value = p.name || '';
      $('#dealerPosition').value = p.position || '';
      $('#dealerPhone').value = p.phone || '';
      if (p.station) {
        var other = p.station.indexOf('Other: ') === 0;
        state.station = other ? '' : p.station; state.stationIsOther = other;
        $('#stationSearch').value = other ? 'Other · ផ្សេងទៀត' : p.station;
        $('#stationOther').value = other ? p.station.slice(7) : '';
        $('#stationOtherWrap').hidden = !other;
      }
    }
  }
  function currentDealer() {
    if (!$('#profileEdit').hidden) {
      return { name: $('#dealerName').value.trim(), position: $('#dealerPosition').value.trim(), phone: $('#dealerPhone').value.trim(), station: currentStation() };
    }
    return state.profile;
  }

  // ---------- barcode checks ----------
  var dupTimer = null;
  function onBarcodeInput(inputId, msgId) {
    var input = $('#' + inputId);
    var code = BC.normalizeBarcode(input.value);
    var msg = $('#' + msgId);
    input.classList.remove('invalid');
    if (!code) { showMsg(msg, ''); return; }
    if (!/^\d+$/.test(code)) { showMsg(msg, 'Digits only · លេខតែប៉ុណ្ណោះ', 'error'); return; }
    if (code.length < 8) { showMsg(msg, ''); return; }
    var lines = [];
    var kind = 'ok';
    var cd = BC.checkDigitOk(code);
    if (code.length > 14) { lines.push('Too long (max 14 digits) · វែងពេក'); kind = 'error'; }
    else if (cd === false) { lines.push('⚠️ Check digit looks wrong. Please re-scan or check the number. · លេខបាកូដហាក់ដូចជាខុស សូមពិនិត្យម្តងទៀត'); kind = 'warn'; }
    else if (cd === true) lines.push('✓ Barcode format OK');
    showMsg(msg, lines.join('\n'), kind);
    if (kind !== 'error') scheduleDupCheck(inputId, code, msg, lines, kind);
  }
  function scheduleDupCheck(inputId, code, msg, baseLines, baseKind) {
    clearTimeout(dupTimer);
    if (!inTelegram) return;
    dupTimer = setTimeout(function () {
      api('checkBarcode', { code: code }).then(function (r) {
        state.dupMatches[code] = r.matches || [];
        if (inputId === 'barcode' && isUpdate()) {
          showMsg(msg, baseLines.join('\n'), baseKind); // price update: the product is expected to exist
        } else if (r.matches && r.matches.length) {
          var lines = baseLines.filter(function (l) { return l.indexOf('✓') !== 0; });
          lines.push('⚠️ This barcode already exists · បាកូដនេះមានរួចហើយ:\n' + r.matches.map(function (m) { return '• ' + m; }).join('\n') +
            '\nYou can still submit. · អ្នកនៅតែអាចដាក់ស្នើបាន');
          showMsg(msg, lines.join('\n'), 'warn');
        } else {
          showMsg(msg, baseLines.join('\n'), baseKind);
        }
      }).catch(function () { /* duplicate check is best-effort */ });
    }, 500);
  }

  // ---------- scanner ----------
  var Scanner = { active: false, stream: null, timer: null, controls: null, target: null, audio: null };
  var detectorPromise = null;
  var zxingPromise = null;

  function getDetector() {
    if (!detectorPromise) {
      detectorPromise = (function () {
        if (!('BarcodeDetector' in window)) return Promise.resolve(null);
        return window.BarcodeDetector.getSupportedFormats().then(function (supported) {
          var want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'].filter(function (f) { return supported.indexOf(f) >= 0; });
          if (want.indexOf('ean_13') < 0) return null;
          return new window.BarcodeDetector({ formats: want });
        }).catch(function () { return null; });
      })();
    }
    return detectorPromise;
  }
  function loadZXing() {
    if (window.ZXingBrowser) return Promise.resolve(window.ZXingBrowser);
    if (!zxingPromise) {
      zxingPromise = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = CFG.ZXING_URL;
        s.onload = function () { window.ZXingBrowser ? resolve(window.ZXingBrowser) : reject(new Error('Scanner library failed')); };
        s.onerror = function () { zxingPromise = null; reject(new Error('Could not load scanner library. Check internet.')); };
        document.head.appendChild(s);
      });
    }
    return zxingPromise;
  }
  function beep() {
    try {
      var ctx = Scanner.audio; if (!ctx) return;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 1500; g.gain.value = 0.15;
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.12);
    } catch (e) { /* no audio */ }
  }
  function fillBarcode(targetId, code) {
    var input = $('#' + targetId);
    input.value = code;
    if (targetId === 'barcode') { $('#noBarcode').checked = false; input.disabled = false; }
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function onScanned(code) {
    if (!Scanner.active) return;
    code = BC.normalizeBarcode(code);
    if (!/^\d{8,14}$/.test(code)) return; // ignore partial / non-product codes, keep scanning
    beep(); haptic('success');
    var target = Scanner.target;
    closeScanner();
    fillBarcode(target, code);
  }
  function openScanner(targetId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alertBox('Live camera is not available here. Use 🖼️ photo of barcode, or type it. · កាមេរ៉ាមិនដំណើរការ សូមថតរូបបាកូដ ឬវាយបញ្ចូល');
      return;
    }
    try { Scanner.audio = Scanner.audio || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* ignore */ }
    Scanner.target = targetId; Scanner.active = true;
    $('#scanner').hidden = false;
    var video = $('#scanVideo');
    getDetector().then(function (detector) {
      if (detector) {
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
          .then(function (stream) {
            if (!Scanner.active) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
            Scanner.stream = stream; video.srcObject = stream;
            return video.play().then(function () {
              var tick = function () {
                if (!Scanner.active) return;
                var p = video.readyState >= 2 ? detector.detect(video) : Promise.resolve([]);
                p.then(function (codes) {
                  if (codes && codes.length) onScanned(codes[0].rawValue);
                }).catch(function () { /* frame not ready */ }).then(function () {
                  if (Scanner.active) Scanner.timer = setTimeout(tick, 150);
                });
              };
              tick();
            });
          });
      }
      return loadZXing().then(function (ZX) {
        var reader = new ZX.BrowserMultiFormatReader();
        return reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video, function (result) {
          if (result) onScanned(result.getText());
        }).then(function (controls) {
          Scanner.controls = controls;
          if (!Scanner.active) controls.stop();
        });
      });
    }).catch(function (err) {
      closeScanner();
      alertBox('Camera error: ' + (err && err.message ? err.message : err) +
        '\nUse 🖼️ photo of barcode, or type it. · សូមថតរូបបាកូដ ឬវាយបញ្ចូល');
    });
  }
  function closeScanner() {
    Scanner.active = false;
    clearTimeout(Scanner.timer);
    if (Scanner.controls) { try { Scanner.controls.stop(); } catch (e) { /* ignore */ } Scanner.controls = null; }
    if (Scanner.stream) { Scanner.stream.getTracks().forEach(function (t) { t.stop(); }); Scanner.stream = null; }
    var video = $('#scanVideo'); video.srcObject = null;
    $('#scanner').hidden = true;
  }

  // Photo-of-barcode fallback
  var photoScanTarget = 'barcode';
  function decodeFromFile(file) {
    busy(true, 'Reading barcode… · កំពុងអាន');
    return getDetector().then(function (detector) {
      if (detector && window.createImageBitmap) {
        return createImageBitmap(file).then(function (bmp) { return detector.detect(bmp); }).then(function (codes) {
          if (codes && codes.length) return codes[0].rawValue;
          throw new Error('not found');
        });
      }
      return loadZXing().then(function (ZX) {
        var url = URL.createObjectURL(file);
        var reader = new ZX.BrowserMultiFormatReader();
        return reader.decodeFromImageUrl(url).then(function (r) { URL.revokeObjectURL(url); return r.getText(); },
          function (e) { URL.revokeObjectURL(url); throw e; });
      });
    }).then(function (code) {
      busy(false); haptic('success'); fillBarcode(photoScanTarget, BC.normalizeBarcode(code));
    }).catch(function () {
      busy(false); haptic('error');
      alertBox('Could not read the barcode. Try a closer, sharper photo, or type the number. · មិនអាចអានបាកូដបាន សូមថតម្តងទៀត ឬវាយលេខ');
    });
  }

  // ---------- product photos ----------
  function compress(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var s = Math.min(1, CFG.PHOTO_MAX_SIDE / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.round(w * s); c.height = Math.round(h * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', CFG.PHOTO_QUALITY));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Cannot read image')); };
      img.src = url;
    });
  }
  function addPhotos(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    var room = CFG.MAX_PHOTOS - state.photos.length;
    if (files.length > room) alertBox('Maximum ' + CFG.MAX_PHOTOS + ' photos · អតិបរមា ' + CFG.MAX_PHOTOS + ' រូប');
    files = files.slice(0, Math.max(0, room));
    if (!files.length) return;
    busy(true, 'Preparing photos… · កំពុងរៀបចំរូបថត');
    files.reduce(function (p, f) {
      return p.then(function () { return compress(f).then(function (d) { state.photos.push(d); }); });
    }, Promise.resolve()).catch(function () {
      alertBox('One photo could not be read. · រូបថតមួយមិនអាចអានបាន');
    }).then(function () { busy(false); renderPhotos(); });
  }
  // Live camera for product photos. Telegram's in-app browser often ignores
  // capture="environment" and opens the file picker, so we use our own camera.
  var PhotoCam = { stream: null };
  function photoCamCount() {
    $('#photoCamCount').textContent = state.photos.length + ' / ' + CFG.MAX_PHOTOS + ' photos · រូប';
  }
  function openPhotoCam() {
    if (state.photos.length >= CFG.MAX_PHOTOS) {
      alertBox('Maximum ' + CFG.MAX_PHOTOS + ' photos · អតិបរមា ' + CFG.MAX_PHOTOS + ' រូប');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('#photoCamera').click(); return; }
    $('#photoCam').hidden = false; photoCamCount();
    var video = $('#photoCamVideo');
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false,
    }).then(function (stream) {
      if ($('#photoCam').hidden) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      PhotoCam.stream = stream; video.srcObject = stream;
      return video.play();
    }).catch(function (err) {
      closePhotoCam();
      alertBox('Camera error: ' + (err && err.message ? err.message : err) +
        '\nUse 🖼️ Gallery instead. · កាមេរ៉ាមិនដំណើរការ សូមប្រើវិចិត្រសាល');
    });
  }
  function takePhoto() {
    var video = $('#photoCamVideo');
    var w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return; // camera not ready yet
    var s = Math.min(1, CFG.PHOTO_MAX_SIDE / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    state.photos.push(c.toDataURL('image/jpeg', CFG.PHOTO_QUALITY));
    haptic('success');
    video.classList.remove('cam-flash'); void video.offsetWidth; video.classList.add('cam-flash');
    renderPhotos(); photoCamCount();
    if (state.photos.length >= CFG.MAX_PHOTOS) closePhotoCam();
  }
  function closePhotoCam() {
    if (PhotoCam.stream) { PhotoCam.stream.getTracks().forEach(function (t) { t.stop(); }); PhotoCam.stream = null; }
    $('#photoCamVideo').srcObject = null;
    $('#photoCam').hidden = true;
  }
  function renderPhotos() {
    var grid = $('#photoGrid');
    grid.innerHTML = '';
    state.photos.forEach(function (d, i) {
      var div = document.createElement('div'); div.className = 'ph';
      var img = document.createElement('img'); img.src = d; img.alt = 'Photo ' + (i + 1);
      var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'rm'; rm.textContent = '✕';
      rm.addEventListener('click', function () { state.photos.splice(i, 1); renderPhotos(); });
      var num = document.createElement('span'); num.className = 'num'; num.textContent = i + 1;
      div.appendChild(img); div.appendChild(rm); div.appendChild(num);
      grid.appendChild(div);
    });
  }

  // ---------- new / update mode ----------
  function applyMode() {
    document.body.classList.toggle('mode-update', isUpdate());
    var title = isUpdate() ? 'Price update · កែប្រែតម្លៃ' : 'Add product · បន្ថែមផលិតផល';
    document.title = title;
    if ($('#barcode').value) onBarcodeInput('barcode', 'barcodeMsg');
  }

  // ---------- draft (photos are not saved: too big for localStorage) ----------
  function saveDraft() {
    var d = { edit: state.edit, reqType: isUpdate() ? 'Update' : 'New', hasPack: hasPack(), barcode: $('#barcode').value, noBarcode: $('#noBarcode').checked,
      dealerName: $('#dealerName').value, dealerPosition: $('#dealerPosition').value, hasPack2: hasPack2(), dealerPhone: $('#dealerPhone').value,
      station: state.station, stationIsOther: state.stationIsOther, stationOther: $('#stationOther').value };
    PRODUCT_FIELDS.forEach(function (n) { d[n] = field(n).value; });
    lsSet(DRAFT_KEY, d);
  }
  function restoreDraft() {
    var d = lsGet(DRAFT_KEY);
    if (!d) return;
    PRODUCT_FIELDS.forEach(function (n) { if (d[n] != null) field(n).value = d[n]; });
    $('#barcode').value = d.barcode || '';
    $('#noBarcode').checked = !!d.noBarcode; $('#barcode').disabled = !!d.noBarcode;
    form.querySelector('input[name="hasPack"][value="' + (d.hasPack ? 'yes' : 'no') + '"]').checked = true;
    $('#packFields').hidden = !d.hasPack;
    showPack2(!!d.hasPack2);
    showVendor(d.supplierName);
    if (d.edit && d.edit.id) { state.edit = d.edit; showFormInfo('edit'); }
    field('currency').value = 'USD';
    if (!field('unitType').value) field('unitType').value = 'Unit';
    form.querySelector('input[name="reqType"][value="' + (d.reqType === 'Update' ? 'Update' : 'New') + '"]').checked = true;
    if (!$('#profileEdit').hidden) {
      if (d.dealerName) $('#dealerName').value = d.dealerName;
      if (d.dealerPosition) $('#dealerPosition').value = d.dealerPosition;
      if (d.dealerPhone) $('#dealerPhone').value = d.dealerPhone;
      if (d.station || d.stationIsOther) {
        state.station = d.station || ''; state.stationIsOther = !!d.stationIsOther;
        $('#stationSearch').value = d.stationIsOther ? 'Other · ផ្សេងទៀត' : d.station;
        $('#stationOther').value = d.stationOther || '';
        $('#stationOtherWrap').hidden = !d.stationIsOther;
      }
    }
    if ($('#barcode').value) onBarcodeInput('barcode', 'barcodeMsg');
  }
  function resetProductForm() {
    PRODUCT_FIELDS.forEach(function (n) { field(n).value = n === 'currency' ? 'USD' : n === 'unitType' ? 'Unit' : ''; });
    $('#barcode').value = ''; $('#barcode').disabled = false; $('#noBarcode').checked = false;
    form.querySelector('input[name="hasPack"][value="no"]').checked = true; $('#packFields').hidden = true; showPack2(false); showVendor('');
    showMsg($('#barcodeMsg'), ''); showMsg($('#packBarcodeMsg'), ''); showMsg($('#pack2BarcodeMsg'), ''); showMsg($('#formError'), '');
    state.photos = []; renderPhotos();
    $$('.invalid').forEach(function (el) { el.classList.remove('invalid'); });
    state.edit = null; showFormInfo(null);
    lsDel(DRAFT_KEY);
  }

  // ---------- validation + submit ----------
  function validate() {
    var errors = [];
    var bad = function (el, msg) { if (el) el.classList.add('invalid'); errors.push({ el: el, msg: msg }); };
    $$('.invalid').forEach(function (el) { el.classList.remove('invalid'); });

    var dealer = currentDealer() || {};
    if (!dealer.station) bad(state.stationIsOther ? $('#stationOther') : $('#stationSearch'), 'Choose your station · ជ្រើសរើសស្ថានីយ');
    if (!dealer.name) bad($('#dealerName'), 'Enter your name · បញ្ចូលឈ្មោះ');
    if (!dealer.position) bad($('#dealerPosition'), 'Enter your position · បញ្ចូលតួនាទី');
    if (!dealer.phone || !/^[+\d][\d\s-]{5,}$/.test(dealer.phone)) bad($('#dealerPhone'), 'Enter a valid phone · បញ្ចូលលេខទូរស័ព្ទ');

    var upd = isUpdate();
    var barcode = $('#noBarcode').checked ? 'NONE' : BC.normalizeBarcode($('#barcode').value);
    if (!BC.barcodeFormatOk(barcode)) bad($('#barcode'), 'Barcode must be 8–14 digits, or tick "No barcode" · បាកូដត្រូវមាន ៨–១៤ ខ្ទង់');

    if (!val('nameEn')) bad(field('nameEn'), 'Enter product name (English) · បញ្ចូលឈ្មោះផលិតផល');
    if (!val('supplierName')) bad($('#vendorOtherWrap').hidden ? $('#vendorSearch') : $('#vendorOther'),
      'Choose the Supplier/Vendor (or New vendor, or WHOLESALE) · ជ្រើសរើសអ្នកផ្គត់ផ្គង់/អ្នកលក់');
    var current = upd ? (val('currentPrice') === '' ? '' : parseNum(val('currentPrice'))) : '';
    if (upd && !(current > 0)) bad(field('currentPrice'), 'Enter the current selling price · បញ្ចូលតម្លៃលក់បច្ចុប្បន្ន');
    ['packCurrentPrice', 'pack2CurrentPrice'].forEach(function (n) {
      if (upd && val(n) !== '' && !(parseNum(val(n)) > 0)) bad(field(n), 'Current Pack/Carton price must be a number above 0 · តម្លៃបច្ចុប្បន្នត្រូវធំជាង ០');
    });
    var cost = upd && val('costPrice') === '' ? '' : parseNum(val('costPrice'));
    var sell = val('sellPrice') === '' ? '' : parseNum(val('sellPrice'));
    if (cost !== '' && !(cost > 0)) bad(field('costPrice'), 'Cost price must be a number above 0 · តម្លៃដើមត្រូវធំជាង ០');
    if (sell !== '' && !(sell > 0)) bad(field('sellPrice'), 'Requested selling price must be a number above 0 · តម្លៃលក់ដែលស្នើត្រូវធំជាង ០');

    // Pack/Carton UMs. Field names: [type, units, barcode, price]
    var unitType = val('unitType') || 'Unit';
    function readPack(names) {
      var units = val(names[1]);
      var pb = BC.normalizeBarcode(val(names[2]));
      var ps = val(names[3]) === '' ? '' : parseNum(val(names[3]));
      if (!val(names[0])) bad(field(names[0]), 'Choose Pack or Carton · ជ្រើសរើសកញ្ចប់ ឬកេស');
      else if (val(names[0]) === unitType) bad(field(names[0]), 'Pack/Carton must be different from "Sold by" · ត្រូវខុសពី "លក់ជា"');
      if (!/^\d+$/.test(units) || parseInt(units, 10) <= 1) bad(field(names[1]), 'Units per Pack/Carton must be a whole number above 1 · ចំនួនត្រូវធំជាង ១');
      if (pb && !/^\d{8,14}$/.test(pb)) bad(field(names[2]), 'Pack/Carton barcode must be 8–14 digits · បាកូដកញ្ចប់/កេស ៨–១៤ ខ្ទង់');
      if (pb && pb === barcode) bad(field(names[2]), 'Pack/Carton barcode is the same as the unit barcode · បាកូដកញ្ចប់/កេសដូចបាកូដឯកតា');
      if (ps !== '' && !(ps > 0)) bad(field(names[3]), 'Requested Pack/Carton selling price must be a number above 0 · តម្លៃលក់កញ្ចប់/កេសត្រូវធំជាង ០');
      return { packType: val(names[0]), unitsPerPack: parseInt(units, 10), packBarcode: pb, packSellPrice: ps };
    }
    var pack = hasPack() ? readPack(['packType', 'unitsPerPack', 'packBarcode', 'packSellPrice']) : null;
    var pack2 = hasPack2() ? readPack(['pack2Type', 'pack2Units', 'pack2Barcode', 'pack2SellPrice']) : null;
    if (pack && pack2) {
      if (pack.packType && pack.packType === pack2.packType) bad(field('pack2Type'), 'The 2nd Pack/Carton must be a different type · ប្រភេទត្រូវខុសគ្នា');
      if (pack.packBarcode && pack.packBarcode === pack2.packBarcode) bad(field('pack2Barcode'), 'Both Pack/Carton barcodes are the same · បាកូដដូចគ្នា');
    }
    if (upd) {
      if (cost === '' && sell === '' && !(pack && pack.packSellPrice !== '') && !(pack2 && pack2.packSellPrice !== '')) {
        bad(field('costPrice'), 'Enter the new cost or selling price · សូមបញ្ចូលតម្លៃដើម ឬតម្លៃលក់ថ្មី');
      }
    }
    var minPhotos = state.edit && state.edit.photoCount > 0 ? 0 : CFG.MIN_PHOTOS;
    if (state.photos.length < minPhotos) errors.push({ el: $('#photoGrid'), msg: 'Add at least ' + CFG.MIN_PHOTOS + ' photo · បន្ថែមរូបថតយ៉ាងហោចណាស់ ' + CFG.MIN_PHOTOS });

    var out = {
      errors: errors,
      dealer: dealer,
      product: {
        requestType: upd ? 'Update' : 'New',
        barcode: barcode, nameEn: val('nameEn'), nameKh: val('nameKh'), brand: val('brand'), size: val('size'),
        productType: val('productType'), storage: val('storage'), supplierName: val('supplierName'),
        unitType: unitType, currency: 'USD', costPrice: cost, sellPrice: sell, hasPack: !!pack,
        packType: pack ? pack.packType : '', unitsPerPack: pack ? pack.unitsPerPack : '', packBarcode: pack ? pack.packBarcode : '',
        packSellPrice: pack ? pack.packSellPrice : '',
        hasPack2: !!pack2, pack2Type: pack2 ? pack2.packType : '', pack2Units: pack2 ? pack2.unitsPerPack : '',
        pack2Barcode: pack2 ? pack2.packBarcode : '', pack2SellPrice: pack2 ? pack2.packSellPrice : '',
        currentPrice: current, packCurrentPrice: pack ? val('packCurrentPrice') : '', pack2CurrentPrice: pack2 ? val('pack2CurrentPrice') : '',
      },
    };
    (upd ? NEW_ONLY_FIELDS : UPDATE_ONLY_FIELDS).forEach(function (n) { out.product[n] = ''; });
    return out;
  }

  function submit() {
    if (state.submitting) return;
    var v = validate();
    if (v.errors.length) {
      showMsg($('#formError'), v.errors.map(function (e) { return '• ' + e.msg; }).join('\n'), 'error');
      var first = v.errors[0].el; if (first && first.scrollIntoView) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      haptic('error');
      return;
    }
    showMsg($('#formError'), '');
    if (!inTelegram) { alertBox('Please open this form from the Telegram bot. · សូមបើកតាម Telegram bot'); return; }

    var upd = v.product.requestType === 'Update';
    var editId = state.edit ? state.edit.id : '';
    var matches = (upd ? [] : state.dupMatches[v.product.barcode] || []).filter(function (m) { return !editId || m.indexOf('Request ' + editId + ':') < 0; });
    var go = matches.length
      ? confirmBox('This barcode already exists as:\n' + matches.join('\n') + '\n\nContinue? · បន្តទៀតទេ?')
      : Promise.resolve(true);
    go.then(function (ok) {
      if (!ok) return;
      state.submitting = true;
      busy(true, 'Sending… · កំពុងផ្ញើ');
      if (tg.MainButton) tg.MainButton.showProgress(false);
      var photos = state.photos.map(function (d) { return d.slice(d.indexOf(',') + 1); });
      return api('submit', { dealer: v.dealer, product: v.product, photos: photos, editId: editId }).then(function (r) {
        lsSet(PROFILE_KEY, v.dealer);
        showProfile(v.dealer);
        resetProductForm();
        haptic('success');
        $('#doneId').textContent = '#' + r.id;
        $('#doneNote').textContent = r.edited ? 'Changes saved. It is back in the queue for review. · បានរក្សាទុក ហើយកំពុងរង់ចាំការពិនិត្យម្តងទៀត'
          : r.duplicate ? 'Note: barcode already existed — the team will check. · បាកូដមានរួចហើយ ក្រុមការងារនឹងពិនិត្យ' : '';
        form.hidden = true; $('#doneScreen').hidden = false;
        if (tg.MainButton) tg.MainButton.hide();
        window.scrollTo(0, 0);
      }).catch(function (err) {
        haptic('error');
        alertBox('Not sent: ' + err.message + '\nYour form is kept. Try again. · មិនទាន់ផ្ញើ សូមព្យាយាមម្តងទៀត');
      }).then(function () {
        state.submitting = false; busy(false);
        if (tg.MainButton) tg.MainButton.hideProgress();
      });
    });
  }

  // ---------- my requests ----------
  var STATUS_LABEL = {
    New: ['Waiting for review · កំពុងរង់ចាំ', 'st-new'],
    Approved: ['Approved · បានអនុម័ត', 'st-ok'],
    Imported: ['Added to POS · បានបញ្ចូលក្នុង POS', 'st-done'],
    Rejected: ['Rejected · បានបដិសេធ', 'st-bad'],
  };
  var myReturnTo = null;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function loadMyRequests() {
    var list = $('#myList');
    list.innerHTML = '';
    if (!inTelegram) { list.appendChild(el('p', 'muted', 'Open from the Telegram bot to see your requests. · សូមបើកតាម Telegram bot')); return; }
    list.appendChild(el('p', 'muted', 'Loading… · កំពុងផ្ទុក'));
    api('myRequests').then(function (r) {
      list.innerHTML = '';
      if (!r.requests.length) { list.appendChild(el('p', 'muted', 'No requests yet. · មិនទាន់មានសំណើ')); return; }
      r.requests.forEach(function (q) {
        var st = STATUS_LABEL[q.status] || [q.status, 'st-new'];
        var card = el('section', 'card req-item');
        var top = el('div', 'row-between');
        var idEl = el('span', 'strong', '#' + q.id);
        if (q.type === 'Update') idEl.appendChild(el('span', 'type-tag muted', '💲 Price update · កែប្រែតម្លៃ'));
        top.appendChild(idEl);
        top.appendChild(el('span', 'badge ' + st[1], st[0]));
        card.appendChild(top);
        card.appendChild(el('div', '', (q.name || '—') + (q.size && q.name.toLowerCase().indexOf(q.size.toLowerCase()) < 0 ? ' ' + q.size : '')));
        card.appendChild(el('div', 'muted small', q.date + ' · ' + (q.barcode === 'NONE' ? 'No barcode · គ្មានបាកូដ' : q.barcode)));
        if (q.note) {
          card.appendChild(el('div', 'msg ' + (q.status === 'Rejected' ? 'error' : 'warn') + ' note-box',
            '💬 Note from the product team · កំណត់ចំណាំពីក្រុមការងារ:\n' + q.note));
        }
        if (q.status === 'Rejected' && q.editable) {
          card.appendChild(el('div', 'muted small', 'Tap ✏️ Edit to fix it and send it again. · ចុច ✏️ កែ ដើម្បីកែ ហើយផ្ញើម្តងទៀត'));
        }
        var actions = el('div', 'req-actions');
        var copyBtn = el('button', 'btn secondary', '📄 Copy · ចម្លង');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', function () { openInForm(q, false); });
        actions.appendChild(copyBtn);
        if (q.editable) {
          var editBtn = el('button', 'btn secondary', '✏️ Edit · កែ');
          editBtn.type = 'button';
          editBtn.addEventListener('click', function () { openInForm(q, true); });
          actions.appendChild(editBtn);
        }
        card.appendChild(actions);
        list.appendChild(card);
      });
    }).catch(function (err) {
      list.innerHTML = '';
      list.appendChild(el('div', 'msg error', 'Could not load: ' + err.message + ' · មិនអាចផ្ទុកបាន'));
    });
  }
  /** Copy (new request) or Edit (same request id) from My requests. */
  function openInForm(q, asEdit) {
    var go = hasFormData() ? confirmBox('This replaces what is in the form now. Continue? · នេះនឹងជំនួសទិន្នន័យក្នុងទម្រង់ បន្តទេ?') : Promise.resolve(true);
    go.then(function (ok) {
      if (!ok) return;
      fillForm(q.fields || {}, q.type);
      state.edit = asEdit ? { id: q.id, photoCount: q.photoCount, status: q.status } : null;
      state.copiedFrom = asEdit ? '' : q.id;
      showFormInfo(asEdit ? 'edit' : 'copy');
      saveDraft();
      myReturnTo = form;
      closeMy();
      haptic('success');
    });
  }
  function hasFormData() {
    return !!($('#barcode').value || $('#noBarcode').checked || state.photos.length ||
      PRODUCT_FIELDS.some(function (n) { return n !== 'currency' && n !== 'unitType' && val(n); }));
  }
  function fillForm(f, type) {
    resetProductForm();
    form.querySelector('input[name="reqType"][value="' + (type === 'Update' ? 'Update' : 'New') + '"]').checked = true;
    var none = f.barcode === 'NONE';
    $('#noBarcode').checked = none; $('#barcode').disabled = none; $('#barcode').value = none ? '' : (f.barcode || '');
    PRODUCT_FIELDS.forEach(function (n) { if (f[n] != null && f[n] !== '' && n !== 'supplierName') field(n).value = f[n]; });
    field('currency').value = 'USD';
    if (!field('unitType').value) field('unitType').value = 'Unit'; // older rows: Bottle, Can, ...
    form.querySelector('input[name="hasPack"][value="' + (f.hasPack ? 'yes' : 'no') + '"]').checked = true;
    $('#packFields').hidden = !f.hasPack;
    showPack2(!!f.hasPack2);
    showVendor(f.supplierName || '');
    applyMode();
    if ($('#packBarcode').value) onBarcodeInput('packBarcode', 'packBarcodeMsg');
    if ($('#pack2Barcode').value) onBarcodeInput('pack2Barcode', 'pack2BarcodeMsg');
  }
  /** Banner at the top of the form: editing #id, copied from #id, or nothing. */
  function showFormInfo(kind) {
    var box = $('#formInfo'), note = $('#editPhotoNote');
    note.hidden = true;
    if (kind === 'edit' && state.edit) {
      box.className = 'msg warn form-info';
      $('#formInfoText').textContent = '✏️ Editing #' + state.edit.id + '. Sending saves the changes to the same request. · កំពុងកែ #' + state.edit.id;
      $('#formInfoClose').textContent = '✕ Cancel editing · បោះបង់ការកែ';
      if (state.edit.photoCount > 0) {
        note.textContent = 'This request already has ' + state.edit.photoCount + ' photo(s). Add more only if needed. · សំណើនេះមានរូបថតរួចហើយ ' + state.edit.photoCount;
        note.hidden = false;
      }
    } else if (kind === 'copy' && state.copiedFrom) {
      box.className = 'msg ok form-info';
      $('#formInfoText').textContent = '📄 Copied from #' + state.copiedFrom + '. Change what is different and add photos. · បានចម្លងពី #' + state.copiedFrom;
      $('#formInfoClose').textContent = '✕ Hide · លាក់';
    } else {
      box.hidden = true;
      return;
    }
    box.hidden = false;
  }
  function openMy() {
    myReturnTo = $('#doneScreen').hidden ? form : $('#doneScreen');
    form.hidden = true; $('#doneScreen').hidden = true; $('#myScreen').hidden = false;
    if (inTelegram && tg.MainButton) tg.MainButton.hide();
    if (inTelegram && tg.BackButton) tg.BackButton.show();
    window.scrollTo(0, 0);
    loadMyRequests();
  }
  function closeMy() {
    if ($('#myScreen').hidden) return;
    $('#myScreen').hidden = true;
    (myReturnTo || form).hidden = false;
    if (inTelegram && tg.BackButton) tg.BackButton.hide();
    if (inTelegram && tg.MainButton && myReturnTo !== $('#doneScreen')) tg.MainButton.show();
    window.scrollTo(0, 0);
  }

  // ---------- wiring ----------
  function init() {
    fillSelects();
    field('unitType').value = 'Unit';
    if (tg) {
      tg.ready(); tg.expand();
      if (tg.MainButton && inTelegram) {
        tg.MainButton.setText('Submit · ដាក់ស្នើ');
        tg.MainButton.onClick(submit);
        tg.MainButton.show();
      }
    }
    if (!inTelegram) {
      $('#submitBtn').hidden = false;
      var b = $('#banner'); b.hidden = false;
      b.textContent = 'Preview mode: open this page from the Telegram bot to submit. · សូមបើកតាម Telegram bot ដើម្បីដាក់ស្នើ';
    }
    $('#submitBtn').addEventListener('click', submit);

    // Station search
    $('#stationSearch').addEventListener('focus', renderStationList);
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!$('#stationList').contains(t) && t !== $('#stationSearch')) closeStationList();
      if (!$('#vendorList').contains(t) && t !== $('#vendorSearch')) closeVendorList();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.key === 'Enter') {
        if (e.target === $('#stationSearch')) { e.preventDefault(); closeStationList(); e.target.blur(); }
        if (e.target === $('#vendorSearch')) { e.preventDefault(); closeVendorList(); e.target.blur(); }
      }
    });
    $('#vendorSearch').addEventListener('focus', renderVendorList);
    $('#vendorSearch').addEventListener('input', function () {
      state.vendorChosen = ''; $('#vendorOtherWrap').hidden = true; setVendorValue(); renderVendorList();
    });
    $('#vendorOther').addEventListener('input', function () { setVendorValue(); saveDraft(); });
    $('#stationSearch').addEventListener('input', function () { state.station = ''; state.stationIsOther = false; $('#stationOtherWrap').hidden = true; renderStationList(); });
    $('#profileEditBtn').addEventListener('click', function () { $('#profileView').hidden = true; $('#profileEdit').hidden = false; });

    // Barcode
    $('#barcode').addEventListener('input', function () { onBarcodeInput('barcode', 'barcodeMsg'); });
    $('#packBarcode').addEventListener('input', function () { onBarcodeInput('packBarcode', 'packBarcodeMsg'); });
    $('#pack2Barcode').addEventListener('input', function () { onBarcodeInput('pack2Barcode', 'pack2BarcodeMsg'); });
    $('#pack2Add').addEventListener('click', function () { showPack2(true); saveDraft(); field('pack2Type').focus(); });
    $('#pack2Remove').addEventListener('click', function () {
      ['pack2Type', 'pack2Units', 'pack2Barcode', 'pack2SellPrice'].forEach(function (n) { field(n).value = ''; });
      showMsg($('#pack2BarcodeMsg'), ''); showPack2(false); saveDraft();
    });
    $$('input[name="reqType"]').forEach(function (r) { r.addEventListener('change', function () { applyMode(); saveDraft(); }); });
    $('#noBarcode').addEventListener('change', function () {
      $('#barcode').disabled = this.checked;
      if (this.checked) { $('#barcode').value = ''; showMsg($('#barcodeMsg'), ''); }
      saveDraft();
    });
    $$('[data-scan]').forEach(function (b) { b.addEventListener('click', function () { openScanner(b.getAttribute('data-scan')); }); });
    $$('[data-scan-photo]').forEach(function (b) {
      b.addEventListener('click', function () { photoScanTarget = b.getAttribute('data-scan-photo'); $('#barcodePhotoInput').click(); });
    });
    $('#barcodePhotoInput').addEventListener('change', function () { if (this.files[0]) decodeFromFile(this.files[0]); this.value = ''; });
    $('#scanClose').addEventListener('click', closeScanner);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) return;
      if (Scanner.active) closeScanner();
      if (!$('#photoCam').hidden) closePhotoCam();
    });

    // Pack toggle
    $$('input[name="hasPack"]').forEach(function (r) {
      r.addEventListener('change', function () { $('#packFields').hidden = !hasPack(); saveDraft(); });
    });

    // Photos
    $('#photoCameraBtn').addEventListener('click', openPhotoCam);
    $('#photoCamShutter').addEventListener('click', takePhoto);
    $('#photoCamClose').addEventListener('click', closePhotoCam);
    ['#photoCamera', '#photoGallery'].forEach(function (id) {
      $(id).addEventListener('change', function () { addPhotos(this.files); this.value = ''; });
    });

    // Draft autosave
    form.addEventListener('input', saveDraft);
    form.addEventListener('change', saveDraft);

    // My requests
    $$('[data-open-my]').forEach(function (b) { b.addEventListener('click', openMy); });
    $('#formInfoClose').addEventListener('click', function () {
      if (!state.edit) { state.copiedFrom = ''; showFormInfo(null); return; }
      confirmBox('Stop editing #' + state.edit.id + ' and clear the form? · បោះបង់ការកែ?').then(function (ok) {
        if (ok) { resetProductForm(); window.scrollTo(0, 0); }
      });
    });
    $('#myBack').addEventListener('click', closeMy);
    $('#myRefresh').addEventListener('click', loadMyRequests);
    if (inTelegram && tg.BackButton) tg.BackButton.onClick(closeMy);

    // Done screen
    $('#addAnotherBtn').addEventListener('click', function () {
      $('#doneScreen').hidden = true; form.hidden = false;
      if (tg && tg.MainButton && inTelegram) tg.MainButton.show();
      window.scrollTo(0, 0);
    });
    $('#closeBtn').addEventListener('click', function () { if (inTelegram) tg.close(); else window.close(); });

    // Profile: local copy first (instant), then the server copy (source of truth)
    showProfile(lsGet(PROFILE_KEY));
    restoreDraft();
    applyMode();
    if (inTelegram) {
      api('profile').then(function (r) {
        state.stations = r.stations || [];
        state.vendors = r.vendors || [];
        if (r.dealer && r.dealer.station) { lsSet(PROFILE_KEY, r.dealer); showProfile(r.dealer); }
        if (r.dealer && r.dealer.canSubmit === false) {
          var b = $('#banner'); b.hidden = false;
          b.textContent = r.dealer.access === 'Blocked'
            ? 'Your account cannot send requests. Please contact the product team. · គណនីរបស់អ្នកមិនអាចផ្ញើសំណើបានទេ'
            : 'Your account is waiting for approval. You can fill the form, but sending may be refused. · គណនីរបស់អ្នកកំពុងរង់ចាំការអនុម័ត';
        }
      }).catch(function (err) {
        var b = $('#banner'); b.hidden = false;
        b.textContent = 'Could not reach the server: ' + err.message;
      });
    }
  }

  init();
})();

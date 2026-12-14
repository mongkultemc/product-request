/* Barcode helpers shared by the Mini App (browser) and the tests (Node). */
(function (root) {
  'use strict';

  /** Standard GS1 check digit test for EAN-8, UPC-A (12), EAN-13, GTIN-14. */
  function gtinValid(code) {
    if (!/^\d+$/.test(code)) return false;
    var digits = code.split('').map(Number);
    var check = digits.pop();
    var sum = 0;
    digits.reverse().forEach(function (n, i) { sum += n * (i % 2 === 0 ? 3 : 1); });
    return (10 - (sum % 10)) % 10 === check;
  }

  /** Expand an 8-digit UPC-E code to its 12-digit UPC-A form. */
  function upcEtoA(e) {
    var ns = e[0], d = e.slice(1, 7), c = e[7], last = d[5], m;
    if ('012'.indexOf(last) >= 0) m = d.slice(0, 2) + last + '0000' + d.slice(2, 5);
    else if (last === '3') m = d.slice(0, 3) + '00000' + d.slice(3, 5);
    else if (last === '4') m = d.slice(0, 4) + '00000' + d[4];
    else m = d.slice(0, 5) + '0000' + last;
    return ns + m + c;
  }

  /**
   * Returns true (check digit OK), false (wrong), or null (length we can't check).
   * 8 digits may be EAN-8 or UPC-E, so either passing counts as OK.
   */
  function checkDigitOk(code) {
    if (!/^\d+$/.test(code)) return null;
    if (code.length === 8) {
      return gtinValid(code) || ((code[0] === '0' || code[0] === '1') && gtinValid(upcEtoA(code)));
    }
    if (code.length === 12 || code.length === 13 || code.length === 14) return gtinValid(code);
    return null;
  }

  /** Barcode rule from the plan: 8–14 digits, or the word NONE. */
  function barcodeFormatOk(code) {
    return /^(\d{8,14}|NONE)$/.test(code);
  }

  function normalizeBarcode(raw) {
    var s = String(raw || '').replace(/\s+/g, '').toUpperCase();
    return s;
  }

  var api = {
    gtinValid: gtinValid,
    upcEtoA: upcEtoA,
    checkDigitOk: checkDigitOk,
    barcodeFormatOk: barcodeFormatOk,
    normalizeBarcode: normalizeBarcode,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Barcode = api;
})(this);

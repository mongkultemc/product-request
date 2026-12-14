/* Mini App settings. Nothing secret goes here — this file is public on GitHub Pages. */
window.APP_CONFIG = {
  // Paste the Apps Script web app URL (ends in /exec) after you deploy it. See SETUP.md step 5.
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbyPXW4J5fhnmlnEakjJ8QU38RsdAj2YL8q35njnEQ0EkwZxiz48vlUwRml3y-iUB7lD/exec',

  MIN_PHOTOS: 1,          // Open decision #9 (proposed: minimum 1)
  MAX_PHOTOS: 5,
  PHOTO_MAX_SIDE: 1280,   // px, long side
  PHOTO_QUALITY: 0.8,     // JPEG quality

  // Live-camera fallback when the phone has no native BarcodeDetector (e.g. iPhone).
  ZXING_URL: 'https://unpkg.com/@zxing/browser@0.1.5/umd/zxing-browser.min.js',

  // Dropdown choices. Edit freely.
  // = SEGMENT column of the category map ('Station Code name.xlsx' Sheet2). The admin picks the final
  // Sub-segment (BizAdvisor *Cateogry) in the sheet; dealers never choose category or tag.
  PRODUCT_TYPES: [
    ['SOFT DRINK', 'ភេសជ្ជៈ'],
    ['WATER', 'ទឹកសុទ្ធ'],
    ['HEALTHY DRINK', 'ភេសជ្ជៈសុខភាព'],
    ['MILK UHT', 'ទឹកដោះគោ UHT'],
    ['DAIRY', 'ផលិតផលទឹកដោះគោ'],
    ['ALCOHOL', 'គ្រឿងស្រវឹង'],
    ['SNACKS', 'នំចំណី'],
    ['BISCUIT & WAFER', 'នំប៊ីសស្ឃីត និងវ៉ាហ្វឺ'],
    ['SOFT CAKE', 'នំខេក'],
    ['CONFECTIONERY', 'ស្ករគ្រាប់ និងសូកូឡា'],
    ['INSTANT NOODLES', 'មីកញ្ចប់'],
    ['GROCERIES', 'គ្រឿងទេស និងម្ហូបអាហារ'],
    ['BAKERY', 'នំប៉័ង'],
    ['CHILLED FOOD', 'អាហារត្រជាក់'],
    ['FROZEN FOOD', 'អាហារកក'],
    ['PERSONAL CARE', 'ថែទាំខ្លួន'],
    ['HYGIENE AND HEALTH', 'អនាម័យ និងសុខភាព'],
    ['TOBACCO', 'ថ្នាំជក់'],
    ['BAZAAR', 'គ្រឿងប្រើប្រាស់ទូទៅ'],
  ],
  STORAGE_TYPES: [
    ['Room temperature', 'សីតុណ្ហភាពធម្មតា'],
    ['Chilled', 'ត្រជាក់'],
    ['Frozen', 'កក'],
  ],
  UNIT_TYPES: [
    ['Piece', 'ដុំ'], ['Bottle', 'ដប'], ['Can', 'កំប៉ុង'], ['Pack', 'កញ្ចប់'],
    ['Bag', 'ថង់'], ['Box', 'ប្រអប់'], ['Cup', 'កែវ'], ['Kg', 'គីឡូ'],
  ],
  // = BizAdvisor "Converted Um1". Only these three.
  PACK_TYPES: [
    ['Pack', 'កញ្ចប់'],
    ['Carton', 'កេស'],
    ['Inner Pack', 'កញ្ចប់តូចខាងក្នុង'],
  ],
};

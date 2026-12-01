/**
 * Minimal .xlsx writer for CSV Encoding Fixer (browser and Node).
 * No dependencies, no network. Builds one worksheet per call in memory.
 *
 * Columns whose every non-empty value is a plain number (no leading zero,
 * at most 15 digits) are written as numbers. Every other column is written
 * as text cells with the "@" (Text) number format, so values such as 00123,
 * postal codes and phone numbers keep their leading zeros.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./csv-fixer.js"));
  else root.XlsxWriter = factory(root.CsvFixer);
})(typeof globalThis !== "undefined" ? globalThis : this, function (C) {
  "use strict";

  var MAX_ROWS = 1048576;
  var MAX_COLS = 16384;
  var MAX_CELL = 32767;
  var PLAIN_NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?$/;

  function isPlainNumber(v) {
    if (!PLAIN_NUMBER.test(v)) return false;
    var digits = v.replace(/[-.]/g, "").replace(/^0+(?=\d)/, "");
    return digits.length <= 15;
  }

  function hasLeadingZero(v) {
    return /^[+-]?0\d/.test(v);
  }

  /**
   * Decide per column: "number" or "text".
   * Returns { types: [...], zeroCols: [indexes of text columns that hold a leading-zero value] }.
   */
  function columnTypes(headers, rows) {
    var n = headers.length;
    rows.forEach(function (r) {
      if (r.length > n) n = r.length;
    });
    var types = [];
    var zeroCols = [];
    for (var c = 0; c < n; c++) {
      var seen = 0;
      var numeric = true;
      var zero = false;
      for (var i = 0; i < rows.length; i++) {
        var v = rows[i][c];
        if (v === undefined || v === null || v === "") continue;
        v = String(v);
        seen++;
        if (hasLeadingZero(v)) zero = true;
        if (numeric && !isPlainNumber(v)) numeric = false;
      }
      types.push(seen > 0 && numeric ? "number" : "text");
      if (zero) zeroCols.push(c);
    }
    return { types: types, zeroCols: zeroCols };
  }

  function colName(i) {
    var s = "";
    i++;
    while (i > 0) {
      var m = (i - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      i = Math.floor((i - 1) / 26);
    }
    return s;
  }

  // Characters not allowed in XML 1.0 are dropped.
  var BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

  function esc(s) {
    return String(s)
      .replace(BAD_XML, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sheetName(name) {
    var s = String(name || "Sheet1")
      .replace(/\.(csv|txt|tsv)$/i, "")
      .replace(/[\[\]:*?\/\\]/g, "_")
      .replace(BAD_XML, "")
      .replace(/^'+|'+$/g, "");
    if (!s) s = "Sheet1";
    return s.length > 31 ? s.slice(0, 31) : s;
  }

  function xlsxFilename(name) {
    var base = String(name || "file.csv").replace(/[\\/:*?"<>|]+/g, "_");
    var stem = base.replace(/\.(csv|txt|tsv)$/i, "").replace(/(_utf8|_utf-8|_fixed)+$/i, "");
    return (stem || "file") + ".xlsx";
  }

  /**
   * Build an .xlsx file.
   * @param {string[]} headers
   * @param {string[][]} rows
   * @param {{sheetName?: string}} [opts]
   * @returns {{data: Uint8Array, types: string[], zeroCols: number[], truncated: number}}
   */
  function build(headers, rows, opts) {
    opts = opts || {};
    if (!C || !C.makeZip) throw new Error("CsvFixer.makeZip is required");
    if (rows.length + 1 > MAX_ROWS) throw new Error("too_many_rows");
    var info = columnTypes(headers, rows);
    var types = info.types;
    if (types.length > MAX_COLS) throw new Error("too_many_cols");

    var strings = [];
    var index = Object.create(null);
    var truncated = 0;
    function sst(v) {
      if (v.length > MAX_CELL) {
        v = v.slice(0, MAX_CELL);
        truncated++;
      }
      var k = "#" + v;
      if (index[k] === undefined) {
        index[k] = strings.length;
        strings.push(v);
      }
      return index[k];
    }

    var out = [];
    function row(cells, r, header) {
      var parts = ['<row r="' + r + '">'];
      for (var c = 0; c < types.length; c++) {
        var v = cells[c];
        if (v === undefined || v === null || v === "") continue;
        v = String(v);
        var ref = colName(c) + r;
        if (!header && types[c] === "number") parts.push('<c r="' + ref + '"><v>' + v + "</v></c>");
        else parts.push('<c r="' + ref + '" s="' + (header ? 2 : 1) + '" t="s"><v>' + sst(v) + "</v></c>");
      }
      parts.push("</row>");
      out.push(parts.join(""));
    }
    row(headers, 1, true);
    for (var i = 0; i < rows.length; i++) row(rows[i], i + 2, false);

    var cols = "";
    if (types.length) {
      cols = "<cols>";
      for (var c2 = 0; c2 < types.length; c2++) {
        // Whole text columns default to the Text format so new entries keep zeros too.
        cols += '<col min="' + (c2 + 1) + '" max="' + (c2 + 1) + '" width="14" customWidth="1"' + (types[c2] === "text" ? ' style="1"' : "") + "/>";
      }
      cols += "</cols>";
    }
    var lastRef = colName(Math.max(types.length, 1) - 1) + (rows.length + 1);

    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    var NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    var RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    var PKG = "http://schemas.openxmlformats.org/package/2006/relationships";

    var sheet =
      X +
      '<worksheet xmlns="' + NS + '" xmlns:r="' + RNS + '">' +
      '<dimension ref="A1:' + lastRef + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/>' +
      cols +
      "<sheetData>" + out.join("") + "</sheetData>" +
      "</worksheet>";

    var sharedParts = [];
    for (var s = 0; s < strings.length; s++) {
      var t = esc(strings[s]);
      var keep = /^\s|\s$|\n/.test(strings[s]) ? ' xml:space="preserve"' : "";
      sharedParts.push("<si><t" + keep + ">" + t + "</t></si>");
    }
    var shared = X + '<sst xmlns="' + NS + '" count="' + strings.length + '" uniqueCount="' + strings.length + '">' + sharedParts.join("") + "</sst>";

    var styles =
      X +
      '<styleSheet xmlns="' + NS + '">' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="3">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
      "</cellXfs>" +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      "</styleSheet>";

    var workbook =
      X +
      '<workbook xmlns="' + NS + '" xmlns:r="' + RNS + '">' +
      '<sheets><sheet name="' + esc(sheetName(opts.sheetName)) + '" sheetId="1" r:id="rId1"/></sheets>' +
      "</workbook>";

    var wbRels =
      X +
      '<Relationships xmlns="' + PKG + '">' +
      '<Relationship Id="rId1" Type="' + RNS + '/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="' + RNS + '/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId3" Type="' + RNS + '/sharedStrings" Target="sharedStrings.xml"/>' +
      "</Relationships>";

    var rels =
      X +
      '<Relationships xmlns="' + PKG + '">' +
      '<Relationship Id="rId1" Type="' + RNS + '/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>";

    var ML = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    var types_xml =
      X +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="' + ML + '.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + ML + '.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="' + ML + '.styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="' + ML + '.sharedStrings+xml"/>' +
      "</Types>";

    var enc = new TextEncoder();
    var data = C.makeZip([
      { name: "[Content_Types].xml", data: enc.encode(types_xml) },
      { name: "_rels/.rels", data: enc.encode(rels) },
      { name: "xl/workbook.xml", data: enc.encode(workbook) },
      { name: "xl/_rels/workbook.xml.rels", data: enc.encode(wbRels) },
      { name: "xl/styles.xml", data: enc.encode(styles) },
      { name: "xl/sharedStrings.xml", data: enc.encode(shared) },
      { name: "xl/worksheets/sheet1.xml", data: enc.encode(sheet) },
    ]);
    return { data: data, types: types, zeroCols: info.zeroCols, truncated: truncated };
  }

  return {
    build: build,
    columnTypes: columnTypes,
    colName: colName,
    sheetName: sheetName,
    xlsxFilename: xlsxFilename,
    isPlainNumber: isPlainNumber,
  };
});

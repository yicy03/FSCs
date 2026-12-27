// Adapted from yicy03/FSCs JV-Interpretation-EN.html & xps-figures/codec.js (MIT License).
// See PUBLICATION-FIGURES-LICENSE.txt for MIT and SIL OFL 1.1 notices.
/* Local vector PDF 1.7 writer (with embedded Liberation Sans CID Type2 fonts)
   plus high-DPI (300/600/1200 dpi) lossless RGB PNG and uncompressed RGB TIFF rasterizer. */
(function (global) {
  'use strict';

  const NMR = (global.NMR = global.NMR || {});
  const codec = (NMR.FigureCodec = {});

  function getFonts() {
    return global.NMR_PUB_FONTS || [];
  }

  // ---- Vector PDF 1.7 writer (point-based SVG coordinates) ----
  (() => {
    const enc = new TextEncoder();
    const bytes = (s) => enc.encode(s);
    const num = (value) => {
      if (!Number.isFinite(value) || Math.abs(value) > 1e15) {
        throw Error('A coordinate is outside the supported PDF range.');
      }
      return String(+value.toFixed(5));
    };
    const hex4 = (v) => v.toString(16).toUpperCase().padStart(4, '0');
    const pair = (x, y) => num(x) + ' ' + num(y);
    const attr = (el, name, fallback = 0) => parseFloat(el.getAttribute(name) || fallback);
    const ref = (n) => n + ' 0 R';

    function documentWriter() {
      const objects = [null, null, null, null];
      function add(content) { return objects.push([bytes(content)]) - 1; }
      function stream(data, extra = '') {
        if (typeof data === 'string') data = bytes(data);
        return objects.push([bytes('<< /Length ' + data.length + ' ' + extra + ' >>\nstream\n'), data, bytes('\nendstream')]) - 1;
      }
      function finish(w, h, content, resources) {
        objects[1] = [bytes('<< /Type /Catalog /Pages 2 0 R >>')];
        objects[2] = [bytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')];
        objects[3] = [bytes('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pair(w, h) + '] /Contents ' +
          ref(content) + ' /Resources << /Font << ' + resources + ' >> >> >>')];
        const chunks = [];
        let offset = 0;
        function put(chunk) {
          if (typeof chunk === 'string') chunk = bytes(chunk);
          chunks.push(chunk);
          offset += chunk.length;
        }
        put('%PDF-1.7\n%âãÏÓ\n');
        const offsets = ['0000000000 65535 f \n'];
        for (let i = 1; i < objects.length; i++) {
          offsets.push(String(offset).padStart(10, '0') + ' 00000 n \n');
          put(i + ' 0 obj\n');
          for (const chunk of objects[i]) put(chunk);
          put('\nendobj\n');
        }
        const start = offset;
        put('xref\n0 ' + objects.length + '\n' + offsets.join(''));
        put('trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n');
        return new Blob(chunks, { type: 'application/pdf' });
      }
      return { add, stream, finish };
    }

    function decodeBase64ToBytes(b64) {
      if (typeof atob === 'function') {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }
      if (typeof Buffer !== 'undefined') {
        return new Uint8Array(Buffer.from(b64, 'base64'));
      }
      throw Error('FONT: Base64 decoder unavailable.');
    }

    function fontReader(index) {
      const raw = getFonts()[index];
      if (!raw) throw Error('FONT: The embedded font is unavailable.');
      const data = decodeBase64ToBytes(raw);
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      const u = (i) => view.getUint16(i);
      const s = (i) => view.getInt16(i);
      const tables = {};
      for (let i = 0; i < u(4); i++) {
        const p = 12 + i * 16;
        tables[String.fromCharCode(...data.subarray(p, p + 4))] = view.getUint32(p + 8);
      }
      const { head, hhea, hmtx, cmap } = tables;
      let base;
      for (let i = 0; i < u(cmap + 2); i++) {
        const p = cmap + 4 + i * 8;
        const offset = cmap + view.getUint32(p + 4);
        if ((u(p) === 0 || (u(p) === 3 && u(p + 2) === 1)) && u(offset) === 4) { base = offset; break; }
      }
      if (!base) throw Error('FONT: The font has no Unicode character map.');
      const count = u(base + 6) / 2;
      const end = base + 14;
      const start = end + 2 * count + 2;
      const delta = start + 2 * count;
      const range = delta + 2 * count;

      function glyph(cp) {
        if (cp >= 65535) return 0;
        let i = 0;
        while (i < count && u(end + 2 * i) < cp) i++;
        if (i === count || cp < u(start + 2 * i)) return 0;
        const r = range + 2 * i;
        const ro = u(r);
        const gid = ro ? u(r + ro + 2 * (cp - u(start + 2 * i))) : cp;
        return gid ? (gid + s(delta + 2 * i)) & 65535 : 0;
      }
      const scale = (n) => Math.round((n * 1000) / u(head + 18));
      const widths = u(hhea + 34);
      const codes = new Map();

      function lookup(char) {
        const cp = char.codePointAt(0);
        if (codes.has(cp)) return codes.get(cp);
        let gid = glyph(cp), size = 1, rise = 0;
        // Preserve searchable Unicode chemical/NMR subscripts & superscripts (CDCl₃, DMSO-d₆, ¹H, ¹³C, ³J)
        const sub = '₀₁₂₃₄₅₆₇₈₉₊₋₍₎ₓₙ'.indexOf(char);
        const sup = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾'.indexOf(char);
        if (sub >= 0 || sup >= 0) {
          gid = glyph('0123456789+−()xn'.codePointAt(Math.max(sub, sup)));
          size = 0.66;
          rise = sub >= 0 ? -0.15 : 0.34;
        }
        if (!gid && (cp === 0x2009 || cp === 0x202f)) { gid = glyph(32); size = 0.72; }
        if (!gid) throw Error('FONT: The embedded font lacks a glyph for ' + char + '.');
        const item = { cp, gid, size, rise, cid: codes.size + 1, width: scale(u(hmtx + 4 * Math.min(gid, widths - 1))) };
        codes.set(cp, item);
        return item;
      }

      function embed(doc) {
        const name = index ? 'LiberationSans-Bold' : 'LiberationSans';
        const file = doc.stream(data, '/Length1 ' + data.length);
        const box = [36, 38, 40, 42].map((i) => scale(s(head + i))).join(' ');
        const desc = doc.add('<< /Type /FontDescriptor /FontName /' + name +
          ' /Flags 32 /FontBBox [' + box + '] /ItalicAngle 0 /Ascent ' + scale(s(hhea + 4)) +
          ' /Descent ' + scale(s(hhea + 6)) + ' /CapHeight ' + scale(s(tables['OS/2'] + 88)) +
          ' /StemV ' + (index ? 120 : 80) + ' /FontFile2 ' + ref(file) + ' >>');
        const used = Array.from(codes.values());
        const gids = new Uint8Array((used.length + 1) * 2);
        for (const item of used) { gids[item.cid * 2] = item.gid >> 8; gids[item.cid * 2 + 1] = item.gid & 255; }
        const mapping = doc.stream(gids);
        const cidFont = doc.add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /' + name +
          ' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>' +
          ' /FontDescriptor ' + ref(desc) + ' /CIDToGIDMap ' + ref(mapping) +
          ' /W [1 [' + used.map((g) => g.width).join(' ') + ']] >>');
        let map = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
          '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n' +
          '/CMapName /' + name + '-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
        for (let i = 0; i < used.length; i += 100) {
          const batch = used.slice(i, i + 100);
          map += batch.length + ' beginbfchar\n';
          for (const g of batch) map += '<' + hex4(g.cid) + '> <' + hex4(g.cp) + '>\n';
          map += 'endbfchar\n';
        }
        map += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
        const unicode = doc.stream(map);
        return doc.add('<< /Type /Font /Subtype /Type0 /BaseFont /' + name +
          ' /Encoding /Identity-H /DescendantFonts [' + ref(cidFont) + '] /ToUnicode ' + ref(unicode) + ' >>');
      }
      return { lookup, embed };
    }

    function renderText(el, fonts) {
      const text = (el.textContent || '').replace(/[\t\r\n]/g, ' ');
      if (!text) return '';
      const weight = el.getAttribute('font-weight');
      const idx = weight === 'bold' || +weight >= 600 ? 1 : 0;
      const font = fonts[idx] || (fonts[idx] = fontReader(idx));
      const pt = attr(el, 'font-size', 7);
      const anchor = el.getAttribute('text-anchor');
      const runs = [];
      let width = 0;
      for (const ch of text) {
        const g = font.lookup(ch);
        width += (pt * g.size * g.width) / 1000;
        let run = runs[runs.length - 1];
        if (!run || run.size !== g.size || run.rise !== g.rise) {
          run = { size: g.size, rise: g.rise, hex: '' };
          runs.push(run);
        }
        run.hex += hex4(g.cid);
      }
      const match = /rotate\s*\(\s*([^,\s)]+)/.exec(el.getAttribute('transform') || '');
      const theta = ((match ? +match[1] : 0) * Math.PI) / 180;
      const c = Math.cos(theta), s = Math.sin(theta);
      const dx = anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0;
      const x = attr(el, 'x') - dx * c;
      const y = attr(el, 'y') - dx * s;
      let cmd = 'BT ' + pair(c, s) + ' ' + pair(s, -c) + ' ' + pair(x, y) + ' Tm\n';
      for (const run of runs) {
        cmd += '/F' + idx + ' ' + num(pt * run.size) + ' Tf ' + num(pt * run.rise) + ' Ts <' + run.hex + '> Tj\n';
      }
      return cmd + 'ET\n';
    }

    function color(str) {
      if (str === 'white') return '1 1 1';
      if (str === 'black') return '0 0 0';
      if (/^#[0-9a-f]{3}$/i.test(str)) str = '#' + str.slice(1).split('').map((c) => c + c).join('');
      if (!/^#[0-9a-f]{6}$/i.test(str)) throw Error('PDF export does not support the color ' + str + '.');
      return [1, 3, 5].map((i) => num(parseInt(str.slice(i, i + 2), 16) / 255)).join(' ');
    }

    function rectangle(el) {
      return pair(attr(el, 'x'), attr(el, 'y')) + ' ' + pair(attr(el, 'width'), attr(el, 'height')) + ' re\n';
    }

    function shape(el, tag) {
      const n = (k) => attr(el, k);
      if (tag === 'rect') return rectangle(el);
      if (tag === 'line') return pair(n('x1'), n('y1')) + ' m ' + pair(n('x2'), n('y2')) + ' l\n';
      if (tag === 'circle') {
        const x = n('cx'), y = n('cy'), r = n('r'), k = 0.55228474983 * r;
        const curve = (a, b, c, d, e, f) => pair(a, b) + ' ' + pair(c, d) + ' ' + pair(e, f) + ' c\n';
        return pair(x + r, y) + ' m\n' +
          curve(x + r, y + k, x + k, y + r, x, y + r) +
          curve(x - k, y + r, x - r, y + k, x - r, y) +
          curve(x - r, y - k, x - k, y - r, x, y - r) +
          curve(x + k, y - r, x + r, y - k, x + r, y) + 'h\n';
      }
      const tokens = (el.getAttribute('d') || '').match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
      const cmds = [];
      let op = 'm';
      for (let i = 0; i < tokens.length;) {
        const token = tokens[i++];
        if (token === 'M' || token === 'L') { op = token.toLowerCase(); continue; }
        if (token === 'Z' || token === 'z') { cmds.push('h\n'); continue; }
        cmds.push(pair(+token, +tokens[i++]) + ' ' + op + '\n');
        op = 'l';
      }
      return cmds.join('');
    }

    const metrics = [];
    codec.canPrint = function (text, bold) {
      const i = bold ? 1 : 0;
      const font = metrics[i] || (metrics[i] = fontReader(i));
      try {
        for (const ch of String(text || '')) font.lookup(ch);
        return true;
      } catch {
        return false;
      }
    };

    codec.measure = function (text, size, bold = false) {
      const i = bold ? 1 : 0;
      try {
        const font = metrics[i] || (metrics[i] = fontReader(i));
        let width = 0;
        for (const char of String(text || '')) {
          try {
            const g = font.lookup(char);
            width += (g.size * g.width) / 1000;
          } catch {
            width += 0.9;
          }
        }
        return size * width;
      } catch {
        return String(text || '').length * size * 0.56;
      }
    };

    codec.pdf = function makePDF(svg) {
      const [vx, vy, w, h] = svg.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number);
      const doc = documentWriter(), fonts = [], clips = new Map();
      for (const cp of svg.querySelectorAll('clipPath')) {
        const rect = cp.querySelector('rect');
        if (rect) clips.set(cp.getAttribute('id'), rectangle(rect));
      }
      const output = ['q 1 0 0 -1 ' + pair(-vx, h + vy) + ' cm\n'];
      function visit(el) {
        const tag = (el.localName || el.tagName || '').toLowerCase();
        if (!['g', 'line', 'rect', 'path', 'circle', 'text'].includes(tag)) return;
        output.push('q\n');
        const clip = el.getAttribute('clip-path');
        if (clip) {
          const match = /#([^)'"\s]+)/.exec(clip);
          const box = match && clips.get(match[1]);
          if (!box) throw Error('The PDF clipping region is missing.');
          output.push(box + 'W n\n');
        }
        if (tag === 'g') {
          for (const child of el.children) visit(child);
        } else {
          const fill = el.getAttribute('fill') || '#000000';
          const stroke = el.getAttribute('stroke') || 'none';
          const paint = fill !== 'none' && tag !== 'line';
          const draw = stroke !== 'none';
          if (paint) output.push(color(fill) + ' rg\n');
          if (draw) {
            output.push(color(stroke) + ' RG ' + num(attr(el, 'stroke-width', 1)) + ' w\n');
            if (el.getAttribute('stroke-linecap') === 'round') output.push('1 J\n');
            if (el.getAttribute('stroke-linejoin') === 'round') output.push('1 j\n');
            const dash = el.getAttribute('stroke-dasharray');
            if (dash && dash !== 'none') {
              output.push('[' + dash.trim().split(/[\s,]+/).map((v) => num(+v)).join(' ') + '] 0 d\n');
            }
          }
          if (tag === 'text') {
            if (paint) output.push(renderText(el, fonts));
          } else if (paint || draw) {
            output.push(shape(el, tag), draw ? (paint ? 'B\n' : 'S\n') : 'f\n');
          }
        }
        output.push('Q\n');
      }
      for (const el of svg.children) visit(el);
      output.push('Q\n');
      const content = doc.stream(output.join(''));
      const resources = fonts.map((font, i) => '/F' + i + ' ' + ref(font.embed(doc))).join(' ');
      return doc.finish(w, h, content, resources);
    };
  })();

  // ---- High-DPI Lossless RGB PNG & Uncompressed RGB TIFF Writer ----
  (() => {
    const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      return c >>> 0;
    });
    function chunk(type, data) {
      const head = new Uint8Array(8), tail = new Uint8Array(4);
      new DataView(head.buffer).setUint32(0, data.length);
      let crc = 0xffffffff;
      for (let i = 0; i < 4; i++) {
        head[i + 4] = type.charCodeAt(i);
        crc = crcTable[(crc ^ head[i + 4]) & 255] ^ (crc >>> 8);
      }
      for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 255] ^ (crc >>> 8);
      new DataView(tail.buffer).setUint32(0, (crc ^ 0xffffffff) >>> 0);
      return new Blob([head, data, tail]);
    }
    async function png(w, h, dpi, rows) {
      const ihdr = new Uint8Array(13), meta = new DataView(ihdr.buffer);
      meta.setUint32(0, w);
      meta.setUint32(4, h);
      ihdr[8] = 8; ihdr[9] = 2;
      const phys = new Uint8Array(9), density = new DataView(phys.buffer);
      const ppm = Math.round(dpi / 0.0254);
      density.setUint32(0, ppm);
      density.setUint32(4, ppm);
      phys[8] = 1;
      const raw = new ReadableStream({
        async pull(controller) {
          const { done, value } = await rows.next();
          if (done) controller.close();
          else controller.enqueue(value);
        }
      });
      const compressed = raw.pipeThrough(new CompressionStream('deflate'));
      const idat = new Uint8Array(await new Response(compressed).arrayBuffer());
      return new Blob([
        new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr), chunk('sRGB', new Uint8Array([0])),
        chunk('pHYs', phys), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))
      ], { type: 'image/png' });
    }
    async function tiff(w, h, dpi, rowsPerStrip, rows) {
      const count = Math.ceil(h / rowsPerStrip);
      const entries = 14, bits = 8 + 2 + 12 * entries + 4, xres = bits + 6, yres = xres + 8;
      const offsets = yres + 8, sizes = offsets + 4 * count, pixels = sizes + 4 * count;
      const header = new Uint8Array(pixels), view = new DataView(header.buffer);
      const short = (at, v) => view.setUint16(at, v, true);
      const long = (at, v) => view.setUint32(at, v, true);
      short(0, 0x4949); short(2, 42); long(4, 8); short(8, entries);
      let pos = 10;
      function tag(code, type, n, value) {
        short(pos, code); short(pos + 2, type); long(pos + 4, n); long(pos + 8, value);
        pos += 12;
      }
      tag(256, 4, 1, w); tag(257, 4, 1, h); tag(258, 3, 3, bits);
      tag(259, 3, 1, 1); tag(262, 3, 1, 2);
      tag(273, 4, count, count === 1 ? pixels : offsets);
      tag(274, 3, 1, 1); tag(277, 3, 1, 3); tag(278, 4, 1, rowsPerStrip);
      tag(279, 4, count, count === 1 ? w * h * 3 : sizes);
      tag(282, 5, 1, xres); tag(283, 5, 1, yres);
      tag(284, 3, 1, 1); tag(296, 3, 1, 2);
      for (let i = 0; i < 3; i++) short(bits + 2 * i, 8);
      const denominator = Number.isInteger(dpi) ? 1 : 1000;
      for (const p of [xres, yres]) { long(p, Math.round(dpi * denominator)); long(p + 4, denominator); }
      const parts = [];
      let cursor = pixels, i = 0;
      for await (const strip of rows) {
        long(offsets + 4 * i, cursor);
        long(sizes + 4 * i, strip.length);
        parts.push(new Blob([strip]));
        cursor += strip.length;
        i++;
      }
      return new Blob([header, ...parts], { type: 'image/tiff' });
    }
    codec.raster = async function rasterize(svgString, widthMM, heightMM, dpi, format) {
      dpi = Number(dpi);
      const w = Math.round((Number(widthMM) * dpi) / 25.4);
      const h = Math.round((Number(heightMM) * dpi) / 25.4);
      if (!(w > 0 && h > 0 && dpi > 0 && dpi <= 65535)) {
        throw Error('尺寸或分辨率参数无效（宽高和 DPI 必须大于 0）。');
      }
      if (w > 32767 || h > 32767 || w * h > 150000000) {
        throw Error('像素数过大，请减小图幅或分辨率，或改用 PDF/SVG 矢量格式。');
      }
      if (format !== 'png' && format !== 'tiff') throw Error('请选择 PNG 或 TIFF 格式。');
      if (format === 'png' && typeof CompressionStream !== 'function') {
        throw Error('当前浏览器不支持 PNG 压缩流，请改用 TIFF 或更新浏览器。');
      }
      const svg = svgString.replace(/<svg\b[^>]*>/i, (tag) =>
        tag
          .replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
          .replace(/>$/, ' width="' + w + '" height="' + h + '">')
      );
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
      const image = new Image(), canvas = document.createElement('canvas');
      try {
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error('SVG 光栅化加载失败，请检查标注文字与坐标范围。'));
          image.src = url;
        });
        const rowsPerStrip = Math.min(h, Math.max(4, Math.floor(1048576 / w / 4) * 4));
        canvas.width = w;
        canvas.height = rowsPerStrip;
        const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
        if (!ctx) throw Error('浏览器无法创建离屏画布，请降低分辨率重试。');
        async function* strips() {
          const prefix = format === 'png' ? 1 : 0;
          for (let y = 0, i = 0; y < h; y += rowsPerStrip, i++) {
            const n = Math.min(rowsPerStrip, h - y);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, n);
            ctx.drawImage(image, 0, -y, w, h);
            const rgba = ctx.getImageData(0, 0, w, n).data;
            const rgb = new Uint8Array(n * (w * 3 + prefix));
            let src = 0, dst = 0;
            for (let row = 0; row < n; row++) {
              dst += prefix;
              for (let col = 0; col < w; col++) {
                rgb[dst++] = rgba[src++];
                rgb[dst++] = rgba[src++];
                rgb[dst++] = rgba[src++];
                src++;
              }
            }
            yield rgb;
            if (i % 4 === 3) await new Promise((done) => setTimeout(done, 0));
          }
        }
        return await (format === 'png' ? png(w, h, dpi, strips()) : tiff(w, h, dpi, rowsPerStrip, strips()));
      } finally {
        URL.revokeObjectURL(url);
        canvas.width = canvas.height = 0;
      }
    };
  })();
})(window);

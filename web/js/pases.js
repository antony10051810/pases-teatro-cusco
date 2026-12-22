// =====================================================================
//  Dibujo de los pases (frente y reverso) y armado del Word dúplex
//  Formato: A4 horizontal, 2 columnas x 3 filas, reverso con columnas invertidas
// =====================================================================
window.Pases = (() => {
  const S = 2;                              // escala sobre la plantilla 793x301
  const NEG = '#1c1418', ROJO = '#6e0a14';
  const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  let bgF, bgB, listo;

  function cargarImg(src) { return new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src }) }
  function preparar() {
    if (!listo) listo = (async () => {
      [bgF, bgB] = await Promise.all([cargarImg('img/frente.jpg'), cargarImg('img/reverso.jpg')]);
      await Promise.all(['700 20px "Libre Baskerville"', '700 20px Poppins', '600 20px Poppins', '500 20px Poppins'].map(f => document.fonts.load(f)));
    })();
    return listo;
  }

  const fmtFecha = v => { if (!v) return ''; const [y, m, d] = v.split('-').map(Number); return `${DIAS[new Date(y, m - 1, d).getDay()]} ${d} de ${MESES[m - 1]}` };
  const fmtHora = v => { if (!v) return ''; let [h, mi] = v.split(':').map(Number); const ap = h >= 12 ? 'p. m.' : 'a. m.'; h = h % 12 || 12; return `${h}:${String(mi).padStart(2, '0')} ${ap}` };

  function fit(ctx, t, font, size, maxW) { let s = size; for (;;) { ctx.font = font.replace('#', s * S); if (ctx.measureText(t).width <= maxW * S || s < 6) break; s -= .5 } }
  function txt(ctx, t, x, y, font, size, maxW, color, align) { ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; fit(ctx, t, font, size, maxW); ctx.fillText(t, x * S, y * S) }
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath() }
  function qr(ctx, text, x, y, size) {
    const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), m = size / n;
    ctx.fillStyle = '#fff'; ctx.fillRect(x, y, size, size); ctx.fillStyle = '#1a0a10';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect(Math.floor(x + c * m), Math.floor(y + r * m), Math.ceil(m), Math.ceil(m));
  }

  // d = {evento, fecha (texto), hora (texto), lugar, puerta, beneficiario, qrpos}; p = {serial, palco_nombre, qr}
  function frente(ctx, d, p) {
    ctx.drawImage(bgF, 0, 0, 793 * S, 301 * S);
    txt(ctx, d.evento, 324, 150.5, '700 #px "Libre Baskerville"', 20.6, 470, NEG, 'center');
    ctx.strokeStyle = NEG; ctx.lineWidth = .5 * S; ctx.lineJoin = 'round'; ctx.strokeText(d.evento, 324 * S, 150.5 * S);
    txt(ctx, d.fecha, 107, 186.5, '700 #px Poppins', 13.5, 222, NEG);
    txt(ctx, d.hora, 380, 192.5, '600 #px Poppins', 18.3, 182, NEG);
    txt(ctx, d.lugar, 111, 230, '600 #px Poppins', 13.5, 215, NEG);
    txt(ctx, d.puerta, 384, 227, '600 #px Poppins', 13.5, 178, NEG);
    txt(ctx, d.beneficiario, 107, 268, '600 #px Poppins', 13.5, 219, NEG);
    txt(ctx, p.palco_nombre, 382, 274, '700 #px Poppins', 17.9, 180, NEG);
    txt(ctx, p.serial, 697, 54.5, '700 #px Poppins', 12, 142, ROJO, 'center');
    if (p.qr && d.qrpos === 'frente') { ctx.fillStyle = '#fffaf0'; rrect(ctx, 640 * S, 79 * S, 112 * S, 112 * S, 10 * S); ctx.fill(); qr(ctx, p.qr, 646 * S, 85 * S, 100 * S) }
  }
  function reverso(ctx, d, p) {
    ctx.drawImage(bgB, 0, 0, 793 * S, 301 * S);
    txt(ctx, p.serial, 586, 263.5, '700 #px Poppins', 13.2, 170, ROJO);
    if (p.qr && d.qrpos === 'reverso') qr(ctx, p.qr, 618 * S, 126 * S, 66 * S);
  }

  // ---------------- Word ----------------
  const CX = 5038725, CY = 1914525;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const img = (rid, id, name) => `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${CX}" cy="${CY}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="${esc(name)}" descr="${esc(name)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${esc(name)}"/><pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${CX}" cy="${CY}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  const MAR = '<w:tcMar><w:top w:type="dxa" w:w="0"/><w:left w:type="dxa" w:w="0"/><w:bottom w:type="dxa" w:w="0"/><w:right w:type="dxa" w:w="0"/></w:tcMar><w:vAlign w:val="center"/>';
  const BD_DOT = '<w:tcBorders><w:top w:val="dotted" w:color="A6A6A6" w:sz="4"/><w:left w:val="dotted" w:color="A6A6A6" w:sz="4"/><w:bottom w:val="dotted" w:color="A6A6A6" w:sz="4"/><w:right w:val="dotted" w:color="A6A6A6" w:sz="4"/></w:tcBorders>';
  const BD_NO = '<w:tcBorders><w:top w:val="none" w:color="FFFFFF" w:sz="0"/><w:left w:val="none" w:color="FFFFFF" w:sz="0"/><w:bottom w:val="none" w:color="FFFFFF" w:sz="0"/><w:right w:val="none" w:color="FFFFFF" w:sz="0"/></w:tcBorders>';
  const celda = run => `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="7940"/>${run ? BD_DOT : BD_NO}${MAR}</w:tcPr><w:p><w:pPr><w:spacing w:after="0" w:before="0"/><w:jc w:val="center"/></w:pPr>${run || ''}</w:p></w:tc>`;
  const TBL = '<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="15880"/><w:jc w:val="center"/><w:tblBorders><w:top w:val="none" w:color="FFFFFF" w:sz="0"/><w:left w:val="none" w:color="FFFFFF" w:sz="0"/><w:bottom w:val="none" w:color="FFFFFF" w:sz="0"/><w:right w:val="none" w:color="FFFFFF" w:sz="0"/><w:insideH w:val="none" w:color="FFFFFF" w:sz="0"/><w:insideV w:val="none" w:color="FFFFFF" w:sz="0"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="7940"/><w:gridCol w:w="7940"/></w:tblGrid>';
  function tabla(runs, rev) {
    let t = TBL;
    for (let r = 0; r < 3; r++) { let a = runs[2 * r] || null, b = runs[2 * r + 1] || null; if (rev) [a, b] = [b, a]; t += `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="3020" w:hRule="exact"/></w:trPr>${celda(a)}${celda(b)}</w:tr>` }
    return t + '</w:tbl>';
  }
  const encab = (t, pb) => `<w:p><w:pPr>${pb ? '<w:pageBreakBefore/>' : ''}<w:spacing w:after="60" w:before="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:cs="Arial" w:eastAsia="Arial" w:hAnsi="Arial"/><w:b/><w:bCs/><w:color w:val="808080"/><w:sz w:val="15"/><w:szCs w:val="15"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`;
  const etiqueta = n => /ALCALD[IÍ]A/i.test(n) ? 'ALCALDÍA' : n.toUpperCase().replace(/-/g, '');
  const toBlob = c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));

  // pases: [{serial, palco_nombre, palco_codigo, k, qr}] ya ordenados por palco
  async function word(d, pases, progreso) {
    await preparar();
    const zip = new JSZip(), media = zip.folder('word/media');
    const c = document.createElement('canvas'); c.width = 793 * S; c.height = 301 * S; const ctx = c.getContext('2d');
    const grupos = []; for (const p of pases) { let g = grupos[grupos.length - 1]; if (!g || g.palco !== p.palco_nombre) grupos.push(g = { palco: p.palco_nombre, cod: p.palco_codigo, items: [] }); g.items.push(p) }
    let body = '', rels = '', id = 1, primero = true, hechos = 0;
    for (const g of grupos) {
      const hojas = Math.ceil(g.items.length / 6);
      for (let i = 0, h = 1; i < g.items.length; i += 6, h++) {
        const grp = g.items.slice(i, i + 6);
        const rango = `serie ${grp[0].serial.slice(-5)} a ${grp[grp.length - 1].serial.slice(-5)}`;
        for (const lado of ['frente', 'reverso']) {
          const runs = [];
          for (const p of grp) {
            (lado === 'frente' ? frente : reverso)(ctx, d, p);
            const fn = `p${id}.jpeg`; media.file(fn, await toBlob(c));
            rels += `<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fn}"/>`;
            runs.push(img('rId' + id, id, `${g.cod}_${lado}_${p.k}`)); id++;
            if (progreso) progreso(++hechos / (pases.length * 2));
          }
          body += encab(`${etiqueta(g.palco)} — ${lado === 'frente' ? 'ANVERSO' : 'REVERSO'} — Hoja ${h} de ${hojas} — ${rango}`, !primero); primero = false;
          body += tabla(runs, lado === 'reverso');
        }
      }
    }
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1000" w:right="600" w:bottom="700" w:left="600" w:header="300" w:footer="300" w:gutter="0"/><w:pgNumType/><w:docGrid w:linePitch="360"/></w:sectPr></w:body></w:document>`);
    zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}<Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdSe" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>`);
    zip.file('word/styles.xml', DOCX_STYLES); zip.file('word/settings.xml', DOCX_SETTINGS);
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>');
    return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  function descargar(blob, nombre) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 3000) }
  const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);

  return { preparar, frente, reverso, word, descargar, slug, fmtFecha, fmtHora, S };
})();

import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import type { DocumentoRecibo } from './recibos';

const texto = (s: string) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\u202f/g, ' ');
export function crearPdf(d: DocumentoRecibo) {
  const doc = new jsPDF({ compress: true });
  doc.setProperties({ title: texto(d.titulo), author: texto(d.negocio), subject: 'Recibo o resumen del negocio' });
  let y = 20;
  const escribir = (value: string, size: number, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
    const lineas: string[] = doc.splitTextToSize(texto(value), 180);
    for (const linea of lineas) {
      if (y > 275) { doc.addPage(); y = 20; }
      doc.text(linea, 15, y); y += size * .45 + 1;
    }
  };
  doc.setTextColor(35, 35, 35);
  escribir(d.negocio, 19, true); escribir(d.titulo, 13, true);
  d.datos.forEach(t => escribir(t, 9));
  doc.setDrawColor(201, 162, 75); doc.line(15, y + 2, 195, y + 2); y += 12;
  for (const s of d.secciones.filter(s => s.filas.length)) {
    if (y > 245) { doc.addPage(); y = 20; }
    escribir(s.titulo, 11, true);
    autoTable(doc, {
      startY: y, head: [s.columnas.map(texto)], body: s.filas.map(f => f.map(texto)),
      margin: { top: 16, right: 15, bottom: 18, left: 15 },
      theme: 'striped', styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.5, overflow: 'linebreak', textColor: 35 },
      headStyles: { fillColor: [201, 162, 75], textColor: [25, 25, 25], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 247, 240] },
      columnStyles: { [s.columnas.length - 1]: { halign: 'right' } },
      rowPageBreak: 'avoid',
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }
  doc.setTextColor(100, 100, 100);
  d.notas.forEach(n => escribir(n, 8));
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(100); doc.text(`${i} / ${paginas}`, 195, 288, { align: 'right' }); }
  return doc;
}

"""Genera los recursos de la Biblioteca de sostenibilidad.

Uso:
    python tools/generar_libros.py "C:/ruta/a/carpeta/con/pdfs"

Lee tools/catalogo-libros.json (títulos, categorías, descripciones) y para cada PDF:
  - separa los pliegos dobles en páginas individuales (para que el visor pase hoja por hoja),
  - exporta cada página a assets/libros/<slug>/NNN.webp y su miniatura en t/NNN.webp,
  - copia un PDF optimizado para descarga en assets/docs/libros/<slug>.pdf,
  - escribe js/datos-libros.js con el manifiesto que usa la página.

Para agregar un libro: ponga el PDF en la carpeta, agregue su ficha al catálogo y vuelva a ejecutar.
Requiere: pip install pymupdf pillow
"""

import json
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pymupdf
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
CATALOGO = RAIZ / "tools" / "catalogo-libros.json"
DIR_PAGINAS = RAIZ / "assets" / "libros"
DIR_PDF = RAIZ / "assets" / "docs" / "libros"
MANIFIESTO = RAIZ / "js" / "datos-libros.js"

ALTO_PAGINA = 1400   # px de alto de cada página del visor
ALTO_MINIATURA = 220
CALIDAD = 72
FACTOR_PLIEGO = 1.6  # una página más ancha que 1.6 veces la página base es un pliego doble


def a_imagen(pix):
    modo = "RGBA" if pix.alpha else "RGB"
    return Image.frombytes(modo, (pix.width, pix.height), pix.samples).convert("RGB")


def paginas_virtuales(doc):
    """Devuelve [(indice_pdf, rect_recorte)] con los pliegos separados y la contraportada al final."""
    ancho_base = min(p.rect.width for p in doc)
    salida, contraportada = [], None
    for i, pagina in enumerate(doc):
        r = pagina.rect
        if r.width <= ancho_base * FACTOR_PLIEGO:
            salida.append((i, r))
            continue
        if i == 0:
            # Portada desplegada (contraportada + lomo + portada): frente a la derecha, reverso a la izquierda
            salida.append((i, pymupdf.Rect(r.x1 - ancho_base, r.y0, r.x1, r.y1)))
            contraportada = (i, pymupdf.Rect(r.x0, r.y0, r.x0 + ancho_base, r.y1))
            continue
        mitad = r.x0 + r.width / 2
        salida.append((i, pymupdf.Rect(r.x0, r.y0, mitad, r.y1)))
        salida.append((i, pymupdf.Rect(mitad, r.y0, r.x1, r.y1)))
    if contraportada:
        salida.append(contraportada)
    return salida


def procesar(args):
    origen, ficha = args
    slug = ficha["slug"]
    destino = DIR_PAGINAS / slug
    if destino.exists():
        shutil.rmtree(destino)
    (destino / "t").mkdir(parents=True)

    doc = pymupdf.open(origen)
    virtuales = paginas_virtuales(doc)
    anchos, altos = [], []
    for n, (i, recorte) in enumerate(virtuales, start=1):
        escala = ALTO_PAGINA / recorte.height
        img = a_imagen(doc[i].get_pixmap(matrix=pymupdf.Matrix(escala, escala), clip=recorte))
        img.save(destino / f"{n:03d}.webp", "WEBP", quality=CALIDAD, method=5)
        mini = img.resize((max(1, round(img.width * ALTO_MINIATURA / img.height)), ALTO_MINIATURA), Image.LANCZOS)
        mini.save(destino / "t" / f"{n:03d}.webp", "WEBP", quality=60)
        if n == 1:
            portada = img.resize((round(img.width * 640 / img.height), 640), Image.LANCZOS)
            portada.save(destino / "portada.webp", "WEBP", quality=80)
        anchos.append(img.width)
        altos.append(img.height)
    paginas_pdf = len(doc)
    doc.close()

    # PDF de descarga: imágenes a 150 dpi; si no ahorra al menos 15 %, se publica el original
    pdf_destino = DIR_PDF / f"{slug}.pdf"
    tamano_original = origen.stat().st_size
    optimizado = pymupdf.open(origen)
    try:
        optimizado.rewrite_images(dpi_threshold=200, dpi_target=150, quality=75)
        optimizado.save(pdf_destino, garbage=3, deflate=True)
    finally:
        optimizado.close()
    if pdf_destino.stat().st_size > tamano_original * 0.85:
        shutil.copyfile(origen, pdf_destino)

    # Proporción de página dominante (la portada puede variar un poco)
    ancho_tipico = sorted(anchos[1:] or anchos)[len(anchos[1:] or anchos) // 2]
    return {
        **{k: v for k, v in ficha.items() if k != "archivo"},
        "paginas": len(virtuales),
        "paginasPdf": paginas_pdf,
        "ancho": ancho_tipico,
        "alto": ALTO_PAGINA,
        "pdf": f"assets/docs/libros/{slug}.pdf",
        "pdfMB": round(pdf_destino.stat().st_size / 1e6, 1),
    }


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    carpeta = Path(sys.argv[1])
    catalogo = json.loads(CATALOGO.read_text(encoding="utf-8"))
    faltantes = [f["archivo"] for f in catalogo if not (carpeta / f["archivo"]).exists()]
    if faltantes:
        sys.exit("No se encontraron en la carpeta: " + ", ".join(faltantes))
    sin_ficha = {p.name for p in carpeta.glob("*.pdf")} - {f["archivo"] for f in catalogo}
    if sin_ficha:
        print("Aviso: PDF sin ficha en el catálogo (se omiten):", ", ".join(sorted(sin_ficha)))

    DIR_PDF.mkdir(parents=True, exist_ok=True)
    trabajos = [(carpeta / f["archivo"], f) for f in catalogo]
    with ProcessPoolExecutor() as pool:
        libros = []
        for libro in pool.map(procesar, trabajos):
            print(f"  {libro['slug']}: {libro['paginas']} páginas, PDF {libro['pdfMB']} MB")
            libros.append(libro)

    MANIFIESTO.write_text(
        "// Generado por tools/generar_libros.py — edite tools/catalogo-libros.json y vuelva a ejecutar.\n"
        "window.LIBROS = " + json.dumps(libros, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )
    print(f"Listo: {len(libros)} libros → {MANIFIESTO.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()

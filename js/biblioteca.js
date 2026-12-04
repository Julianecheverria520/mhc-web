// Biblioteca de sostenibilidad: estantería 3D + visor tipo libro (StPageFlip).
// Datos en js/datos-libros.js (generado por tools/generar_libros.py).
(() => {
    const libros = window.LIBROS || [];
    const raiz = document.getElementById('biblioteca');
    if (!raiz || !libros.length) return;

    const $ = (sel, ctx = document) => ctx.querySelector(sel);
    const rutaPagina = (libro, n) => `assets/libros/${libro.slug}/${String(n).padStart(3, '0')}.webp`;
    const rutaMini = (libro, n) => `assets/libros/${libro.slug}/t/${String(n).padStart(3, '0')}.webp`;
    const rutaPortada = (libro) => `assets/libros/${libro.slug}/portada.webp`;
    const nombreDescarga = (libro) => `MHC - ${libro.titulo}.pdf`;
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const reducirMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ---------------------------------------------------------------- Estantería
    const libro3d = (libro) => `
        <div class="libro-3d" style="--color:${libro.color};--ar:${libro.ancho / libro.alto}">
            <div class="lomo"></div><div class="hojas"></div>
            <div class="cara"><img src="${rutaPortada(libro)}" alt="" loading="lazy"></div>
        </div>`;

    const meta = (libro) => [libro.anio, `${libro.paginas} páginas`].filter(Boolean).join(' · ');

    const destacado = libros[0];
    $('#libro-destacado').innerHTML = `
        <button type="button" class="libro-boton" data-slug="${destacado.slug}" aria-label="Leer ${esc(destacado.titulo)}">
            <div class="libro-escena">${libro3d(destacado)}</div>
        </button>
        <div class="destacado-texto">
            <p class="libro-categoria">Novedad · ${esc(destacado.categoria)}</p>
            <h3>${esc(destacado.titulo)}</h3>
            <p class="libro-subtitulo">${esc(destacado.subtitulo)}</p>
            <p class="libro-desc">${esc(destacado.descripcion)}</p>
            <div class="destacado-meta">
                <span><i class='bx bx-book-open'></i>${destacado.paginas} páginas</span>
                <span><i class='bx bxs-file-pdf'></i>PDF · ${destacado.pdfMB} MB</span>
            </div>
            <div class="libro-acciones">
                <button type="button" class="btn-leer" data-slug="${destacado.slug}"><i class='bx bx-book-reader'></i>Leer ahora</button>
                <a class="btn-descargar" href="${destacado.pdf}" download="${esc(nombreDescarga(destacado))}"><i class='bx bx-download'></i>Descargar PDF</a>
            </div>
        </div>`;

    const estanteria = $('#estanteria');
    estanteria.innerHTML = libros.map((libro, i) => `
        <article class="libro-item" data-categoria="${esc(libro.categoria)}" style="--i:${i}">
            <button type="button" class="libro-boton" data-slug="${libro.slug}" aria-label="Leer ${esc(libro.titulo)}">
                <div class="libro-escena">${libro3d(libro)}</div>
                <div class="libro-info">
                    <p class="libro-categoria">${esc(libro.categoria)}</p>
                    <h3>${esc(libro.titulo)}</h3>
                    <p class="libro-meta">${meta(libro)}</p>
                </div>
            </button>
            <a class="libro-descarga-mini" href="${libro.pdf}" download="${esc(nombreDescarga(libro))}">
                <i class='bx bx-download'></i>PDF · ${libro.pdfMB} MB
            </a>
        </article>`).join('');

    // Filtros por categoría
    const categorias = [...new Set(libros.map((l) => l.categoria))];
    const filtros = $('#biblioteca-filtros');
    filtros.innerHTML = [['Todos', libros.length], ...categorias.map((c) => [c, libros.filter((l) => l.categoria === c).length])]
        .map(([c, n], i) => `<button type="button" class="filtro-libro${i ? '' : ' activo'}" data-categoria="${i ? esc(c) : ''}" aria-pressed="${!i}">${esc(c)}<span>${n}</span></button>`)
        .join('');
    filtros.addEventListener('click', (e) => {
        const boton = e.target.closest('.filtro-libro');
        if (!boton) return;
        filtros.querySelectorAll('.filtro-libro').forEach((b) => {
            b.classList.toggle('activo', b === boton);
            b.setAttribute('aria-pressed', b === boton);
        });
        let i = 0;
        estanteria.querySelectorAll('.libro-item').forEach((item) => {
            const visible = !boton.dataset.categoria || item.dataset.categoria === boton.dataset.categoria;
            item.hidden = !visible;
            if (visible) {
                item.style.setProperty('--i', i++);
                item.style.animation = 'none';
                void item.offsetWidth; // reinicia la animación de entrada
                item.style.animation = '';
            }
        });
    });

    raiz.addEventListener('click', (e) => {
        const boton = e.target.closest('[data-slug]');
        if (!boton) return;
        const libro = libros.find((l) => l.slug === boton.dataset.slug);
        const portada = boton.querySelector('.cara img') || $(`.libro-boton[data-slug="${libro.slug}"] .cara img`, raiz);
        abrir(libro, 0, portada);
    });

    // ---------------------------------------------------------------- Visor
    const visor = $('#visor-libro');
    const escenario = $('.visor-escenario', visor);
    const contenedor = $('.visor-libro', visor);
    const rango = $('.visor-rango', visor);
    const contador = $('.visor-contador', visor);
    const miniaturas = $('.visor-miniaturas', visor);
    const lupa = $('.visor-lupa', visor);
    const aviso = $('.visor-aviso', visor);
    const btnPrev = $('.visor-flecha.prev', visor);
    const btnNext = $('.visor-flecha.next', visor);
    const btnMinis = $('[data-accion="miniaturas"]', visor);

    let actual = null;      // libro abierto
    let flip = null;        // instancia StPageFlip
    let total = 0;          // páginas en el visor (incluye hoja en blanco si hace falta)
    let doble = false;      // vista a doble página
    let paginaW = 0;
    let indice = 0;

    // Índice del visor -> número de imagen (null = hoja en blanco de relleno)
    let mapa = [];

    function construirMapa(libro) {
        mapa = Array.from({ length: libro.paginas }, (_, i) => i + 1);
        // En doble página el libro debe tener un número par de hojas para que la contraportada cierre a la izquierda
        if (mapa.length > 2 && mapa.length % 2) mapa.splice(mapa.length - 1, 0, null);
        total = mapa.length;
    }

    function medidas() {
        const caja = escenario.getBoundingClientRect();
        const estilo = getComputedStyle(escenario);
        const w = caja.width - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
        const h = caja.height - parseFloat(estilo.paddingTop) - parseFloat(estilo.paddingBottom) - 8;
        const ar = actual.ancho / actual.alto;
        doble = window.innerWidth >= 760 && w / h > ar * 1.25;
        paginaW = Math.floor(Math.min(doble ? w / 2 : w, h * ar));
        return { pw: paginaW, ph: Math.floor(paginaW / ar) };
    }

    function crearPaginas() {
        return mapa.map((n, i) => {
            const div = document.createElement('div');
            div.className = `pf-pagina ${i % 2 ? 'izq' : 'der'}${n ? '' : ' en-blanco'}`;
            if (i === 0 || i === total - 1) div.dataset.density = 'hard';
            if (n) {
                const img = document.createElement('img');
                img.alt = `Página ${n}`;
                img.dataset.src = rutaPagina(actual, n);
                img.draggable = false;
                img.addEventListener('load', () => { img.classList.add('cargada'); div.classList.add('lista'); });
                div.appendChild(img);
            }
            return div;
        });
    }

    function cargarCerca(i) {
        if (!flip) return;
        const desde = Math.max(0, i - 2);
        const hasta = Math.min(total - 1, i + 5);
        contenedor.querySelectorAll('.pf-pagina img[data-src]').forEach((img) => {
            const idx = Number(img.closest('.pf-pagina').dataset.i);
            if (idx >= desde && idx <= hasta) { img.src = img.dataset.src; img.removeAttribute('data-src'); }
        });
    }

    function montar(inicio = 0) {
        if (flip) { flip.destroy(); flip = null; }
        contenedor.innerHTML = '';
        escenario.classList.toggle('doble', false);

        if (total <= 2) { // documento de una o dos hojas: vista estática
            const caja = escenario.getBoundingClientRect();
            const img = document.createElement('img');
            img.className = 'visor-estatico';
            img.src = rutaPagina(actual, 1);
            img.alt = actual.titulo;
            img.style.maxHeight = `${caja.height - 24}px`;
            img.style.maxWidth = `${caja.width - 24}px`;
            contenedor.appendChild(img);
            contenedor.style.transform = '';
            actualizarUI(0);
            return;
        }

        const { pw, ph } = medidas();
        const bloque = document.createElement('div');
        bloque.style.width = `${doble ? pw * 2 : pw}px`;
        bloque.style.height = `${ph}px`;
        contenedor.appendChild(bloque);
        escenario.classList.toggle('doble', doble);

        flip = new St.PageFlip(bloque, {
            width: pw,
            height: ph,
            size: 'fixed',
            autoSize: false,
            showCover: true,
            usePortrait: !doble,
            maxShadowOpacity: 0.45,
            flippingTime: reducirMovimiento ? 300 : 900,
            mobileScrollSupport: false,
            swipeDistance: 25,
            startPage: inicio,
            drawShadow: true,
        });
        const paginas = crearPaginas();
        paginas.forEach((p, i) => { p.dataset.i = i; });
        flip.loadFromHTML(paginas);
        flip.on('flip', (e) => actualizarUI(e.data));
        // Posición inicial sin transición (el desplazamiento animado es solo al pasar páginas)
        contenedor.style.transition = 'none';
        actualizarUI(flip.getCurrentPageIndex());
        void contenedor.offsetWidth;
        contenedor.style.transition = '';
    }

    function actualizarUI(i) {
        indice = i;
        cargarCerca(i);
        const ultimo = total - 1;
        // Centra el libro cerrado: portada a la derecha, contraportada a la izquierda
        let desplazamiento = 0;
        if (flip && doble) {
            if (i === 0) desplazamiento = -paginaW / 2;
            else if (i >= ultimo) desplazamiento = paginaW / 2;
        }
        contenedor.style.transform = `translateX(${desplazamiento}px)`;

        // Número de página "real" (sin la hoja en blanco)
        const real = (k) => mapa[k] ?? null;
        let texto;
        if (!flip) texto = `${actual.paginas} de ${actual.paginas}`;
        else if (doble && i > 0 && i < ultimo) {
            const a = real(i), b = real(i + 1);
            texto = [a, b].filter(Boolean).join('–') + ` de ${actual.paginas}`;
        } else texto = `${real(i) ?? real(i - 1)} de ${actual.paginas}`;
        contador.textContent = texto;

        rango.max = Math.max(1, ultimo);
        rango.value = i;
        rango.disabled = !flip;
        btnPrev.disabled = !flip || i <= 0;
        btnNext.disabled = !flip || i >= ultimo - (doble && i > 0 ? 1 : 0);

        miniaturas.querySelectorAll('.miniatura').forEach((m) => {
            const k = Number(m.dataset.i);
            const marcada = doble && i > 0 ? k === i || k === i + 1 : k === i;
            m.classList.toggle('actual', marcada);
        });
        const marcada = miniaturas.querySelector('.miniatura.actual');
        if (marcada && miniaturas.classList.contains('abiertas')) marcada.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });

        if (actual) history.replaceState(null, '', `#libro=${actual.slug}${i ? `&p=${i + 1}` : ''}`);
    }

    function irA(i) {
        if (!flip) return;
        i = Math.max(0, Math.min(total - 1, i));
        if (Math.abs(i - indice) <= 2) flip.flip(i);
        else { flip.turnToPage(i); actualizarUI(flip.getCurrentPageIndex()); }
    }

    function llenarMiniaturas() {
        miniaturas.innerHTML = mapa.map((n, i) => n ? `
            <button type="button" class="miniatura" data-i="${i}" aria-label="Ir a la página ${n}">
                <img src="${rutaMini(actual, n)}" alt="" loading="lazy"><span>${n}</span>
            </button>` : '').join('');
    }

    function animarPortada(origen) {
        if (!origen || reducirMovimiento || !flip) return Promise.resolve();
        const desde = origen.getBoundingClientRect();
        const pagina = contenedor.querySelector('.stf__block');
        if (!pagina || !desde.width) return Promise.resolve();
        const b = pagina.getBoundingClientRect();
        // En doble página la portada ocupa la mitad derecha del bloque (b ya incluye el desplazamiento de centrado)
        const destino = doble
            ? { left: b.left + paginaW, top: b.top, width: paginaW, height: b.height }
            : { left: b.left, top: b.top, width: b.width, height: b.height };
        const clon = document.createElement('img');
        clon.src = origen.currentSrc || origen.src;
        clon.className = 'portada-vuelo';
        Object.assign(clon.style, { left: `${desde.left}px`, top: `${desde.top}px`, width: `${desde.width}px`, height: `${desde.height}px` });
        visor.appendChild(clon);
        contenedor.classList.add('oculto');
        const dx = destino.left - desde.left, dy = destino.top - desde.top;
        const s = destino.width / desde.width, sy = destino.height / desde.height;
        const anim = clon.animate([
            { transform: 'translate(0,0) scale(1,1) rotateY(-22deg)', transformOrigin: '0 0' },
            { transform: `translate(${dx}px,${dy}px) scale(${s},${sy}) rotateY(0)`, transformOrigin: '0 0' },
        ], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
        return anim.finished.then(() => {
            contenedor.classList.remove('oculto');
            clon.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }).finished.then(() => clon.remove());
        });
    }

    function abrir(libro, inicio = 0, origen = null) {
        actual = libro;
        construirMapa(libro);
        visor.style.setProperty('--color', libro.color);
        $('.visor-titulo strong', visor).textContent = libro.titulo;
        $('.visor-titulo span', visor).textContent = libro.subtitulo;
        const descarga = $('.visor-btn.descargar', visor);
        descarga.href = libro.pdf;
        descarga.download = nombreDescarga(libro);
        descarga.title = `Descargar PDF (${libro.pdfMB} MB)`;
        miniaturas.classList.remove('abiertas');
        btnMinis.classList.remove('activo');
        btnMinis.hidden = total <= 2;
        $('[data-accion="lupa"]', visor).hidden = false;
        lupa.classList.remove('abierta');
        llenarMiniaturas();

        if (!visor.open) visor.showModal();
        document.documentElement.style.overflow = 'hidden';
        montar(Math.max(0, Math.min(total - 1, inicio)));
        animarPortada(origen);
    }

    function cerrar() {
        if (!visor.open) return;
        const terminar = () => {
            visor.classList.remove('cerrando');
            if (document.fullscreenElement) document.exitFullscreen();
            if (flip) { flip.destroy(); flip = null; }
            contenedor.innerHTML = '';
            visor.close();
        };
        if (reducirMovimiento) terminar();
        else { visor.classList.add('cerrando'); setTimeout(terminar, 280); }
    }

    visor.addEventListener('close', () => {
        document.documentElement.style.overflow = '';
        if (flip) { flip.destroy(); flip = null; }
        contenedor.innerHTML = '';
        actual = null;
        history.replaceState(null, '', `${location.pathname}${location.search}#biblioteca`);
    });
    visor.addEventListener('cancel', (e) => {
        e.preventDefault();
        if (lupa.classList.contains('abierta')) lupa.classList.remove('abierta');
        else cerrar();
    });

    function mostrarAviso(texto) {
        aviso.textContent = texto;
        aviso.classList.add('visible');
        clearTimeout(mostrarAviso.t);
        mostrarAviso.t = setTimeout(() => aviso.classList.remove('visible'), 2200);
    }

    function abrirLupa() {
        const nums = flip
            ? (doble && indice > 0 && indice < total - 1 ? [mapa[indice], mapa[indice + 1]] : [mapa[indice]]).filter(Boolean)
            : [1];
        const hojas = $('.visor-lupa-hojas', lupa);
        hojas.classList.toggle('dos', nums.length > 1);
        hojas.innerHTML = nums.map((n) => `<img src="${rutaPagina(actual, n)}" alt="Página ${n} ampliada">`).join('');
        lupa.classList.add('abierta');
        lupa.scrollTo(0, 0);
    }

    visor.addEventListener('click', async (e) => {
        const accion = e.target.closest('[data-accion]')?.dataset.accion;
        if (!accion) return;
        if (accion === 'cerrar') cerrar();
        else if (accion === 'prev') flip?.flipPrev();
        else if (accion === 'next') flip?.flipNext();
        else if (accion === 'miniaturas') {
            const abiertas = miniaturas.classList.toggle('abiertas');
            btnMinis.classList.toggle('activo', abiertas);
            if (abiertas) actualizarUI(indice);
        } else if (accion === 'lupa') abrirLupa();
        else if (accion === 'cerrar-lupa') lupa.classList.remove('abierta');
        else if (accion === 'pantalla') {
            if (document.fullscreenElement) document.exitFullscreen();
            else visor.requestFullscreen?.().catch(() => {});
        } else if (accion === 'compartir') {
            const url = location.href;
            if (navigator.share) navigator.share({ title: actual.titulo, url }).catch(() => {});
            else {
                try { await navigator.clipboard.writeText(url); mostrarAviso('Enlace copiado'); }
                catch { mostrarAviso(url); }
            }
        }
    });
    lupa.addEventListener('click', (e) => { if (!e.target.closest('[data-accion]')) lupa.classList.remove('abierta'); });
    escenario.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) abrirLupa(); });

    miniaturas.addEventListener('click', (e) => {
        const m = e.target.closest('.miniatura');
        if (m) irA(Number(m.dataset.i));
    });
    rango.addEventListener('input', () => irA(Number(rango.value)));

    visor.addEventListener('keydown', (e) => {
        if (!flip || lupa.classList.contains('abierta') || e.target === rango) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); flip.flipNext(); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); flip.flipPrev(); }
        else if (e.key === 'Home') { e.preventDefault(); irA(0); }
        else if (e.key === 'End') { e.preventDefault(); irA(total - 1); }
    });

    let pendiente;
    const remontar = () => {
        clearTimeout(pendiente);
        pendiente = setTimeout(() => { if (visor.open && actual) montar(indice); }, 180);
    };
    window.addEventListener('resize', remontar);
    document.addEventListener('fullscreenchange', remontar);

    // Enlace directo: sostenibilidad.html#libro=slug&p=12
    const desdeHash = () => {
        const params = new URLSearchParams(location.hash.slice(1));
        const libro = libros.find((l) => l.slug === params.get('libro'));
        if (libro && libro !== actual) abrir(libro, Math.max(0, (Number(params.get('p')) || 1) - 1));
    };
    desdeHash();
    window.addEventListener('hashchange', desdeHash);
})();

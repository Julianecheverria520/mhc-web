document.addEventListener('DOMContentLoaded', () => {
    const contenedor = document.getElementById('mapa-colombia');
    if (!contenedor) return;

    if (typeof L === 'undefined') {
        contenedor.textContent = 'El mapa no está disponible en este momento.';
        return;
    }

    const botones = [...document.querySelectorAll('[data-departamento]')];
    const porCodigo = new Map(botones.map(boton => [boton.dataset.departamento, boton]));
    const vistaNacional = document.getElementById('mapa-vista-nacional');
    const obras = document.getElementById('mapa-obras');
    const textoInicial = obras.textContent.trim();
    const mapa = L.map(contenedor, { scrollWheelZoom: false, maxZoom: 9, zoomSnap: 0.25 });
    const colombia = L.geoJSON(departamentosColombia, {
        attribution: '<a href="https://www.naturalearthdata.com/">Natural Earth</a>',
        style: ({ properties }) => ({
            color: '#667a71',
            weight: 1,
            fillColor: porCodigo.has(properties.codigo) ? '#eab0a8' : '#e6ede8',
            fillOpacity: 1
        }),
        onEachFeature: ({ properties }, capa) => {
            const boton = porCodigo.get(properties.codigo);
            capa.bindTooltip(properties.nombre, { sticky: true });
            if (!boton) return;

            const seleccionar = () => {
                botones.forEach(item => item.setAttribute('aria-pressed', String(item === boton)));
                mapa.fitBounds(capa.getBounds(), { padding: [24, 24], maxZoom: 7 });
                capa.openTooltip(capa.getCenter());
                const proyectos = datosProyectos.filter(proyecto => proyecto.departamento === properties.codigo);
                obras.replaceChildren();
                const texto = document.createElement('p');
                texto.textContent = proyectos.length ? `Obras destacadas en ${properties.nombre}` :
                    `${properties.nombre} figura en el brochure 2025. Aún no hay fichas publicadas para este departamento.`;
                obras.append(texto);
                proyectos.forEach(proyecto => {
                    const enlace = document.createElement('a');
                    enlace.href = proyecto.ficha;
                    enlace.textContent = proyecto.titulo;
                    obras.append(enlace);
                });
            };
            boton.disabled = false;
            boton.addEventListener('click', seleccionar);
            capa.on('click', seleccionar);
        }
    }).addTo(mapa);

    // Las coordenadas identifican la zona de la obra de forma aproximada.
    datosProyectos.forEach(proyecto => {
        L.marker(proyecto.coordenadas, { alt: proyecto.titulo })
            .addTo(mapa)
            .bindPopup(`<strong>${proyecto.titulo}</strong><br>${proyecto.ubicacion}<br><a href="${proyecto.ficha}">Ver ficha</a>`);
    });

    const encuadrarPais = () => {
        botones.forEach(boton => boton.setAttribute('aria-pressed', 'false'));
        colombia.eachLayer(capa => capa.closeTooltip());
        mapa.closePopup();
        obras.textContent = textoInicial;
        mapa.fitBounds(colombia.getBounds(), { padding: [24, 24] });
    };
    vistaNacional.disabled = false;
    vistaNacional.addEventListener('click', encuadrarPais);
    encuadrarPais();
});

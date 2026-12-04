document.addEventListener('DOMContentLoaded', () => {
    const contenedor = document.getElementById('portfolio-contenedor');
    if (!contenedor) return;

    contenedor.innerHTML = datosProyectos.map(proyecto => `
        <article class="proyecto-card">
            <img src="${proyecto.imagen}" alt="${proyecto.titulo}" loading="lazy">
            <div class="proyecto-info">
                <span class="etiqueta-tecnica">${proyecto.etiqueta}</span>
                <h3><a href="${proyecto.ficha}">${proyecto.titulo}</a></h3>
                <p>${proyecto.descripcion}</p>
                <div class="proyecto-metricas">
                    <span><i class="bx bx-map-pin" aria-hidden="true"></i> ${proyecto.ubicacion}</span>
                </div>
            </div>
        </article>
    `).join('');
});

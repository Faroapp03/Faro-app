const raiz = document.documentElement;
const PASO_TARJETAS_MS = 1500;

function observarTarjetas() {
  const titulo = document.querySelector('.explorar-cabecera');
  const entrada = titulo?.getAnimations?.()[0];
  if (!entrada || entrada.playState === 'finished' || !('IntersectionObserver' in window)) {
    return;
  }
  const tarjetas = document.querySelectorAll('.historias > .historia');
  let siguiente = 0;
  const observador = new IntersectionObserver(
    (entradas) => {
      for (const { target, isIntersecting } of entradas) {
        if (!isIntersecting) {
          continue;
        }
        observador.unobserve(target);
        const ahora = performance.now();
        const inicio = Math.max(ahora, siguiente);
        siguiente = inicio + PASO_TARJETAS_MS;
        setTimeout(() => target.classList.add('historia-visible'), inicio - ahora);
      }
    },
    { threshold: 0 },
  );
  raiz.classList.add('inicio-observar');
  entrada.finished
    .then(() => {
      for (const tarjeta of tarjetas) {
        observador.observe(tarjeta);
      }
    })
    .catch(() => {
      observador.disconnect();
      raiz.classList.remove('inicio-observar');
    });
}

if (raiz.classList.contains('inicio-permitido')) {
  observarTarjetas();
}

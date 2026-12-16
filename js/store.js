// Contadores guardados en el navegador (localStorage). Si está bloqueado, funcionan solo en esta visita.

export function loadCount(key) {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

export function saveCount(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* modo privado o almacenamiento bloqueado */
  }
}

/** Escribe el número en el <output> y lo hace "saltar" un momento. */
export function showCount(output, value) {
  output.textContent = value;
  output.classList.remove('bump');
  void output.offsetWidth; // reinicia la animación
  output.classList.add('bump');
}

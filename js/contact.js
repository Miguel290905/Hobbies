// Formulario de contacto.
//
// Hoy no hay servidor que reciba los mensajes: al enviar, se abre el programa de correo de quien
// escribe con el mensaje ya preparado para mí (como el antiguo botón "Escríbeme").
//
// Para que los mensajes lleguen directamente en el futuro, basta con poner en FORM_ENDPOINT la
// dirección de un servicio que acepte un POST con JSON (por ejemplo Formspree, Getform o un
// backend propio). Se le envía { tema, nombre, email, mensaje } y se espera una respuesta 2xx.

const FORM_ENDPOINT = '';
const TO = 'mgonort206@g.educaand.es';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const RULES = {
  nombre: (v) => (!v ? 'Dime cómo te llamas.' : v.length < 2 ? 'El nombre es demasiado corto.' : ''),
  email: (v) => (!v ? 'Necesito un email para poder responderte.' : !EMAIL_RE.test(v) ? 'Ese email no parece válido (revisa la @ y el dominio).' : ''),
  mensaje: (v) => (!v ? 'Escribe tu mensaje.' : v.length < 10 ? 'Cuéntame un poco más (mínimo 10 caracteres).' : ''),
};

export function initContact(form) {
  if (!form) return;
  const fields = Object.fromEntries(Object.keys(RULES).map((name) => [name, form.elements[name]]));
  const status = form.querySelector('.form-status');
  const button = form.querySelector('.btn-send');
  const label = button.querySelector('.send-label');
  const counter = form.querySelector('.char-count');
  const max = Number(fields.mensaje.maxLength) || 1000;
  const touched = new Set();
  let sending = false;

  function check(name, show) {
    const input = fields[name];
    const message = RULES[name](input.value.trim());
    if (show) {
      const error = document.getElementById(input.getAttribute('aria-describedby').split(' ').pop());
      error.textContent = message;
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      input.closest('.field').classList.toggle('is-invalid', !!message);
    }
    return !message;
  }

  for (const [name, input] of Object.entries(fields)) {
    // Los errores aparecen al salir del campo (no mientras escribes) y desaparecen en cuanto se corrigen.
    input.addEventListener('blur', () => {
      if (input.value.trim()) touched.add(name);
      if (touched.has(name)) check(name, true);
    });
    input.addEventListener('input', () => {
      if (touched.has(name)) check(name, true);
    });
  }

  const updateCount = () => {
    const n = fields.mensaje.value.length;
    counter.textContent = `${n} / ${max}`;
    counter.classList.toggle('is-near', n >= max * 0.9);
  };
  fields.mensaje.addEventListener('input', updateCount);
  updateCount();

  function setStatus(text, kind) {
    status.innerHTML = text;
    status.dataset.kind = kind || '';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;

    Object.keys(RULES).forEach((name) => touched.add(name));
    const results = Object.keys(RULES).map((name) => [name, check(name, true)]);
    const firstBad = results.find(([, ok]) => !ok);
    if (firstBad) {
      fields[firstBad[0]].focus();
      setStatus('Revisa los campos marcados.', 'error');
      form.classList.remove('is-shaking');
      void form.offsetWidth; // reinicia la animación
      if (!reduceMotion) form.classList.add('is-shaking');
      return;
    }

    // Trampa para bots: si alguien rellenó el campo oculto, no se envía nada.
    if (form.elements.web.value) return;

    const data = {
      tema: form.elements.tema.value || 'Solo saludar',
      nombre: fields.nombre.value.trim(),
      email: fields.email.value.trim(),
      mensaje: fields.mensaje.value.trim(),
    };

    if (!FORM_ENDPOINT) {
      const subject = `[Hobbies] ${data.tema} · ${data.nombre}`;
      const body = `${data.mensaje}\n\n— ${data.nombre} (${data.email})`;
      fly();
      const link = document.createElement('a');
      link.href = `mailto:${TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      setStatus(
        `Se ha abierto tu programa de correo con el mensaje listo: solo te falta darle a enviar. ` +
          `Si no se ha abierto nada, escríbeme a <a href="mailto:${TO}">${TO}</a>.`,
        'ok'
      );
      return;
    }

    sending = true;
    button.setAttribute('aria-disabled', 'true');
    label.textContent = 'Enviando…';
    setStatus('', '');
    try {
      const res = await fetch(FORM_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      fly();
      form.reset();
      updateCount();
      touched.clear();
      setStatus(`¡Mensaje enviado! Te responderé a ${escapeHtml(data.email)} lo antes posible.`, 'ok');
    } catch {
      setStatus(`No se ha podido enviar. Inténtalo de nuevo o escríbeme a <a href="mailto:${TO}">${TO}</a>.`, 'error');
    } finally {
      sending = false;
      button.removeAttribute('aria-disabled');
      label.textContent = 'Enviar mensaje';
    }
  });

  // El avión de papel del botón despega y vuelve a su sitio.
  function fly() {
    if (reduceMotion) return;
    button.classList.remove('is-flying');
    void button.offsetWidth;
    button.classList.add('is-flying');
  }
  button.addEventListener('animationend', (e) => {
    if (e.animationName === 'fly') button.classList.remove('is-flying');
  });
  form.addEventListener('animationend', (e) => {
    if (e.animationName === 'shake') form.classList.remove('is-shaking');
  });
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Terminal interactiva de la sección "Linux y servidores".
// No ejecuta nada de verdad: cada comando es una función que escribe una respuesta.

const startedAt = Date.now();

const SECTIONS = {
  hardware: '#hardware',
  cafe: '#cafe',
  'café': '#cafe',
  linux: '#linux',
  ia: '#ia',
  animales: '#animales',
  contacto: '#contacto',
};

const FILES = {
  'sobre-mi.txt':
    'Miguel Ángel González Ortega.\nEstudiante de 2.º de DAM.\nMe gustan el hardware, el café, Linux, la IA y los animales.\nBusco prácticas para seguir aprendiendo en proyectos reales.',
  'hobbies.txt': 'hardware\ncafé\nlinux y servidores\ninteligencia artificial\nanimales',
};

function uptime() {
  const s = Math.floor((Date.now() - startedAt) / 1000);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m} min ${s % 60} s` : `${s} s`;
}

// Búsqueda segura: evita que "constructor" o "__proto__" se tomen como comandos o archivos.
const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined);

function esc(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const COMMANDS = {
  ayuda: {
    desc: 'muestra esta lista',
    run: () =>
      '<span class="hl">Comandos disponibles</span>\n' +
      Object.entries(COMMANDS)
        .filter(([, c]) => !c.hidden)
        .map(([name, c]) => `  <span class="ok">${name.padEnd(10)}</span> ${c.desc}`)
        .join('\n'),
  },
  neofetch: {
    desc: 'información del "sistema"',
    run: () => {
      const logo = [
        '    .--.    ',
        '   |o_o |   ',
        '   |:_/ |   ',
        '  //   \\ \\  ',
        ' (|     | ) ',
        "/'\\_   _/`\\ ",
        '\\___)=(___/ ',
      ];
      const info = [
        '<span class="hl">miguel</span>@<span class="hl">hobbies</span>',
        '<span class="dim">----------------</span>',
        '<span class="ok">SO:</span> Linux (Ubuntu)',
        '<span class="ok">Shell:</span> bash',
        `<span class="ok">Uptime:</span> ${uptime()}`,
        '<span class="ok">Hobbies:</span> 5',
        '<span class="ok">Combustible:</span> café de moka',
      ];
      // El dibujo del pingüino se oculta a los lectores de pantalla (lo leerían símbolo a símbolo).
      return logo.map((l, i) => `<span class="warn" aria-hidden="true">${esc(l)}</span>  ${info[i] || ''}`).join('\n');
    },
  },
  ls: {
    desc: 'lista lo que hay aquí',
    run: () =>
      Object.keys(SECTIONS)
        .filter((k) => k !== 'café')
        .map((k) => `<span class="hl">${k}/</span>`)
        .join('  ') +
      '  ' +
      Object.keys(FILES).join('  '),
  },
  cd: {
    desc: 'va a una sección (p. ej. cd cafe)',
    run: (args) => {
      const target = own(SECTIONS, (args[0] || '').replace(/\/$/, '').toLowerCase());
      if (!args[0]) return 'Uso: cd &lt;sección&gt;. Prueba con <span class="ok">ls</span> para verlas.';
      if (!target) return `<span class="err">cd: no existe la sección "${esc(args[0])}"</span>`;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTimeout(() => document.querySelector(target).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }), 250);
      return `<span class="dim">Llevándote a ${esc(args[0])}…</span>`;
    },
  },
  cat: {
    desc: 'muestra un archivo (p. ej. cat sobre-mi.txt)',
    run: (args) => {
      if (!args[0]) return 'Uso: cat &lt;archivo&gt;';
      if (own(FILES, args[0])) return esc(FILES[args[0]]);
      if (own(SECTIONS, args[0].replace(/\/$/, ''))) return `<span class="err">cat: ${esc(args[0])}: es un directorio</span>`;
      return `<span class="err">cat: ${esc(args[0])}: no existe el archivo</span>`;
    },
  },
  'docker': {
    desc: 'ps: contenedores en marcha',
    run: (args) => {
      if (args[0] !== 'ps') return 'Solo conozco <span class="ok">docker ps</span> 🐳';
      const rows = [
        ['CONTAINER ID', 'IMAGEN', 'ESTADO', 'NOMBRE'],
        ['3f2a9c1d7b04', 'nginx:alpine', 'Up ' + uptime(), 'web-hobbies'],
        ['b81e0f4a2c99', 'moka:3-tazas', 'Up 7 h', 'cafetera'],
        ['c0ffee000042', 'gato:siesta', 'Up 14 h', 'gato-ejecutivo'],
        ['f3e7d00c1e55', 'huron:juegos', 'Up 3 h', 'huron-curioso'],
      ];
      const widths = rows[0].map((_, c) => Math.max(...rows.map((r) => r[c].length)) + 2);
      return rows
        .map((r, i) => {
          const line = r.map((cell, c) => cell.padEnd(widths[c])).join('');
          return i === 0 ? `<span class="dim">${esc(line)}</span>` : esc(line);
        })
        .join('\n');
    },
  },
  whoami: { desc: 'quién soy', run: () => 'miguel' },
  uptime: { desc: 'tiempo que llevas en la página', run: () => `Llevas ${uptime()} en mi página. ¡Gracias!` },
  fecha: {
    desc: 'fecha y hora',
    run: () => new Date().toLocaleString('es-ES', { dateStyle: 'full', timeStyle: 'short' }),
  },
  echo: { desc: 'repite lo que escribas', run: (args) => esc(args.join(' ')) },
  historial: {
    desc: 'comandos que has usado',
    run: (args, term) =>
      term.history.length ? term.history.map((h, i) => `${String(i + 1).padStart(3)}  ${esc(h)}`).join('\n') : 'Aún no has usado ningún comando.',
  },
  clear: { desc: 'limpia la pantalla', run: (args, term) => { term.out.innerHTML = ''; return null; } },
  sudo: {
    hidden: true,
    run: (args) => {
      if (args.join(' ').startsWith('rm')) return '<span class="warn">Buen intento 😄 Aquí no se borra nada.</span>';
      if (args[0] === 'cafe' || args[0] === 'café') return '<span class="ok">Preparando café con permisos de administrador… ☕</span>';
      return '<span class="warn">miguel no está en el archivo sudoers. Se informará de este incidente (al gato).</span>';
    },
  },
  exit: { hidden: true, run: () => 'No puedes irte todavía: aún no has visto el hurón 🐾' },
  help: { hidden: true, run: () => 'Esto va en español: escribe <span class="ok">ayuda</span>.' },
};

export function initTerminal(root) {
  if (!root) return;
  const out = root.querySelector('.term-out');
  const form = root.querySelector('.term-form');
  const input = root.querySelector('.term-input');
  const term = { out, history: [], cursor: 0 };

  const print = (html, cls) => {
    const el = document.createElement(html.includes('\n') ? 'pre' : 'p');
    if (cls) el.className = cls;
    el.innerHTML = html;
    out.append(el);
    out.scrollTop = out.scrollHeight;
  };

  const run = (raw) => {
    const line = raw.trim();
    print(esc(line), 'cmd');
    if (!line) return;
    term.history.push(line);
    term.cursor = term.history.length;
    const [name, ...args] = line.split(/\s+/);
    const cmd = own(COMMANDS, name.toLowerCase());
    if (!cmd) {
      print(`<span class="err">${esc(name)}: orden no encontrada.</span> Escribe <span class="ok">ayuda</span> para ver las disponibles.`);
      return;
    }
    const result = cmd.run(args, term);
    if (result != null) print(result);
    refreshChips(line);
  };

  /* Botones de sugerencia: cuando usas un comando (pulsando o escribiendo), su botón
     se cambia por otro que aún no hayas probado, para ir descubriendo la terminal. */
  const SUGGESTIONS = [
    'neofetch', 'docker ps', 'ls', 'cd cafe', 'ayuda', 'whoami', 'cat sobre-mi.txt', 'uptime',
    'fecha', 'cat hobbies.txt', 'historial', 'sudo cafe', 'echo hola mundo', 'cd animales',
  ];
  const chips = [...root.parentElement.querySelectorAll('.chip')];
  const used = new Set();
  function refreshChips(line) {
    const key = line.toLowerCase().replace(/\s+/g, ' ');
    used.add(key);
    const chip = chips.find((c) => c.dataset.cmd === key);
    if (!chip) return;
    const shown = new Set(chips.map((c) => c.dataset.cmd));
    let next = SUGGESTIONS.find((cmd) => !used.has(cmd) && !shown.has(cmd));
    if (!next) {
      // Ya lo has probado todo: vuelven a salir, empezando por los que no están a la vista.
      used.clear();
      next = SUGGESTIONS.find((cmd) => !shown.has(cmd));
    }
    if (!next) return;
    chip.dataset.cmd = next;
    chip.textContent = next;
    chip.classList.remove('is-new');
    void chip.offsetWidth; // reinicia la animación
    chip.classList.add('is-new');
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(input.value);
    input.value = '';
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (!term.history.length) return;
      e.preventDefault();
      term.cursor = Math.max(0, Math.min(term.history.length, term.cursor + (e.key === 'ArrowUp' ? -1 : 1)));
      input.value = term.history[term.cursor] || '';
    } else if (e.key === 'Tab' && input.value.trim()) {
      // Autocompleta comandos, secciones y archivos. Sin nada escrito, Tab sale del campo (accesibilidad).
      const parts = input.value.split(/\s+/);
      const last = parts[parts.length - 1].toLowerCase();
      const pool = parts.length === 1
        ? Object.keys(COMMANDS).filter((k) => !COMMANDS[k].hidden)
        : [...Object.keys(SECTIONS).filter((k) => k !== 'café'), ...Object.keys(FILES), 'ps'];
      const matches = pool.filter((w) => w.startsWith(last));
      if (matches.length === 1) {
        e.preventDefault();
        parts[parts.length - 1] = matches[0];
        input.value = parts.join(' ') + ' ';
      } else if (matches.length > 1) {
        e.preventDefault();
        print(matches.join('  '), 'dim');
      }
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      out.innerHTML = '';
    }
  });

  // Hacer clic en cualquier parte de la terminal pone el foco en la línea de comandos.
  out.addEventListener('click', () => {
    if (!window.getSelection().toString()) input.focus({ preventScroll: true });
  });

  chips.forEach((chip) => {
    chip.addEventListener('click', () => run(chip.dataset.cmd));
    chip.addEventListener('animationend', () => chip.classList.remove('is-new'));
  });

  // La primera vez que la terminal aparece en pantalla, "alguien" escribe neofetch.
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const io = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    if (term.history.length) return; // el visitante ya ha escrito algo
    const demo = 'neofetch';
    if (reduce) {
      run(demo);
      return;
    }
    let n = 0;
    const type = () => {
      if (document.activeElement === input && input.value !== demo.slice(0, n)) return; // si escribe él, paramos
      input.value = demo.slice(0, ++n);
      if (n < demo.length) setTimeout(type, 90 + Math.random() * 60);
      else setTimeout(() => {
        if (input.value === demo) {
          run(demo);
          input.value = '';
        }
      }, 350);
    };
    setTimeout(type, 600);
  }, { threshold: 0.6 });
  io.observe(root);
}

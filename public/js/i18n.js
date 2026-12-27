/**
 * Lightweight English / Spanish i18n dictionary.
 * Elements opt-in with data-i18n="key" or data-i18n-placeholder="key".
 */
(function (root) {
  const DICT = {
    en: {
      'nav.dashboard': 'Dashboard',
      'nav.calculator': 'Calculator',
      'nav.history': 'History',
      'nav.clients': 'Clients',
      'nav.materials': 'Materials',
      'nav.machines': 'Machines',
      'nav.settings': 'Settings',
      'nav.signout': 'Sign out',
      'calc.breadcrumb': '// QUOTER / CALCULATOR',
      'calc.title': 'Calculate your quote',
      'calc.subtitle': 'Enter dimensions, CAD files, machine times, and materials. Totals update live with rates, nesting, setup fees, tax, and margin.',
      'calc.machineRate': 'Machine Rate',
      'calc.sec1': 'Project & Client',
      'calc.sec2': 'Material, Nesting & CAD',
      'calc.sec3': 'Machine & Times',
      'calc.sec4': 'Additional Costs',
      'calc.sec5': 'Margin, Fees & Tax',
      'calc.save': 'Save Quote',
      'calc.savePrint': 'Save & Print',
      'calc.copyWa': 'Copy Summary',
      'calc.priceBreaks': 'Bulk Price Breaks',
      'calc.totalTime': 'Total Time',
      'hist.title': 'History',
      'dash.title': 'Workshop Dashboard',
      'clients.title': 'Clients',
      'materials.title': 'Materials & Stock',
      'machines.title': 'Machines',
      'settings.title': 'Settings & Team',
      'settings.subtitle': 'Configure business identity, default pricing rules, nesting kerf/margins, bulk tiers, and team roles.',
    },
    es: {
      'nav.dashboard': 'Panel',
      'nav.calculator': 'Cotizador',
      'nav.history': 'Historial',
      'nav.clients': 'Clientes',
      'nav.materials': 'Materiales',
      'nav.machines': 'Máquinas',
      'nav.settings': 'Configuración',
      'nav.signout': 'Salir',
      'calc.breadcrumb': '// COTIZADOR / CALCULADORA',
      'calc.title': 'Calcula tu cotización',
      'calc.subtitle': 'Ingresa medidas, archivos CAD, tiempos y materiales. El total se calcula en tiempo real con tarifas, aprovechamiento, impuestos y margen.',
      'calc.machineRate': 'Tarifa máquina',
      'calc.sec1': 'Proyecto y cliente',
      'calc.sec2': 'Material, aprovechamiento y CAD',
      'calc.sec3': 'Máquina y tiempos',
      'calc.sec4': 'Costos adicionales',
      'calc.sec5': 'Margen, cargos e impuestos',
      'calc.save': 'Guardar cotización',
      'calc.savePrint': 'Guardar e imprimir',
      'calc.copyWa': 'Copiar resumen',
      'calc.priceBreaks': 'Precios por volumen',
      'calc.totalTime': 'Tiempo total',
      'hist.title': 'Historial',
      'dash.title': 'Panel del taller',
      'clients.title': 'Clientes',
      'materials.title': 'Materiales e inventario',
      'machines.title': 'Máquinas',
      'settings.title': 'Configuración y equipo',
      'settings.subtitle': 'Configura datos del negocio, reglas de precios por defecto, margenes, y roles de equipo.',
    },
  };

  function getLang() {
    const saved = localStorage.getItem('laser_lang');
    return saved === 'es' ? 'es' : 'en';
  }

  function applyLang(lang) {
    const code = lang === 'es' ? 'es' : 'en';
    localStorage.setItem('laser_lang', code);
    document.documentElement.lang = code;
    const map = DICT[code];
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (map[key]) el.textContent = map[key];
    });
    const btn = document.getElementById('btn-lang-toggle');
    if (btn) btn.textContent = code === 'en' ? 'ES' : 'EN';
  }

  root.LaserI18n = { getLang, applyLang, DICT };
})(window);

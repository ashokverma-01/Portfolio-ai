import React from 'react';
import { createElement } from 'react';
import pageMeta from './page-meta.js';
import homeScript from './home-scripts.js';
import blogScript from './blog-scripts.js';
import contactScript from './contact-scripts.js';
import PortfolioFooter, { FooterClock } from '../components/PortfolioFooter.jsx';
import TechTicker from '../components/TechTicker.jsx';
import polishStylesheetUrl from '../portfolio-polish-url.js';

const scripts = { home: homeScript, blog: blogScript, contact: contactScript };

// Use shorter labels in narrow forms while keeping the original submission values.
const compactLabels = new Map([
  ['Frappe / ERPNext Custom Architecture', 'Frappe / ERPNext'],
  ['WebGL & 3D Interactive Web Experience', 'WebGL & 3D'],
  ['Full-Stack Digital Transformation', 'Full-stack development'],
  ['Automated Fintech / Government API Sync', 'Fintech / Govt APIs'],
  ['Cloud Infrastructure & Production DevOps', 'Cloud & DevOps'],
  ['$3k - $8k', '$3k – $8k · MVP'],
  ['$8k - $20k', '$8k – $20k · ERP'],
  ['$20k - $50k+', '$20k – $50k+'],
  ['Retainer / Hourly', 'Retainer / Hourly']
]);

function ResponsiveOption({ option }) {
  const label = compactLabels.get(option.props.value);
  const query = React.useMemo(() => window.matchMedia('(max-width: 900px)'), []);
  const subscribe = React.useCallback(cb => {
    query.addEventListener('change', cb);
    return () => query.removeEventListener('change', cb);
  }, [query]);
  const compact = React.useSyncExternalStore(subscribe, () => query.matches);
  return <option {...option.props}>{compact ? label : option.children}</option>;
}

function renderNode(node, key, page) {
  if (typeof node === 'string') return node;
  if (node.tag === 'option' && compactLabels.has(node.props?.value)) return <ResponsiveOption key={key} option={node} />;
  if (node.props?.className === 'marquee-footer') return <TechTicker key={key} />;
  if (node.props?.className === 'hud-footer') {
    // The Home script still updates the hidden email and copy controls.
    const email = node.children.find((child) => child.props?.className === 'interactive');
    return <FooterClock key={key}>{email && <div hidden>{renderNode(email, key + '-email', page)}</div>}</FooterClock>;
  }
  if (node.props?.className === 'site-footer') return <PortfolioFooter key={key} />;
  if (page === 'home' && node.tag === 'h1' && node.props?.className === 'hero-title') {
    return <StopwatchHeroTitle key={key} node={node} page={page} />;
  }
  const props = { ...node.props, key };
  for (const [name, source] of Object.entries(node.events || {})) {
    props[name] = (event) => {
      const nativeEvent = event.nativeEvent || event;
      const result = new Function('event', source).call(event.currentTarget, nativeEvent);
      if (result === false) event.preventDefault();
    };
  }
  const children = (node.children || []).map((child, index) => renderNode(child, `${key}.${index}`, page));
  return children.length ? createElement(node.tag, props, ...children) : createElement(node.tag, props);
}

function StopwatchHeroTitle({ node, page }) {
  const [phase, setPhase] = React.useState('idle');
  const [elapsed, setElapsed] = React.useState(0);
  const interval = React.useRef(null);
  const hideTimer = React.useRef(null);

  const startStopwatch = () => {
    window.clearInterval(interval.current);
    window.clearTimeout(hideTimer.current);
    const startedAt = window.performance.now();
    const duration = 1800;
    setElapsed(0);
    setPhase('running');
    interval.current = window.setInterval(() => {
      const nextElapsed = Math.min(window.performance.now() - startedAt, duration);
      setElapsed(nextElapsed);
      if (nextElapsed >= duration) {
        window.clearInterval(interval.current);
        interval.current = null;
        setPhase('stopped');
        hideTimer.current = window.setTimeout(() => setPhase('idle'), 650);
      }
    }, 40);
  };

  React.useEffect(() => () => {
    window.clearInterval(interval.current);
    window.clearTimeout(hideTimer.current);
  }, []);

  const totalCentiseconds = Math.floor(elapsed / 10);
  const seconds = String(Math.floor(totalCentiseconds / 100)).padStart(2, '0');
  const centiseconds = String(totalCentiseconds % 100).padStart(2, '0');
  const children = (node.children || []).map((child, index) => {
    const rendered = renderNode(child, `hero-${index}`, page);
    if (child && typeof child === 'object' && ['outline-word', 'solid-word'].includes(child.props?.className)) {
      return React.cloneElement(rendered, { onPointerEnter: startStopwatch });
    }
    return rendered;
  });

  return createElement('h1', {
    ...node.props,
    'aria-label': 'Immersive Interfaces',
    className: `${node.props.className}${phase !== 'idle' ? ` is-timing is-${phase}` : ''}`,
    onFocus: startStopwatch,
    tabIndex: 0
  }, ...children,
  createElement('span', { className: 'hero-stopwatch', 'aria-hidden': true }, `00:${seconds}.${centiseconds}`));
}

function requestWithAdminKey(input, init, nativeFetch) {
  const url = typeof input === 'string' ? input : input?.url || '';
  const method = String(init.method || (typeof input === 'object' && input?.method) || 'GET').toUpperCase();
  const path = new URL(url, window.location.href).pathname;
  const protectedRoute = (path === '/api/contact' && method !== 'POST')
    || path.startsWith('/api/contact/')
    || path === '/api/upload' && method !== 'GET'
    || ['/api/projects', '/api/blogs', '/api/stats'].includes(path) && !['GET', 'HEAD'].includes(method);
  if (!protectedRoute) return nativeFetch(input, init);

  let key = sessionStorage.getItem('studio-admin-key') || sessionStorage.getItem('portfolio-admin-key');
  if (!key) {
    key = window.prompt('Enter the ADMIN_API_KEY configured by the site owner:');
    if (!key) return Promise.resolve(new Response(JSON.stringify({ success: false, error: 'Admin key required.' }), { status: 401, headers: { 'Content-Type': 'application/json' } }));
    sessionStorage.setItem('studio-admin-key', key);
    sessionStorage.setItem('portfolio-admin-key', key);
  }
  const headers = new Headers(init.headers || (typeof input === 'object' ? input.headers : undefined));
  headers.set('X-Admin-Key', key);
  return nativeFetch(input, { ...init, headers });
}

export default function PageRuntime({ page, tree }) {
  React.useEffect(() => {
    const meta = pageMeta[page];
    document.title = meta.title;
    const isLoadingRoute = document.querySelector('.route-loader') !== null;
    document.body.className = `${meta.bodyClass} page-${page}${isLoadingRoute ? ' route-loading' : ''}`.trim();

    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = `/styles/${page}.css`;
    document.head.appendChild(stylesheet);

    const polishStylesheet = document.createElement('link');
    polishStylesheet.rel = 'stylesheet';
    polishStylesheet.href = polishStylesheetUrl;
    document.head.appendChild(polishStylesheet);

    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input, init = {}) => requestWithAdminKey(input, init, nativeFetch);

    const pageEvents = new AbortController();
    try {
      for (const source of scripts[page] || []) {
        new Function('pageSignal', source).call(window, pageEvents.signal);
      }
    } catch (error) {
      console.error(`Unable to initialize the ${page} page.`, error);
    }

    return () => {
      pageEvents.abort();
      window.fetch = nativeFetch;
      stylesheet.remove();
      polishStylesheet.remove();
      document.body.className = '';
      document.title = 'STUDIO.DEV — Portfolio';
    };
  }, [page]);

  return (
    <div className="legacy-page-root">
      {tree.map((node, index) => renderNode(node, `${page}-${index}`, page))}
    </div>
  );
}

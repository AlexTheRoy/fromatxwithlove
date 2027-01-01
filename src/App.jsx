import React from 'react';
import { CATALOG, LOOKS, NUM, ONE, BAG, STOCK, fit } from './catalog.js';
import { LINKS } from './links.js';

const INK = '#0E3A40';
const SEASONS = [['all', 'All year', null], ['spring', 'Spring', '#F9C6D3'], ['summer', 'Summer', '#FBD784'], ['fall', 'Fall', '#EFC2A0'], ['winter', 'Winter', '#C3D9EA']];
const by = (id) => CATALOG.find((p) => p.id === id);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// The bag is kept in this browser, so it survives a trip to checkout and back
const savedBag = () => {
  try { return JSON.parse(localStorage.getItem('bag')).filter((b) => by(b.id)?.inStock.includes(b.size)); } catch { return []; }
};

export default class App extends React.Component {
  constructor(props) {
    super(props);
    const back = new URLSearchParams(window.location.search), paid = back.has('paid');
    this.state = { season: 'all', sel: null, size: null, need: false, added: false, hover: null, look: 0, lookSize: '8', lookAdded: false, bag: paid ? [] : savedBag(), bagOpen: paid || (BAG && back.has('bag')), paid: false, bagNote: paid ? 'Thank you! Your order is in.' : '', busy: null, left: {}, hunt: false, away: false };
    this.rootRef = (el) => { this.root = el; };
    this.sw = {};
  }
  componentDidMount() {
    // Coming back from Stripe: tidy the address, and never leave a button stuck on "Opening checkout..."
    if (/[?&](paid|bag)=/.test(window.location.search)) window.history.replaceState(window.history.state, '', window.location.pathname);
    window.addEventListener('pageshow', this.onShow);
    if (BAG) fetch('/api/checkout').then((r) => r.json()).then((d) => d.left && this.setState({ left: d.left })).catch(() => {});
    try { localStorage.setItem('bag', JSON.stringify(this.state.bag)); } catch {}
    window.addEventListener('popstate', this.onPop);
    if (by(window.history.state?.piece)) this.open(window.history.state.piece);
    if (!this.root || typeof IntersectionObserver === 'undefined') return;
    this.io = new IntersectionObserver(([e]) => this.setState({ away: !e.isIntersecting }));
    this.io.observe(this.root);
  }
  componentDidUpdate(_, prev) {
    if (prev.bag !== this.state.bag) { try { localStorage.setItem('bag', JSON.stringify(this.state.bag)); } catch {} }
    // Back on the rail: return to the piece they were looking at, not the start
    if (!prev || !prev.sel || this.state.sel || !this.root) return;
    const piece = this.root.querySelector('[data-piece="' + prev.sel + '"]');
    if (!piece) return;
    piece.parentElement.scrollLeft = piece.offsetLeft - (piece.parentElement.clientWidth - piece.offsetWidth) / 2;
    piece.focus({ preventScroll: true });
  }
  componentWillUnmount() { window.removeEventListener('pageshow', this.onShow); cancelAnimationFrame(this.raf); window.removeEventListener('popstate', this.onPop); if (this.io) this.io.disconnect(); }
  close() {
    if (window.history.state?.piece) window.history.back(); // onPop puts it back
    else this.setState({ sel: null, hover: null });
  }
  onPop = (e) => {
    const id = e.state?.piece;
    this.setState({ sel: id && by(id) ? id : null, size: null, need: false, added: false, hover: null });
  };
  calm() { return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  brush(e) {
    if (this.calm()) return;
    const rail = e.currentTarget, dx = Math.max(-40, Math.min(40, e.clientX - (this.lastX ?? e.clientX)));
    this.lastX = e.clientX;
    rail.querySelectorAll('[data-piece]').forEach((el) => {
      const r = el.getBoundingClientRect(), d = Math.abs(e.clientX - (r.left + r.width / 2)) / r.width;
      if (d > 2) return;
      const s = this.sw[el.dataset.piece] || (this.sw[el.dataset.piece] = { a: 0, v: 0 });
      s.v -= dx * 0.02 * (1 - d / 2);
    });
    this.railEl = rail;
    if (!this.raf) this.raf = requestAnimationFrame(() => this.swing());
  }
  swing() {
    let live = false;
    this.railEl.querySelectorAll('[data-piece]').forEach((el) => {
      const s = this.sw[el.dataset.piece];
      if (!s) return;
      s.v += -s.a * 0.022; s.v *= 0.965; s.a = Math.max(-13, Math.min(13, s.a + s.v));
      if (Math.abs(s.a) + Math.abs(s.v) > 0.03) live = true; else { s.a = 0; s.v = 0; }
      el.firstElementChild.style.transform = 'rotate(' + s.a.toFixed(2) + 'deg)';
    });
    this.raf = live ? requestAnimationFrame(() => this.swing()) : 0;
  }
  shown() { const s = this.state.season; return CATALOG.filter((p) => s === 'all' || p.on.includes(s)); }
  open(id) {
    window.history[window.history.state?.piece ? 'replaceState' : 'pushState']({ piece: id }, '');
    this.setState({ sel: id, size: by(id).sizes === ONE ? 'One size' : null, need: false, added: false, noBuy: false }); }
  step(n) { const l = this.shown(), i = l.findIndex((p) => p.id === this.state.sel); this.open(l[(i + n + l.length) % l.length].id); }
  // How many are left of one size. The live site fills state.left from real sales.
  left(p, z) { return p.inStock.includes(z) ? this.state.left[p.id + ':' + z] ?? STOCK : 0; }
  stockLine(p) {
    const n = p.sizes.map((z) => this.left(p, z)), z = this.state.size;
    if (!n.some(Boolean)) return 'Sold out';
    if (p.sizes === ONE) return n[0] + ' available';
    if (z) return this.left(p, z) + ' available in size ' + z;
    return n.every((x) => x === n[0]) ? n[0] + ' available in each size' : 'Pick a size to see how many are left';
  }
  onShow = () => this.setState({ busy: null });
  async pay(from, items) {
    if (this.state.busy) return;
    this.setState({ busy: from, noBuy: false, bagNote: '' });
    let error = 'Checkout did not open. Please try again.';
    try {
      const res = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from, items: items.map(({ id, size }) => ({ id, size })) }) });
      const out = await res.json();
      if (out.url) return window.location.assign(out.url);
      error = out.error || error;
    } catch {}
    this.setState({ busy: null, ...(from === 'bag' ? { bagNote: error } : { noBuy: error }) });
  }
  // Adds pieces, never more than we have, and opens the bag so checkout is one tap away
  put(items) {
    this.setState((s) => {
      const bag = s.bag.slice();
      items.forEach((i) => { if (bag.filter((b) => b.id === i.id && b.size === i.size).length < this.left(by(i.id), i.size)) bag.push({ ...i, key: Math.random() }); });
      return { paid: false, bagNote: '', bag, bagOpen: true };
    });
  }
  renderVals() {
    const st = this.state, sel = st.sel ? by(st.sel) : null, look = LOOKS[st.look], hov = st.hover && by(st.hover);
    const chip = (on) => ({ on, bg: on ? INK : 'transparent', fg: on ? '#fff' : INK });
    const pieces = look.ids.map(by), avail = pieces.filter((p) => this.left(p, fit(p, st.lookSize)));
    const sum = (a) => a.reduce((t, p) => t + p.price, 0);
    const thumb = (p, box) => Math.round(Math.min(box * 0.88, box * 1.1 * p.w / p.h)) + 'px';
    const season = SEASONS.find((s) => s[0] === st.season);
    return {
      wall: season[2] || (this.props.wallColor ?? '#A6DAD6'),
      onRail: !sel, offRail: !!sel,
      brush: (e) => this.brush(e),
      pieces: this.shown().map((p) => ({ id: p.id, src: p.src, z: p.front ? 2 : 1, w: p.rail + 'px', ml: -p.rail / 2 + 'px', aria: p.name + ', $' + p.price, open: () => this.open(p.id), hover: () => this.state.hover !== p.id && this.setState({ hover: p.id }) })),
      seasons: SEASONS.map(([id, label]) => ({ label, ...chip(id === st.season), pick: () => this.setState({ season: id, hover: null }) })),
      hint: hov ? hov.name + ', $' + hov.price : 'Pick a piece to take it off the rail',
      current: sel ? [{ src: sel.src, name: sel.name, w: Math.min(440, Math.round(600 * sel.w / sel.h)) + 'px' }] : [],
      sel: sel ? { name: sel.name, note: sel.note, stock: this.stockLine(sel), buy: false, noBuy: true, ship: 'Free US shipping.' + (sel.sizes === ONE ? '' : BAG ? ' With Buy now, you choose your size at checkout.' : ' Pick your size, then Buy now.'), color: sel.color, price: '$' + sel.price, priceAria: 'Price $' + sel.price + ', postmarked Austin, TX', wear: sel.on.length === 4 ? 'By lululemon. Wear it all year' : 'By lululemon. Wear it in ' + sel.on.join(', ').replace(/, ([^,]*)$/, ' and $1') } : {},
      sizes: (sel ? sel.sizes : NUM).map((z) => {
        const out = sel ? !this.left(sel, z) : false, on = st.size === z;
        return { label: z, on, out, aria: out ? z + ', sold out' : z, bg: on ? INK : 'transparent', fg: on ? '#fff' : out ? '#5F7476' : INK, line: out ? '#CBD8D8' : INK, deco: out ? 'line-through' : 'none', cur: out ? 'not-allowed' : 'pointer', pick: () => this.setState({ size: z, need: false, added: false, noBuy: false }) };
      }),
      buyLabel: st.busy === 'buy' ? 'Opening checkout...' : st.noBuy || 'Buy now', tryBuy: () => {
        if (BAG) return this.pay('buy', [{ id: sel.id, size: st.size }]);
        if (!st.size) return this.setState({ noBuy: 'Pick a size first' });
        this.setState({ busy: 'buy' });
        window.location.assign(LINKS[sel.id + ':' + st.size]);
      },
      addLabel: st.added ? 'In your bag' : st.need ? 'Pick a size first' : 'Add to bag',
      addSel: () => { if (!st.size) return this.setState({ need: true }); if (st.added) return this.setState({ bagOpen: true }); this.put([{ id: sel.id, size: st.size }]); this.setState({ added: true }); },
      back: () => this.close(), goRail: () => { if (this.state.sel) this.close(); }, rootRef: this.rootRef, awayFromRail: st.away, prev: () => this.step(-1), next: () => this.step(1),
      look, lookPrev: () => this.setState({ look: (st.look + 3) % 4, lookAdded: false }), lookNext: () => this.setState({ look: (st.look + 1) % 4, lookAdded: false }),
      looks: LOOKS.map((l, i) => {
        let o = (i - st.look + 4) % 4; if (o === 3) o = -1;
        const on = o === 0, back = o === 2;
        return { src: l.src, w: l.w + 'px', ml: -l.w / 2 + 'px', aria: l.name, on, cls: on ? 'look' : 'look sidelook', z: on ? 3 : back ? 0 : 2, op: on ? 1 : back ? 0 : 0.5, blur: on ? 'drop-shadow(18px 22px 14px rgba(14,58,64,.24))' : 'blur(2px)', tf: 'translateX(' + (back ? 0 : o * 285) + 'px) scale(' + (on ? 1 : back ? 0.6 : 0.8) + ')', pick: () => this.setState({ look: i, lookAdded: false }) };
      }),
      lookSizes: NUM.map((z) => ({ label: z, ...chip(z === st.lookSize), pick: () => this.setState({ lookSize: z, lookAdded: false }) })),
      lookItems: pieces.map((p) => { const ok = avail.includes(p); return { name: p.name, src: p.src, tw: thumb(p, 84), ok, line: (ok ? '$' + p.price + ', ' : 'Sold out in ') + (p.sizes === ONE ? 'one size' : 'size ' + fit(p, st.lookSize)).replace(ok ? '' : 'size ', '') + (ok ? ', ' + this.left(p, fit(p, st.lookSize)) + ' available' : ''), cta: BAG ? 'Add' : 'View', aria: (BAG ? 'Add ' : 'View ') + p.name + ', ' + fit(p, st.lookSize), add: () => { const size = fit(p, st.lookSize); if (BAG) return this.put([{ id: p.id, size }]); this.open(p.id); this.setState({ size }); if (this.root) this.root.scrollIntoView(); } }; }),
      lookSummary: avail.length === pieces.length ? (pieces.length === 2 ? 'Both' : 'All ' + pieces.length) + ' pieces for a size ' + st.lookSize : avail.length + ' of ' + pieces.length + ' for a size ' + st.lookSize,
      lookTotal: '$' + sum(avail),
      lookLabel: st.lookAdded ? 'In your bag' : avail.length === pieces.length ? 'Add the whole outfit' : avail.length ? 'Add what we have' : 'Try another size',
      addLook: () => { if (!avail.length) return; if (st.lookAdded) return this.setState({ bagOpen: true }); this.put(avail.map((p) => ({ id: p.id, size: fit(p, st.lookSize) }))); this.setState({ lookAdded: true }); },
      huntSent: st.hunt, sendHunt: (e) => { e.preventDefault(); this.setState({ hunt: true }); },
      bagOn: BAG, bagTitle: BAG ? 'Your bag' : 'Your order', bagOpen: st.bagOpen, bagCount: st.bag.length, bagEmpty: !st.bag.length && !st.bagNote, bagFull: !!st.bag.length, toggleBag: () => this.setState({ bagOpen: !st.bagOpen }),
      bagItems: st.bag.map((b) => { const p = by(b.id); return { name: p.name, src: p.src, tw: thumb(p, 60), line: (b.size === 'One size' ? b.size : 'Size ' + b.size) + ', $' + p.price, aria: 'Remove ' + p.name, remove: () => this.setState((s) => ({ bag: s.bag.filter((x) => x.key !== b.key), added: false, lookAdded: false })) }; }),
      bagTotal: '$' + sum(st.bag.map((b) => by(b.id))),
      checkout: () => this.pay('bag', st.bag), checkoutLabel: st.busy === 'bag' ? 'Opening checkout...' : 'Check out', bagNote: st.bagNote
    };
  }
  render() {
    const v = this.renderVals();
    return (
    <div style={{ fontFamily: "'Figtree Variable', Figtree, 'Helvetica Neue', Arial, sans-serif", color: "#0E3A40", background: "#FEF8F4", fontSize: "16px", lineHeight: "1.5", overflowX: "clip" }}>
      <div id="rail" ref={v.rootRef} style={{ background: v.wall, transition: "background-color .5s", position: "relative", overflow: "hidden" }}>
        <svg aria-hidden="true" viewBox="0 0 1280 300" preserveAspectRatio="none" style={{ position: "absolute", left: "0", bottom: "60px", width: "100%", height: "300px" }} fill="none" stroke="#0E3A40" strokeOpacity=".1" strokeWidth="5">
          <path d="M0 40Q80 0 160 40T320 40T480 40T640 40T800 40T960 40T1120 40T1280 40" />
          <path d="M0 95Q80 55 160 95T320 95T480 95T640 95T800 95T960 95T1120 95T1280 95" />
          <path d="M0 150Q80 110 160 150T320 150T480 150T640 150T800 150T960 150T1120 150T1280 150" />
          <path d="M0 205Q80 165 160 205T320 205T480 205T640 205T800 205T960 205T1120 205T1280 205" />
          <path d="M0 260Q80 220 160 260T320 260T480 260T640 260T800 260T960 260T1120 260T1280 260" />
        </svg>
        <header style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "24px", padding: "14px clamp(20px, 4vw, 52px)" }}>
          <a href="#rail" onClick={v.goRail} style={{ display: "block", borderRadius: "50%" }}>
            <img src="/img/logo.webp" alt="From ATX with Love, Austin, Texas" style={{ display: "block", width: "clamp(88px, 9.4vw, 124px)", height: "auto" }} />
          </a>
          <nav className="nav" aria-label="Main" style={{ display: "flex", gap: "32px", fontWeight: "600" }}>
            <a href="#rail" onClick={v.goRail} style={{ textDecoration: "none", padding: "10px 0" }}>
              The rail
            </a>
            <a href="#looks" style={{ textDecoration: "none", padding: "10px 0" }}>
              Whole outfits
            </a>
            <a href="#find" style={{ textDecoration: "none", padding: "10px 0" }}>
              Find it for me
            </a>
          </nav>
          {v.bagOn && (<>
            <button type="button" onClick={v.toggleBag} aria-expanded={v.bagOpen} style={{ minHeight: "44px", padding: "0 20px", border: "2px solid #0E3A40", borderRadius: "99px", background: "transparent", fontWeight: "700", whiteSpace: "nowrap" }}>
              Bag ({v.bagCount})
            </button>
          </>)}
        </header>
        {v.onRail && (<>
          <div style={{ position: "relative" }}>
            <h1 style={{ margin: "0", padding: "8px clamp(20px, 4vw, 52px) 26px", fontFamily: "Shrikhand, 'Cooper Black', Georgia, serif", fontWeight: "400", fontSize: "clamp(42px, 6.3vw, 96px)", lineHeight: "1.04", textWrap: "balance", color: "#B80F46" }}>
              Hard to find. Easy to wear.
            </h1>
            <svg className="nav" aria-hidden="true" viewBox="0 0 90 96" style={{ position: "absolute", top: "-8px", right: "clamp(10px, 1.6vw, 24px)", width: "7vw", maxWidth: "90px", height: "auto" }}>
              <path d="M20 0C21.500 13 27 18.500 40 20C27 21.500 21.500 27 20 40C18.500 27 13 21.500 0 20C13 18.500 18.500 13 20 0Z" fill="#C4124C" transform="translate(6 4) scale(.8)" />
              <path d="M20 0C21.500 13 27 18.500 40 20C27 21.500 21.500 27 20 40C18.500 27 13 21.500 0 20C13 18.500 18.500 13 20 0Z" fill="#E0A92E" transform="translate(42 26) scale(1.150)" />
              <path d="M20 0C21.500 13 27 18.500 40 20C27 21.500 21.500 27 20 40C18.500 27 13 21.500 0 20C13 18.500 18.500 13 20 0Z" fill="#1B7F83" transform="translate(14 62) scale(.7)" />
            </svg>
            <div style={{ position: "relative" }}>
              <div aria-hidden="true" style={{ position: "absolute", left: "0", right: "0", top: "15px", height: "9px", background: "linear-gradient(#a37a22, #ffeeb5 32%, #cc9a30 72%, #80600f)" }}>
              </div>
              <div className="rail" onPointerMove={v.brush} style={{ position: "relative", display: "flex", justifyContent: "safe center", height: "446px", padding: "0 74px", overflowX: "auto", overflowY: "hidden" }}>
                {v.pieces.map((p, n) => (<React.Fragment key={p.id ?? p.key ?? n}>
                  <button type="button" className="piece" data-piece={p.id} aria-label={p.aria} onClick={p.open} onMouseEnter={p.hover} onFocus={p.hover} style={{ position: "relative", flex: "1 0 88px", maxWidth: "156px", height: "432px", padding: "0", border: "0", background: "transparent", zIndex: p.z }}>
                    <img src={p.src} alt="" draggable="false" style={{ position: "absolute", top: "10px", left: "50%", width: p.w, maxWidth: "none", marginLeft: p.ml, transformOrigin: "50% 8px", pointerEvents: "none", filter: "drop-shadow(12px 16px 11px rgba(14,58,64,.26))" }} />
                  </button>
                </React.Fragment>))}
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "16px 32px", padding: "14px clamp(20px, 4vw, 52px) 30px" }}>
              <div role="group" aria-label="Dress for a season" style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {v.seasons.map((s, n) => (<React.Fragment key={s.id ?? s.key ?? n}>
                  <button type="button" aria-pressed={s.on} onClick={s.pick} style={{ minHeight: "44px", padding: "0 18px", border: "2px solid #0E3A40", borderRadius: "6px", fontWeight: "600", background: s.bg, color: s.fg }}>
                    {s.label}
                  </button>
                </React.Fragment>))}
              </div>
              <p aria-live="polite" style={{ margin: "0", fontSize: "18px", fontWeight: "600" }}>
                {v.hint}
              </p>
            </div>
          </div>
        </>)}
        {v.offRail && (<>
          <div style={{ position: "relative", padding: "4px clamp(20px, 4vw, 52px) 14px" }}>
            <button type="button" onClick={v.back} style={{ display: "inline-flex", alignItems: "center", gap: "10px", minHeight: "48px", padding: "0 22px 0 16px", border: "0", borderRadius: "99px", background: "#0E3A40", color: "#fff", fontWeight: "700" }}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 10H3M9 4l-6 6 6 6" />
              </svg>
              Back to the rail
            </button>
          </div>
          <div style={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "20px 56px", minHeight: "672px", boxSizing: "border-box", padding: "0 clamp(20px, 4vw, 52px) 40px" }}>
            <div aria-hidden="true" style={{ position: "absolute", left: "0", right: "0", top: "27px", height: "9px", background: "linear-gradient(#a37a22, #ffeeb5 32%, #cc9a30 72%, #80600f)" }}>
            </div>
            <div style={{ flex: "1 1 320px", maxWidth: "520px", alignSelf: "flex-start", paddingTop: "20px", textAlign: "center" }}>
              {v.current.map((c, n) => (<React.Fragment key={c.id ?? c.key ?? n}>
                <img className="lift" src={c.src} alt={c.name} style={{ display: "block", margin: "0 auto", width: c.w, maxWidth: "none", marginLeft: "50%", translate: "-50% 0", transformOrigin: "50% 8px", filter: "drop-shadow(24px 30px 20px rgba(14,58,64,.32))" }} />
              </React.Fragment>))}
            </div>
            <div className="card" style={{ position: "relative", flex: "1 1 340px", maxWidth: "610px", marginTop: "44px", boxSizing: "border-box", padding: "12px", background: "repeating-linear-gradient(-45deg, #C4124C 0 16px, #fff 16px 32px, #1B7F83 32px 48px, #fff 48px 64px)", boxShadow: "0 22px 40px rgba(14,58,64,.26)" }}>
              <div style={{ background: "#fff", padding: "clamp(20px, 2.6vw, 32px)" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "20px" }}>
                  <div style={{ flex: "1 1 200px" }}>
                    <h2 style={{ margin: "0 0 12px", fontFamily: "Shrikhand, 'Cooper Black', Georgia, serif", fontWeight: "400", fontSize: "30px", lineHeight: "1.12", textWrap: "balance" }}>
                      {v.sel.name}
                    </h2>
                    <p style={{ margin: "0 0 14px", fontSize: "17px" }}>
                      {v.sel.note}
                    </p>
                    <p style={{ margin: "0", fontWeight: "600" }}>
                      {v.sel.wear}
                    </p>
                    <p style={{ margin: "8px 0 0" }}>
                      {v.sel.stock}
                    </p>
                  </div>
                  <div style={{ flex: "none" }}>
                    <svg role="img" aria-label={v.sel.priceAria} viewBox="0 0 170 130" style={{ width: "170px", height: "130px" }}>
                      <rect x="62" y="6" width="100" height="116" fill={v.sel.color} />
                      <rect x="62" y="6" width="100" height="116" fill="none" stroke="#fff" strokeWidth="7" strokeDasharray="0 11" strokeLinecap="round" />
                      <rect x="72" y="16" width="80" height="96" fill="none" stroke="#fff" strokeWidth="2" />
                      <text x="112" y="83" textAnchor="middle" fontFamily="Shrikhand, Georgia, serif" fontSize="26" fill="#fff">
                        {v.sel.price}
                      </text>
                      <g fill="none" stroke="#0E3A40" strokeWidth="2">
                        <circle cx="36" cy="66" r="34" />
                        <circle cx="36" cy="66" r="29" strokeWidth="1" />
                        <path d="M66 32q9-7 18 0t18 0t18 0M68 42q9-7 18 0t18 0t18 0" />
                      </g>
                      <text x="36" y="65" textAnchor="middle" fontFamily="Figtree Variable, Figtree, Arial, sans-serif" fontWeight="700" fontSize="11" fill="#0E3A40">
                        AUSTIN
                      </text>
                      <text x="36" y="78" textAnchor="middle" fontFamily="Figtree Variable, Figtree, Arial, sans-serif" fontWeight="700" fontSize="11" fill="#0E3A40">
                        TX
                      </text>
                    </svg>
                  </div>
                </div>
                <div role="group" aria-label="Size" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(60px, 1fr))", gap: "8px", marginTop: "26px" }}>
                  {v.sizes.map((z, n) => (<React.Fragment key={z.id ?? z.key ?? n}>
                    <button type="button" aria-pressed={z.on} aria-label={z.aria} disabled={z.out} onClick={z.pick} style={{ minHeight: "50px", border: `2px solid ${z.line}`, borderRadius: "6px", fontWeight: "700", background: z.bg, color: z.fg, textDecoration: z.deco, cursor: z.cur }}>
                      {z.label}
                    </button>
                  </React.Fragment>))}
                </div>
                {v.sel.buy && (<>
                  <a className="buy" href={v.sel.buy} style={{ display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none", boxSizing: "border-box", width: "100%", minHeight: "56px", marginTop: "12px", border: "0", borderRadius: "6px", background: "#C4124C", color: "#fff", fontSize: "18px", fontWeight: "700" }}>
                    Buy now
                  </a>
                </>)}
                {v.sel.noBuy && (<>
                  <button type="button" onClick={v.tryBuy} style={{ boxSizing: "border-box", width: "100%", minHeight: "56px", marginTop: "12px", border: "0", borderRadius: "6px", background: "#C4124C", color: "#fff", fontSize: "18px", fontWeight: "700" }}>
                    {v.buyLabel}
                  </button>
                </>)}
                {v.bagOn && (<>
                  <button type="button" onClick={v.addSel} style={{ width: "100%", minHeight: "52px", marginTop: "10px", border: "2px solid #0E3A40", borderRadius: "6px", background: "transparent", fontSize: "17px", fontWeight: "700" }}>
                    {v.addLabel}
                  </button>
                </>)}
                <p style={{ margin: "12px 0 0" }}>
                  {v.sel.ship}
                </p>
                <p style={{ margin: "6px 0 0" }}>
                  Pictures are illustrations. The real piece may look a little different.
                </p>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginTop: "18px" }}>
                  <button type="button" onClick={v.back} style={{ minHeight: "44px", padding: "0", border: "0", background: "transparent", fontWeight: "700", textDecoration: "underline", textUnderlineOffset: "4px" }}>
                    Back to the rail
                  </button>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button type="button" aria-label="Previous piece" onClick={v.prev} style={{ width: "48px", height: "48px", border: "2px solid #0E3A40", borderRadius: "50%", background: "transparent", display: "grid", placeItems: "center" }}>
                      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17 10H3M9 4l-6 6 6 6" />
                      </svg>
                    </button>
                    <button type="button" aria-label="Next piece" onClick={v.next} style={{ width: "48px", height: "48px", border: "2px solid #0E3A40", borderRadius: "50%", background: "transparent", display: "grid", placeItems: "center" }}>
                      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 10h14M11 4l6 6-6 6" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>)}
      </div>
      <section id="looks" style={{ display: "flex", flexWrap: "wrap", maxWidth: "1440px", margin: "0 auto" }}>
        <div style={{ flex: "999 1 560px", minWidth: "0", boxSizing: "border-box", padding: "64px 0 44px", overflow: "hidden" }}>
          <div style={{ padding: "0 clamp(20px, 4vw, 52px)" }}>
            <h2 style={{ margin: "0", fontFamily: "Shrikhand, 'Cooper Black', Georgia, serif", fontWeight: "400", fontSize: "clamp(36px, 4.4vw, 60px)", lineHeight: "1.06", textWrap: "balance", color: "#B80F46" }}>
              Take the whole outfit.
            </h2>
            <p style={{ margin: "12px 0 0", fontSize: "18px", maxWidth: "46ch" }}>
              Four ways to dress for a town that can do three seasons in a day. Pictures are illustrations. The real piece may look a little different.
            </p>
          </div>
          <div style={{ position: "relative", height: "610px", marginTop: "20px" }}>
            <div aria-hidden="true" style={{ position: "absolute", left: "0", right: "0", top: "17px", height: "7px", background: "linear-gradient(#a37a22, #ffeeb5 32%, #cc9a30 72%, #80600f)" }}>
            </div>
            {v.looks.map((l, n) => (<React.Fragment key={l.id ?? l.key ?? n}>
              <button type="button" className={l.cls} aria-label={l.aria} aria-pressed={l.on} onClick={l.pick} style={{ position: "absolute", top: "0", left: "50%", width: "190px", height: "600px", marginLeft: "-95px", padding: "0", border: "0", background: "transparent", transform: l.tf, transformOrigin: "50% 17px", opacity: l.op, filter: l.blur, zIndex: l.z }}>
                <img src={l.src} alt="" draggable="false" style={{ position: "absolute", top: "11px", left: "50%", width: l.w, maxWidth: "none", marginLeft: l.ml, pointerEvents: "none" }} />
              </button>
            </React.Fragment>))}
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", padding: "0 clamp(20px, 4vw, 52px)" }}>
            <button type="button" aria-label="Previous outfit" onClick={v.lookPrev} style={{ flex: "none", width: "48px", height: "48px", border: "2px solid #0E3A40", borderRadius: "50%", background: "transparent", display: "grid", placeItems: "center" }}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 10H3M9 4l-6 6 6 6" />
              </svg>
            </button>
            <p aria-live="polite" style={{ margin: "0", fontSize: "20px", fontWeight: "700", textAlign: "center" }}>
              {v.look.name}
            </p>
            <button type="button" aria-label="Next outfit" onClick={v.lookNext} style={{ flex: "none", width: "48px", height: "48px", border: "2px solid #0E3A40", borderRadius: "50%", background: "transparent", display: "grid", placeItems: "center" }}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 10h14M11 4l6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>
        <div style={{ flex: "1 1 360px", boxSizing: "border-box", padding: "64px clamp(20px, 3vw, 44px) 44px", background: "#FDE7E4", display: "flex", flexDirection: "column" }}>
          <h3 style={{ margin: "0 0 14px", fontSize: "20px", fontWeight: "700" }}>
            Your size
          </h3>
          <div role="group" aria-label="Outfit size" style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: "8px" }}>
            {v.lookSizes.map((z, n) => (<React.Fragment key={z.id ?? z.key ?? n}>
              <button type="button" aria-pressed={z.on} onClick={z.pick} style={{ minHeight: "48px", padding: "0", border: "2px solid #0E3A40", borderRadius: "6px", fontWeight: "700", background: z.bg, color: z.fg }}>
                {z.label}
              </button>
            </React.Fragment>))}
          </div>
          <div style={{ margin: "24px 0 0" }}>
            {v.lookItems.map((i, n) => (<React.Fragment key={i.id ?? i.key ?? n}>
              <div style={{ display: "flex", alignItems: "center", gap: "16px", padding: "14px 0", borderTop: "2px solid #F0C6CB" }}>
                <div style={{ flex: "none", width: "84px", height: "104px", borderRadius: "6px", background: "#fff", overflow: "hidden", position: "relative" }}>
                  <img src={i.src} alt="" style={{ position: "absolute", left: "50%", top: "6px", width: i.tw, maxWidth: "none", transform: "translateX(-50%)" }} />
                </div>
                <div style={{ flex: "1", minWidth: "0" }}>
                  <p style={{ margin: "0", fontWeight: "700", lineHeight: "1.3" }}>
                    {i.name}
                  </p>
                  <p style={{ margin: "4px 0 0" }}>
                    {i.line}
                  </p>
                </div>
                {i.ok && (<>
                  <button type="button" aria-label={i.aria} onClick={i.add} style={{ flex: "none", minHeight: "44px", padding: "0 16px", border: "2px solid #0E3A40", borderRadius: "6px", background: "transparent", fontWeight: "700" }}>
                    {i.cta}
                  </button>
                </>)}
              </div>
            </React.Fragment>))}
          </div>
          <div style={{ marginTop: "auto", paddingTop: "20px", borderTop: "2px solid #0E3A40" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px" }}>
              <p style={{ margin: "0", fontWeight: "600" }}>
                {v.lookSummary}
              </p>
              <p style={{ margin: "0", fontSize: "26px", fontWeight: "700" }}>
                {v.lookTotal}
              </p>
            </div>
            {v.bagOn && (<>
              <button type="button" onClick={v.addLook} style={{ width: "100%", minHeight: "56px", marginTop: "14px", border: "0", borderRadius: "6px", background: "#C4124C", color: "#fff", fontSize: "18px", fontWeight: "700" }}>
                {v.lookLabel}
              </button>
            </>)}
          </div>
        </div>
      </section>
      <section id="find" style={{ background: "#0E3A40", color: "#fff", padding: "clamp(56px, 7vw, 92px) clamp(20px, 4vw, 52px)" }}>
        <div style={{ maxWidth: "1176px", margin: "0 auto", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "40px 72px" }}>
          <div style={{ flex: "1 1 380px" }}>
            <h2 style={{ margin: "0", fontFamily: "Shrikhand, 'Cooper Black', Georgia, serif", fontWeight: "400", fontSize: "clamp(38px, 5vw, 68px)", lineHeight: "1.05", color: "#F7C75A", textWrap: "balance" }}>
              Sold out everywhere? Send us looking.
            </h2>
            <p style={{ margin: "20px 0 0", fontSize: "19px", maxWidth: "42ch" }}>
              Tell us the piece you missed: the color, the size, the year if you know it. We hunt for it and write back when it turns up.
            </p>
          </div>
          <div style={{ flex: "1 1 380px", padding: "12px", background: "repeating-linear-gradient(-45deg, #C4124C 0 16px, #fff 16px 32px, #1B7F83 32px 48px, #fff 48px 64px)" }}>
            <form onSubmit={v.sendHunt} style={{ background: "#fff", color: "#0E3A40", padding: "clamp(20px, 2.6vw, 32px)", display: "flex", flexDirection: "column", gap: "16px" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: "700" }}>
                What are you hunting for?
                <input required name="piece" type="text" placeholder="Oversized hoodie, sage green, two winters ago" style={{ font: "inherit", fontWeight: "400", minHeight: "50px", boxSizing: "border-box", width: "100%", padding: "0 14px", border: "2px solid #0E3A40", borderRadius: "6px", background: "#fff", color: "#0E3A40" }} />
              </label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
                <label style={{ flex: "1 1 90px", display: "flex", flexDirection: "column", gap: "6px", fontWeight: "700" }}>
                  Size
                  <input required name="size" type="text" placeholder="M" style={{ font: "inherit", fontWeight: "400", minHeight: "50px", boxSizing: "border-box", width: "100%", padding: "0 14px", border: "2px solid #0E3A40", borderRadius: "6px", background: "#fff", color: "#0E3A40" }} />
                </label>
                <label style={{ flex: "3 1 200px", display: "flex", flexDirection: "column", gap: "6px", fontWeight: "700" }}>
                  Email
                  <input required name="email" type="email" placeholder="you@example.com" style={{ font: "inherit", fontWeight: "400", minHeight: "50px", boxSizing: "border-box", width: "100%", padding: "0 14px", border: "2px solid #0E3A40", borderRadius: "6px", background: "#fff", color: "#0E3A40" }} />
                </label>
              </div>
              <button type="submit" style={{ minHeight: "56px", border: "0", borderRadius: "6px", background: "#C4124C", color: "#fff", fontSize: "18px", fontWeight: "700" }}>
                Submit request
              </button>
              {v.huntSent && (<>
                <p role="status" style={{ margin: "0", fontWeight: "600" }}>
                  Requests are not open yet, so this was not sent.
                </p>
              </>)}
            </form>
          </div>
        </div>
      </section>
      <footer style={{ background: "#F7C75A", padding: "48px clamp(20px, 4vw, 52px) 40px" }}>
        <div style={{ maxWidth: "1176px", margin: "0 auto", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: "28px 48px" }}>
          <img src="/img/logo.webp" alt="From ATX with Love, Austin, Texas" style={{ display: "block", width: "clamp(180px, 17vw, 216px)", height: "auto" }} />
          <nav aria-label="Footer" style={{ display: "flex", flexWrap: "wrap", gap: "6px 28px", fontWeight: "700" }}>
            <a href="#rail" onClick={v.goRail} style={{ padding: "10px 0" }}>
              The rail
            </a>
            <a href="#looks" style={{ padding: "10px 0" }}>
              Whole outfits
            </a>
            <a href="#find" style={{ padding: "10px 0" }}>
              Find it for me
            </a>
          </nav>
          <p style={{ flex: "1 1 100%", margin: "0", fontSize: "15px", maxWidth: "72ch" }}>
            From ATX with Love is an independent reseller. We are not affiliated with, sponsored by or endorsed by lululemon athletica. Product names belong to their owner.
          </p>
        </div>
      </footer>
      {v.awayFromRail && (<>
        <a href="#rail" onClick={v.goRail} style={{ position: "fixed", zIndex: "40", left: "50%", bottom: "20px", transform: "translateX(-50%)", display: "inline-flex", alignItems: "center", gap: "10px", minHeight: "48px", boxSizing: "border-box", padding: "0 22px 0 16px", border: "2px solid #fff", borderRadius: "99px", background: "#0E3A40", color: "#fff", fontWeight: "700", textDecoration: "none", whiteSpace: "nowrap", boxShadow: "0 10px 26px rgba(14,58,64,.35)" }}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 17V3M4 9l6-6 6 6" />
          </svg>
          Back to the rail
        </a>
      </>)}
      {v.bagOpen && (<>
        <aside aria-label={v.bagTitle} style={{ position: "fixed", zIndex: "50", top: "12px", right: "12px", width: "min(400px, calc(100% - 24px))", maxHeight: "min(760px, calc(100% - 24px))", boxSizing: "border-box", overflowY: "auto", padding: "24px", background: "#fff", border: "2px solid #0E3A40", borderRadius: "10px", boxShadow: "0 24px 60px rgba(14,58,64,.4)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
            <h2 style={{ margin: "0", fontFamily: "Shrikhand, 'Cooper Black', Georgia, serif", fontWeight: "400", fontSize: "30px", lineHeight: "1.1" }}>
              {v.bagTitle}
            </h2>
            <button type="button" onClick={v.toggleBag} style={{ minHeight: "44px", padding: "0 8px", border: "0", background: "transparent", fontWeight: "700", textDecoration: "underline", textUnderlineOffset: "4px" }}>
              Close
            </button>
          </div>
          {v.bagEmpty && (<>
            <p style={{ margin: "16px 0 4px" }}>
              Nothing in here yet. Take something off the rail.
            </p>
          </>)}
          {v.bagItems.map((b, n) => (<React.Fragment key={b.id ?? b.key ?? n}>
            <div style={{ display: "flex", alignItems: "center", gap: "14px", padding: "12px 0", borderTop: "2px solid #F5D9DA", marginTop: "12px" }}>
              <div style={{ flex: "none", width: "60px", height: "74px", borderRadius: "6px", background: "#FDE7E4", overflow: "hidden", position: "relative" }}>
                <img src={b.src} alt="" style={{ position: "absolute", left: "50%", top: "4px", width: b.tw, maxWidth: "none", transform: "translateX(-50%)" }} />
              </div>
              <div style={{ flex: "1", minWidth: "0" }}>
                <p style={{ margin: "0", fontWeight: "700", lineHeight: "1.3" }}>
                  {b.name}
                </p>
                <p style={{ margin: "2px 0 0" }}>
                  {b.line}
                </p>
              </div>
              <button type="button" aria-label={b.aria} onClick={b.remove} style={{ minHeight: "44px", padding: "0 4px", border: "0", background: "transparent", fontWeight: "600", textDecoration: "underline", textUnderlineOffset: "4px" }}>
                Remove
              </button>
            </div>
          </React.Fragment>))}
          {v.bagFull && (<>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: "12px", paddingTop: "16px", borderTop: "2px solid #0E3A40" }}>
              <span style={{ fontWeight: "600" }}>
                Subtotal
              </span>
              <span style={{ fontSize: "24px", fontWeight: "700" }}>
                {v.bagTotal}
              </span>
            </div>
            <p style={{ margin: "4px 0 0" }}>
              Free US shipping
            </p>
            <button type="button" onClick={v.checkout} style={{ width: "100%", minHeight: "56px", marginTop: "14px", border: "0", borderRadius: "6px", background: "#C4124C", color: "#fff", fontSize: "18px", fontWeight: "700" }}>
              {v.checkoutLabel}
            </button>
          </>)}
          {v.bagNote && (<>
            <p role="status" style={{ margin: "14px 0 0", fontWeight: "600" }}>
              {v.bagNote}
            </p>
          </>)}
        </aside>
      </>)}
    </div>
    );
  }
}

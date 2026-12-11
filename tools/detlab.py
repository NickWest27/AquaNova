"""Deterministic lab for the detection tests (T-14, B-bugs session, 2026-12-10).

Why: time of day now changes the eyes and the cameras (daylight.js), and the sea's real traffic (ferries, Meridian, the cell vessels, sanctuary
poachers) wandered into the sonar, traffic, ghost and tracking tests and made them flaky. One helper, so every test starts the same way:

    import detlab
    detlab.install(pg)                    # once, after boarding (the game must be loaded)
    L = detlab.JS                         # a JS prefix: `const L=window.__lab;` for your js() wrapper
    js("L.quiet(); L.noon(); const v=L.vessel({id:'t:a', at:[5,0], size:2}); return 1")

JS API (window.__lab), all idempotent:
  det()             fixed dice (traffic.rand = 0.5), no check delay, one miss drops a contact      (what every test pasted in by hand)
  quiet()           silences the real sea: zero density, no ferries / Meridian / scripted / escorts, empty cand, cell cache cleared, key pinned
  noon(h=12)        the clock to hour h of the current day (default noon: full daylight), traffic's step timer reset
  vessel(o)         a complete test vessel in traffic.cand; o.at=[north_nm, east_nm] from the ship (or o.A / o.B); every other field has a default
  aura(n, at, o)    a listener: an AURA on the ship's list at [north, east] nm (mode 'station' by default)
  at(n, e)          a position n nm north and e nm east of the ship
  leaks()           ids of any vessel that is not a test vessel (ids that start with 't:' or 'lab:'): a test may assert it is empty
  restore()         put the density back
quiet() also puts a filter on traffic.cand: what the engine's own rebuild pushes (even the sanctuary poachers, which no density setting stops) is dropped unless
its id starts with 't:' or 'lab:'. Assign your own vessels with L.vessel(), or by traffic.cand=[...] with such ids."""

INSTALL = r"""(async()=>{
  if (window.__lab) return true;
  const sim=(await import('./js/sim.js')).sim, T=await import('./js/traffic.js'), tr=T.traffic;
  const keep={}; const NM=(s)=>Math.cos(s.lat*Math.PI/180)*60;
  const L={
    det(){ if(!tr.cfg) return false; tr.rand=()=>0.5; tr.ocean=null; tr.level='expert'; Object.assign(tr.cfg.sensing,{check_s:0,drop_misses:1}); return true; },
    at(n,e){ const s=sim.s; return {lat:s.lat+n/60, lon:s.lon+e/NM(s)}; },
    quiet(){
      L.det(); const d=tr.cfg.density; if(!keep.density) keep.density={...d};
      for(const k of Object.keys(d)) if(typeof d[k]==='number' && k!=='per_cell_max') d[k]=0;   // n = floor(0 + rng()) = 0 in every cell
      tr.cells.clear(); tr.ferries=[]; tr.scripted=[]; for(const k of ['escorts','ordnance']) { if(Array.isArray(tr[k])) tr[k].length=0; else tr[k]=[]; }   // (scripted is the mission's own list, replaced; the others in place: other modules hold them)
      tr.cand=[];
      if(!keep.hooked){ keep.hooked=true; let store=[]; const wrap=(a)=>new Proxy(a,{get(o,k){ return k==='push' ? (...x)=>o.push(...x.filter(v=>/^(t|lab):/.test(String(v&&v.id)))) : o[k]; }});   // the engine's own rebuild pushes (cell vessels, sanctuary poachers): only test vessels get in
        Object.defineProperty(tr,'cand',{configurable:true,enumerable:true,get(){ return store; },set(a){ store=wrap(Array.isArray(a)?a:[]); }}); }
      tr.cand=[]; tr.candKey=''; sim.s.pois.length && T.step();   // one step builds the (now empty) list for this cell and pins the key
      tr.cand=[]; return true; },
    restore(){ if(keep.density) Object.assign(tr.cfg.density, keep.density); tr.cells.clear(); tr.ferries=null; tr.candKey=''; return true; },
    noon(h=12){ const s=sim.s; s.clock=Math.floor(s.clock/86400)*86400+h*3600; tr.lastClock=s.clock; return s.clock; },
    vessel(o={}){
      const A=o.A||(o.at?L.at(o.at[0],o.at[1]):L.at(0,0)), B=o.B||A;
      const v={id:'t:x',kind:'cargo',faction:'cargo',factionName:'Merchant',stance:'neutral',label:'Ship',size:3,kt:10,L:1,phase:0,boldness:0,ais:false,bias:0,name:'MV '+(o.id||'t:x'),mhz:156,reply:0,ident:false,alerted:true,dyn:null,hitAt:-1e9,...o,A,B};
      delete v.at; tr.cand.push(v); tr.known.delete(v.id); return v; },
    aura(n=1,at=[0,0],o={}){ const p=L.at(at[0],at[1]); const w={n,lat:p.lat,lon:p.lon,mode:'station',busy:0,bat:100,heading:0,...o}; sim.s.auras.push(w); return w; },
    leaks(){ return T.allVessels().filter(v=>!/^(t|lab):/.test(String(v.id))).map(v=>v.id); },
  };
  window.__lab=L; return true; })()"""
JS = "const L=window.__lab;"

def install(pg):
    """Once per page, after boarding. Safe to call again."""
    return pg.evaluate(INSTALL)

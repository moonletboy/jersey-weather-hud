/* Jersey Weather Chat - Settings panel (the gear at the end of the tab bar)
 *
 * What this file does, on every page that loads it:
 *   1. puts a SETTINGS gear at the right-hand end of the tab bar (it stays put while the tabs scroll);
 *   2. builds the Settings panel: What's new, the app's start page, About & disclaimer,
 *      Privacy & cookies, Systems check, step-by-step help, Report a problem and the Facebook group;
 *   3. keeps a quiet note of the data this page fetches, for the Systems check (it never leaves the device);
 *   4. on the Storm Reports page, can remember your name and parish on this device;
 *   5. in the installed app, opens on the start page you picked;
 *   6. keeps the latest Open-Meteo forecasts on this device, so if Open-Meteo stops answering the page can show
 *      the last saved forecast (with a strip under the tab bar saying when it was saved) instead of empty panels;
 *   7. puts a SEARCH magnifier next to the gear and a Search view in the panel. It searches the list in
 *      data/search-index.json, the written recaps and (on Storm Reports) the live reports, and takes the visitor to the panel.
 *
 * Every page loads it near the top of <head>, WITHOUT defer:
 *     <script src="jwc-settings.js"></script>
 * It has to start before the page's own scripts so the Systems check sees every data request,
 * and so the app can switch to your start page before anything is drawn.
 *
 * Settings and saved report details are kept in this browser only (localStorage), and the saved forecasts in its
 * Cache Storage. Nothing here is sent to us.
 *
 * WHAT'S NEW: the lines live in data/whats-new.json. Add one (or remove the newest) with the form on GitHub:
 * Actions tab > Add What's New line > Run workflow. No need to edit this file. Anyone who hasn't seen the
 * newest line yet gets a small amber dot on the gear.
 *
 * Links that open the panel from anywhere: add #settings, #about, #systems, #whats-new or #search to a page address,
 * or give a button the attribute data-jwc-open="about" (or "settings", "privacy", "systems", "news").
 */
(function(){
  'use strict';

  /* ================= things you may want to edit ================= */
  /* What's New lines are in data/whats-new.json: add them with the "Add What's New line" form in GitHub's Actions tab */
  var NEWS_URL = 'data/whats-new.json';
  var EMAIL = 'jwcliveops@gmail.com';
  /* the Apps Script web app that keeps the warning-alert list (the same address sw.js uses) */
  var API_URL = 'https://script.google.com/macros/s/AKfycbzqw6EZ01rKNo8FJrP-VHwpNCRe9AWV2FAeVH3AvVzX2wXWpuprFNRQngIgJC0K08FHcg/exec';
  var FACEBOOK = 'https://www.facebook.com/groups/jerseywxchat/';
  var PAGES = [
    ['index.html', 'Live Ops'],
    ['jersey-storm-scenarios.html', 'Storm Scenarios'],
    ['jersey-storm-reports.html', 'Storm Reports'],
    ['jersey-space-weather.html', 'Space Weather'],
    ['jersey-sea-tides.html', 'Sea & Tides'],
    ['microclimate-grid.html', 'Microclimate'],
    ['jersey-spout-watch.html', 'Spout Watch']
  ];

  /* ================= small helpers ================= */
  var K_START = 'jwc-start-page', K_SEEN_ID = 'jwc-news-seen-id', K_REMEMBER = 'jwc-remember-report', K_DETAILS = 'jwc-report-details';
  var K_SEEN = 'jwc-news-seen';   /* the first version remembered a date here; read once to carry it over, then removed */
  function lsGet(k){ try{ return window.localStorage.getItem(k); }catch(e){ return null; } }
  function lsSet(k, v){ try{ window.localStorage.setItem(k, v); }catch(e){} }
  function lsDel(k){ try{ window.localStorage.removeItem(k); }catch(e){} }
  function thisPage(){ var p = location.pathname.split('/').pop(); return p || 'index.html'; }
  function pageName(file){ for(var i = 0; i < PAGES.length; i++){ if(PAGES[i][0] === file) return PAGES[i][1]; } return ''; }
  function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }
  function ago(ms){
    var m = Math.round((Date.now() - ms) / 60000);
    if(m < 1) return 'just now';
    if(m < 60) return m + ' min ago';
    var h = Math.floor(m / 60); m = m % 60;
    if(h < 48) return h + ' h ' + (m ? m + ' min ' : '') + 'ago';
    return Math.round(h / 24) + ' days ago';
  }
  var MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  function shortDate(iso){ var p = String(iso).split('-'); return (+p[2]) + ' ' + MONTHS[(+p[1]) - 1]; }

  /* ================= 1. installed app: open on the chosen start page =================
     Only when the app is started from the home screen (index.html?source=app), and only once per launch,
     so the LIVE OPS tab still takes you to Live Ops. */
  (function(){
    try{
      if(!/[?&]source=app(&|$)/.test(location.search) || thisPage() !== 'index.html') return;
      var start = lsGet(K_START);
      if(!start || start === 'index.html' || !pageName(start)) return;
      try{ if(window.sessionStorage.getItem('jwc-start-done')) return; window.sessionStorage.setItem('jwc-start-done', '1'); }catch(e){}
      location.replace(start + '?source=app');
    }catch(e){}
  })();

  /* ================= 1b. Display: dark / light / auto / sun, and calm display =================
     Runs straight away, before the page draws, so there is no flash of the wrong colours.
     Everyone can choose since 28 Oct 2026 (DISPLAY_FOR_EVERYONE = true); the default is dark, so nothing changes
     for anyone until they pick another look. Set it back to false to hide the choice again: everyone then gets dark,
     except devices that have opened the site once with #admin (they keep the choice, marked PREVIEW).
     A page only goes light if it says it can: <meta name="jwc-themes" content="dark light"> in its <head>,
     before this script. Pages without it stay dark whatever is chosen. */
  var DISPLAY_FOR_EVERYONE = true;
  var K_THEME = 'jwc-theme', K_CALM = 'jwc-calm', K_PREVIEW = 'jwc-preview';
  var JERSEY = [49.1805, -2.1058];
  try{
    if(location.hash === '#admin') lsSet(K_PREVIEW, '1');
    if(location.hash === '#preview-off'){ lsDel(K_PREVIEW); lsDel(K_THEME); lsDel(K_CALM); }   /* back to the defaults: dark, calm display off */
  }catch(e){}
  function displayAllowed(){ return DISPLAY_FOR_EVERYONE || lsGet(K_PREVIEW) === '1'; }
  function pageHasLight(){ var m = document.querySelector('meta[name="jwc-themes"]'); return !!(m && /\blight\b/.test(m.getAttribute('content') || '')); }
  function themeChoice(){ var t = displayAllowed() ? (lsGet(K_THEME) || '') : ''; return /^(dark|light|auto|sun)$/.test(t) ? t : 'dark'; }
  function calmOn(){ return displayAllowed() && lsGet(K_CALM) === '1'; }
  function deviceDark(){ try{ return window.matchMedia('(prefers-color-scheme: dark)').matches; }catch(e){ return true; } }
  /* sunrise and sunset for a day in Jersey (the usual NOAA-style formula; good to a minute or two) */
  function sunTimes(date){
    var rad = Math.PI / 180, dayMs = 86400000, J1970 = 2440588, J2000 = 2451545, J0 = 0.0009;
    var lw = rad * -JERSEY[1], phi = rad * JERSEY[0], e = rad * 23.4397;
    var d = date.valueOf() / dayMs - 0.5 + J1970 - J2000;
    var n = Math.round(d - J0 - lw / (2 * Math.PI));
    var ds = J0 + lw / (2 * Math.PI) + n;
    var M = rad * (357.5291 + 0.98560028 * ds);
    var C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    var L = M + C + rad * 102.9372 + Math.PI;
    var dec = Math.asin(Math.sin(L) * Math.sin(e));
    var Jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    var w = Math.acos((Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)));
    var Jset = J2000 + (J0 + (w + lw) / (2 * Math.PI) + n) + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    var toDate = function(j){ return new Date((j + 0.5 - J1970) * dayMs); };
    return { rise:toDate(Jnoon - (Jset - Jnoon)), set:toDate(Jset) };
  }
  function effectiveTheme(){
    var c = themeChoice();
    if(c === 'light') return 'light';
    if(c === 'auto') return deviceDark() ? 'dark' : 'light';
    if(c === 'sun'){ var now = new Date(), s = sunTimes(now); return (now >= s.rise && now < s.set) ? 'light' : 'dark'; }
    return 'dark';
  }
  var displayTimer = null, displayListeners = [];
  function applyDisplay(){
    var root = document.documentElement;
    var shown = pageHasLight() ? effectiveTheme() : 'dark';
    if(root.getAttribute('data-theme') !== shown) root.setAttribute('data-theme', shown);
    if(calmOn()) root.setAttribute('data-motion', 'calm'); else root.removeAttribute('data-motion');
    var meta = document.querySelector('meta[name="theme-color"]');
    if(meta) meta.setAttribute('content', shown === 'light' ? '#e7edf0' : '#000000');   /* the phone's status bar */
    lsSet('jwc-look', shown + (calmOn() ? ' calm' : ''));   /* the offline page (offline.html) reads this to match */
    /* SUN: switch at the next sunrise or sunset (checked again every 10 minutes in case the device slept) */
    clearTimeout(displayTimer);
    if(themeChoice() === 'sun'){
      var now = new Date(), s = sunTimes(now), next = now < s.rise ? s.rise : now < s.set ? s.set : sunTimes(new Date(now.getTime() + 86400000)).rise;
      displayTimer = setTimeout(applyDisplay, Math.max(5000, Math.min(10 * 60000, next - now + 2000)));
    }
    for(var i = 0; i < displayListeners.length; i++){ try{ displayListeners[i](); }catch(e){} }
  }
  try{ applyDisplay(); }catch(e){}
  try{
    var mqDark = window.matchMedia('(prefers-color-scheme: dark)');
    if(mqDark.addEventListener) mqDark.addEventListener('change', function(){ if(themeChoice() === 'auto') applyDisplay(); });
    else if(mqDark.addListener) mqDark.addListener(function(){ if(themeChoice() === 'auto') applyDisplay(); });
  }catch(e){}

  /* ================= 2. Systems check: a quiet note of each data request =================
     Wraps the browser's fetch() so every data request the page makes is noted (name, when it last loaded,
     whether it failed). It passes everything through untouched; nothing is stored or sent anywhere. */
  var FEEDS = {}, FEED_ORDER = [], feedListeners = [];
  function classify(url, method){
    if(method && String(method).toUpperCase() !== 'GET') return null;
    var u; try{ u = new URL(url, location.href); }catch(e){ return null; }
    var h = u.hostname, file = u.pathname.split('/').pop(), q = u.searchParams;
    function f(key, name, read, staleMin){ return { key:key, name:name, read:read || '', staleMin:staleMin || 25 }; }
    if(h === 'api.open-meteo.com') return q.get('models') ? f('om-models', 'Wind forecast from several models') : f('om', 'Weather forecast');
    if(h === 'air-quality-api.open-meteo.com') return f('om-aq', 'Air quality');
    if(h === 'marine-api.open-meteo.com') return f('om-marine', 'Sea, waves and sea temperature');
    if(h === 'ensemble-api.open-meteo.com') return f('om-ens', 'Model ensembles');
    if(h === 'api.rainviewer.com') return f('radar', 'Rain radar', 'rainviewer', 30);
    if(h === 'earthquake.usgs.gov') return f('usgs', 'Earthquakes (USGS)', '', 60);
    if(/(^|\.)seismicportal\.eu$/.test(h)) return f('emsc', 'Earthquakes (EMSC)', '', 60);
    if(h === 'api.weather.com') return f('wu', 'Weather Underground stations');
    if(h === 'script.google.com'){
      var a = q.get('action') || 'reports';
      var names = { warnings:'Jersey Met warnings', metar:'Jersey Airport now (METAR)', metar_history:'Jersey Airport, last 13 hours',
                    tides:'Tide times', news:'Weather news', elnino_news:'El Ni\u00F1o news', pws:'Weather Underground stations',
                    reports:'Storm reports', ewx:'Emergencyworx incidents' };
      var reads = { metar:'metar', metar_history:'metarHistory' };
      return f('gas-' + a, names[a] || ('Site data: ' + a), reads[a] || 'status', (a === 'metar' || a === 'metar_history') ? 90 : (a === 'tides' ? 240 : 25));
    }
    if(h === 'services.swpc.noaa.gov'){
      var sw = { 'planetary_k_index_1m.json':['Kp index (NOAA)', 'swpc'], 'rtsw_wind_1m.json':['Solar wind speed (NOAA)', 'swpc'],
                 'rtsw_mag_1m.json':['Solar wind magnetic field (NOAA)', 'swpc'], 'ovation_aurora_latest.json':['Aurora forecast (NOAA)', ''],
                 'alerts.json':['Space weather alerts (NOAA)', ''] };
      var s = sw[file] || ['Space weather data (NOAA)', ''];
      return f('swpc-' + file, s[0], s[1], 60);
    }
    var dataFiles = { 'special-message.json':'Special weather message', 'alerts.json':'Latest alerts sent', 'storm-tracks.json':'Storm Tracker storms',
                      'wind-field.json':'Storm Tracker wind map', 'push-config.json':'Warning alerts set-up', 'sst-anomaly.json':'Sea temperature map' };
    if((h === 'raw.githubusercontent.com' || h === location.hostname) && dataFiles[file]){
      return f('data-' + file, dataFiles[file], file === 'storm-tracks.json' ? 'cycle' : '', file === 'storm-tracks.json' ? 14 * 60 : 25);
    }
    return null;
  }
  function noteFeed(info, patch){
    var r = FEEDS[info.key];
    if(!r){
      r = FEEDS[info.key] = { key:info.key, name:info.name, read:info.read, staleMin:info.staleMin, state:'loading',
                              lastOk:0, lastFail:0, status:0, dataTime:0, problem:'', okN:0, failN:0 };
      FEED_ORDER.push(info.key);
    }
    for(var k in patch){ if(Object.prototype.hasOwnProperty.call(patch, k)) r[k] = patch[k]; }
    for(var i = 0; i < feedListeners.length; i++){ try{ feedListeners[i](); }catch(e){} }
    return r;
  }
  /* reads a time stamp out of the few feeds that carry one, so the check can say how old the data itself is */
  function inspect(r, j){
    var out = { t:0, problem:'' };
    try{
      if(r.read === 'status' || r.read === 'metar' || r.read === 'metarHistory'){
        if(j && typeof j.status === 'string' && /^(error|fail)/i.test(j.status)) out.problem = 'the site\u2019s data service reported an error';
      }
      if(r.read === 'rainviewer'){ var past = j && j.radar && j.radar.past; if(past && past.length) out.t = past[past.length - 1].time * 1000; }
      else if(r.read === 'metar'){ if(j && j.obsTime) out.t = Number(j.obsTime) * 1000; }
      else if(r.read === 'metarHistory'){
        var ob = (j && j.obs) || [], best = 0;
        for(var i = 0; i < ob.length; i++){ var v = Number(ob[i] && ob[i].obsTime) || 0; if(v > best) best = v; }
        out.t = best * 1000;
      }
      else if(r.read === 'cycle'){ var c = j && j.cycle ? new Date(j.cycle).getTime() : 0; if(c && !isNaN(c)) out.t = c; }
      else if(r.read === 'swpc' && Array.isArray(j)){
        var top = 0;
        for(var n = 0; n < j.length; n++){
          var tag = j[n] && j[n].time_tag;
          if(!tag) continue;
          var s = String(tag); if(!/(Z|[+-]\d\d:?\d\d)$/.test(s)) s = s.replace(' ', 'T') + 'Z';
          var ms = Date.parse(s); if(ms > top) top = ms;
        }
        out.t = top;
      }
    }catch(e){}
    return out;
  }
  /* notes how one request turned out (p is the browser's own answer, before any saved copy is handed over) */
  function watchFeed(info, p){
    var before = FEEDS[info.key];
    noteFeed(info, { state: before && before.lastOk ? before.state : 'loading' });
    p.then(function(res){
      var r = FEEDS[info.key];
      if(res && res.ok){
        var prevOk = r.lastOk;
        noteFeed(info, { state:'ok', lastOk:Date.now(), status:res.status, okN:r.okN + 1, problem:'', saved:0 });
        if(r.read){
          try{
            res.clone().json().then(function(j){
              var x = inspect(r, j), patch = {};
              if(x.t) patch.dataTime = x.t;
              /* the request worked but the data says it failed: count it as a failure, not a success */
              if(x.problem){ patch.state = 'fail'; patch.problem = x.problem; patch.lastFail = Date.now(); patch.lastOk = prevOk; patch.okN = Math.max(0, r.okN - 1); patch.failN = r.failN + 1; }
              noteFeed(info, patch);
            }, function(){});
          }catch(e){}
        }
      } else {
        noteFeed(info, { state:'fail', lastFail:Date.now(), status:res ? res.status : 0, failN:r.failN + 1, problem:'' });
      }
    }, function(){
      var r = FEEDS[info.key];
      noteFeed(info, { state:'fail', lastFail:Date.now(), status:0, failN:r.failN + 1, problem:'' });
    });
  }
  if(typeof window.fetch === 'function'){
    var pageFetch = window.fetch;
    window.fetch = function(input, init){
      var p = pageFetch.apply(window, arguments);
      var info = null, url = '';
      try{
        url = (typeof input === 'string') ? input : (input && input.url) ? input.url : String(input);
        var method = (init && init.method) || (input && typeof input === 'object' && input.method) || 'GET';
        info = classify(url, method);
        if(info) watchFeed(info, p);
      }catch(e){}
      /* Open-Meteo: keep a copy of what loads, and hand the saved copy over if Open-Meteo doesn't answer (section 2c) */
      if(info && /^om(-|$)/.test(info.key)){
        try{ return omGuard(p, url, input, init, info); }catch(e){}
      }
      return p;
    };
  }
  /* green = working; amber = the data itself is older than expected (only for feeds that carry a time stamp);
     red = the last try failed. How long ago a feed loaded is shown, but never counted against it, because
     some feeds are only fetched once when the page opens. */
  function feedVerdict(r){
    if(r.state === 'loading' && !r.lastOk) return 'loading';
    if(r.state === 'fail' && (!r.lastOk || r.lastFail >= r.lastOk)) return 'fail';
    if(r.dataTime && (Date.now() - r.dataTime) > r.staleMin * 60000) return 'stale';
    return 'ok';
  }
  function feedDetail(r){
    var v = feedVerdict(r), parts = [];
    if(v === 'loading') return 'Loading\u2026';
    if(v === 'fail'){
      parts.push('Not loading ' + (r.problem ? '(' + r.problem + ')' : (r.status ? '(error ' + r.status + ')' : '(no connection or blocked)')));
      parts.push('last tried ' + ago(r.lastFail));
      if(r.lastOk) parts.push('last worked ' + ago(r.lastOk));
      if(r.saved) parts.push('showing the copy saved on this device ' + ago(r.saved));
    } else {
      parts.push('Loaded ' + ago(r.lastOk));
      if(r.dataTime){
        var what = r.read === 'rainviewer' ? 'latest radar picture' : r.read === 'cycle' ? 'model run' :
                   (r.read === 'metar' || r.read === 'metarHistory') ? 'latest airport report' : 'latest reading';
        parts.push(what + ' ' + ago(r.dataTime).replace(' ago', ' old'));
      }
    }
    var n = r.okN + r.failN;
    if(n > 1 && r.failN) parts.push(r.okN + ' of ' + n + ' requests worked');
    return parts.join(' \u00B7 ');
  }
  function feedSummary(){
    var ok = 0, stale = 0, fail = 0, loading = 0;
    for(var i = 0; i < FEED_ORDER.length; i++){
      var v = feedVerdict(FEEDS[FEED_ORDER[i]]);
      if(v === 'ok') ok++; else if(v === 'stale') stale++; else if(v === 'fail') fail++; else loading++;
    }
    var total = FEED_ORDER.length;
    if(!total) return { text:'Nothing loaded yet', level:'loading' };
    if(fail) return { text:fail + ' not loading \u00B7 ' + (ok + stale) + ' working', level:'fail' };
    if(stale) return { text:stale + ' running late \u00B7 ' + ok + ' up to date', level:'stale' };
    if(loading) return { text:'Checking ' + total + ' data feeds\u2026', level:'loading' };
    return { text:'All ' + total + ' data feeds working', level:'ok' };
  }

  /* ================= 2c. Saved forecasts: when Open-Meteo is down =================
     Open-Meteo supplies the forecast numbers on Live Ops, Sea & Tides, Storm Scenarios and SPOUT WATCH.
     Every forecast that loads is kept on this device (the browser's Cache Storage; nothing is sent anywhere),
     one copy per request, replaced each time it loads again. If Open-Meteo then stops answering (busy, error 429
     or 5xx, no connection, or the page's own time limit runs out), there is one more try 2 seconds later, and if
     that fails too the page is handed the copy saved for the same request, as long as it is no more than
     SAVED_MAX_H hours old. A strip under the tab bar says so and when the copy was saved, and while Open-Meteo is
     down a tiny request checks every PROBE_MIN minutes whether it's back. A page can tell it was given a saved copy
     from the X-JWC-Saved header (the time it was saved, in ms). Anything Open-Meteo turns down for another reason
     (a mistake in the request, error 400) reaches the page unchanged, as before. */
  var SAVED_CACHE = 'jwc-saved-forecasts-v1', SAVED_MAX_H = 12, SAVED_KEEP_H = 72, PROBE_MIN = 3, BACK_SHOW_MIN = 10;
  var PROBES = {
    'api.open-meteo.com':'https://api.open-meteo.com/v1/forecast?latitude=49.18&longitude=-2.11&current=temperature_2m',
    'marine-api.open-meteo.com':'https://marine-api.open-meteo.com/v1/marine?latitude=49.18&longitude=-2.11&current=wave_height',
    'air-quality-api.open-meteo.com':'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=49.18&longitude=-2.11&current=us_aqi',
    'ensemble-api.open-meteo.com':'https://ensemble-api.open-meteo.com/v1/ensemble?latitude=49.18&longitude=-2.11&hourly=temperature_2m&models=icon_seamless&forecast_days=1'
  };
  /* down: Open-Meteo addresses not answering right now; behind: requests on this page that got a saved copy
     (the time it was saved) or nothing at all (0) and haven't loaded fresh since; backAt: when it came back */
  var OM = { down:{}, behind:{}, backAt:0, hidden:false, ready:false, el:null, probeT:null, tickT:null }, omCacheP = null;
  function own(o, k){ return Object.prototype.hasOwnProperty.call(o, k); }
  function omKey(url){ try{ return new URL(url, location.href).href; }catch(e){ return String(url); } }
  function omHost(key){ try{ return new URL(key).hostname; }catch(e){ return ''; } }
  function omAnyDown(){ for(var h in OM.down){ if(own(OM.down, h)) return true; } return false; }
  function omWait(ms){ return new Promise(function(res){ setTimeout(res, ms); }); }
  /* the browser's Cache Storage (missing in some private windows: then nothing is saved and pages behave as before) */
  function omStore(){
    if(omCacheP) return omCacheP;
    try{
      if(typeof caches !== 'undefined' && caches && typeof caches.open === 'function') omCacheP = caches.open(SAVED_CACHE).then(null, function(){ return null; });
    }catch(e){ omCacheP = null; }
    if(!omCacheP) omCacheP = Promise.resolve(null);
    return omCacheP;
  }
  function omSave(key, res){
    try{
      res.clone().text().then(function(txt){
        var j; try{ j = JSON.parse(txt); }catch(e){ return; }
        if(!j || typeof j !== 'object' || j.error) return;
        return omStore().then(function(c){
          if(c) return c.put(key, new Response(txt, { headers:{ 'Content-Type':'application/json', 'X-JWC-Saved':String(Date.now()) } }));
        });
      }).then(null, function(){});
    }catch(e){}
  }
  function omLoad(key){
    return omStore().then(function(c){ return c ? c.match(key) : null; }).then(function(r){
      if(!r) return null;
      var t = Number(r.headers.get('X-JWC-Saved')) || 0, now = Date.now();
      if(!t || now - t > SAVED_MAX_H * 3600000 || t > now + 60000) return null;
      return { res:r, t:t };
    }).then(null, function(){ return null; });
  }
  /* busy, overloaded, rate-limited or broken on Open-Meteo's side (a 400 means the request itself was wrong) */
  function omOutage(res){ return !res || res.status === 429 || res.status >= 500; }
  function omFresh(key, res){
    delete OM.behind[key];
    var h = omHost(key);
    if(OM.down[h]){ delete OM.down[h]; OM.hidden = false; if(!omAnyDown()) OM.backAt = Date.now(); }
    omSave(key, res);
    omRender();
  }
  function omGuard(p, url, input, init, info){
    var key = omKey(url);
    return p.then(function(res){
      if(res && res.ok){ omFresh(key, res); return res; }
      if(!omOutage(res)) return res;
      return omRescue(key, input, init, info, res, null);
    }, function(err){
      return omRescue(key, input, init, info, null, err);
    });
  }
  function omRescue(key, input, init, info, res, err){
    var h = omHost(key);
    if(!OM.down[h]){ OM.down[h] = true; OM.hidden = false; }
    OM.backAt = 0;
    return omLoad(key).then(function(copy){
      if(!copy){
        /* nothing saved (or too old): the page gets the failure exactly as before, and the strip explains it */
        OM.behind[key] = OM.behind[key] || 0;
        omRender(); omProbe();
        if(res) return res;
        throw err;
      }
      /* one more try first, so a brief blip doesn't leave old numbers on screen (not if the page already gave up waiting) */
      var signal = init && init.signal;
      var again = (signal && signal.aborted) ? Promise.reject(err) : omWait(2000).then(function(){
        if(signal && signal.aborted) throw err;
        var q = pageFetch.apply(window, [input, init]);
        watchFeed(info, q);
        return q;
      });
      return again.then(function(r2){
        if(r2 && r2.ok){ omFresh(key, r2); return r2; }
        throw new Error('still not answering');
      }).then(null, function(){
        OM.behind[key] = copy.t;
        noteFeed(info, { saved:copy.t });
        omRender(); omProbe();
        return copy.res;
      });
    });
  }
  /* while Open-Meteo is down: a tiny request every few minutes (and straight away when the page comes back
     into view or the device comes back online) to see whether it's answering again */
  function omProbe(delay){
    if(!omAnyDown()) return;
    if(OM.probeT){ if(delay === undefined) return; clearTimeout(OM.probeT); }
    OM.probeT = setTimeout(omProbeNow, delay === undefined ? PROBE_MIN * 60000 : delay);
  }
  function omProbeNow(){
    OM.probeT = null;
    if(!omAnyDown()) return;
    if(document.visibilityState === 'hidden'){ omProbe(); return; }
    var hosts = [];
    for(var h in OM.down){ if(own(OM.down, h)) hosts.push(h); }
    var left = hosts.length;
    function done(){ if(--left > 0) return; omRender(); omProbe(); }
    for(var i = 0; i < hosts.length; i++){
      (function(host){
        if(!PROBES[host]){ delete OM.down[host]; done(); return; }
        pageFetch.call(window, PROBES[host], { cache:'no-store' }).then(function(r){
          if(r && r.ok){ delete OM.down[host]; OM.hidden = false; if(!omAnyDown()) OM.backAt = Date.now(); }
        }, function(){}).then(done, done);
      })(hosts[i]);
    }
  }
  /* "13:10", or "22:40 yesterday" (Jersey time) */
  function omClock(ms){
    try{
      var t = new Intl.DateTimeFormat('en-GB', { timeZone:'Europe/London', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
      var d = new Intl.DateTimeFormat('en-GB', { timeZone:'Europe/London', year:'numeric', month:'2-digit', day:'2-digit' });
      return t.format(new Date(ms)) + (d.format(new Date(ms)) !== d.format(new Date()) ? ' yesterday' : '');
    }catch(e){ var x = new Date(ms); return ('0' + x.getHours()).slice(-2) + ':' + ('0' + x.getMinutes()).slice(-2); }
  }
  var OM_ICON_BUSY = '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.6"/><path d="M12 17.3v.2"/>';
  var OM_ICON_BACK = '<circle cx="12" cy="12" r="9"/><path d="m8 12.4 2.8 2.8 5.4-5.6"/>';
  function omBuild(){
    if(!document.body) return null;
    var el = document.createElement('div');
    el.className = 'jwcs-om';
    el.setAttribute('role', 'status');
    el.hidden = true;
    el.innerHTML = '<svg class="jwcs-om-ico" viewBox="0 0 24 24" aria-hidden="true">' + OM_ICON_BUSY + '</svg>' +
      '<div class="jwcs-om-msg"><b class="jwcs-om-tag"></b> <span class="jwcs-om-text"></span></div>' +
      '<button type="button" class="jwcs-om-act"></button>' +
      '<button type="button" class="jwcs-om-x" aria-label="Hide this message">\u00D7</button>';
    /* just under the tab bar (and the gear), or at the very top on a page without one */
    var bar = document.querySelector('.jwcs-navbar') || document.querySelector('nav.tabs');
    if(bar && bar.parentNode) bar.parentNode.insertBefore(el, bar.nextSibling);
    else document.body.insertBefore(el, document.body.firstChild);
    el.querySelector('.jwcs-om-act').addEventListener('click', function(){ location.reload(); });
    el.querySelector('.jwcs-om-x').addEventListener('click', function(){ OM.hidden = true; omRender(); });
    OM.el = el;
    return el;
  }
  function omRender(){
    if(!OM.ready) return;
    var saved = 0, empty = false, any = false;
    for(var k in OM.behind){
      if(!own(OM.behind, k)) continue;
      any = true;
      if(OM.behind[k]){ if(!saved || OM.behind[k] < saved) saved = OM.behind[k]; } else empty = true;
    }
    var down = omAnyDown();
    var mode = (down && any) ? 'busy' : (any && OM.backAt && Date.now() - OM.backAt < BACK_SHOW_MIN * 60000) ? 'back' : '';
    var el = OM.el;
    if(!mode || OM.hidden){
      if(el) el.hidden = true;
      if(OM.tickT){ clearInterval(OM.tickT); OM.tickT = null; }
      return;
    }
    if(!el){ el = omBuild(); if(!el) return; }
    var offline = navigator.onLine === false, tag, text, btn;
    if(mode === 'busy'){
      tag = offline ? 'YOU\u2019RE OFFLINE' : 'FORECAST FEED BUSY';
      var why = offline ? 'You seem to be offline' : 'Open-Meteo, which supplies our forecast numbers, isn\u2019t answering';
      var until = offline ? 'until you\u2019re back online' : 'until it\u2019s back';
      text = saved
        ? why + ', so this page is showing the forecast saved on this device at <b>' + esc(omClock(saved)) + '</b> (' + esc(ago(saved)) + ').' +
          (empty ? ' Some panels may be empty ' + until + '.' : '')
        : why + ', so some forecast panels may be empty ' + until + '. They\u2019ll fill in by themselves.';
      btn = 'TRY AGAIN';
    } else {
      tag = 'FORECAST FEED BACK';
      text = 'Open-Meteo is answering again. This page catches up at its next refresh, or tap REFRESH now.';
      btn = 'REFRESH';
    }
    if(el.className !== 'jwcs-om ' + mode) el.querySelector('.jwcs-om-ico').innerHTML = mode === 'back' ? OM_ICON_BACK : OM_ICON_BUSY;
    el.className = 'jwcs-om ' + mode;
    el.querySelector('.jwcs-om-tag').textContent = tag;
    el.querySelector('.jwcs-om-text').innerHTML = text;
    el.querySelector('.jwcs-om-act').textContent = btn;
    el.hidden = false;
    if(!OM.tickT) OM.tickT = setInterval(omRender, 60000);   /* keeps "x min ago" current, and hides BACK after a while */
  }
  /* saved copies older than SAVED_KEEP_H hours are thrown away */
  function omPrune(){
    omStore().then(function(c){
      if(!c) return;
      return c.keys().then(function(keys){
        for(var i = 0; i < keys.length; i++){
          (function(k){
            c.match(k).then(function(r){
              var t = r ? Number(r.headers.get('X-JWC-Saved')) || 0 : 0;
              if(!t || Date.now() - t > SAVED_KEEP_H * 3600000) return c['delete'](k);
            }).then(null, function(){});
          })(keys[i]);
        }
      });
    }).then(null, function(){});
  }
  function omStart(){
    OM.ready = true;
    omRender();
    window.addEventListener('online', function(){ omRender(); omProbe(1000); });
    window.addEventListener('offline', omRender);
    document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible'){ omRender(); omProbe(1500); } });
    setTimeout(omPrune, 20000);
  }

  /* ================= 2b. What's new: the list lives in data/whats-new.json =================
     Lines are added and removed with the "Add What's New line" form (GitHub > Actions), never in this file.
     Every line has a number that only ever goes up, so each new line lights the amber dot on the gear,
     even a second one on the same day. Loaded once per page, checked with the site so it's never out of date. */
  var NEWS = { state:'loading', items:[] }, newsListeners = [];
  (function(){
    function done(){ for(var k = 0; k < newsListeners.length; k++){ try{ newsListeners[k](); }catch(e){} } }
    /* uses the browser's own fetch, so this list isn't counted in the Systems check */
    if(typeof pageFetch !== 'function'){ NEWS.state = 'fail'; return; }
    try{
      pageFetch.call(window, NEWS_URL, { cache:'no-cache' }).then(function(res){
        if(!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      }).then(function(j){
        var raw = (j && Array.isArray(j.items)) ? j.items : [], list = [];
        for(var i = 0; i < raw.length; i++){
          var it = raw[i] || {}, id = Number(it.id), d = String(it.date || ''), t = String(it.text || '').replace(/\s+/g, ' ').trim();
          if(id > 0 && /^\d{4}-\d\d-\d\d$/.test(d) && t) list.push({ id:id, date:d, text:t });
        }
        list.sort(function(a, b){ return a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id; });
        NEWS.items = list;
        NEWS.state = 'ok';
      }).catch(function(){ NEWS.state = 'fail'; }).then(done);
    }catch(e){ NEWS.state = 'fail'; }
  })();

  /* ================= 3. styles (use each page's own colours) ================= */
  var CSS = [
    '.jwcs-navbar{display:flex;align-items:stretch;gap:8px}',
    '.jwcs-navbar>nav.tabs{position:static!important;top:auto!important;flex:1 1 auto;min-width:0;margin:0!important;padding:0!important;background:none!important;border:0!important}',
    '.jwcs-navbar>nav.tabs.jwcs-more{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 30px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 30px),transparent)}',
    /* seven tabs + the gear: slightly tighter tabs on computers so every tab fits in the 1180px page width
       (measured with the real Orbitron font: the seven tabs were 125px too wide) */
    '@media (min-width:900px){.jwcs-navbar>nav.tabs{gap:4px}.jwcs-navbar>nav.tabs a{padding-left:8px;padding-right:8px;letter-spacing:.8px;font-size:10px}}',
    '.jwcs-gear{position:relative;flex:0 0 auto;display:flex;align-items:center;justify-content:center;gap:8px;min-width:44px;padding:0 11px;border:1px solid var(--gear-line,rgba(233,246,245,.38));border-radius:6px;background:transparent;color:var(--text,#e9f6f5);cursor:pointer;font-family:"Orbitron",sans-serif;font-size:10px;letter-spacing:2px;transition:color .2s ease,border-color .2s ease}',
    '.jwcs-gear:hover,.jwcs-gear[aria-expanded="true"]{color:var(--cyan,#4cd3ff);border-color:var(--cyan,#4cd3ff)}',
    '.jwcs-gear svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round;transition:transform .5s cubic-bezier(.2,.8,.2,1)}',
    '.jwcs-gear:hover svg{transform:rotate(45deg)}',
    '.jwcs-gear .jwcs-word{display:none}',
    '@media (min-width:900px){.jwcs-gear .jwcs-word{display:inline}}',
    '.jwcs-gear.jwcs-has-news::after{content:"";position:absolute;top:4px;right:4px;width:8px;height:8px;border-radius:50%;background:var(--amber,#ffb020);box-shadow:0 0 0 2px var(--bg,#000000)}',
    '.jwcs-layer{position:fixed;inset:0;z-index:1500}',
    '.jwcs-layer[hidden]{display:none}',
    '.jwcs-scrim{position:absolute;inset:0;background:rgba(2,6,10,.62);animation:jwcsFade .2s ease}',
    '.jwcs-sheet{position:absolute;top:0;right:0;bottom:0;width:min(440px,100%);display:flex;flex-direction:column;background:linear-gradient(160deg,var(--bg-panel,#0b131c),var(--bg-panel-2,#0e1822));border-left:1px solid var(--line,rgba(76,211,255,.14));box-shadow:-30px 0 60px -30px rgba(0,0,0,.7);color:var(--text,#e9f6f5);font-family:"JetBrains Mono",monospace;text-align:left;animation:jwcsIn .24s cubic-bezier(.2,.8,.2,1);outline:none}',
    '.jwcs-sheet::before{content:"";position:absolute;left:0;top:0;bottom:0;width:2px;background:linear-gradient(180deg,var(--cyan,#4cd3ff),transparent 30%,transparent 70%,var(--cyan,#4cd3ff));opacity:.5;pointer-events:none}',
    '@keyframes jwcsIn{from{transform:translateX(28px);opacity:0}to{transform:none;opacity:1}}',
    '@keyframes jwcsUp{from{transform:translateY(28px);opacity:0}to{transform:none;opacity:1}}',
    '@keyframes jwcsFade{from{opacity:0}to{opacity:1}}',
    '@media (max-width:640px){.jwcs-sheet{top:auto;left:0;width:100%;height:92%;border-left:0;border-top:1px solid var(--line,rgba(76,211,255,.14));border-radius:16px 16px 0 0;animation-name:jwcsUp;box-shadow:0 -20px 50px -20px rgba(0,0,0,.6)}.jwcs-sheet::before{display:none}}',
    '@media (prefers-reduced-motion:reduce){.jwcs-sheet,.jwcs-scrim{animation:none}.jwcs-gear svg{transition:none}}',
    '.jwcs-head{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 18px;border-bottom:1px solid var(--line,rgba(76,211,255,.14));min-height:64px;flex:0 0 auto}',
    '.jwcs-head .jwcs-ico{width:20px;height:20px;fill:none;stroke:var(--cyan,#4cd3ff);stroke-width:1.6;stroke-linejoin:round;flex:0 0 auto}',
    '.jwcs-title{font-family:"Orbitron",sans-serif;font-size:14px;letter-spacing:3px;font-weight:700;color:var(--text,#e9f6f5);flex:1;min-width:0;margin:0}',
    '.jwcs-iconbtn{width:44px;height:44px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;border:1px solid var(--line,rgba(76,211,255,.14));border-radius:50%;background:transparent;color:var(--dim,#6f8d99);cursor:pointer;padding:0}',
    '.jwcs-iconbtn:hover{color:var(--text,#e9f6f5);border-color:var(--text,#e9f6f5)}',
    '.jwcs-iconbtn svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}',
    '.jwcs-back{margin-left:-6px;border-color:transparent;border-radius:8px}',
    '.jwcs-ico-wrap{display:flex;flex:0 0 auto}',
    '.jwcs-back[hidden],.jwcs-ico-wrap[hidden]{display:none}',
    '.jwcs-body{flex:1;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:4px 18px calc(28px + env(safe-area-inset-bottom,0px))}',
    '.jwcs-view[hidden]{display:none}',
    '.jwcs-intro{font-size:11px;color:var(--dim,#6f8d99);line-height:1.6;padding:14px 0 2px;margin:0}',
    '.jwcs-group{padding:22px 0 0}',
    '.jwcs-ghead{display:flex;align-items:center;gap:10px;margin-bottom:12px}',
    '.jwcs-ghead h3{font-family:"Orbitron",sans-serif;font-size:11px;letter-spacing:2.5px;font-weight:700;color:var(--cyan,#4cd3ff);white-space:nowrap;margin:0}',
    '.jwcs-ghead .jwcs-bar{flex:1;height:1px;background:linear-gradient(90deg,var(--line,rgba(76,211,255,.14)),transparent)}',
    '.jwcs-label{display:block;font-size:12px;font-weight:700;color:var(--text,#e9f6f5);letter-spacing:.3px}',
    '.jwcs-desc{font-size:11px;color:var(--dim,#6f8d99);line-height:1.6;margin:3px 0 0}',
    '.jwcs-desc a,.jwcs-prose a{color:var(--cyan,#4cd3ff)}',
    '.jwcs-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 0 0;margin-top:14px;border-top:1px solid var(--line,rgba(76,211,255,.14))}',
    '.jwcs-row.first{border-top:0;margin-top:0;padding-top:0}',
    '.jwcs-txt{min-width:0}',
    '.jwcs-select{-webkit-appearance:none;appearance:none;flex:0 0 auto;max-width:190px;min-height:40px;padding:8px 32px 8px 12px;border:1px solid var(--line,rgba(76,211,255,.14));border-radius:8px;background:var(--bg,#05080d) url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27%3E%3Cpath d=%27M6 9l6 6 6-6%27 fill=%27none%27 stroke=%27%236f8d99%27 stroke-width=%272%27 stroke-linecap=%27round%27/%3E%3C/svg%3E") no-repeat right 10px center/14px;color:var(--text,#e9f6f5);font-family:"JetBrains Mono",monospace;font-size:11px;font-weight:700;letter-spacing:1px;cursor:pointer}',
    '.jwcs-select:hover,.jwcs-select:focus{border-color:var(--cyan,#4cd3ff)}',
    '.jwcs-select option{background:#0b131c;color:#e9f6f5}',
    '.jwcs-switch{position:relative;flex:0 0 auto;width:52px;height:44px;border:0;background:transparent;cursor:pointer;padding:0}',
    '.jwcs-switch::before{content:"";position:absolute;left:3px;right:3px;top:9px;height:26px;border-radius:13px;background:rgba(255,255,255,.06);border:1px solid var(--line,rgba(76,211,255,.14));transition:background .18s ease,border-color .18s ease}',
    '.jwcs-switch::after{content:"";position:absolute;left:8px;top:14px;width:16px;height:16px;border-radius:50%;background:var(--dim,#6f8d99);transition:transform .18s cubic-bezier(.2,.8,.2,1),background .18s ease}',
    '.jwcs-switch[aria-checked="true"]::before{background:var(--green,#2de1a0);border-color:var(--green,#2de1a0)}',
    '.jwcs-switch[aria-checked="true"]::after{transform:translateX(20px);background:#05080d}',
    '.jwcs-btn{flex:0 0 auto;min-height:40px;padding:8px 14px;font-family:"JetBrains Mono",monospace;font-size:10px;font-weight:800;letter-spacing:1.5px;border:1px solid var(--line,rgba(76,211,255,.14));border-radius:7px;background:transparent;color:var(--cyan,#4cd3ff);cursor:pointer}',
    '.jwcs-btn:hover{border-color:var(--cyan,#4cd3ff);background:rgba(76,211,255,.08)}',
    '.jwcs-btn[hidden]{display:none}',
    '.jwcs-btn.amber{color:#05080d;background:var(--amber,#ffb020);border-color:var(--amber,#ffb020)}',
    '.jwcs-btn.cyan{color:#05080d;background:var(--cyan,#4cd3ff);border-color:var(--cyan,#4cd3ff)}',
    '.jwcs-btn.amber:hover,.jwcs-btn.cyan:hover{filter:brightness(1.1)}',
    '.jwcs-btn.ghost{color:var(--dim,#6f8d99);border-color:var(--dim2,#3a4e58)}',
    '.jwcs-btn.ghost:hover{color:var(--text,#e9f6f5);border-color:var(--text,#e9f6f5);background:transparent}',
    '.jwcs-btn:disabled{opacity:.6;cursor:wait;filter:none}',
    /* warning alerts: status line, as in the mock-up */
    '.jwcs-status{display:flex;align-items:center;gap:9px;margin:0 0 6px;font-size:11px;letter-spacing:1.5px;color:var(--text,#e9f6f5)}',
    '.jwcs-status i{width:9px;height:9px;border-radius:50%;flex:0 0 auto;background:var(--amber,#ffb020)}',
    '.jwcs-status b{font-weight:800;color:var(--amber,#ffb020)}',
    '.jwcs-status.on i{background:var(--green,#2de1a0);box-shadow:0 0 6px var(--green,#2de1a0)}',
    '.jwcs-status.on b{color:var(--green,#2de1a0)}',
    '.jwcs-status.bad i{background:var(--red,#ff4b5c)}',
    '.jwcs-status.bad b{color:var(--red,#ff4b5c)}',
    '.jwcs-desc b{color:var(--text,#e9f6f5)}',
    '.jwcs-desc .fix{display:block;margin-top:6px;color:var(--dim,#6f8d99)}',
    '.jwcs-group[hidden]{display:none}',
    '.jwcs-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}',
    '.jwcs-nav{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;width:100%;padding:9px 0;border:0;border-top:1px solid var(--line,rgba(76,211,255,.14));background:transparent;color:var(--text,#e9f6f5);font-family:"JetBrains Mono",monospace;font-size:12px;text-align:left;text-decoration:none;cursor:pointer}',
    '.jwcs-nav.first{border-top:0}',
    '.jwcs-nav:hover{color:var(--cyan,#4cd3ff)}',
    '.jwcs-nav>span{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.jwcs-nav b{font-weight:700}',
    '.jwcs-nav small{font-size:10.5px;color:var(--dim,#6f8d99);line-height:1.5}',
    '.jwcs-nav svg{width:16px;height:16px;flex:0 0 auto;fill:none;stroke:var(--dim,#6f8d99);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}',
    '.jwcs-sum{display:inline-flex;align-items:center;gap:6px}',
    '.jwcs-sum i{width:7px;height:7px;border-radius:50%;background:var(--dim,#6f8d99);flex:0 0 auto}',
    '.jwcs-sum.ok i{background:var(--green,#2de1a0)}.jwcs-sum.stale i{background:var(--amber,#ffb020)}.jwcs-sum.fail i{background:var(--red,#ff4b5c)}',
    '.jwcs-news{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}',
    '.jwcs-news li{display:grid;grid-template-columns:58px 1fr;gap:10px;font-size:11px;line-height:1.55;color:var(--text,#e9f6f5);margin:0}',
    '.jwcs-news time{font-size:9.5px;letter-spacing:1.2px;color:var(--dim,#6f8d99);font-weight:800;padding-top:2px;white-space:nowrap}',
    '.jwcs-news li.is-new time{color:var(--amber,#ffb020)}',
    '.jwcs-news li.is-new time::after{content:" \\2022";color:var(--amber,#ffb020)}',
    '.jwcs-news li.jwcs-news-msg{display:block;color:var(--dim,#6f8d99)}',
    '.jwcs-more-btn{margin-top:12px}',
    '.jwcs-foot{margin:26px 0 0;padding-top:14px;border-top:1px solid var(--line,rgba(76,211,255,.14));font-size:10px;letter-spacing:1px;color:var(--dim,#6f8d99);line-height:1.7}',
    '.jwcs-foot b{color:var(--text,#e9f6f5)}',
    /* "call 999": a phone link, so a tap on a phone opens the dialler with 999 filled in (the caller still presses Call) */
    '.jwcs-sos{display:inline-flex;align-items:center;gap:8px;min-height:44px;margin:-8px 0 -2px;font-size:11px;font-weight:700;letter-spacing:1px;color:var(--text,#e9f6f5);text-decoration:none}',
    '.jwcs-sos svg{width:16px;height:16px;flex:0 0 auto;fill:none;stroke:var(--red,#ff4b5c);stroke-width:1.8;stroke-linejoin:round}',
    'a.jwcs-sos b,.jwcs-sheet a.jwcs-tel{color:var(--red,#ff4b5c);font-weight:800;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}',
    'a.jwcs-sos:hover b,.jwcs-sheet a.jwcs-tel:hover{text-decoration-thickness:2px}',
    '.jwcs-sheet a.jwcs-tel{display:inline-block;padding:8px 6px;margin:-8px -6px}',
    '.jwcs-prose{font-size:11px;line-height:1.75;letter-spacing:.3px;color:var(--text,#e9f6f5);padding-top:2px}',
    '.jwcs-prose p{margin:0 0 8px}',
    '.jwcs-prose ul{margin:0;padding-left:18px}',
    '.jwcs-prose li{margin:0 0 7px;color:var(--dim,#6f8d99)}',
    '.jwcs-prose b{color:var(--text,#e9f6f5)}',
    '.jwcs-fb{display:flex;align-items:center;gap:10px;background:linear-gradient(90deg,rgba(24,119,242,.12),rgba(24,119,242,.03));border:1px solid rgba(24,119,242,.35);border-radius:10px;padding:10px 14px;margin:16px 0 10px}',
    '.jwcs-fb-ic{flex:0 0 auto;width:26px;height:26px;border-radius:50%;background:#1877F2;display:flex;align-items:center;justify-content:center}',
    '.jwcs-fb-tx{font-size:11.5px;color:var(--text,#e9f6f5);letter-spacing:.3px;line-height:1.5}',
    '.jwcs-fb-tx b{color:var(--cyan,#4cd3ff)}',
    '.jwcs-talk{margin:0 0 14px;padding:8px 10px;border:1px solid rgba(76,211,255,.25);border-radius:8px;background:rgba(76,211,255,.04);font-size:11px;line-height:1.55;color:var(--dim,#6f8d99)}',
    '.jwcs-talk b{color:var(--text,#e9f6f5)}',
    '.jwcs-talk a{color:var(--cyan,#4cd3ff)}',
    '.jwcs-feeds{display:flex;flex-direction:column;margin-top:12px}',
    '.jwcs-feed{display:grid;grid-template-columns:12px 1fr;gap:3px 10px;padding:10px 0;border-top:1px solid var(--line,rgba(76,211,255,.14))}',
    '.jwcs-feed i{width:9px;height:9px;border-radius:50%;margin-top:4px;background:var(--dim,#6f8d99)}',
    '.jwcs-feed.ok i{background:var(--green,#2de1a0)}.jwcs-feed.stale i{background:var(--amber,#ffb020)}.jwcs-feed.fail i{background:var(--red,#ff4b5c)}',
    '.jwcs-feed.loading i{animation:jwcsBlink 1.2s ease-in-out infinite}',
    '@keyframes jwcsBlink{50%{opacity:.3}}',
    '.jwcs-feed b{font-size:11.5px;font-weight:700;color:var(--text,#e9f6f5)}',
    '.jwcs-feed small{grid-column:2;font-size:10.5px;color:var(--dim,#6f8d99);line-height:1.5;letter-spacing:.2px}',
    '.jwcs-feed.fail small{color:var(--red,#ff4b5c)}',
    '.jwcs-feed.stale small{color:var(--amber,#ffb020)}',
    '.jwcs-note{font-size:10.5px;color:var(--dim,#6f8d99);line-height:1.6;margin:14px 0 0;padding:8px 10px;border:1px dashed var(--line,rgba(76,211,255,.14));border-radius:8px}',
    '.jwcs-remember,.field .jwcs-remember{display:flex;align-items:center;gap:8px;margin:0;font-size:10.5px;letter-spacing:.3px;color:var(--dim,#6f8d99);cursor:pointer;line-height:1.4;text-transform:none}',
    '.jwcs-remember input,.field .jwcs-remember input{width:16px;height:16px;min-height:0;flex:0 0 auto;margin:0;padding:0;border:0;background:none;accent-color:var(--cyan,#4cd3ff);cursor:pointer}',
    '.jwcs-sheet :focus-visible,.jwcs-gear:focus-visible{outline:2px solid var(--cyan,#4cd3ff);outline-offset:2px}',
    /* Display group: the DARK / LIGHT / AUTO / SUN switch, as in the mock-up */
    '.jwcs-pill{flex:0 0 auto;font-size:9px;font-weight:800;letter-spacing:1.2px;padding:2px 7px;border-radius:3px;color:var(--amber,#ffb020);border:1px dashed var(--amber,#ffb020)}',
    '.jwcs-seg{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:4px;margin-top:9px;border:1px solid var(--line,rgba(76,211,255,.14));border-radius:10px;background:rgba(255,255,255,.04)}',
    '.jwcs-seg button{min-height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;border:0;border-radius:7px;background:transparent;color:var(--dim,#6f8d99);font-family:"JetBrains Mono",monospace;font-size:10px;font-weight:800;letter-spacing:1.5px;cursor:pointer;transition:background .18s ease,color .18s ease}',
    '.jwcs-seg button:not([aria-pressed="true"]):hover{color:var(--text,#e9f6f5);background:rgba(76,211,255,.08)}',
    '.jwcs-seg button[aria-pressed="true"]{color:#05080d;background:var(--cyan,#4cd3ff)}',
    '.jwcs-seg svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}',
    '.jwcs-seg svg .f{fill:currentColor;stroke:none}',
    '.jwcs-look-help{min-height:36px;margin-top:10px}',
    /* the strip under the tab bar when Open-Meteo isn't answering (section 2c) */
    '.jwcs-om{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin:0 0 14px;padding:9px 8px 9px 12px;border:1px solid rgba(255,176,32,.5);border-radius:8px;background:rgba(255,176,32,.06);color:var(--text,#e9f6f5);font-family:"JetBrains Mono",monospace;font-size:11.5px;line-height:1.55;letter-spacing:.2px;text-align:left}',
    '.jwcs-om[hidden]{display:none}',
    '.jwcs-om.back{border-color:rgba(76,211,255,.45);background:rgba(76,211,255,.05)}',
    '.jwcs-om-ico{width:20px;height:20px;flex:0 0 auto;fill:none;stroke:var(--amber,#ffb020);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}',
    '.jwcs-om.back .jwcs-om-ico{stroke:var(--cyan,#4cd3ff)}',
    '.jwcs-om-msg{flex:1 1 260px;min-width:0;margin:0}',
    '.jwcs-om-tag{font-family:"Orbitron",sans-serif;font-size:10px;font-weight:700;letter-spacing:2px;color:var(--amber,#ffb020);margin-right:6px;white-space:nowrap}',
    '.jwcs-om.back .jwcs-om-tag{color:var(--cyan,#4cd3ff)}',
    '.jwcs-om-text b{font-weight:700;color:inherit}',
    '.jwcs-om-act{flex:0 0 auto;min-height:36px;margin:0 0 0 auto;padding:0 14px;border:1px solid var(--amber,#ffb020);border-radius:6px;background:transparent;color:var(--amber,#ffb020);font-family:"JetBrains Mono",monospace;font-size:10px;font-weight:800;letter-spacing:1.5px;line-height:1;cursor:pointer;box-shadow:none;text-transform:none}',
    '.jwcs-om-act:hover{background:rgba(255,176,32,.12)}',
    '.jwcs-om.back .jwcs-om-act{border-color:var(--cyan,#4cd3ff);color:var(--cyan,#4cd3ff)}',
    '.jwcs-om.back .jwcs-om-act:hover{background:rgba(76,211,255,.1)}',
    '.jwcs-om-x{flex:0 0 auto;width:36px;height:36px;min-height:0;margin:0;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dim,#6f8d99);font-family:inherit;font-size:20px;line-height:1;cursor:pointer;box-shadow:none}',
    '.jwcs-om-x:hover{color:var(--text,#e9f6f5)}',
    '.jwcs-om button:focus-visible{outline:2px solid var(--cyan,#4cd3ff);outline-offset:2px}',
    /* Search: the magnifier beside the gear, the box and the list of results, and the pulse on the panel you are taken to */
    '.jwcs-mag{min-width:44px;padding:0 11px}',
    '.jwcs-mag .jwcs-word{display:none!important}',
    '.jwcs-mag:hover svg{transform:none}',
    '.jwcs-mag svg{stroke-linecap:round}',
    '.jwcs-sx-box{position:relative;margin:14px 0 0}',
    '.jwcs-sx-input{display:block;width:100%;box-sizing:border-box;min-height:48px;margin:0;padding:10px 44px 10px 40px;font-family:"JetBrains Mono",monospace;font-size:16px;color:var(--text,#e9f6f5);background:rgba(255,255,255,.05);border:1px solid var(--line,rgba(76,211,255,.14));border-radius:10px;-webkit-appearance:none;appearance:none}',
    '.jwcs-sx-input::placeholder{color:var(--dim,#6f8d99);opacity:1}',
    '.jwcs-sx-input:focus{outline:none;border-color:var(--cyan,#4cd3ff);box-shadow:0 0 0 2px rgba(76,211,255,.25)}',
    '.jwcs-sx-input::-webkit-search-cancel-button,.jwcs-sx-input::-webkit-search-decoration{-webkit-appearance:none;display:none}',
    '.jwcs-sx-ico{position:absolute;left:12px;top:15px;width:18px;height:18px;fill:none;stroke:var(--dim,#6f8d99);stroke-width:1.8;stroke-linecap:round;pointer-events:none}',
    '.jwcs-sx-clear{position:absolute;right:2px;top:2px;width:44px;height:44px;margin:0;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dim,#6f8d99);font-family:inherit;font-size:22px;line-height:1;cursor:pointer}',
    '.jwcs-sx-clear:hover{color:var(--text,#e9f6f5)}',
    '.jwcs-sx-clear[hidden]{display:none}',
    '.jwcs-sx-sum{margin:14px 0 0}',
    '.jwcs-sx-group{padding-top:16px}',
    '.jwcs-sx-count{flex:0 0 auto;font-size:10px;font-weight:800;letter-spacing:1px;color:var(--dim,#6f8d99)}',
    '.jwcs-sx-more{margin-top:8px;width:100%}',
    '.jwcs-sx-try{margin-top:16px}',
    '.jwcs-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}',
    '.jwcs-hit small{display:block}',
    '.jwcs-mark{background:rgba(76,211,255,.22);color:inherit;border-radius:2px;padding:0 1px}',
    '.jwcs-found{outline:2px solid var(--cyan,#4cd3ff)!important;outline-offset:4px;border-radius:6px;animation:jwcsFound 1.1s ease-in-out 3}',
    '@keyframes jwcsFound{0%,100%{box-shadow:0 0 0 0 rgba(76,211,255,0)}50%{box-shadow:0 0 22px 2px rgba(76,211,255,.45)}}',
    '@media (prefers-reduced-motion:reduce){.jwcs-found{animation:none}}',
    'html[data-theme="light"] .jwcs-sx-input{background:rgba(12,26,34,.04)}',
    'html[data-theme="light"] .jwcs-mark{background:rgba(0,109,150,.16)}',
    /* Calm display: no pulsing, spinning or scrolling effects (works on every page) */
    'html[data-motion="calm"] *,html[data-motion="calm"] *::before,html[data-motion="calm"] *::after{animation:none!important;transition:none!important}',
    'html[data-motion="calm"]{scroll-behavior:auto!important}',
    'html[data-motion="calm"] .scanline{display:none!important}',
    /* ---------- light mode: the shared "daylight console" colours ----------
       Only used when a page that supports light (see section 1b) is switched to it. Each page adds its own
       finishing touches, and keeps its maps and live screens dark. */
    'html[data-theme="light"]{color-scheme:light;--bg:#e7edf0;--bg-panel:#fbfcfd;--bg-panel-2:#f1f5f7;--line:rgba(0,98,138,0.2);' +
      '--cyan:#006d96;--green:#00764f;--amber:#995700;--red:#c0112d;--text:#0c1a22;--dim:#4a616c;--dim2:#526873;--yellow:#7a6500;--orange:#b04700;--violet:#6a3fc8;' +
      '--cyan-fill:#0e98cc;--green-fill:#13a574;--amber-fill:#f0a100;--red-fill:#e0384c;--yellow-fill:#e8d23a;--orange-fill:#f07c22;--violet-fill:#9b6cf0;' +
      '--nav-bg:rgba(231,237,240,0.95);--gear-line:rgba(12,26,34,0.3);--card-shadow:0 1px 2px rgba(12,40,55,0.06),0 10px 24px -14px rgba(12,40,55,0.24)}',
    'html[data-theme="light"] .jwcs-scrim{background:rgba(12,26,34,.38)}',
    'html[data-theme="light"] .jwcs-sheet{box-shadow:-30px 0 60px -28px rgba(12,40,55,.45)}',
    'html[data-theme="light"] .jwcs-select option{background:#fbfcfd;color:#0c1a22}',
    'html[data-theme="light"] .jwcs-switch::before,html[data-theme="light"] .jwcs-seg{background:rgba(12,26,34,.06)}',
    'html[data-theme="light"] .jwcs-switch[aria-checked="true"]::after{background:#ffffff}',
    'html[data-theme="light"] .jwcs-seg button[aria-pressed="true"],html[data-theme="light"] .jwcs-btn.cyan{color:#ffffff}',
    'html[data-theme="light"] .jwcs-seg button:not([aria-pressed="true"]):hover{background:rgba(0,109,150,.07)}',
    'html[data-theme="light"] .jwcs-btn.amber{background:var(--amber-fill);border-color:var(--amber-fill);color:#0c1a22}',
    'html[data-theme="light"] .jwcs-gear.jwcs-has-news::after{background:var(--amber-fill)}',
    'html[data-theme="light"] .jwcs-news li.is-new time::after{color:var(--amber)}',
    'html[data-theme="light"] .jwcs-talk{border-color:rgba(0,109,150,.25);background:rgba(0,109,150,.04)}',
    'html[data-theme="light"] .jwcs-status.on i{box-shadow:none}',
    'html[data-theme="light"] .jwcs-om{border-color:rgba(153,87,0,.45);background:linear-gradient(rgba(240,161,0,.09),rgba(240,161,0,.09)),var(--bg-panel);box-shadow:var(--card-shadow)}',
    'html[data-theme="light"] .jwcs-om.back{border-color:rgba(0,109,150,.35);background:linear-gradient(rgba(14,152,204,.07),rgba(14,152,204,.07)),var(--bg-panel)}',
    'html[data-theme="light"] .jwcs-om-act:hover{background:rgba(153,87,0,.08)}',
    'html[data-theme="light"] .jwcs-om.back .jwcs-om-act:hover{background:rgba(0,109,150,.08)}',
    /* the cookie banner (cookie-consent.js), in light mode */
    'html[data-theme="light"] #jwc-cc{background:#fbfcfd;border-color:rgba(0,109,150,.35);box-shadow:0 14px 40px rgba(12,40,55,.28);color:#0c1a22}',
    'html[data-theme="light"] #jwc-cc .jwc-cc-title,html[data-theme="light"] #jwc-cc a{color:#006d96}',
    'html[data-theme="light"] #jwc-cc .jwc-cc-status{color:#4a616c}',
    'html[data-theme="light"] #jwc-cc button{border-color:#006d96;color:#006d96}',
    'html[data-theme="light"] #jwc-cc button:hover,html[data-theme="light"] #jwc-cc button:focus-visible{background:rgba(0,109,150,.08)}'
  ].join('\n');
  (function(){
    try{
      var st = document.createElement('style');
      st.id = 'jwcs-style';
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }catch(e){}
  })();

  /* ================= 4. icons ================= */
  var GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.76,10.07 L21.86,9.37 L21.86,14.63 L19.76,13.93 L18.85,16.13 L20.83,17.11 L17.11,20.83 L16.13,18.85 L13.93,19.76 L14.63,21.86 L9.37,21.86 L10.07,19.76 L7.87,18.85 L6.89,20.83 L3.17,17.11 L5.15,16.13 L4.24,13.93 L2.14,14.63 L2.14,9.37 L4.24,10.07 L5.15,7.87 L3.17,6.89 L6.89,3.17 L7.87,5.15 L10.07,4.24 L9.37,2.14 L14.63,2.14 L13.93,4.24 L16.13,5.15 L17.11,3.17 L20.83,6.89 L18.85,7.87Z"/><circle cx="12" cy="12" r="3.4"/></svg>';
  var CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  var SX_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4L21 21"/></svg>';
  var PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 3.6l2.6.4 1.3 4.2-2.2 1.6c1.1 2.5 3 4.4 5.4 5.4l1.6-2.2 4.2 1.3.4 2.6c.1 1-.6 1.9-1.6 2.1C10.6 20 4 13.4 5.1 5.2c.2-1 1.1-1.7 2.1-1.6z"/></svg>';
  var FB_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="#ffffff" aria-hidden="true"><path d="M22 12.06C22 6.505 17.523 2 12 2S2 6.505 2 12.06c0 5.02 3.657 9.184 8.438 9.94v-7.03H7.898v-2.91h2.54V9.845c0-2.522 1.492-3.915 3.777-3.915 1.094 0 2.238.196 2.238.196v2.475h-1.26c-1.243 0-1.63.775-1.63 1.57v1.888h2.773l-.443 2.91h-2.33V22c4.78-.756 8.437-4.92 8.437-9.94z"/></svg>';

  /* ================= 5. the panel's contents ================= */
  var ABOUT_HTML =
    '<div class="jwcs-fb"><span class="jwcs-fb-ic">' + FB_ICON + '</span><span class="jwcs-fb-tx">Live data and storm reporting for the Facebook <b>Jersey Weather Chat</b> community &middot; run by volunteers &middot; forecasts are computer models, not official warnings</span></div>' +
    '<div class="jwcs-talk">&#128172; <b>Anxious about the weather?</b> You&rsquo;re not alone &mdash; <a href="' + FACEBOOK + '" target="_blank" rel="noopener">chat with others in the Jersey Weather Chat group</a> (open its <b>Chats</b> tab and join any chat).</div>' +
    '<div class="jwcs-prose">' +
    '<p><b>About this site.</b> Jersey Weather Chat is a community run by volunteers who love weather. This site pulls together public data and computer forecast models so islanders can see what&rsquo;s coming and make their own decisions. It&rsquo;s free, it always will be, and nobody&rsquo;s paid to do it.</p>' +
    '<p><b>A few things to know before relying on it</b></p>' +
    '<ul>' +
    '<li><b>Forecasts are predictions, not facts.</b> They change with every update and are often wrong about timing and strength several days out. That&rsquo;s why we show several models side by side &mdash; so you can see how much they agree before you decide.</li>' +
    '<li><b>This is not the official forecast or warning service.</b> The authority for Jersey is <a href="https://www.gov.je/weather" target="_blank" rel="noopener">Jersey Met (gov.je)</a>. Always check their warnings and follow official advice; if we and they disagree, trust Jersey Met.</li>' +
    '<li><b>We post about storms because the models show one &mdash; not to alarm anyone.</b> We know Ciar&aacute;n and Goretti left a mark. A storm that fizzles is good news, and we&rsquo;ll say so. Please don&rsquo;t shoot the messenger.</li>' +
    '<li><b>Use at your own risk.</b> The site, its data and the Facebook group are provided &ldquo;as is&rdquo;. We can&rsquo;t accept responsibility for decisions you make or any loss or damage arising from using them &mdash; boats, travel, outdoor work, events, property or anything else.</li>' +
    '<li><b>The data isn&rsquo;t ours.</b> It comes from NOAA, Open-Meteo, Jersey Met, USGS, EMSC, Weather Underground and others, and can be late, incomplete or wrong. The site itself may go down, usually at the worst moment.</li>' +
    '<li><b>Storm reports are from members</b> and are not verified.</li>' +
    '<li><b>Warning alerts are automated.</b> If you tap ALERT ME, this device gets a notification when our checker spots a new or upgraded Jersey Met warning on gov.je. It can lag behind or miss one, and it never replaces the official warning. We store the anonymous push address your phone gives us, plus the browser type and when you signed up &mdash; no name, email or location &mdash; and TURN OFF removes it.</li>' +
    '<li><b>Special weather messages to your phone are a responsibility we take seriously.</b> A post on this site is something you choose to read; a notification on your phone is not, so we hold ourselves to a higher standard and only send one when we believe it genuinely matters. Our system checks the live data on this site around the clock &mdash; airport observations from Jersey, Guernsey and Alderney, local weather stations, forecast models, air pressure, and tides with wave heights &mdash; against set thresholds, such as gusts of 70&nbsp;mph or more, or big waves arriving at high tide. Reaching a threshold never sends anything on its own: it alerts the site&rsquo;s admin, who checks the readings and decides whether a message is warranted. Every suggestion, the readings behind it, the decision made and the exact message sent are recorded, so we can be held to account. Occasionally we may send a message without a threshold being met &mdash; for example to pass on important official advice &mdash; and those are recorded too. A special message is never an official warning: Jersey Met remains the authority.</li>' +
    '<li><b>Privacy.</b> See <a href="#" data-jwcs-go="privacy">Privacy &amp; cookies</a> for what little we hold and how to see or delete it.</li>' +
    '<li><b>In an emergency call <a class="jwcs-tel" href="tel:999" aria-label="Call 999">999</a>.</b></li>' +
    '</ul></div>';

  var PRIVACY_HTML =
    '<div class="jwcs-prose" style="padding-top:16px">' +
    '<p><b>Privacy.</b> Jersey Weather Chat is registered with the Jersey Office of the Information Commissioner (<a href="https://portal.jerseyoic.org/Registrations/RegistrySearch/Index" target="_blank" rel="noopener">registration no. 104194</a>). We hold very little personal data, and only to run this site: the notification address, browser type and sign-up time for alerts (TURN OFF deletes them); the name, report and optional email you give with a storm report; and visit counts through Google Analytics. It is kept in our Google account and passes through GitHub and your browser maker&rsquo;s notification service, so it may be held outside Jersey. We never sell or share it. To see, correct or delete your data, email ' + EMAIL + '; you can also complain to the <a href="https://jerseyoic.org" target="_blank" rel="noopener">Jersey Office of the Information Commissioner</a>.</p>' +
    '<p><b>On this device.</b> Your settings, the latest forecasts (so pages still work if our forecast provider goes down), and your storm report name and parish if you choose to keep them, are saved in this browser only. They are never sent to us.</p>' +
    '</div>' +
    '<div class="jwcs-row"><div class="jwcs-txt"><span class="jwcs-label">Analytics cookies</span><p class="jwcs-desc" id="jwcs-cookie-state">Not chosen yet</p></div><button type="button" class="jwcs-btn" data-cookie-settings>COOKIE CHOICES</button></div>' +
    '<div class="jwcs-row"><div class="jwcs-txt"><span class="jwcs-label" id="jwcs-rem-lbl">Remember my storm report details</span><p class="jwcs-desc">Fills in your name and parish on the Storm Reports form next time.</p></div><button type="button" class="jwcs-switch" role="switch" aria-checked="true" aria-labelledby="jwcs-rem-lbl" id="jwcs-rem"></button></div>' +
    '<div class="jwcs-acts"><button type="button" class="jwcs-btn" id="jwcs-forget" hidden>FORGET SAVED DETAILS</button></div>' +
    '<div style="margin-top:14px">' +
    '<a class="jwcs-nav" href="alerts-help.html#privacy"><span><b>Full privacy note</b><small>Everything we hold, why, and for how long</small></span>' + CHEV + '</a>' +
    '<a class="jwcs-nav" href="https://portal.jerseyoic.org/Registrations/RegistrySearch/Index" target="_blank" rel="noopener"><span><b>Check our registration</b><small>Jersey Office of the Information Commissioner, no. 104194</small></span>' + CHEV + '</a>' +
    '</div>';

  function startOptions(){
    var cur = lsGet(K_START) || 'index.html', h = '';
    for(var i = 0; i < PAGES.length; i++) h += '<option value="' + PAGES[i][0] + '"' + (PAGES[i][0] === cur ? ' selected' : '') + '>' + esc(PAGES[i][1].toUpperCase()) + '</option>';
    return h;
  }
  var LOOKS = [
    ['dark', 'DARK', 'M20 14.6A8.2 8.2 0 1 1 9.4 4a6.6 6.6 0 0 0 10.6 10.6z', ''],
    ['light', 'LIGHT', 'M12 8.2a3.8 3.8 0 1 0 0 7.6a3.8 3.8 0 1 0 0-7.6zM12 2.5v2.3M12 19.2v2.3M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.3M19.2 12h2.3M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6', ''],
    ['auto', 'AUTO', 'M12 3.2a8.8 8.8 0 1 0 0 17.6a8.8 8.8 0 1 0 0-17.6z', 'M12 3.2a8.8 8.8 0 0 1 0 17.6z'],
    ['sun', 'SUN', 'M2.5 18.5h19M7 18.5a5 5 0 0 1 10 0M12 3.5v6M9.4 6l2.6-2.5L14.6 6M4.6 12.4l1.5 1.4M19.4 12.4l-1.5 1.4', '']
  ];
  function lookButtons(){
    var h = '';
    for(var i = 0; i < LOOKS.length; i++){
      h += '<button type="button" aria-pressed="false" data-look="' + LOOKS[i][0] + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + LOOKS[i][2] + '"/>' +
           (LOOKS[i][3] ? '<path class="f" d="' + LOOKS[i][3] + '"/>' : '') + '</svg><span>' + LOOKS[i][1] + '</span></button>';
    }
    return h;
  }
  /* hidden unless this device may use the Display choice (see section 1b) */
  var DISPLAY_HTML =
    '<div class="jwcs-group" id="jwcs-display" hidden><div class="jwcs-ghead"><h3>DISPLAY</h3><span class="jwcs-bar"></span>' + (DISPLAY_FOR_EVERYONE ? '' : '<span class="jwcs-pill">PREVIEW</span>') + '</div>' +
      '<span class="jwcs-label" id="jwcs-look-lbl">Look</span>' +
      '<div class="jwcs-seg" role="group" aria-labelledby="jwcs-look-lbl">' + lookButtons() + '</div>' +
      '<p class="jwcs-desc jwcs-look-help" id="jwcs-look-help"></p>' +
      '<p class="jwcs-note" id="jwcs-look-note" hidden>This page doesn&rsquo;t have a light version yet, so it stays dark.</p>' +
      '<div class="jwcs-row"><div class="jwcs-txt"><span class="jwcs-label" id="jwcs-calm-lbl">Calm display</span><p class="jwcs-desc">Turns off the pulsing, spinning and scrolling effects. Easier on the eyes.</p></div>' +
      '<button type="button" class="jwcs-switch" role="switch" aria-checked="false" aria-labelledby="jwcs-calm-lbl" id="jwcs-calm"></button></div>' +
      (DISPLAY_FOR_EVERYONE ? '' : '<p class="jwcs-note">Preview: only your own devices show this section (each opened once with #admin). Everyone else still sees the dark look.</p>') + '</div>';
  var MAIN_HTML =
    '<p class="jwcs-intro">Saved on this device only. No account, and nothing is sent to us.</p>' +
    '<div class="jwcs-group" style="padding-top:12px"><button type="button" class="jwcs-nav first" data-jwcs-go="search"><span><b>Search the site</b><small>Find a panel, a page, a storm recap or a report</small></span>' + SX_ICON + '</button></div>' +
    DISPLAY_HTML +
    '<div class="jwcs-group"><div class="jwcs-ghead"><h3>WHAT&rsquo;S NEW</h3><span class="jwcs-bar"></span></div>' +
      '<ul class="jwcs-news" id="jwcs-news-top"></ul>' +
      '<button type="button" class="jwcs-btn jwcs-more-btn" data-jwcs-go="news">ALL UPDATES</button></div>' +
    /* hidden until data/push-config.json has loaded (see section 7b) */
    '<div class="jwcs-group" id="jwcs-alerts" hidden><div class="jwcs-ghead"><h3>WARNING ALERTS</h3><span class="jwcs-bar"></span></div>' +
      '<div class="jwcs-status" id="jwcs-al-status"><i></i><b>WARNING ALERTS</b></div>' +
      '<p class="jwcs-desc" id="jwcs-al-text"></p>' +
      '<div class="jwcs-acts"><button type="button" class="jwcs-btn amber" id="jwcs-al-on" hidden>ALERT ME</button>' +
      '<button type="button" class="jwcs-btn cyan" id="jwcs-al-test" hidden>SEND A TEST</button>' +
      '<button type="button" class="jwcs-btn ghost" id="jwcs-al-off" hidden>TURN OFF</button></div>' +
      '<div style="margin-top:12px">' +
      '<a class="jwcs-nav" id="jwcs-al-log" href="index.html#alerts"><span><b>Latest alerts sent</b><small>Read an alert again after the notification has gone</small></span>' + CHEV + '</a>' +
      '<a class="jwcs-nav" id="jwcs-al-help" href="alerts-help.html"><span><b>Help for your phone or computer</b><small>Switching alerts on, and what to do if they don&rsquo;t arrive</small></span>' + CHEV + '</a></div></div>' +
    '<div class="jwcs-group"><div class="jwcs-ghead"><h3>APP</h3><span class="jwcs-bar"></span></div>' +
      '<div class="jwcs-row first" id="jwcs-inst"><div class="jwcs-txt"><span class="jwcs-label" id="jwcs-inst-lbl">Install Jersey Weather Chat</span><p class="jwcs-desc" id="jwcs-inst-text">Opens full-screen from your home screen, like any other app. No app store needed.</p></div>' +
      '<button type="button" class="jwcs-btn cyan" id="jwcs-inst-btn" hidden>INSTALL</button></div>' +
      '<div class="jwcs-row"><div class="jwcs-txt"><label class="jwcs-label" for="jwcs-start">Start page</label><p class="jwcs-desc">The page the app opens on when you start it from your home screen.</p></div>' +
      '<select class="jwcs-select" id="jwcs-start">' + startOptions() + '</select></div></div>' +
    '<div class="jwcs-group"><div class="jwcs-ghead"><h3>ABOUT &amp; HELP</h3><span class="jwcs-bar"></span></div>' +
      '<button type="button" class="jwcs-nav first" data-jwcs-go="about"><span><b>About &amp; disclaimer</b><small>Volunteer-run &middot; not official warnings &middot; Jersey Met is the authority</small></span>' + CHEV + '</button>' +
      '<button type="button" class="jwcs-nav" data-jwcs-go="privacy"><span><b>Privacy &amp; cookies</b><small>Registered with the JOIC, no. 104194 &middot; your cookie choice &middot; saved details</small></span>' + CHEV + '</button>' +
      '<button type="button" class="jwcs-nav" data-jwcs-go="systems"><span><b>Systems check</b><small class="jwcs-sum" id="jwcs-sys-sum"><i></i><span>How fresh this page&rsquo;s data is</span></small></span>' + CHEV + '</button>' +
      '<a class="jwcs-nav" href="alerts-help.html"><span><b>Step-by-step help</b><small>Warning alerts, installing the app, fixing problems</small></span>' + CHEV + '</a>' +
      '<a class="jwcs-nav" id="jwcs-report" href="mailto:' + EMAIL + '"><span><b>Report a problem</b><small>Email ' + EMAIL + ' &middot; the systems check is added for you</small></span>' + CHEV + '</a>' +
      '<a class="jwcs-nav" href="' + FACEBOOK + '" target="_blank" rel="noopener"><span><b>Jersey Weather Chat on Facebook</b><small>Chat with others, share photos and reports</small></span>' + CHEV + '</a></div>' +
    '<p class="jwcs-foot"><a class="jwcs-sos" href="tel:999">' + PHONE + '<span>In an emergency call <b>999</b></span></a><br>JERSEY WEATHER CHAT &middot; VOLUNTEER-RUN &middot; SINCE 2011</p>';

  var SYSTEMS_HTML =
    '<p class="jwcs-intro" id="jwcs-sys-intro"></p>' +
    '<div class="jwcs-feeds" id="jwcs-feeds"></div>' +
    '<p class="jwcs-note">Pictures and maps (radar tiles, satellite, lightning, NOAA charts) load separately and aren&rsquo;t listed. Green: working. Amber: running late. Red: not loading right now &mdash; the page keeps trying by itself.</p>' +
    '<div class="jwcs-acts"><button type="button" class="jwcs-btn" id="jwcs-reload">RELOAD PAGE</button><a class="jwcs-btn" id="jwcs-report2" href="mailto:' + EMAIL + '" style="text-decoration:none;display:inline-flex;align-items:center">REPORT A PROBLEM</a></div>';

  var NEWS_HTML = '<ul class="jwcs-news" id="jwcs-news-all" style="padding-top:16px"></ul>';

  var TITLES = { main:'SETTINGS', about:'ABOUT & DISCLAIMER', privacy:'PRIVACY & COOKIES', systems:'SYSTEMS CHECK', news:'WHAT\u2019S NEW', search:'SEARCH' };
  var SEARCH_HTML =
    '<form class="jwcs-sx-box" role="search" id="jwcs-sx-form" action="#">' +
      SX_ICON.replace('<svg ', '<svg class="jwcs-sx-ico" ') +
      '<input type="search" class="jwcs-sx-input" id="jwcs-sx-in" placeholder="Search: tide times, aurora, hail\u2026" aria-label="Search the site" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" maxlength="80">' +
      '<button type="button" class="jwcs-sx-clear" id="jwcs-sx-clear" aria-label="Clear search" hidden>&times;</button>' +
    '</form>' +
    '<div id="jwcs-sx-out" aria-live="polite"></div>';

  /* ================= 6. building the gear and the panel ================= */
  var layer, sheet, titleEl, backBtn, headIco, gearBtn, views = {}, current = 'main', lastFocus = null, sysTimer = null;
  var newsBefore = null, newsMarked = false;   /* the newest line this device had seen when the panel opened */

  function newsMaxId(){ var m = 0; for(var i = 0; i < NEWS.items.length; i++){ if(NEWS.items[i].id > m) m = NEWS.items[i].id; } return m; }
  /* the newest line this device has seen: a number, or null if Settings has never been opened here */
  function newsSeenId(){
    var v = lsGet(K_SEEN_ID);
    if(v && /^\d+$/.test(v)) return +v;
    /* carried over from the first version, which remembered a date and had lines 1-9 built in:
       lines up to that date count as seen, but never a line added after that version */
    var old = lsGet(K_SEEN);
    if(old){
      var m = 0;
      for(var i = 0; i < NEWS.items.length; i++){ var it = NEWS.items[i]; if(it.id <= 9 && it.date <= old && it.id > m) m = it.id; }
      return m;
    }
    return null;
  }
  function newsUnseen(){
    if(NEWS.state !== 'ok' || !NEWS.items.length) return false;
    var s = newsSeenId();
    return s === null || newsMaxId() > s;
  }
  /* when the panel opens (or the list arrives while it is open): note what was new, then count it all as seen */
  function newsMarkSeen(){
    if(newsMarked || NEWS.state !== 'ok') return;
    newsMarked = true;
    newsBefore = newsSeenId();
    if(NEWS.items.length){ lsSet(K_SEEN_ID, String(newsMaxId())); lsDel(K_SEEN); }
    if(gearBtn) gearBtn.classList.remove('jwcs-has-news');
  }
  function renderNews(listId, max){
    var ul = document.getElementById(listId); if(!ul) return;
    if(NEWS.state !== 'ok' || !NEWS.items.length){
      ul.innerHTML = '<li class="jwcs-news-msg">' + (NEWS.state === 'loading' ? 'Loading the latest updates\u2026' :
        NEWS.state === 'fail' ? 'The list of updates didn\u2019t load just now. It will try again when you next open a page.' : 'No updates yet.') + '</li>';
      return;
    }
    var newest = NEWS.items[0].date, h = '';
    for(var i = 0; i < NEWS.items.length && i < max; i++){
      var it = NEWS.items[i];
      var isNew = newsBefore === null ? it.date === newest : it.id > newsBefore;   /* first visit: only the latest day counts as new */
      h += '<li class="' + (isNew ? 'is-new' : '') + '"><time datetime="' + it.date + '">' + shortDate(it.date) + '</time><span>' + esc(it.text) + '</span></li>';
    }
    ul.innerHTML = h;
  }
  /* the list arrives a moment after the page starts: update the dot, or the open panel */
  newsListeners.push(function(){
    if(layer && !layer.hidden){
      newsMarkSeen();
      renderNews('jwcs-news-top', 3);
      if(current === 'news') renderNews('jwcs-news-all', 99);
    } else if(gearBtn){
      gearBtn.classList.toggle('jwcs-has-news', newsUnseen());
    }
  });
  function cookieState(){
    var el = document.getElementById('jwcs-cookie-state'); if(!el) return;
    var c = null; try{ c = window.jwcCookieConsent && window.jwcCookieConsent.get(); }catch(e){}
    el.textContent = c === 'granted' ? 'Accepted on this device' : c === 'denied' ? 'Declined on this device' : 'Not chosen yet';
  }
  function rememberOn(){ return lsGet(K_REMEMBER) !== 'off'; }
  function readDetails(){ try{ return JSON.parse(lsGet(K_DETAILS) || 'null'); }catch(e){ return null; } }
  function syncRemember(){
    var sw = document.getElementById('jwcs-rem'), fg = document.getElementById('jwcs-forget'), cb = document.getElementById('jwcs-rem-cb');
    if(sw) sw.setAttribute('aria-checked', rememberOn() ? 'true' : 'false');
    if(fg) fg.hidden = !readDetails();
    if(cb) cb.checked = rememberOn();
  }
  function setRemember(on){
    lsSet(K_REMEMBER, on ? 'on' : 'off');
    if(!on) lsDel(K_DETAILS);
    syncRemember();
  }
  function renderSystems(){
    var sum = feedSummary();
    var s = document.getElementById('jwcs-sys-sum');
    if(s){ s.className = 'jwcs-sum ' + sum.level; s.querySelector('span').textContent = sum.text; }
    var intro = document.getElementById('jwcs-sys-intro');
    if(intro) intro.textContent = 'Data this page (' + (pageName(thisPage()) || document.title) + ') has loaded since you opened it. Pages fetch fresh data by themselves every few minutes.';
    var box = document.getElementById('jwcs-feeds');
    if(!box || current !== 'systems') return;
    if(!FEED_ORDER.length){ box.innerHTML = '<div class="jwcs-feed loading"><i></i><b>Nothing loaded yet</b><small>Give the page a few seconds, then look again.</small></div>'; return; }
    var rank = { fail:0, stale:1, loading:2, ok:3 }, keys = FEED_ORDER.slice();
    keys.sort(function(a, b){ return rank[feedVerdict(FEEDS[a])] - rank[feedVerdict(FEEDS[b])]; });
    var h = '';
    for(var i = 0; i < keys.length; i++){
      var r = FEEDS[keys[i]], v = feedVerdict(r);
      h += '<div class="jwcs-feed ' + v + '"><i></i><b>' + esc(r.name) + '</b><small>' + esc(feedDetail(r)) + '</small></div>';
    }
    box.innerHTML = h;
  }
  function mailtoHref(){
    var lines = ['Page: ' + location.href.split('#')[0], 'When: ' + new Date().toString().slice(0, 24), 'Device: ' + navigator.userAgent.slice(0, 160),
                 'Warning alerts: ' + (AL.state || 'not loaded') + ' - opened ' + (standalone() ? 'in the installed app' : 'in a browser'), '', 'Systems check:'];
    for(var i = 0; i < FEED_ORDER.length; i++){ var r = FEEDS[FEED_ORDER[i]]; lines.push('- ' + r.name + ': ' + feedVerdict(r).toUpperCase() + ' - ' + feedDetail(r)); }
    lines.push('', 'What went wrong (please describe):', '');
    var body = lines.join('\n');
    if(body.length > 1600) body = body.slice(0, 1600) + '\n...';
    return 'mailto:' + EMAIL + '?subject=' + encodeURIComponent('Jersey Weather Chat website problem') + '&body=' + encodeURIComponent(body);
  }

  function show(view){
    if(!views[view]) view = 'main';
    current = view;
    for(var k in views){ if(Object.prototype.hasOwnProperty.call(views, k)) views[k].hidden = (k !== view); }
    titleEl.textContent = TITLES[view] || 'SETTINGS';
    backBtn.hidden = (view === 'main');
    headIco.hidden = (view !== 'main');
    if(view === 'privacy'){ cookieState(); syncRemember(); }
    if(view === 'systems') renderSystems();
    if(view === 'news') renderNews('jwcs-news-all', 99);
    if(view === 'main' || view === 'search') SX.back = false;
    if(view === 'search'){ try{ searchShown(); }catch(e){} }
    var body = sheet.querySelector('.jwcs-body'); if(body) body.scrollTop = 0;
  }
  function open(view){
    if(!layer) return;
    if(layer.hidden){
      lastFocus = document.activeElement;
      layer.hidden = false;
      document.body.style.overflow = 'hidden';
      if(gearBtn) gearBtn.setAttribute('aria-expanded', 'true');
      newsMarked = false;
      newsMarkSeen();
      renderNews('jwcs-news-top', 3);
      clearInterval(sysTimer);
      sysTimer = setInterval(renderSystems, 5000);
    }
    show(view || 'main');
    renderSystems();
    /* first visit: leave room at the bottom so the cookie banner doesn't hide the last rows */
    try{
      var cc = document.getElementById('jwc-cc'), body = sheet.querySelector('.jwcs-body');
      body.style.paddingBottom = (cc && !cc.hidden && cc.offsetHeight) ? (cc.offsetHeight + 28) + 'px' : '';
    }catch(e){}
    focusHead();
  }
  /* after opening or switching pages inside the panel, put keyboard focus on Back (or Close) so it isn't lost */
  function focusHead(){
    setTimeout(function(){
      try{
        if(current === 'search' && sxInput){ sxInput.focus({ preventScroll:true }); return; }
        (backBtn && !backBtn.hidden ? backBtn : sheet.querySelector('.jwcs-close')).focus({ preventScroll:true });
      }catch(e){}
    }, 30);
  }
  function close(){
    if(!layer || layer.hidden) return;
    layer.hidden = true;
    document.body.style.overflow = '';
    clearInterval(sysTimer);
    if(gearBtn) gearBtn.setAttribute('aria-expanded', 'false');
    if(/^#(settings|about|systems|whats-new|search)$/.test(location.hash)){ try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){} }
    try{ if(lastFocus && lastFocus.focus) lastFocus.focus(); }catch(e){}
  }

  function buildGear(){
    var nav = document.querySelector('nav.tabs');
    if(!nav || nav.parentNode.classList.contains('jwcs-navbar')) return;
    /* TRAVEL tab, added here so every page gets it without editing each one; it sits second, next to LIVE OPS,
       so phones show it without swiping */
    var travel = nav.querySelector('a[href="jersey-travel.html"]');
    if(!travel){
      travel = document.createElement('a');
      travel.href = 'jersey-travel.html';
      travel.textContent = 'TRAVEL';
    }
    nav.insertBefore(travel, nav.children[1] || null);
    /* move the tab bar's sticky position, spacing and background onto a new row that holds the tabs and the gear */
    var cs = window.getComputedStyle(nav);
    var bar = document.createElement('div');
    bar.className = 'jwcs-navbar';
    bar.style.position = cs.position;
    bar.style.top = cs.top;
    bar.style.zIndex = cs.zIndex;
    bar.style.margin = cs.marginTop + ' ' + cs.marginRight + ' ' + cs.marginBottom + ' ' + cs.marginLeft;
    bar.style.padding = cs.paddingTop + ' ' + cs.paddingRight + ' ' + cs.paddingBottom + ' ' + cs.paddingLeft;
    bar.style.background = 'var(--nav-bg, ' + cs.backgroundColor + ')';   /* light mode supplies --nav-bg */
    bar.style.borderBottom = cs.borderBottomWidth + ' ' + cs.borderBottomStyle + ' var(--line, ' + cs.borderBottomColor + ')';
    nav.parentNode.insertBefore(bar, nav);
    bar.appendChild(nav);
    gearBtn = document.createElement('button');
    gearBtn.type = 'button';
    gearBtn.className = 'jwcs-gear' + (newsUnseen() ? ' jwcs-has-news' : '');
    gearBtn.setAttribute('aria-label', 'Settings');
    gearBtn.setAttribute('aria-haspopup', 'dialog');
    gearBtn.setAttribute('aria-expanded', 'false');
    gearBtn.innerHTML = GEAR + '<span class="jwcs-word">SETTINGS</span>';
    gearBtn.addEventListener('click', function(){ open('main'); });
    /* the magnifier sits just before the gear and opens the panel on Search */
    var magBtn = document.createElement('button');
    magBtn.type = 'button';
    magBtn.className = 'jwcs-gear jwcs-mag';
    magBtn.setAttribute('aria-label', 'Search the site');
    magBtn.setAttribute('aria-haspopup', 'dialog');
    magBtn.innerHTML = SX_ICON;
    magBtn.addEventListener('click', function(){ open('search'); });
    bar.appendChild(magBtn);
    bar.appendChild(gearBtn);
    /* fade the right-hand end of the tabs while there are more tabs to scroll to */
    function more(){ nav.classList.toggle('jwcs-more', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2); }
    nav.addEventListener('scroll', more, { passive:true });
    window.addEventListener('resize', more);
    /* moving the tab bar into the new row resets its sideways scroll, which undid each page's own
       "show my tab" scroll on phones; bring the current page's tab back into view, and again once the
       fonts have loaded (they change the tab widths), unless the visitor has scrolled the tabs already */
    var touched = false;
    function untouched(){ touched = true; }
    nav.addEventListener('pointerdown', untouched, { passive:true });
    nav.addEventListener('touchstart', untouched, { passive:true });
    nav.addEventListener('wheel', untouched, { passive:true });
    function showActiveTab(){
      try{
        var act = nav.querySelector('a.active');
        if(act && !touched && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, nav.scrollLeft + act.getBoundingClientRect().left - nav.getBoundingClientRect().left);
      }catch(e){}
      more();
    }
    showActiveTab();
    try{ if(document.fonts && document.fonts.ready) document.fonts.ready.then(showActiveTab); }catch(e){}
    window.addEventListener('load', showActiveTab);
  }

  function buildSheet(){
    layer = document.createElement('div');
    layer.className = 'jwcs-layer';
    layer.hidden = true;
    layer.innerHTML =
      '<div class="jwcs-scrim"></div>' +
      '<div class="jwcs-sheet" role="dialog" aria-modal="true" aria-labelledby="jwcs-title" tabindex="-1">' +
        '<div class="jwcs-head">' +
          '<button type="button" class="jwcs-iconbtn jwcs-back" aria-label="Back to settings" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' +
          '<span class="jwcs-ico-wrap">' + GEAR.replace('<svg ', '<svg class="jwcs-ico" ') + '</span>' +
          '<h2 class="jwcs-title" id="jwcs-title">SETTINGS</h2>' +
          '<button type="button" class="jwcs-iconbtn jwcs-close" aria-label="Close settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
        '</div>' +
        '<div class="jwcs-body">' +
          '<div class="jwcs-view" data-view="main">' + MAIN_HTML + '</div>' +
          '<div class="jwcs-view" data-view="about" hidden>' + ABOUT_HTML + '</div>' +
          '<div class="jwcs-view" data-view="privacy" hidden>' + PRIVACY_HTML + '</div>' +
          '<div class="jwcs-view" data-view="systems" hidden>' + SYSTEMS_HTML + '</div>' +
          '<div class="jwcs-view" data-view="news" hidden>' + NEWS_HTML + '</div>' +
          '<div class="jwcs-view" data-view="search" hidden>' + SEARCH_HTML + '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(layer);
    sheet = layer.querySelector('.jwcs-sheet');
    titleEl = layer.querySelector('.jwcs-title');
    backBtn = layer.querySelector('.jwcs-back');
    headIco = layer.querySelector('.jwcs-ico-wrap');
    var vs = layer.querySelectorAll('.jwcs-view');
    for(var i = 0; i < vs.length; i++) views[vs[i].getAttribute('data-view')] = vs[i];

    layer.querySelector('.jwcs-scrim').addEventListener('click', close);
    layer.querySelector('.jwcs-close').addEventListener('click', close);
    backBtn.addEventListener('click', function(){ show(SX.back && current !== 'search' ? 'search' : 'main'); focusHead(); });
    layer.addEventListener('click', function(e){
      var go = e.target.closest ? e.target.closest('[data-jwcs-go]') : null;
      if(go){ e.preventDefault(); show(go.getAttribute('data-jwcs-go')); focusHead(); return; }
      if(e.target.closest && e.target.closest('[data-cookie-settings]')) setTimeout(cookieState, 400);
    });
    /* keyboard: Esc closes; Tab stays inside the panel while it is open */
    document.addEventListener('keydown', function(e){
      if(!layer || layer.hidden) return;
      if(e.key === 'Escape'){ e.preventDefault(); close(); return; }
      if(e.key !== 'Tab') return;
      var f = sheet.querySelectorAll('a[href],button:not([hidden]),select,input,[tabindex]:not([tabindex="-1"])');
      var list = [];
      for(var i = 0; i < f.length; i++){ if(f[i].offsetParent !== null) list.push(f[i]); }
      if(!list.length) return;
      var first = list[0], last = list[list.length - 1];
      if(!sheet.contains(document.activeElement)){ e.preventDefault(); first.focus(); }
      else if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    });
    var sel = document.getElementById('jwcs-start');
    if(sel) sel.addEventListener('change', function(){ if(sel.value === 'index.html') lsDel(K_START); else lsSet(K_START, sel.value); });
    var sw = document.getElementById('jwcs-rem');
    if(sw) sw.addEventListener('click', function(){ setRemember(!rememberOn()); });
    var fg = document.getElementById('jwcs-forget');
    if(fg) fg.addEventListener('click', function(){ lsDel(K_DETAILS); syncRemember(); });
    var rl = document.getElementById('jwcs-reload');
    if(rl) rl.addEventListener('click', function(){ location.reload(); });
    ['jwcs-report', 'jwcs-report2'].forEach(function(id){
      var a = document.getElementById(id);
      if(a) a.addEventListener('click', function(){ a.href = mailtoHref(); });
    });
    feedListeners.push(function(){ if(layer && !layer.hidden) renderSystems(); });
    try{ sxWire(); }catch(e){}
  }

  /* buttons and links anywhere on a page can open the panel: data-jwc-open="about" etc., or #settings / #about in the address */
  function wireOpeners(){
    document.addEventListener('click', function(e){
      var t = e.target.closest ? e.target.closest('[data-jwc-open]') : null;
      if(!t) return;
      e.preventDefault();
      open(t.getAttribute('data-jwc-open') || 'main');
    });
    function fromHash(){
      var h = location.hash;
      if(h === '#settings') open('main');
      else if(h === '#about') open('about');
      else if(h === '#systems') open('systems');
      else if(h === '#whats-new') open('news');
      else if(h === '#search') open('search');
    }
    window.addEventListener('hashchange', fromHash);
    fromHash();
  }

  /* ================= 7. Storm Reports: remember name and parish on this device ================= */
  function wireReportForm(){
    var form = document.getElementById('reportForm');
    var nameEl = document.getElementById('f-name'), parishEl = document.getElementById('f-parish');
    if(!form || !nameEl || !parishEl) return;
    var label = document.createElement('label');
    label.className = 'jwcs-remember';
    label.innerHTML = '<input type="checkbox" id="jwcs-rem-cb"> <span>Remember my name and parish on this device</span>';
    nameEl.parentNode.appendChild(label);
    var cb = label.querySelector('input');
    cb.checked = rememberOn();
    cb.addEventListener('change', function(){ setRemember(cb.checked); });
    function fill(){
      if(!rememberOn()) return;
      var d = readDetails(); if(!d) return;
      if(!nameEl.value && d.name) nameEl.value = d.name;
      if(!parishEl.value && d.parish){
        for(var i = 0; i < parishEl.options.length; i++){ if(parishEl.options[i].value === d.parish){ parishEl.value = d.parish; break; } }
      }
    }
    /* runs just before the page sends the report (the page then clears the form) */
    form.addEventListener('submit', function(){
      if(!rememberOn()) return;
      var n = nameEl.value.trim(), p = parishEl.value;
      if(n || p) lsSet(K_DETAILS, JSON.stringify({ name:n, parish:p }));
    }, true);
    /* after a report is sent the page empties the form; put the name and parish straight back */
    form.addEventListener('reset', function(){ setTimeout(fill, 0); });
    fill();
  }

  /* ================= 7b. Warning alerts and installing the app =================
     One copy of the code, used by Settings on every page and by the two bars on Live Ops (the bars keep their
     look; their old code in index.html has gone). ALERT ME asks for notification permission, makes a push
     subscription for this device and saves it to the Google Sheet through the Apps Script; a GitHub Action then
     pushes to every saved device when Jersey Met issues a new or upgraded warning. Nothing shows until
     data/push-config.json (the public VAPID key) has loaded.
     Awkward cases: iPhone/iPad only allow web push from the home-screen app (iOS 16.4+); Facebook's in-app
     browser can't subscribe; blocked notifications have to be allowed again in the browser or phone settings. */
  var UA = navigator.userAgent;
  var IS_IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var IS_ANDROID = /Android/i.test(UA);
  var IN_FACEBOOK = /FBAN|FBAV|FB_IAB|FBIOS|Instagram/i.test(UA);      /* Facebook's built-in browser can't install apps or take alerts */
  var CAN_PUSH = typeof Promise !== 'undefined' && ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
  var K_RESAVED = 'jwc-alert-saved';   /* when this device's alert subscription was last re-sent to the sheet */
  function standalone(){ return !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true); }
  function deviceAnchor(){ return IS_IOS ? 'iphone' : IS_ANDROID ? 'android' : /Mac/.test(UA) ? 'mac' : /Windows/i.test(UA) ? 'windows' : ''; }

  var AL = { state:'', busy:'', note:'', key:'' }, alertListeners = [];
  /* state: '' (not loaded yet) | on | off | facebook | ios-install | denied | unconfirmed | unsupported
     busy:  '' | on | off | test | retry      note: a message that replaces the usual text after something happens
     open:  true asks the Live Ops bar to open its details, false to close them */
  function alertChanged(open){ for(var i = 0; i < alertListeners.length; i++){ try{ alertListeners[i](open); }catch(e){} } }
  var GOV_LINK = '<a href="https://www.gov.je/weather/jerseywarnings" target="_blank" rel="noopener">official Jersey Met warnings page</a>';
  var AL_ABOUT = 'The alert is automated; the warning itself is officially issued by Jersey Met &mdash; see the ' + GOV_LINK + '.';
  function fixTips(){
    if(IS_IOS) return 'iPhone/iPad: <b>Settings</b> \u2192 <b>Notifications</b> \u2192 <b>JWC Weather</b> \u2192 Allow Notifications, and check Focus / Do Not Disturb is off.';
    if(IS_ANDROID) return 'Android: phone <b>Settings</b> \u2192 <b>Apps</b> \u2192 <b>Chrome</b> \u2192 <b>Notifications</b> must be on, and <b>Battery</b> \u2192 Chrome \u2192 <b>Unrestricted</b>. Some phones also have a power saver (e.g. &ldquo;DuraSpeed&rdquo; or &ldquo;background app management&rdquo;) that must allow Chrome.';
    if(/Mac/.test(UA)) return 'Mac: <b>System Settings</b> \u2192 <b>Notifications</b> \u2192 your browser \u2192 Allow, and check Focus is off.';
    return 'Windows: <b>Settings</b> \u2192 <b>System</b> \u2192 <b>Notifications</b>: Do not disturb off and your browser switched on. Notifications only arrive while the browser is running.';
  }
  function failText(e){
    return '<b>Sorry, that didn&rsquo;t work</b> &mdash; this device couldn&rsquo;t reach our server (' + esc(e && e.message ? e.message : 'unknown error') +
      '). Check your internet connection, turn off any VPN or ad-blocker for a moment, then try again.';
  }
  /* what each state says: colour, the Live Ops bar's one-line summary, the Settings status, the main button, the details */
  function alertInfo(st){
    var s = {
      on:          ['on', '<b>ALERTS ON</b><span class="alert-dim"> &middot; this device</span>', 'ON FOR THIS DEVICE', '',
                    'You&rsquo;ll get a notification when Jersey Met issues a <b>new</b> warning or <b>upgrades</b> one (not for warnings already in force). ' + AL_ABOUT],
      off:         ['off', '<b>WARNING ALERTS</b><span class="alert-dim"> &middot; get notified of Jersey Met warnings</span>', 'OFF ON THIS DEVICE', 'ALERT ME',
                    'Tap ALERT ME to get a notification on this device whenever Jersey Met issues a new weather warning or upgrades one. ' + AL_ABOUT],
      facebook:    ['off', '<b>WARNING ALERTS</b><span class="alert-dim"> &middot; open in your browser to switch on</span>', 'OPEN IN YOUR BROWSER TO SWITCH ON', '',
                    'Alerts can&rsquo;t be switched on inside Facebook&rsquo;s browser. ' + (IS_IOS
                      ? 'Tap <b>\u2022\u2022\u2022</b> (top right), choose <b>Open in external browser</b>, then tap ALERT ME there.'
                      : 'Tap <b>\u22EE</b> (top right), choose <b>Open in Chrome</b>, then tap ALERT ME there.')],
      'ios-install': ['off', '<b>WARNING ALERTS</b><span class="alert-dim"> &middot; add to Home Screen first</span>', 'ADD TO HOME SCREEN FIRST', '',
                    'On iPhone and iPad, alerts only work from the home-screen app: tap <b>Share</b> (\u2191), then <b>Add to Home Screen</b>, open the app and tap ALERT ME there (needs iOS 16.4 or newer).'],
      denied:      ['bad', '<b>ALERTS BLOCKED</b><span class="alert-dim"> &middot; tap to fix</span>', 'BLOCKED ON THIS DEVICE', 'ALERT ME',
                    'Notifications are blocked for this site, so alerts can&rsquo;t be sent. To allow them: ' + (standalone() && IS_IOS
                      ? 'open iPhone <b>Settings</b> \u2192 <b>Notifications</b> \u2192 <b>JWC Weather</b> and switch them on, then tap ALERT ME.'
                      : IS_ANDROID
                      ? 'tap the <b>lock</b> (or tune) icon next to the address, then <b>Permissions</b> \u2192 <b>Notifications</b> \u2192 Allow, then tap ALERT ME.'
                      : 'click the <b>lock</b> (or tune) icon next to the address, set <b>Notifications</b> to Allow, then tap ALERT ME.')],
      unconfirmed: ['off', '<b>ALERTS ON?</b><span class="alert-dim"> &middot; not confirmed &middot; tap RETRY</span>', 'ON, BUT NOT CONFIRMED', 'RETRY',
                    'This device has alerts switched on, but it couldn&rsquo;t reach our server to add itself to the alert list, so alerts may not arrive yet. Check your internet connection, turn off any VPN or ad-blocker for a moment, then tap RETRY.'],
      unsupported: ['off', '<b>WARNING ALERTS</b><span class="alert-dim"> &middot; not available in this browser</span>', 'NOT AVAILABLE IN THIS BROWSER', '',
                    'This browser can&rsquo;t receive notifications. Chrome, Edge or Firefox on a phone or computer can.']
    }[st];
    return s ? { tone:s[0], sum:s[1], status:s[2], btn:s[3], text:s[4] } : null;
  }

  function b64ToBytes(b64){
    var pad = '===='.slice(0, (4 - b64.length % 4) % 4);
    var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(raw.length);
    for(var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  /* the site's service worker (sw.js), which every page registers; gives up rather than waiting for ever */
  function swReady(ms){
    return new Promise(function(resolve, reject){
      var t = setTimeout(function(){ reject(new Error('the site\u2019s background helper didn\u2019t start')); }, ms);
      navigator.serviceWorker.ready.then(function(r){ clearTimeout(t); resolve(r); }, function(e){ clearTimeout(t); reject(e); });
    });
  }
  function currentSub(ms){ return swReady(ms).then(function(reg){ return reg.pushManager.getSubscription(); }); }
  function localNote(title, body, tag){
    return swReady(10000).then(function(reg){ return reg.showNotification(title, { body:body, icon:'icons/icon-192.png', badge:'icons/icon-192.png', tag:tag }); });
  }
  /* works with both the old (callback) and new (promise) way browsers ask for permission */
  function askPermission(){
    return new Promise(function(resolve){
      var p = Notification.requestPermission(function(r){ resolve(r); });
      if(p && p.then) p.then(resolve, function(){ resolve('default'); });
    });
  }
  /* Saves this device's subscription to the alert list. Tries twice normally; then once more without following
     Google's redirect - the script has already saved the subscription by the time it redirects, and the redirect
     is the step most often blocked (VPNs, ad-blockers, Safari privacy settings). */
  function saveSub(sub){
    var body = JSON.stringify({ action:'subscribe', subscription:sub.toJSON(), ua:UA, standalone:standalone(), page:location.pathname, owner:(location.hash === '#admin') });
    var lastErr = null;
    function attempt(i){
      return pageFetch.call(window, API_URL, { method:'POST', body:body }).then(function(res){ return res.json(); }).then(function(out){
        if(out && out.status === 'ok') return true;
        var err = new Error((out && out.message) || 'server said no'); err.server = true; throw err;
      }).then(null, function(e){
        if(e && e.server) throw e;                  /* the server answered and refused - retrying won't help */
        lastErr = e;
        return sleep(1500).then(function(){ return i < 1 ? attempt(i + 1) : lastTry(); });
      });
    }
    function lastTry(){
      return pageFetch.call(window, API_URL, { method:'POST', body:body, redirect:'manual' }).then(function(r){
        if(r.type === 'opaqueredirect' || r.ok) return true;
        throw lastErr || new Error('could not reach the server');
      }, function(e){ throw lastErr || e || new Error('could not reach the server'); });
    }
    return attempt(0).then(function(ok){ lsSet(K_RESAVED, JSON.stringify({ e:sub.endpoint, t:Date.now() })); return ok; });
  }
  /* An existing subscription is re-sent now and then, so the sheet always has it and its "last seen" stays fresh
     (and it is marked as the owner's when the page is opened with #admin). At most every 12 hours per device,
     now that every page does this; if it fails, say so honestly. */
  function resave(sub){
    var last = {};
    try{ last = JSON.parse(lsGet(K_RESAVED) || '{}') || {}; }catch(e){}
    if(location.hash !== '#admin' && last.e === sub.endpoint && Date.now() - (Number(last.t) || 0) < 12 * 3600000) return;
    saveSub(sub).then(null, function(e){
      try{ console.warn('alert re-save failed', e); }catch(x){}
      if(AL.state === 'on'){ AL.state = 'unconfirmed'; AL.note = ''; alertChanged(); }
    });
  }
  function alertInit(){
    if(typeof Promise === 'undefined' || typeof window.fetch !== 'function') return;
    /* through the Systems check, as before ("Warning alerts set-up") */
    window.fetch('data/push-config.json?t=' + Math.floor(Date.now() / 600000), { cache:'no-store' }).then(function(r){
      if(!r.ok) throw new Error('no push-config');
      return r.json();
    }).then(function(cfg){
      AL.key = (cfg && cfg.publicKey) || '';
      if(!AL.key) return;                           /* alerts not switched on for the site - keep everything hidden */
      if(IN_FACEBOOK && (IS_IOS || IS_ANDROID)) AL.state = 'facebook';
      else if(!CAN_PUSH) AL.state = (IS_IOS && !standalone()) ? 'ios-install' : 'unsupported';
      else if(Notification.permission === 'denied') AL.state = 'denied';
      else{
        /* normally answers in a moment; if the background helper is slow, show OFF for now and correct it later */
        var settled = false;
        var t = setTimeout(function(){ if(!settled && !AL.state){ AL.state = 'off'; alertChanged(); } }, 8000);
        navigator.serviceWorker.ready.then(function(reg){ return reg.pushManager.getSubscription(); }).then(function(sub){
          settled = true; clearTimeout(t);
          if(AL.busy) return;
          AL.state = sub ? 'on' : 'off'; alertChanged();
          if(sub) resave(sub);
        }, function(){ settled = true; clearTimeout(t); if(!AL.busy){ AL.state = 'off'; alertChanged(); } });
        return;
      }
      alertChanged();
    }).then(null, function(){});
  }
  function alertSubscribe(){
    if(AL.busy || !CAN_PUSH || !AL.key) return;
    AL.busy = 'on'; AL.note = ''; alertChanged();
    var STOP = {};
    askPermission().then(function(perm){         /* asked straight away, while the tap still counts (iPhone needs that) */
      if(perm !== 'granted'){
        AL.busy = ''; AL.state = (perm === 'denied') ? 'denied' : 'off'; AL.note = '';
        alertChanged(AL.state === 'denied' ? true : undefined);
        throw STOP;
      }
      return swReady(20000);
    }).then(function(reg){
      var keyBytes = b64ToBytes(AL.key);
      return reg.pushManager.getSubscription().then(function(sub){
        /* a subscription made with a different key is useless to the sender - replace it */
        if(sub && sub.options && sub.options.applicationServerKey){
          var have = new Uint8Array(sub.options.applicationServerKey), same = have.length === keyBytes.length;
          for(var i = 0; same && i < have.length; i++) same = have[i] === keyBytes[i];
          if(!same) return sub.unsubscribe().then(function(){ return null; });
        }
        return sub;
      }).then(function(sub){ return sub || reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:keyBytes }); });
    }).then(function(sub){
      return saveSub(sub);
    }).then(function(){
      AL.busy = ''; AL.state = 'on'; AL.note = ''; alertChanged(false);
      return localNote('Jersey Weather Chat', 'Warning alerts are ON for this device. You\u2019ll get a notification like this when Jersey Met issues a new or upgraded warning.', 'jwc-welcome')
        .then(null, function(){ AL.note = 'Alerts are <b>ON</b>, but this device blocked a test notification. Check: <span class="fix">' + fixTips() + '</span>'; alertChanged(true); });
    }, function(e){
      if(e === STOP) return;
      try{ console.error('alert subscribe failed', e); }catch(x){}
      return currentSub(8000).then(null, function(){ return null; }).then(function(sub){
        AL.busy = ''; AL.state = sub ? 'unconfirmed' : 'off';   /* the phone may have a push address that just didn't reach the list */
        AL.note = failText(e); alertChanged(true);
      });
    });
  }
  function alertRetry(){
    if(AL.busy) return;
    AL.busy = 'retry'; alertChanged();
    currentSub(10000).then(function(sub){
      if(!sub){ AL.state = 'off'; AL.note = ''; return undefined; }
      return saveSub(sub).then(function(){ AL.state = 'on'; AL.note = 'Done &mdash; this device is on the alert list. Tap SEND A TEST to check notifications show.'; return true; });
    }).then(function(open){ AL.busy = ''; alertChanged(open); }, function(e){
      AL.busy = ''; AL.state = 'unconfirmed'; AL.note = failText(e); alertChanged(true);
    });
  }
  function alertOff(){
    if(AL.busy) return;
    AL.busy = 'off'; alertChanged();
    currentSub(10000).then(function(sub){
      if(!sub) return undefined;
      return pageFetch.call(window, API_URL, { method:'POST', body:JSON.stringify({ action:'unsubscribe', endpoint:sub.endpoint }) })
        .then(null, function(){}).then(function(){ return sub.unsubscribe(); });
    }).then(null, function(e){ try{ console.error('alert unsubscribe failed', e); }catch(x){} }).then(function(){
      lsDel(K_RESAVED);
      AL.busy = ''; AL.state = 'off';
      AL.note = 'Warning alerts are <b>off</b> for this device. Tap ALERT ME any time to switch them back on.';
      alertChanged(true);
    });
  }
  function alertTest(){
    if(AL.busy) return;
    AL.busy = 'test'; alertChanged();
    localNote('Jersey Weather Chat: TEST', 'If you can see this, warning alerts will show on this device.', 'jwc-local-test-' + Date.now()).then(function(){
      AL.note = 'Test sent. <b>Did a notification appear?</b> If yes, you&rsquo;re all set. If not, check: <span class="fix">' + fixTips() + '</span>';
    }, function(e){
      AL.note = '<b>This device blocked the test notification</b> (' + esc(e && e.message ? e.message : 'unknown') + '). Check: <span class="fix">' + fixTips() + '</span>';
    }).then(function(){ AL.busy = ''; alertChanged(true); });
  }
  function alertMain(){ if(AL.state === 'unconfirmed') alertRetry(); else alertSubscribe(); }

  /* the DISPLAY group in Settings (shown where displayAllowed(): everyone while DISPLAY_FOR_EVERYONE is true, see section 1b) */
  function lookHelp(c){
    if(c === 'light') return 'Easier to read outdoors and in bright rooms. Maps and live screens stay dark.';
    if(c === 'auto') return 'Follows your phone or computer\u2019s own light/dark setting. It is set to <b>' + (deviceDark() ? 'dark' : 'light') + '</b> right now.';
    if(c === 'sun'){
      var s = sunTimes(new Date()), f = function(d){ try{ return d.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit', timeZone:'Europe/London' }); }catch(e){ return d.toTimeString().slice(0, 5); } };
      return 'Light from sunrise to sunset in Jersey, dark after that. Today it is light from <b>' + f(s.rise) + '</b> to <b>' + f(s.set) + '</b>.';
    }
    return 'The classic Live Ops look. Best at night and in dim rooms.';
  }
  function wireDisplayGroup(){
    var g = document.getElementById('jwcs-display'); if(!g) return;
    var help = document.getElementById('jwcs-look-help'), note = document.getElementById('jwcs-look-note'), calm = document.getElementById('jwcs-calm');
    var btns = g.querySelectorAll('[data-look]');
    function draw(){
      g.hidden = !displayAllowed();
      var c = themeChoice();
      for(var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-look') === c ? 'true' : 'false');
      help.innerHTML = lookHelp(c);
      note.hidden = pageHasLight() || c === 'dark';
      calm.setAttribute('aria-checked', calmOn() ? 'true' : 'false');
    }
    for(var i = 0; i < btns.length; i++){
      btns[i].addEventListener('click', function(){ lsSet(K_THEME, this.getAttribute('data-look')); applyDisplay(); });
    }
    calm.addEventListener('click', function(){ if(calmOn()) lsDel(K_CALM); else lsSet(K_CALM, '1'); applyDisplay(); });
    displayListeners.push(draw); draw();
  }

  /* the WARNING ALERTS group in Settings */
  function wireAlertGroup(){
    var g = document.getElementById('jwcs-alerts'); if(!g) return;
    var st = document.getElementById('jwcs-al-status'), tx = document.getElementById('jwcs-al-text');
    var on = document.getElementById('jwcs-al-on'), te = document.getElementById('jwcs-al-test'), off = document.getElementById('jwcs-al-off');
    var help = document.getElementById('jwcs-al-help'), log = document.getElementById('jwcs-al-log');
    if(help) help.href = 'alerts-help.html#' + deviceAnchor();
    /* on Live Ops the "Latest alerts sent" panel is on this page: close Settings so it can be seen */
    if(log) log.addEventListener('click', function(){ if(thisPage() === 'index.html') close(); });
    function draw(){
      var s = alertInfo(AL.state);
      g.hidden = !s; if(!s) return;
      var busyMain = AL.busy === 'on' || AL.busy === 'retry', extra = AL.state === 'on' || AL.state === 'unconfirmed';
      st.className = 'jwcs-status ' + s.tone;
      st.querySelector('b').textContent = AL.busy === 'on' ? 'SWITCHING ON\u2026' : s.status;
      tx.innerHTML = AL.note || s.text;
      on.hidden = !s.btn && !busyMain; on.textContent = busyMain ? 'WORKING\u2026' : s.btn; on.disabled = !!AL.busy;
      te.hidden = off.hidden = !extra; te.disabled = off.disabled = !!AL.busy;
      te.textContent = AL.busy === 'test' ? 'SENDING\u2026' : 'SEND A TEST';
      off.textContent = AL.busy === 'off' ? 'WORKING\u2026' : 'TURN OFF';
    }
    on.addEventListener('click', alertMain);
    te.addEventListener('click', alertTest);
    off.addEventListener('click', alertOff);
    alertListeners.push(draw); draw();
  }
  /* the slim warning-alerts bar on Live Ops (index.html keeps its markup and look) */
  function wireAlertStrip(){
    var strip = document.getElementById('alertBar'); if(!strip) return;
    var head = document.getElementById('alertBarHead'), sum = document.getElementById('alertBarSum'), more = document.getElementById('alertBarMore');
    var txt = document.getElementById('alertBarText'), btn = document.getElementById('alertBarBtn');
    var tbtn = document.getElementById('alertBarTest'), obtn = document.getElementById('alertBarOff'), help = document.getElementById('alertBarHelp');
    if(!head || !sum || !more || !txt || !btn || !tbtn || !obtn) return;
    if(help) help.href = 'alerts-help.html#' + deviceAnchor();
    function setOpen(o){ more.hidden = !o; head.setAttribute('aria-expanded', o ? 'true' : 'false'); strip.classList.toggle('is-open', o); }
    function draw(open){
      var s = alertInfo(AL.state);
      if(!s){ strip.hidden = true; return; }
      var busyMain = AL.busy === 'on' || AL.busy === 'retry', extra = AL.state === 'on' || AL.state === 'unconfirmed';
      strip.classList.remove('is-on', 'is-off', 'is-bad');
      strip.classList.add('is-' + s.tone);
      sum.innerHTML = AL.busy === 'on' ? '<b>SWITCHING ON\u2026</b>' : s.sum;
      btn.hidden = !s.btn && !busyMain; btn.textContent = busyMain ? 'WORKING\u2026' : s.btn; btn.disabled = !!AL.busy;
      tbtn.hidden = obtn.hidden = !extra; tbtn.disabled = obtn.disabled = !!AL.busy;
      tbtn.textContent = AL.busy === 'test' ? 'SENDING\u2026' : 'SEND A TEST';
      obtn.textContent = AL.busy === 'off' ? 'WORKING\u2026' : 'TURN OFF';
      txt.innerHTML = AL.note || s.text;
      strip.hidden = false;
      if(open === true || open === false) setOpen(open);
    }
    head.addEventListener('click', function(){ setOpen(more.hidden); });
    btn.addEventListener('click', alertMain);
    tbtn.addEventListener('click', alertTest);
    obtn.addEventListener('click', alertOff);
    alertListeners.push(draw); draw();
  }

  /* ---------- installing the app ----------
     Chrome and Edge (Android, Windows, Mac) offer an install prompt once someone has used the site for a little
     while: the INSTALL button opens it. iPhone/iPad: Share > Add to Home Screen. Inside the installed app this
     says so instead. Facebook's in-app browser can't install anything. */
  var INST = { mode:'', deferred:null }, instListeners = [];
  function instChanged(){ for(var i = 0; i < instListeners.length; i++){ try{ instListeners[i](); }catch(e){} } }
  (function(){
    if(standalone()){ INST.mode = 'installed'; return; }
    window.addEventListener('beforeinstallprompt', function(e){ e.preventDefault(); INST.deferred = e; INST.mode = 'prompt'; instChanged(); });
    window.addEventListener('appinstalled', function(){ INST.deferred = null; INST.mode = 'installed-now'; instChanged(); });
    if(IN_FACEBOOK && (IS_IOS || IS_ANDROID)) INST.mode = 'facebook';
    else if(IS_IOS) INST.mode = 'ios';
    else if(IS_ANDROID) setTimeout(function(){ if(!INST.deferred && !INST.mode){ INST.mode = 'android'; instChanged(); } }, 3000);
    else INST.mode = 'computer';
  })();
  function instHow(m){
    if(m === 'facebook') return IS_IOS
      ? 'Facebook can\u2019t install apps. Tap <b>\u2022\u2022\u2022</b> (top right), choose <b>Open in external browser</b>, then in Safari tap <b>Share</b> \u2192 <b>Add to Home Screen</b>.'
      : 'Facebook can\u2019t install apps. Tap <b>\u22EE</b> (top right), choose <b>Open in Chrome</b>, then tap <b>\u22EE</b> \u2192 <b>Add to Home screen</b> \u2192 <b>Install</b>.';
    if(m === 'ios') return 'Tap the <b>Share</b> button (the square with an arrow, \u2191) at the bottom of the screen, then <b>Add to Home Screen</b>.';
    if(m === 'android') return 'Tap Chrome\u2019s <b>\u22EE</b> menu (top right), then <b>Add to Home screen</b> (or <b>Install app</b>) and choose <b>Install</b> \u2014 not \u201CCreate shortcut\u201D.';
    return 'In <b>Chrome</b> or <b>Edge</b>, click the install icon at the right-hand end of the address bar, or open the browser menu and choose <b>Install</b>. On a Mac in <b>Safari</b>: <b>File</b> \u2192 <b>Add to Dock</b>.';
  }
  function instPrompt(){
    var d = INST.deferred;
    if(!d) return Promise.resolve('none');
    INST.deferred = null;
    var fallback = IS_ANDROID ? 'android' : 'computer';
    try{ d.prompt(); }catch(e){ INST.mode = fallback; instChanged(); return Promise.resolve('error'); }
    return d.userChoice.then(function(c){
      var out = (c && c.outcome) || '';
      if(INST.mode !== 'installed-now') INST.mode = out === 'accepted' ? 'installed-now' : fallback;
      instChanged(); return out;
    }, function(){ INST.mode = fallback; instChanged(); return 'error'; });
  }
  /* the install row in Settings > APP */
  function wireInstallRow(){
    var lbl = document.getElementById('jwcs-inst-lbl'), tx = document.getElementById('jwcs-inst-text'), b = document.getElementById('jwcs-inst-btn');
    if(!lbl || !tx || !b) return;
    var how = false, DEF = 'Opens full-screen from your home screen, like any other app. No app store needed.';
    function draw(){
      var m = INST.mode || (IS_ANDROID ? 'android' : 'computer');
      if(m === 'installed' || m === 'installed-now'){
        lbl.textContent = m === 'installed' ? 'You\u2019re using the app' : 'App installed';
        tx.textContent = m === 'installed' ? 'Jersey Weather Chat is installed on this device. Choose the page it opens on below.' : 'Open it from your home screen or app list.';
        b.hidden = true; return;
      }
      if(m === 'prompt') how = false;
      lbl.textContent = 'Install Jersey Weather Chat';
      if(how){ tx.innerHTML = instHow(m); b.hidden = true; return; }
      tx.textContent = DEF;
      b.hidden = false; b.disabled = false; b.textContent = m === 'prompt' ? 'INSTALL' : 'HOW?';
    }
    b.addEventListener('click', function(){
      if(INST.mode === 'prompt'){ b.disabled = true; instPrompt().then(draw, draw); return; }
      how = true; draw();
    });
    instListeners.push(draw); draw();
  }
  /* the "Get the app" bar on Live Ops: hidden in the app, on computers without an install offer,
     and for 30 days after someone taps its cross */
  function wireAppStrip(){
    var strip = document.getElementById('appBar'); if(!strip) return;
    var btn = document.getElementById('appBarInstall'), txt = document.getElementById('appBarText'), x = document.getElementById('appBarDismiss');
    if(!btn || !txt) return;
    var gone = false, how = false;
    try{ gone = (Date.now() - Number(lsGet('jwcAppDismissed') || 0)) < 30 * 86400000; }catch(e){}
    function draw(){
      var m = INST.mode;
      if(gone || !m || m === 'installed' || m === 'installed-now' || m === 'computer'){ strip.hidden = true; return; }
      if(how) return;                               /* leave the instructions on screen */
      btn.hidden = false; btn.textContent = m === 'prompt' ? 'INSTALL' : 'HOW?';
      strip.hidden = false;
    }
    btn.addEventListener('click', function(){
      if(INST.mode === 'prompt'){ instPrompt().then(function(){ gone = true; draw(); }); return; }
      txt.innerHTML = instHow(INST.mode); btn.hidden = true; how = true;
    });
    if(x) x.addEventListener('click', function(){ gone = true; strip.hidden = true; lsSet('jwcAppDismissed', String(Date.now())); });
    instListeners.push(draw); draw();
  }

  /* ================= 7c. Search: look through the whole site from the panel =================
     The list it searches is data/search-index.json (one line per panel; Claude keeps it up to date when a panel or page is
     added). On top of that it searches the written recaps (word for word) and, on the Storm Reports page, the live reports.
     Choosing a result on another page goes there and scrolls to the panel, which pulses for a moment so it is easy to spot.
     Nothing the visitor types leaves the device. If anything here fails, Settings and the tab bar carry on as before. */
  var SEARCH_URL = 'data/search-index.json', K_JUMP = 'jwc-jump';
  var SX = { state:'idle', entries:[], pages:{}, recaps:null, recapState:'idle', items:[], showAll:{}, back:false, q:'' };
  var sxInput = null, sxClear = null, sxOut = null, sxTimer = null;
  var SX_STOP = { the:1, a:1, an:1, of:1, in:1, on:1, at:1, is:1, it:1, to:1, for:1, and:1, my:1, me:1, what:1, whats:1, how:1, will:1,
                  there:1, be:1, do:1, does:1, are:1, can:1, i:1, we:1, you:1, show:1, find:1, where:1, when:1, with:1 };
  var SX_CHIPS = ['tide times', 'aurora tonight', 'rainfall radar', 'wind gusts', 'storm recap', 'hail report'];
  var SX_PER_GROUP = 4;

  function sxPf(){ return (typeof pageFetch === 'function') ? pageFetch : window.fetch; }
  /* lower case, no accents or apostrophes, anything else becomes a single space */
  function sxNorm(s){
    s = String(s == null ? '' : s);
    try{ if(s.normalize) s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); }catch(e){}
    return s.toLowerCase().replace(/['‘’“”]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, '');
  }
  /* a word and its plain forms: "flooding" also looks for "flood", "gusts" for "gust" */
  function sxVariants(t){
    var v = [t];
    if(t.length >= 4){
      if(/ing$/.test(t) && t.length > 5) v.push(t.slice(0, -3));
      if(/ies$/.test(t)) v.push(t.slice(0, -3) + 'y');
      if(/es$/.test(t)) v.push(t.slice(0, -2));
      if(/s$/.test(t)) v.push(t.slice(0, -1));
    }
    return v;
  }
  /* how well one word fits one piece of text: 4 whole word, 3 start of a word, 2 inside a word, 0 not at all */
  function sxField(norm, tok){
    if(!norm) return 0;
    var padded = ' ' + norm + ' ';
    if(padded.indexOf(' ' + tok + ' ') >= 0) return 4;
    if(padded.indexOf(' ' + tok) >= 0) return 3;
    if(tok.length >= 4 && norm.indexOf(tok) >= 0) return 2;
    return 0;
  }
  function sxTokScore(e, variants){
    var best = 0;
    for(var v = 0; v < variants.length; v++){
      var t = variants[v], a = sxField(e.tN, t);
      if(a) best = Math.max(best, 10 + a * 3);
      a = sxField(e.kN, t); if(a) best = Math.max(best, 5 + a * 2);
      a = sxField(e.dN, t); if(a) best = Math.max(best, 2 + a);
      a = sxField(e.pN, t); if(a) best = Math.max(best, 1 + a);
    }
    return best;
  }
  function sxTokens(q){
    var raw = sxNorm(q).split(' '), keep = [], all = [], i;
    for(i = 0; i < raw.length; i++){ if(!raw[i]) continue; all.push(raw[i]); if(!SX_STOP[raw[i]]) keep.push(raw[i]); }
    return keep.length ? keep : all;
  }
  function sxPageName(p){ return (SX.pages && SX.pages[p]) || pageName(p) || p; }
  function sxTitleCase(s){
    return String(s || '').toLowerCase().replace(/(^|[\s—–(])([a-zà-ÿ])/g, function(m, a, b){ return a + b.toUpperCase(); });
  }
  function sxEscRe(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  /* the text with the words that were searched for picked out */
  function sxMark(text, toks){
    var src = String(text || '');
    if(!toks.length) return esc(src);
    var words = [], i, k;
    for(i = 0; i < toks.length; i++){ var vs = sxVariants(toks[i]); for(k = 0; k < vs.length; k++) words.push(sxEscRe(vs[k])); }
    words.sort(function(a, b){ return b.length - a.length; });
    var re; try{ re = new RegExp('(' + words.join('|') + ')', 'gi'); }catch(e){ return esc(src); }
    var out = '', last = 0, m;
    while((m = re.exec(src)) !== null){
      if(m[0].length === 0){ re.lastIndex++; continue; }
      out += esc(src.slice(last, m.index)) + '<mark class="jwcs-mark">' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    return out + esc(src.slice(last));
  }
  /* about 150 characters around the first place the words turn up */
  function sxSnippet(text, toks){
    var src = String(text || '').replace(/\s+/g, ' '), low = src.toLowerCase(), at = -1, i, vs, k;
    for(i = 0; i < toks.length && at < 0; i++){
      vs = sxVariants(toks[i]);
      for(k = 0; k < vs.length && at < 0; k++){ at = low.indexOf(vs[k]); }
    }
    if(at < 0) at = 0;
    var a = Math.max(0, at - 60), b = Math.min(src.length, at + 100);
    if(a > 0){ var sp = src.indexOf(' ', a); if(sp > -1 && sp < at) a = sp + 1; }
    if(b < src.length){ var sp2 = src.lastIndexOf(' ', b); if(sp2 > at) b = sp2; }
    return (a > 0 ? '…' : '') + src.slice(a, b) + (b < src.length ? '…' : '');
  }

  /* ---------- loading the list ---------- */
  function sxPrepare(list){
    var out = [];
    for(var i = 0; i < list.length; i++){
      var e = list[i] || {};
      if(!e.title) continue;
      if(!e.open && !e.page) continue;
      e.tN = sxNorm(e.title); e.dN = sxNorm(e.desc); e.kN = sxNorm(e.keywords);
      e.pN = e.open ? 'settings help' : sxNorm(sxPageName(e.page));
      e.n = out.length;
      out.push(e);
    }
    return out;
  }
  /* if the list can't be loaded the tabs are still searchable, so the box never just says "error" */
  function sxFallbackEntries(){
    var list = [];
    for(var i = 0; i < PAGES.length; i++) list.push({ page:PAGES[i][0], title:PAGES[i][1], desc:'Open this page', keywords:'' });
    return list;
  }
  function sxEnsureIndex(){
    if(SX.state !== 'idle') return;
    SX.state = 'loading';
    function done(){ try{ sxRun(); }catch(e){} }
    try{
      sxPf().call(window, SEARCH_URL, { cache:'no-cache' }).then(function(res){
        if(!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      }).then(function(j){
        var list = (j && Array.isArray(j.entries)) ? j.entries : [];
        if(!list.length) throw new Error('empty');
        SX.pages = (j.pages && typeof j.pages === 'object') ? j.pages : {};
        SX.entries = sxPrepare(list);
        SX.state = 'ok';
      }).catch(function(){
        SX.state = 'fail';
        SX.entries = sxPrepare(sxFallbackEntries());
      }).then(done);
    }catch(e){ SX.state = 'fail'; SX.entries = sxPrepare(sxFallbackEntries()); done(); }
  }
  /* reads the RECAPS list out of the Storm Reports page's own text: the array of recaps is found by counting brackets
     (skipping anything inside quotes or comments) and then read as data */
  function sxParseRecaps(src){
    var m = /(?:const|let|var)\s+RECAPS\s*=\s*\[/.exec(src);
    if(!m) return null;
    var start = m.index + m[0].length - 1, depth = 0, q = '', n = src.length, i, c;
    for(i = start; i < n; i++){
      c = src.charAt(i);
      if(q){ if(c === '\\') i++; else if(c === q) q = ''; continue; }
      if(c === '/' && src.charAt(i + 1) === '/'){ while(i < n && src.charAt(i) !== '\n') i++; continue; }
      if(c === '/' && src.charAt(i + 1) === '*'){ i = src.indexOf('*/', i + 2); if(i < 0) return null; i++; continue; }
      if(c === '\'' || c === '"' || c === '`'){ q = c; continue; }
      if(c === '[') depth++;
      else if(c === ']'){ depth--; if(depth === 0) break; }
    }
    if(depth !== 0) return null;
    var list = (new Function('return ' + src.slice(start, i + 1)))();
    return Array.isArray(list) ? list : null;
  }
  function sxLoadRecaps(){
    if(SX.recapState !== 'idle') return;
    if(thisPage() === 'jersey-storm-reports.html'){ SX.recapState = 'local'; return; }   /* that page already holds them */
    SX.recapState = 'loading';
    try{
      sxPf().call(window, 'jersey-storm-reports.html', { cache:'no-cache' }).then(function(res){
        if(!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      }).then(function(t){
        SX.recaps = sxParseRecaps(t);
        SX.recapState = SX.recaps ? 'ok' : 'fail';
      }).catch(function(){ SX.recapState = 'fail'; }).then(function(){ try{ sxRun(); }catch(e){} });
    }catch(e){ SX.recapState = 'fail'; }
  }
  function sxRecapList(){
    try{ if(typeof RECAPS !== 'undefined' && RECAPS && RECAPS.length) return RECAPS; }catch(e){}
    return SX.recaps || [];
  }
  function sxLiveReports(){
    try{ if(typeof cachedReports !== 'undefined' && cachedReports && cachedReports.length) return cachedReports; }catch(e){}
    return [];
  }

  /* ---------- finding matches ---------- */
  function sxSearch(q){
    var toks = sxTokens(q), vars = [], i, j;
    for(i = 0; i < toks.length; i++) vars.push(sxVariants(toks[i]));
    var phrase = toks.join(' '), full = [], part = [], items = [];
    for(i = 0; i < SX.entries.length; i++){
      var e = SX.entries[i], tot = 0, hit = 0;
      for(j = 0; j < toks.length; j++){ var s = sxTokScore(e, vars[j]); if(s){ hit++; tot += s; } }
      if(!hit) continue;
      if(hit === toks.length){
        if(e.tN.indexOf(phrase) >= 0) tot += 12; else if(e.kN.indexOf(phrase) >= 0) tot += 5;
        full.push({ e:e, s:tot });
      } else part.push({ e:e, s:tot, m:hit });
    }
    function fromEntry(r, partial){
      var e = r.e;
      return { group: e.open ? '_open' : e.page, title:e.title, desc:e.desc || '', page:e.page || '', open:e.open || '',
               jump:{ id:e.id || '', find:e.find || '' }, href: e.open ? '#' : (e.page + (e.id ? '#' + e.id : '')),
               s:r.s + (partial ? 0 : 20), n:e.n, partial:!!partial, snip:false };
    }
    for(i = 0; i < full.length; i++) items.push(fromEntry(full[i], false));

    /* the written recaps, word for word */
    var recaps = sxRecapList(), page = 'jersey-storm-reports.html';
    for(i = 0; i < recaps.length; i++){
      var r = recaps[i] || {}, body = (r.body || []).join(' '), hay = sxNorm((r.title || '') + ' ' + (r.period || '') + ' ' + body), tN = sxNorm(r.title), ok = true, sc = 0;
      for(j = 0; j < toks.length && ok; j++){
        var found = false;
        for(var v = 0; v < vars[j].length; v++){ if((' ' + hay).indexOf(' ' + vars[j][v]) >= 0 || (vars[j][v].length >= 4 && hay.indexOf(vars[j][v]) >= 0)){ found = true; break; } }
        if(!found) ok = false; else sc += (tN.indexOf(toks[j]) >= 0) ? 6 : 3;
      }
      if(!ok) continue;
      /* the paragraph that mentions the words most is the one shown */
      var bestP = '', bestN = -1, paras = (r.body || []);
      for(j = 0; j < paras.length; j++){
        var pn = sxNorm(paras[j]), cnt = 0;
        for(var t2 = 0; t2 < toks.length; t2++){ if(pn.indexOf(toks[t2]) >= 0) cnt++; }
        if(cnt > bestN){ bestN = cnt; bestP = paras[j]; }
      }
      items.push({ group:page, title:(r.type === 'event' ? 'Storm recap: ' : 'Monthly recap: ') + sxTitleCase(String(r.title || '').replace(/^(monthly recap|storm recap)\s*[—–-]\s*/i, '')),
                   desc: sxSnippet(bestP || r.period || '', toks), page:page, open:'', jump:{ id: r.id ? 'recap-' + r.id : 'recaps', find:'' },
                   href: page + '#' + (r.id ? 'recap-' + r.id : 'recaps'), s: 24 + sc, n: 9000 + i, partial:false, snip:true });
    }

    /* the live reports from islanders (only on the Storm Reports page, where they are already loaded) */
    var live = sxLiveReports();
    for(i = 0; i < live.length; i++){
      var lr = live[i] || {}, lh = sxNorm([lr.type, lr.parish, lr.description, lr.severity, lr.reporter].join(' ')), lok = true, ls = 0;
      for(j = 0; j < toks.length && lok; j++){
        var lf = false;
        for(var v2 = 0; v2 < vars[j].length; v2++){ if((' ' + lh).indexOf(' ' + vars[j][v2]) >= 0 || (vars[j][v2].length >= 4 && lh.indexOf(vars[j][v2]) >= 0)){ lf = true; break; } }
        if(!lf) lok = false; else ls += 2;
      }
      if(!lok) continue;
      items.push({ group:'_live', title:(lr.type === 'Observation' ? 'Weather observation' : String(lr.type || 'Report')) + ' — ' + String(lr.parish || ''),
                   desc: sxSnippet(lr.description || '', toks), page:'jersey-storm-reports.html', open:'', jump:{ id:'report-map', find:'' },
                   href:'jersey-storm-reports.html#report-map', s: 10 + ls, n: 20000 + i, partial:false, snip:true });
    }

    var note = '';
    if(!items.length && part.length){
      part.sort(function(a, b){ return (b.m - a.m) || (b.s - a.s) || (a.e.n - b.e.n); });
      for(i = 0; i < part.length && i < 8; i++) items.push(fromEntry(part[i], true));
      note = 'partial';
    }
    return { items:items, toks:toks, note:note };
  }

  /* ---------- showing them ---------- */
  function sxGroupName(k){ return k === '_open' ? 'SETTINGS & HELP' : k === '_live' ? 'LIVE STORM REPORTS' : sxPageName(k).toUpperCase(); }
  function sxRender(res, q){
    var items = res.items, toks = res.toks, groups = {}, order = [], i;
    SX.items = items;
    for(i = 0; i < items.length; i++){
      var g = items[i].group;
      if(!groups[g]){ groups[g] = { key:g, list:[], best:0 }; order.push(groups[g]); }
      groups[g].list.push(items[i]);
      if(items[i].s > groups[g].best) groups[g].best = items[i].s;
    }
    order.sort(function(a, b){
      var ra = a.key === '_open' ? 1 : 0, rb = b.key === '_open' ? 1 : 0;
      return (ra - rb) || (b.best - a.best);
    });
    var h = '';
    if(!items.length){
      h = '<p class="jwcs-note">Nothing found for <b>' + esc(q) + '</b>. Try a simpler word (for example <b>rain</b>, <b>tide</b>, <b>wind</b> or <b>aurora</b>), or a different spelling.</p>' + sxChips('Or try');
    } else {
      h = '<p class="jwcs-desc jwcs-sx-sum">' + (res.note === 'partial' ? 'No page has all of those words. Showing the closest matches.' :
          items.length + (items.length === 1 ? ' result' : ' results') + (order.length > 1 ? ' in ' + order.length + ' places' : '')) + '</p>';
      for(var gi = 0; gi < order.length; gi++){
        var grp = order[gi];
        grp.list.sort(function(a, b){ return (b.s - a.s) || (a.n - b.n); });
        var limit = SX.showAll[grp.key] ? grp.list.length : SX_PER_GROUP;
        h += '<div class="jwcs-group jwcs-sx-group"><div class="jwcs-ghead"><h3>' + esc(sxGroupName(grp.key)) + '</h3><span class="jwcs-bar"></span><span class="jwcs-sx-count">' + grp.list.length + '</span></div>';
        for(i = 0; i < grp.list.length && i < limit; i++){
          var it = grp.list[i], idx = items.indexOf(it);
          h += '<a class="jwcs-nav jwcs-hit' + (i === 0 ? ' first' : '') + '" href="' + esc(it.href) + '" data-sx="' + idx + '"><span><b>' + sxMark(it.title, toks) + '</b>' +
               (it.desc ? '<small>' + sxMark(it.desc, toks) + '</small>' : '') + '</span>' + CHEV + '</a>';
        }
        if(grp.list.length > limit) h += '<button type="button" class="jwcs-btn ghost jwcs-sx-more" data-sx-more="' + esc(grp.key) + '">SHOW ' + (grp.list.length - limit) + ' MORE</button>';
        h += '</div>';
      }
    }
    sxOut.innerHTML = h;
  }
  function sxChips(label){
    var h = '<div class="jwcs-sx-try"><span class="jwcs-label">' + esc(label) + '</span><div class="jwcs-chips">';
    for(var i = 0; i < SX_CHIPS.length; i++) h += '<button type="button" class="jwcs-btn ghost" data-sx-q="' + esc(SX_CHIPS[i]) + '">' + esc(SX_CHIPS[i].toUpperCase()) + '</button>';
    return h + '</div></div>';
  }
  function sxRun(){
    if(!sxInput || !sxOut) return;
    var q = sxInput.value.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    if(sxClear) sxClear.hidden = !sxInput.value;
    if(q !== SX.q){ SX.showAll = {}; SX.q = q; }
    if(sxNorm(q).length < 2){
      SX.items = [];
      sxOut.innerHTML = '<p class="jwcs-intro" style="padding-top:12px">Type what you’re looking for: a kind of weather, a panel, a page, or a word from a storm recap. It lists every match.</p>' + sxChips('Try');
      return;
    }
    if(SX.state === 'idle' || SX.state === 'loading'){ sxOut.innerHTML = '<p class="jwcs-desc" style="padding-top:12px">Loading the search list…</p>'; return; }
    sxRender(sxSearch(q), q);
    if(SX.state === 'fail') sxOut.insertAdjacentHTML('afterbegin', '<p class="jwcs-note">The full search list didn’t load just now, so only the pages can be searched. Check your connection and reopen Search to try again.</p>');
  }

  /* ---------- going to a result ---------- */
  function sxFindTarget(t){
    var el = null;
    if(t.id){ el = document.getElementById(t.id); if(el && layer && layer.contains(el)) el = null; }
    if(el || !t.find) return el;
    var want = String(t.find).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if(!want) return null;
    var nodes = document.querySelectorAll('h1,h2,h3,h4,summary,.panel-head span'), loose = null, i;
    for(i = 0; i < nodes.length; i++){
      if(layer && layer.contains(nodes[i])) continue;
      var tx = (nodes[i].textContent || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if(!tx) continue;
      if(tx === want) return nodes[i];
      if(!loose && tx.indexOf(want) >= 0) loose = nodes[i];
    }
    return loose;
  }
  function sxReveal(el){
    var d = el.closest ? el.closest('details') : null;
    while(d){ d.open = true; d = d.parentElement && d.parentElement.closest ? d.parentElement.closest('details') : null; }
    var box = (el.closest && (el.closest('.stat-block,.tile,.glance,.panel,details') || el.closest('section'))) || el;
    var moved = false;
    function mark(){ moved = true; }
    window.addEventListener('wheel', mark, { passive:true, once:true });
    window.addEventListener('touchstart', mark, { passive:true, once:true });
    function place(smooth){
      var off = 12;
      try{
        var bar = document.querySelector('.jwcs-navbar'), pos = bar ? window.getComputedStyle(bar).position : '';
        if(bar && (pos === 'sticky' || pos === 'fixed')) off += bar.getBoundingClientRect().height;
      }catch(e){}
      var y = box.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop || 0) - off;
      y = Math.max(0, y);
      if(!smooth && Math.abs(y - (window.pageYOffset || 0)) < 40) return;
      try{ window.scrollTo({ top:y, behavior: (smooth && !calmOn()) ? 'smooth' : 'auto' }); }catch(e){ window.scrollTo(0, y); }
    }
    place(true);
    /* maps and pictures finish loading a moment later and can nudge the page: settle once, unless the visitor has scrolled */
    setTimeout(function(){ if(!moved) place(false); }, 900);
    box.classList.add('jwcs-found');
    setTimeout(function(){ try{ box.classList.remove('jwcs-found'); }catch(e){} }, 3600);
  }
  /* some panels are drawn only after their data arrives, so keep looking for up to 12 seconds */
  function jumpTo(t){
    if(!t || (!t.id && !t.find)) return;
    var tries = 0;
    (function attempt(){
      var el = null;
      try{ el = sxFindTarget(t); }catch(e){}
      if(!el){ if(++tries < 48) setTimeout(attempt, 250); return; }
      try{ sxReveal(el); }catch(e){}
    })();
  }
  function consumeJump(){
    var raw = null;
    try{ raw = window.sessionStorage.getItem(K_JUMP); window.sessionStorage.removeItem(K_JUMP); }catch(e){}
    if(!raw) return;
    var j = null;
    try{ j = JSON.parse(raw); }catch(e){}
    if(!j || j.page !== thisPage() || !j.t || Date.now() - j.t > 20000) return;
    jumpTo({ id:j.id || '', find:j.find || '' });
  }
  function sxGo(it){
    if(!it) return;
    if(it.open){ show(it.open); SX.back = true; focusHead(); return; }
    if(it.page === thisPage()){
      close();
      setTimeout(function(){ jumpTo(it.jump); }, 80);
      return;
    }
    try{ window.sessionStorage.setItem(K_JUMP, JSON.stringify({ page:it.page, id:it.jump.id, find:it.jump.find, t:Date.now() })); }catch(e){}
    location.href = it.href;
  }

  /* ---------- wiring ---------- */
  function searchShown(){
    if(SX.state === 'fail') SX.state = 'idle';
    sxEnsureIndex();
    if(sxNorm(sxInput ? sxInput.value : '').length >= 2) sxLoadRecaps();
    sxRun();
  }
  function sxWire(){
    sxInput = document.getElementById('jwcs-sx-in');
    sxClear = document.getElementById('jwcs-sx-clear');
    sxOut = document.getElementById('jwcs-sx-out');
    if(!sxInput || !sxOut) return;
    var form = document.getElementById('jwcs-sx-form');
    if(form) form.addEventListener('submit', function(e){ e.preventDefault(); });
    sxInput.addEventListener('input', function(){
      if(sxNorm(sxInput.value).length >= 2) sxLoadRecaps();
      clearTimeout(sxTimer);
      sxTimer = setTimeout(sxRun, 90);
    });
    sxClear.addEventListener('click', function(){ sxInput.value = ''; sxRun(); sxInput.focus(); });
    sxInput.addEventListener('keydown', function(e){
      if(e.key === 'Enter'){ e.preventDefault(); var first = sxOut.querySelector('a.jwcs-hit'); if(first) sxGo(SX.items[+first.getAttribute('data-sx')]); }
      else if(e.key === 'ArrowDown'){ var f = sxOut.querySelector('a.jwcs-hit'); if(f){ e.preventDefault(); f.focus(); } }
    });
    sxOut.addEventListener('keydown', function(e){
      if(e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var links = sxOut.querySelectorAll('a.jwcs-hit'), at = -1, i;
      for(i = 0; i < links.length; i++){ if(links[i] === document.activeElement) at = i; }
      if(at < 0) return;
      e.preventDefault();
      if(e.key === 'ArrowDown'){ if(at < links.length - 1) links[at + 1].focus(); }
      else if(at > 0) links[at - 1].focus(); else sxInput.focus();
    });
    sxOut.addEventListener('click', function(e){
      var a = e.target.closest ? e.target.closest('a.jwcs-hit') : null;
      if(a){
        if(e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return;   /* open in a new tab as normal */
        e.preventDefault(); sxGo(SX.items[+a.getAttribute('data-sx')]); return;
      }
      var more = e.target.closest ? e.target.closest('[data-sx-more]') : null;
      if(more){ SX.showAll[more.getAttribute('data-sx-more')] = true; sxRun(); return; }
      var chip = e.target.closest ? e.target.closest('[data-sx-q]') : null;
      if(chip){ sxInput.value = chip.getAttribute('data-sx-q'); sxLoadRecaps(); sxRun(); sxInput.focus(); }
    });
  }
  function searchFor(q){
    open('search');
    if(sxInput){ sxInput.value = q || ''; sxLoadRecaps(); sxRun(); }
  }

  /* ================= 8. start-up ================= */
  function init(){
    var panel = true;
    try{ buildSheet(); }catch(e){ panel = false; }
    try{ applyDisplay(); }catch(e){}       /* again now the whole <head> has loaded (theme-color meta etc.) */
    if(panel){
      try{ buildGear(); }catch(e){}
      try{ wireOpeners(); }catch(e){}
      try{ wireDisplayGroup(); }catch(e){}
      try{ wireAlertGroup(); }catch(e){}
      try{ wireInstallRow(); }catch(e){}
    }
    /* another tab changed the look: follow it */
    try{ window.addEventListener('storage', function(e){ if(e.key === K_THEME || e.key === K_CALM || e.key === K_PREVIEW) applyDisplay(); }); }catch(e){}
    try{ wireReportForm(); }catch(e){}
    /* the "forecast feed busy" strip (section 2c), now the tab bar and gear are in place */
    try{ omStart(); }catch(e){}
    /* the Live Ops bars work even if the panel couldn't be built */
    try{ wireAlertStrip(); }catch(e){}
    try{ wireAppStrip(); }catch(e){}
    try{ alertInit(); }catch(e){}
    /* arriving from a Search result on another page: scroll to the panel */
    try{ consumeJump(); }catch(e){}
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.JWCSettings = { open:open, close:close, search:searchFor, feeds:function(){ return FEEDS; } };
})();

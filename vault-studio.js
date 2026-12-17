/* =====================================================================================
   VAULT CREATIVE STUDIO & CENTRAL ASSET REGISTRY (Stage 10.5 — Hardened & Complete)
   Editorial. Minimal. Sophisticated. Dark. Precise.
   Zero external libraries. Pure vanilla JS integrated with VaultCloud & VaultLogic.
   ===================================================================================== */
(function () {
  'use strict';

  /* -----------------------------------------------------------------------------------
     1. CENTRAL ASSET REGISTRY (`window.VaultAssets`)
     Used by the live game (Stages 1–10) and designed for Stages 11–13 (Vault Lab,
     Vault Network, Vault One) without coupling the game to Studio availability.
     ----------------------------------------------------------------------------------- */
  const REG_CACHE_KEY = 'vault.registry.v1';
  const REG_TTL_MS = 5 * 60 * 1000;

  const VaultAssets = (function () {
    let cfg = { url: '', anonKey: '' };
    let data = { assets: [], themes: [], collections: [], icon_sets: [] };
    let byId = {};
    let byTarget = {};
    let themesBySlug = {};
    let loaded = false;
    let loading = null;
    const listeners = [];

    function indexData(raw) {
      data = {
        assets: Array.isArray(raw && raw.assets) ? raw.assets : [],
        themes: Array.isArray(raw && raw.themes) ? raw.themes : [],
        collections: Array.isArray(raw && raw.collections) ? raw.collections : [],
        icon_sets: Array.isArray(raw && raw.icon_sets) ? raw.icon_sets : []
      };
      byId = {};
      byTarget = {};
      themesBySlug = {};
      data.assets.forEach(a => {
        byId[a.id] = a;
        if (a.assignment_target) {
          byTarget[a.assignment_target] = a;
        }
      });
      data.themes.forEach(t => {
        themesBySlug[t.slug] = t;
        themesBySlug[t.id] = t;
      });
    }

    function readCache() {
      try {
        const raw = JSON.parse(localStorage.getItem(REG_CACHE_KEY) || 'null');
        if (raw && raw.data && (Date.now() - raw.ts) < REG_TTL_MS) {
          indexData(raw.data);
          loaded = true;
          return true;
        }
      } catch (e) {}
      return false;
    }

    function writeCache(d) {
      try {
        localStorage.setItem(REG_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: d }));
      } catch (e) {}
    }

    function emit() {
      listeners.forEach(fn => { try { fn(data); } catch (e) {} });
    }

    async function init(cloudCfg, force) {
      if (cloudCfg) cfg = cloudCfg;
      if (!force && !loaded) readCache();
      if (!force && loaded) {
        applyPublishedOverrides();
        return data;
      }
      if (loading) return loading;
      if (!cfg.url || !cfg.anonKey || /YOUR_/.test(cfg.url)) {
        loaded = true;
        return data;
      }
      loading = (async () => {
        try {
          const base = String(cfg.url).replace(/\/+$/, '');
          const res = await fetch(base + '/rest/v1/rpc/get_published_registry', {
            method: 'POST',
            headers: {
              apikey: cfg.anonKey,
              Authorization: 'Bearer ' + cfg.anonKey,
              'Content-Type': 'application/json'
            },
            body: '{}'
          });
          if (res.ok) {
            const json = await res.json();
            indexData(json);
            writeCache(data);
            loaded = true;
            applyPublishedOverrides();
            emit();
          }
        } catch (e) {
          // Safe offline/fallback degradation: game continues with built-in assets
        } finally {
          loading = null;
        }
        return data;
      })();
      return loading;
    }

    function resolveAsset(idOrTarget) {
      if (!idOrTarget) return null;
      return byId[idOrTarget] || byTarget[idOrTarget] || null;
    }

    function resolveUrl(idOrTarget, fallbackUrl) {
      const a = resolveAsset(idOrTarget);
      return (a && a.public_url) ? a.public_url : (fallbackUrl || null);
    }

    function resolveTheme(slugOrId) {
      return themesBySlug[slugOrId] || null;
    }

    function applyBackgroundToElement(el, asset) {
      if (!el) return;
      if (!asset || !asset.public_url) {
        el.style.removeProperty('background-image');
        el.style.removeProperty('background-size');
        el.style.removeProperty('background-position');
        el.style.removeProperty('background-repeat');
        el.style.removeProperty('background-attachment');
        return;
      }
      const b = asset.behavior_config || {};
      const opacity = typeof b.overlay_opacity === 'number' ? b.overlay_opacity : 0.86;
      el.style.backgroundImage = 'linear-gradient(color-mix(in srgb, var(--bg) ' + Math.round(opacity * 100) + '%, transparent), color-mix(in srgb, var(--bg) ' + Math.round(opacity * 100) + '%, transparent)), url("' + asset.public_url.replace(/"/g, '%22') + '")';
      el.style.backgroundSize = b.size || 'cover';
      el.style.backgroundPosition = b.position || 'center center';
      el.style.backgroundRepeat = b.repeat || 'no-repeat';
      el.style.backgroundAttachment = b.attachment || 'fixed';
    }

    const THEME_CSS_VARS = ['--bg','--surface','--surface-raised','--ink','--ink-secondary','--ink-muted','--border','--accent','--accent-hover','--on-accent','--success','--danger','--font-serif','--font-sans','--font-mono','--radius'];

    function applyThemeVariables(targetEl, themeObj) {
      if (!targetEl) return;
      THEME_CSS_VARS.forEach(v => targetEl.style.removeProperty(v));
      if (!themeObj || !themeObj.palette) return;
      const p = themeObj.palette;
      const map = {
        bg: '--bg',
        surface: '--surface',
        surface_raised: '--surface-raised',
        ink: '--ink',
        ink_secondary: '--ink-secondary',
        ink_muted: '--ink-muted',
        border: '--border',
        accent: '--accent',
        accent_hover: '--accent-hover',
        on_accent: '--on-accent',
        success: '--success',
        danger: '--danger'
      };
      Object.keys(map).forEach(k => {
        if (p[k]) targetEl.style.setProperty(map[k], p[k]);
      });
      if (themeObj.typography) {
        const ty = themeObj.typography;
        if (ty.heading_font) targetEl.style.setProperty('--font-serif', '"' + ty.heading_font.replace(/"/g, '') + '", Georgia, serif');
        if (ty.body_font) targetEl.style.setProperty('--font-sans', '"' + ty.body_font.replace(/"/g, '') + '", system-ui, sans-serif');
        if (ty.mono_font) targetEl.style.setProperty('--font-mono', '"' + ty.mono_font.replace(/"/g, '') + '", ui-monospace, monospace');
      }
      if (themeObj.board_style && themeObj.board_style.radius) {
        targetEl.style.setProperty('--radius', themeObj.board_style.radius);
      }
      const themeBackground = themeObj.bg_asset_id ? resolveAsset(themeObj.bg_asset_id) : null;
      applyBackgroundToElement(targetEl, themeBackground);
    }

    function activeIconSet() {
      // An explicitly equipped Symbols shop item takes precedence. If none is equipped,
      // use the icon set associated with the player's active theme, when present.
      const equippedSetId = document.documentElement.dataset.iconset;
      if (equippedSetId) {
        const equippedSet = data.icon_sets.find(s => s.id === equippedSetId || s.shop_item_id === equippedSetId);
        if (equippedSet) return equippedSet;
      }
      const activeTheme = resolveTheme(document.documentElement.dataset.theme);
      if (activeTheme && activeTheme.icon_set_id) {
        return data.icon_sets.find(s => s.id === activeTheme.icon_set_id) || null;
      }
      return null;
    }

    function assetForIconSlot(slotKey) {
      const setObj = activeIconSet();
      if (!setObj || !setObj.items) return null;
      const mappedId = setObj.items[slotKey];
      return mappedId ? resolveAsset(mappedId) : null;
    }

    function applySymbolToElement(wrapper, color) {
      if (!wrapper || !color) return;
      const dot = wrapper.matches && wrapper.matches('.dot') ? wrapper : wrapper.querySelector('.dot');
      if (!dot) return;
      const asset = assetForIconSlot('sym_' + color);
      if (asset && asset.public_url) {
        dot.style.backgroundColor = 'transparent';
        dot.style.backgroundImage = 'url("' + asset.public_url.replace(/"/g, '%22') + '")';
        dot.style.backgroundSize = 'contain';
        dot.style.backgroundPosition = 'center';
        dot.style.backgroundRepeat = 'no-repeat';
        dot.style.borderRadius = '0';
        dot.style.clipPath = 'none';
        dot.style.transform = 'none';
        dot.style.boxShadow = 'none';
        dot.dataset.vaultCustomSymbol = 'true';
      } else if (dot.dataset.vaultCustomSymbol) {
        ['background-color','background-image','background-size','background-position','background-repeat','border-radius','clip-path','transform','box-shadow'].forEach(p => dot.style.removeProperty(p));
        delete dot.dataset.vaultCustomSymbol;
      }
    }

    function applyPublishedSymbolOverrides() {
      ['crimson','amber','emerald','azure','violet','ivory','teal'].forEach(color => {
        document.querySelectorAll('.c-' + color + ' .dot').forEach(dot => applySymbolToElement(dot, color));
      });
    }

    function applyPublishedIconOverrides() {
      const navSlots = {
        nav_account: '#navAcct',
        nav_calendar: '#navCal',
        nav_shop: '#navShop',
        nav_stats: '#navStat',
        nav_how: '#navHow',
        nav_settings: '#navSet'
      };
      Object.keys(navSlots).forEach(slotKey => {
        const btn = document.querySelector(navSlots[slotKey]);
        if (!btn) return;
        let img = btn.querySelector('[data-vault-custom-icon]');
        const asset = assetForIconSlot(slotKey);
        if (asset && asset.public_url) {
          if (!img) {
            img = document.createElement('img');
            img.setAttribute('data-vault-custom-icon', '');
            img.alt = '';
            img.setAttribute('aria-hidden', 'true');
            img.width = 15;
            img.height = 15;
            img.style.cssText = 'width:15px;height:15px;object-fit:contain;vertical-align:middle;margin-inline-end:6px;display:inline-block';
            const originalSvg = btn.querySelector('svg');
            if (originalSvg) originalSvg.style.display = 'none';
            btn.insertBefore(img, btn.firstChild);
          }
          if (img.src !== asset.public_url) img.src = asset.public_url;
          img.onerror = () => {
            img.remove();
            const originalSvg = btn.querySelector('svg');
            if (originalSvg) originalSvg.style.removeProperty('display');
          };
        } else {
          if (img) img.remove();
          const originalSvg = btn.querySelector('svg');
          if (originalSvg) originalSvg.style.removeProperty('display');
        }
      });
    }

    function applyPublishedOverrides() {
      // 1. Apply explicitly assigned background targets if active
      const mainBg = resolveAsset('bg:main_app');
      applyBackgroundToElement(document.body, mainBg);

      const backgroundTargets = {
        'bg:daily_puzzle': 'main.col',
        'bg:game_board': '#vault',
        'bg:statistics': '#dStat',
        'bg:archive': '#dCal',
        'bg:profile': '#dProf',
        'bg:vault_shop': '#dShop'
      };
      Object.keys(backgroundTargets).forEach(target => {
        const surface = document.querySelector(backgroundTargets[target]);
        if (surface) applyBackgroundToElement(surface, resolveAsset(target));
      });

      // The following Studio targets are intentionally not applied until their
      // corresponding live screens exist in the game: main_menu, loading, special_event.

      // 2. Apply active custom Studio theme if equipped by player
      const activeThemeSlug = document.documentElement.dataset.theme;
      const customTheme = activeThemeSlug ? resolveTheme(activeThemeSlug) : null;
      if (customTheme) {
        applyThemeVariables(document.documentElement, customTheme);
      } else {
        THEME_CSS_VARS.forEach(v => document.documentElement.style.removeProperty(v));
        applyBackgroundToElement(document.documentElement, null);
      }

      // 3. Apply published navigation icons and game-symbol artwork.
      applyPublishedIconOverrides();
      applyPublishedSymbolOverrides();
    }

    return {
      init,
      refresh: () => init(null, true),
      getAll: () => data,
      resolveAsset,
      resolveUrl,
      resolveTheme,
      applyBackgroundToElement,
      applyThemeVariables,
      applySymbolToElement,
      applyPublishedOverrides,
      onUpdate: fn => listeners.push(fn)
    };
  })();

  window.VaultAssets = VaultAssets;

  /* -----------------------------------------------------------------------------------
     2. FILE VALIDATION & HARDENED SVG SANITIZATION
     Inspects binary magic bytes and strips executable/dynamic SVG tags & attributes.
     ----------------------------------------------------------------------------------- */
  function sanitizeSvg(rawText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawText, 'image/svg+xml');
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
      throw new Error('Invalid SVG XML structure.');
    }
    const svg = doc.documentElement;
    if (!svg || svg.nodeName.toLowerCase() !== 'svg') {
      throw new Error('File root is not an <svg> element.');
    }
    // Block scripts, foreignObjects, embedded frames, <style> (@import exfiltration), and SMIL <animate>/<set> href mutations
    const blockedTags = [
      'script', 'foreignobject', 'iframe', 'object', 'embed', 'applet',
      'meta', 'link', 'base', 'style', 'animate', 'animatemotion', 'animatetransform', 'set'
    ];
    blockedTags.forEach(tag => {
      svg.querySelectorAll(tag).forEach(el => el.remove());
    });
    const walk = node => {
      if (node.nodeType === 1) {
        const attrs = Array.from(node.attributes);
        attrs.forEach(attr => {
          const name = attr.name.toLowerCase();
          const val = String(attr.value || '').trim();
          if (name.startsWith('on')) {
            node.removeAttribute(attr.name);
          } else if ((name === 'href' || name === 'xlink:href') && !val.startsWith('#')) {
            node.removeAttribute(attr.name);
          } else if (/javascript:|data:text\/html|expression\(|url\(/i.test(val)) {
            node.removeAttribute(attr.name);
          }
        });
      }
      Array.from(node.childNodes).forEach(walk);
    };
    walk(svg);
    const serialized = new XMLSerializer().serializeToString(svg);
    return new Blob([serialized], { type: 'image/svg+xml' });
  }

  async function validateAndPrepareFile(file, settings) {
    const configuredMaxBytes = Number(settings && settings.max_upload_bytes) || 5 * 1024 * 1024;
    // The Studio setting can never exceed the actual 10 MB Supabase bucket limit.
    const maxBytes = Math.max(1024 * 1024, Math.min(10 * 1024 * 1024, configuredMaxBytes));
    const allowed = (settings && settings.allowed_formats) || ['svg', 'png', 'jpg', 'jpeg', 'webp'];
    if (!file) throw new Error('No file selected.');
    if (file.size <= 0) throw new Error('File is empty.');
    if (file.size > maxBytes) {
      throw new Error('File exceeds limit of ' + Math.round(maxBytes / (1024 * 1024) * 10) / 10 + ' MB.');
    }
    const ext = String(file.name.split('.').pop() || '').toLowerCase();
    if (!allowed.includes(ext)) {
      throw new Error('Format .' + ext + ' is not enabled in Studio Settings.');
    }

    const headerBuf = await file.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);

    if (ext === 'png') {
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47;
      if (!isPng) throw new Error('File header does not match PNG signature.');
      return { blob: file, ext: 'png', mime: 'image/png' };
    }
    if (ext === 'jpg' || ext === 'jpeg') {
      const isJpg = bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
      if (!isJpg) throw new Error('File header does not match JPEG signature.');
      return { blob: file, ext: ext, mime: 'image/jpeg' };
    }
    if (ext === 'webp') {
      const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF';
      const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP';
      if (!riff || !webp) throw new Error('File header does not match WebP signature.');
      return { blob: file, ext: 'webp', mime: 'image/webp' };
    }
    if (ext === 'svg') {
      const text = await file.text();
      const cleanBlob = sanitizeSvg(text);
      return { blob: cleanBlob, ext: 'svg', mime: 'image/svg+xml' };
    }
    throw new Error('Unsupported file format.');
  }

  /* -----------------------------------------------------------------------------------
     3. STUDIO STATE & SERVER CLIENT
     ----------------------------------------------------------------------------------- */
  const STUDIO_NAV = [
    { id: 'overview',      label: 'Overview' },
    { id: 'library',       label: 'Asset Library' },
    { id: 'backgrounds',   label: 'Backgrounds' },
    { id: 'icons',         label: 'Icon Library' },
    { id: 'illustrations', label: 'Illustrations & Textures' },
    { id: 'themes',        label: 'Theme Builder' },
    { id: 'collections',   label: 'Collections' },
    { id: 'shop',          label: 'Shop Manager' },
    { id: 'vaultpass',      label: 'Vault Pass' },
    { id: 'preview',       label: 'Preview Studio' },
    { id: 'history',       label: 'Version History' },
    { id: 'settings',      label: 'Settings' }
  ];

  // Only list targets that the current live game renderer actually applies.
  // Conceptual/future screens are intentionally excluded until real DOM targets exist.
  const BG_CATEGORIES = [
    ['bg:main_app', 'Main Application'],
    ['bg:daily_puzzle', 'Daily Puzzle'],
    ['bg:game_board', 'Game Board'],
    ['bg:statistics', 'Statistics'],
    ['bg:archive', 'Archive'],
    ['bg:profile', 'Profile'],
    ['bg:vault_shop', 'Vault Shop']
  ];

  const ICON_CATEGORIES = [
    'Navigation', 'Interface', 'Settings', 'Statistics', 'Calendar',
    'Game symbols', 'Achievements', 'Ranks', 'Shop', 'Profiles', 'Miscellaneous'
  ];

  const ICON_SLOTS = [
    ['nav_account', 'Navigation: Account'],
    ['nav_calendar', 'Navigation: Calendar'],
    ['nav_shop', 'Navigation: Vault Shop'],
    ['nav_stats', 'Navigation: Statistics'],
    ['nav_how', 'Navigation: How to Play'],
    ['nav_settings', 'Navigation: Settings'],
    ['sym_crimson', 'Symbol: Crimson'],
    ['sym_amber', 'Symbol: Amber'],
    ['sym_emerald', 'Symbol: Emerald'],
    ['sym_azure', 'Symbol: Azure'],
    ['sym_violet', 'Symbol: Violet'],
    ['sym_ivory', 'Symbol: Ivory'],
    ['sym_teal', 'Symbol: Teal']
  ];

  const ILLUS_CATEGORIES = [
    'Editorial illustrations', 'Decorative artwork', 'Textures', 'Patterns',
    'Logos', 'Collection covers', 'Profile artwork', 'Loading illustrations'
  ];

  const st = {
    authorized: false,
    role: null,
    open: false,
    section: 'overview',
    loading: false,
    busy: false,
    banner: null,
    uploadProgress: null,
    uploadXhr: null,
    uploadCancelled: false,
    assets: [],
    versions: [],
    themes: [],
    iconSets: [],
    iconSetItems: [],
    collections: [],
    collectionItems: [],
    shopItems: [],
    passSeasons: [],
    passRewards: [],
    passMissions: [],
    passMigrationReady: false,
    selectedPassSeasonId: null,
    shopUsage: [],
    shopUsageAvailable: false,
    activity: [],
    settings: {
      max_upload_bytes: 5242880,
      allowed_formats: ['svg', 'png', 'jpg', 'jpeg', 'webp'],
      default_category: 'general',
      require_description: false,
      auto_version_backup: true,
      preview_default_vp: 'desktop'
    },
    search: '',
    filterStatus: 'all',
    filterType: 'all',
    filterCategory: 'all',
    filterAssignment: 'all',
    assetView: 'grid',
    assetPage: 1,
    assetPageSize: 24,
    sortBy: 'updated_desc',
    selectedAssetId: null,
    selectedIconSetId: null,
    selectedThemeId: null,
    themeDraft: null,
    selectedCollectionId: null,
    colLinkType: 'asset',
    selectedShopId: null,
    versionAssetId: null,
    compareVersionId: null,
    // Preview Studio isolated state
    pvLocation: 'game_board',
    pvViewport: 'desktop',
    pvThemeId: '',
    pvBgId: '',
    pvIconSetId: '',
    pvCollectionId: '',
    pvShopId: ''
  };

  let deps = { cfg: null, getSession: null };

  function authHeaders(extra) {
    const sess = deps.getSession ? deps.getSession() : null;
    if (!sess || !sess.access_token) throw new Error('Administrator session required.');
    return Object.assign({
      apikey: deps.cfg.anonKey,
      Authorization: 'Bearer ' + sess.access_token
    }, extra || {});
  }

  function baseUrl() {
    return String(deps.cfg.url || '').replace(/\/+$/, '');
  }

  async function api(path, opts) {
    opts = opts || {};
    const headers = authHeaders(Object.assign({ 'Content-Type': 'application/json' }, opts.headers));
    const res = await fetch(baseUrl() + path, {
      method: opts.method || 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });
    const txt = await res.text();
    let json = null;
    if (txt) { try { json = JSON.parse(txt); } catch (e) {} }
    if (!res.ok) {
      const msg = (json && (json.message || json.msg || json.error_description || json.error)) || ('Request failed (' + res.status + ')');
      throw new Error(msg);
    }
    return json;
  }

  async function storageUpload(bucket, path, blob, contentType, onProgress) {
    const headers = authHeaders({
      'Content-Type': contentType,
      'x-upsert': 'true'
    });
    const encodedPath = path.split('/').map(encodeURIComponent).join('/');
    const url = baseUrl() + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodedPath;
    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      st.uploadXhr = xhr;
      xhr.open('POST', url, true);
      Object.keys(headers).forEach(key => xhr.setRequestHeader(key, headers[key]));
      xhr.upload.addEventListener('progress', event => {
        if (typeof onProgress === 'function' && event.lengthComputable) {
          onProgress(Math.max(0, Math.min(100, Math.round(event.loaded / event.total * 100))));
        }
      });
      xhr.onload = () => {
        st.uploadXhr = null;
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error('Storage upload failed (' + xhr.status + '): ' + (xhr.responseText || 'Unknown storage error.')));
      };
      xhr.onerror = () => { st.uploadXhr = null; reject(new Error('Storage upload network error.')); };
      xhr.onabort = () => { st.uploadXhr = null; reject(new Error('Upload cancelled.')); };
      xhr.send(blob);
    });
    if (bucket === 'vault-assets-public') {
      return baseUrl() + '/storage/v1/object/public/' + bucket + '/' + encodedPath;
    }
    return null;
  }

  async function storageDelete(bucket, path) {
    if (!bucket || !path) return;
    const encodedPath = path.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(baseUrl() + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodedPath, {
      method: 'DELETE',
      headers: authHeaders()
    });
    // Treat an already-missing object as cleaned up, but surface permission,
    // authentication, and server failures to the lifecycle operation.
    if (!response.ok && response.status !== 404) {
      let detail = '';
      try { detail = await response.text(); } catch (e) {}
      throw new Error('Storage deletion failed (' + response.status + ')' + (detail ? ': ' + detail : '.'));
    }
  }

  const signedUrlCache = new Map();

  async function storageSignedUrl(bucket, path) {
    if (!bucket || !path) return null;
    const encodedPath = path.split('/').map(encodeURIComponent).join('/');
    if (bucket === 'vault-assets-public') {
      return baseUrl() + '/storage/v1/object/public/' + bucket + '/' + encodedPath;
    }
    const cacheKey = bucket + ':' + path;
    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.url;
    const res = await api('/storage/v1/object/sign/' + encodeURIComponent(bucket) + '/' + encodedPath, {
      method: 'POST',
      body: { expiresIn: 3600 }
    });
    const url = res && res.signedURL ? baseUrl() + '/storage/v1' + res.signedURL : null;
    if (url) signedUrlCache.set(cacheKey, { url, expiresAt: Date.now() + 55 * 60 * 1000 });
    return url;
  }

  async function logActivity(action, entityType, entityId, summary, details) {
    try {
      const sess = deps.getSession ? deps.getSession() : null;
      await api('/rest/v1/studio_activity_log', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: {
          actor_id: sess && sess.user ? sess.user.id : null,
          action,
          entity_type: entityType,
          entity_id: String(entityId),
          summary,
          details: details || {}
        }
      });
    } catch (e) {}
  }

  /* -----------------------------------------------------------------------------------
     4. ADMIN ACCESS VERIFICATION & DATA HYDRATION
     ----------------------------------------------------------------------------------- */
  async function verifyAdmin() {
    const sess = deps.getSession ? deps.getSession() : null;
    if (!sess || !sess.access_token || !deps.cfg || !deps.cfg.url) {
      st.authorized = false;
      st.role = null;
      updateStudioEntryButton();
      return false;
    }
    try {
      const res = await api('/rest/v1/rpc/check_studio_access', { method: 'POST', body: {} });
      st.authorized = !!(res && res.authorized);
      st.role = res && res.role ? res.role : null;
    } catch (e) {
      st.authorized = false;
      st.role = null;
    }
    updateStudioEntryButton();
    return st.authorized;
  }

  async function loadAllStudioData() {
    if (!st.authorized) return;
    st.loading = true;
    renderStudio();
    try {
      const [assets, versions, themes, iconSets, iconSetItems, collections, collectionItems, shopItems, activity, settingsRows] = await Promise.all([
        api('/rest/v1/studio_assets?select=*&order=updated_at.desc'),
        api('/rest/v1/studio_asset_versions?select=*&order=created_at.desc&limit=300'),
        api('/rest/v1/studio_themes?select=*&order=created_at.asc'),
        api('/rest/v1/studio_icon_sets?select=*&order=created_at.asc'),
        api('/rest/v1/studio_icon_set_items?select=*'),
        api('/rest/v1/studio_collections?select=*&order=sort_order.asc,created_at.desc'),
        api('/rest/v1/studio_collection_items?select=*&order=sort_order.asc'),
        api('/rest/v1/shop_items?select=*&order=sort_order.asc'),
        api('/rest/v1/studio_activity_log?select=*&order=created_at.desc&limit=40'),
        api('/rest/v1/studio_settings?select=*&id=eq.1')
      ]);
      st.assets = assets || [];
      st.versions = versions || [];
      st.themes = themes || [];
      st.iconSets = iconSets || [];
      st.iconSetItems = iconSetItems || [];
      st.collections = collections || [];
      st.collectionItems = collectionItems || [];
      st.shopItems = shopItems || [];
      st.activity = activity || [];
      // Optional until the Stage 10.6D migration is applied; missing tables must not break other Studio sections.
      try {
        const [passSeasons, passRewards, passMissions] = await Promise.all([
          api('/rest/v1/vault_pass_seasons?select=*&order=starts_at.desc'),
          api('/rest/v1/vault_pass_rewards?select=*&order=level.asc,track.asc'),
          api('/rest/v1/vault_pass_missions?select=*&order=cadence.asc,sort_order.asc')
        ]);
        st.passSeasons = passSeasons || [];
        st.passRewards = passRewards || [];
        st.passMissions = passMissions || [];
        st.passMigrationReady = true;
        if (!st.selectedPassSeasonId && st.passSeasons[0]) st.selectedPassSeasonId = st.passSeasons[0].id;
      } catch (passError) {
        st.passSeasons = []; st.passRewards = []; st.passMissions = []; st.passMigrationReady = false;
      }
      // This administrator-only RPC is supplied by the separate 10.6B migration.
      // Keep the Studio usable before that migration is approved and applied.
      try {
        st.shopUsage = await api('/rest/v1/rpc/studio_shop_item_usage', { method: 'POST', body: {} }) || [];
        st.shopUsageAvailable = true;
      } catch (usageError) {
        st.shopUsage = [];
        st.shopUsageAvailable = false;
      }
      if (settingsRows && settingsRows[0]) {
        st.settings = Object.assign(st.settings, settingsRows[0]);
        if (!st.pvViewport) st.pvViewport = st.settings.preview_default_vp || 'desktop';
      }
      if (!st.selectedAssetId && st.assets[0]) st.selectedAssetId = st.assets[0].id;
      if (!st.selectedIconSetId && st.iconSets[0]) st.selectedIconSetId = st.iconSets[0].id;
      if (!st.selectedThemeId && st.themes[0] && !st.themeDraft) selectTheme(st.themes[0].id);
      if (!st.selectedCollectionId && st.collections[0]) st.selectedCollectionId = st.collections[0].id;
      if (!st.selectedShopId && st.shopItems[0]) st.selectedShopId = st.shopItems[0].id;
      if (!st.versionAssetId && st.assets[0]) st.versionAssetId = st.assets[0].id;
    } catch (e) {
      flash('err', 'Failed to load Studio data: ' + e.message);
    } finally {
      st.loading = false;
      renderStudio();
    }
  }

  /* -----------------------------------------------------------------------------------
     5. ACCESSIBLE CONFIRMATION MODAL (Replaces native window.confirm)
     ----------------------------------------------------------------------------------- */
  function studioConfirm(title, message, confirmLabel, isDestructive) {
    return new Promise(resolve => {
      const shell = document.getElementById('vcsShell');
      if (!shell) return resolve(false);
      const overlay = el('div', 'vcs-modal-backdrop');
      const box = el('div', 'vcs-modal');
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-modal', 'true');
      box.appendChild(el('h3', 'vcs-sec-h', title));
      box.appendChild(el('p', 'vcs-desc', message));
      const row = el('div', 'vcs-btn-row');
      row.style.marginTop = '12px';
      const cancelB = el('button', 'btn sm', 'Cancel');
      cancelB.type = 'button';
      const okB = el('button', 'btn sm ' + (isDestructive ? 'danger' : 'primary'), confirmLabel || 'Confirm');
      okB.type = 'button';
      const done = val => {
        overlay.remove();
        resolve(val);
      };
      cancelB.addEventListener('click', () => done(false));
      okB.addEventListener('click', () => done(true));
      overlay.addEventListener('click', e => { if (e.target === overlay) done(false); });
      row.appendChild(cancelB);
      row.appendChild(okB);
      box.appendChild(row);
      overlay.appendChild(box);
      shell.appendChild(overlay);
      cancelB.focus();
    });
  }

  /* -----------------------------------------------------------------------------------
     6. ASSET OPERATIONS
     ----------------------------------------------------------------------------------- */
  function slugify(str) {
    return String(str || 'asset')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'asset';
  }

  function makeId(prefix, name) {
    const rand = Math.random().toString(36).slice(2, 7);
    return prefix + '-' + slugify(name) + '-' + rand;
  }

  function flash(type, text) {
    st.banner = { type, text };
    renderStudio();
  }

  async function uploadFiles(fileList, domain, defaultCat) {
    const files = Array.from(fileList || []);
    if (!files.length || st.busy) return;
    st.busy = true;
    st.uploadCancelled = false;
    st.uploadProgress = { fileName: 'Preparing upload…', index: 0, total: files.length, percent: 0 };
    st.banner = null;
    renderStudio();
    const sess = deps.getSession ? deps.getSession() : null;
    const uid = sess && sess.user ? sess.user.id : null;
    let okCount = 0;
    const errors = [];

    for (const file of files) {
      let stagedBucket = null;
      let stagedPath = null;
      let stagedAssetId = null;
      let assetRowCreated = false;
      let storageObjectCreated = false;
      try {
        const clean = await validateAndPrepareFile(file, st.settings);
        const baseName = file.name.replace(/\.[^.]+$/, '');
        const assetId = makeId(domain === 'library' ? 'ast' : domain.slice(0, 3), baseName);
        const storagePath = domain + '/' + assetId + '/v1.' + clean.ext;
        const bucket = 'vault-assets-private';
        stagedBucket = bucket;
        stagedPath = storagePath;
        stagedAssetId = assetId;

        st.uploadProgress = { fileName: file.name, index: okCount + errors.length + 1, total: files.length, percent: 0 };
        const progressCallback = percent => {
          if (st.uploadProgress) st.uploadProgress.percent = percent;
          const fill = document.getElementById('vcsUploadProgressFill');
          const label = document.getElementById('vcsUploadProgressText');
          if (fill) fill.style.width = percent + '%';
          if (label) label.textContent = 'Uploading ' + file.name + ' · ' + percent + '%';
        };
        storageObjectCreated = true;
        await storageUpload(bucket, storagePath, clean.blob, clean.mime, progressCallback);
        if (st.uploadCancelled) throw new Error('Upload cancelled by administrator.');

        const row = {
          id: assetId,
          name: baseName,
          description: '',
          domain: domain || 'library',
          category: defaultCat || st.settings.default_category || 'general',
          file_type: clean.ext,
          mime_type: clean.mime,
          file_size: clean.blob.size,
          storage_bucket: bucket,
          storage_path: storagePath,
          public_url: null,
          status: 'draft',
          visibility: 'private',
          behavior_config: domain === 'background' ? { size: 'cover', position: 'center center', repeat: 'no-repeat', attachment: 'fixed', overlay_opacity: 0.86 } : {},
          tags: [],
          current_version: 1,
          created_by: uid,
          updated_by: uid
        };

        await api('/rest/v1/studio_assets', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: row
        });
        assetRowCreated = true;

        await api('/rest/v1/studio_asset_versions', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: {
            asset_id: assetId,
            version_number: 1,
            storage_bucket: bucket,
            storage_path: storagePath,
            public_url: null,
            file_type: clean.ext,
            mime_type: clean.mime,
            file_size: clean.blob.size,
            change_note: 'Initial upload',
            created_by: uid
          }
        });

        await logActivity('upload', 'asset', assetId, 'Uploaded asset "' + baseName + '" (' + clean.ext.toUpperCase() + ')');
        st.selectedAssetId = assetId;
        okCount++;
      } catch (e) {
        // Best-effort rollback prevents failed uploads leaving orphaned files or asset rows.
        if (assetRowCreated && stagedAssetId) {
          try { await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(stagedAssetId), { method: 'DELETE' }); } catch (cleanupError) {}
        }
        if (storageObjectCreated && stagedBucket && stagedPath) {
          try { await storageDelete(stagedBucket, stagedPath); } catch (cleanupError) {}
        }
        errors.push(file.name + ': ' + e.message);
        if (st.uploadCancelled) break;
      }
    }

    st.busy = false;
    st.uploadProgress = null;
    st.uploadXhr = null;
    await loadAllStudioData();
    if (errors.length && okCount) {
      flash('err', 'Uploaded ' + okCount + ' file(s), with errors: ' + errors.join(' | '));
    } else if (errors.length) {
      flash('err', 'Upload failed: ' + errors.join(' | '));
    } else {
      flash('ok', 'Uploaded ' + okCount + ' asset' + (okCount === 1 ? '' : 's') + ' as Draft.');
    }
  }

  async function replaceAssetFile(assetId, file, changeNote) {
    const asset = st.assets.find(a => a.id === assetId);
    if (!asset || !file || st.busy) return;
    st.busy = true;
    renderStudio();
    let bucket = null, storagePath = null, objectCreated = false, versionCreated = false, assetUpdated = false, nextVer = null;
    try {
      const clean = await validateAndPrepareFile(file, st.settings);
      const sess = deps.getSession ? deps.getSession() : null;
      const uid = sess && sess.user ? sess.user.id : null;
      nextVer = (asset.current_version || 1) + 1;
      bucket = asset.status === 'published' ? 'vault-assets-public' : 'vault-assets-private';
      storagePath = asset.domain + '/' + asset.id + '/v' + nextVer + '.' + clean.ext;
      objectCreated = true;
      const pubUrl = await storageUpload(bucket, storagePath, clean.blob, clean.mime);

      await api('/rest/v1/studio_asset_versions', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: {
          asset_id: asset.id,
          version_number: nextVer,
          storage_bucket: bucket,
          storage_path: storagePath,
          public_url: pubUrl,
          file_type: clean.ext,
          mime_type: clean.mime,
          file_size: clean.blob.size,
          change_note: changeNote || 'Replaced file (v' + nextVer + ')',
          created_by: uid
        }
      });
      versionCreated = true;

      await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(asset.id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: {
          file_type: clean.ext,
          mime_type: clean.mime,
          file_size: clean.blob.size,
          storage_bucket: bucket,
          storage_path: storagePath,
          public_url: pubUrl,
          current_version: nextVer,
          updated_by: uid,
          updated_at: new Date().toISOString()
        }
      });
      assetUpdated = true;

      await logActivity('replace', 'asset', asset.id, 'Replaced "' + asset.name + '" with v' + nextVer);
      st.busy = false;
      await loadAllStudioData();
      if (asset.status === 'published') await VaultAssets.refresh();
      flash('ok', 'Replaced "' + asset.name + '" (now version ' + nextVer + '). Previous versions preserved.');
    } catch (e) {
      // If the asset pointer was not switched, remove the staged version and object.
      // Once the pointer is updated, retain the new file even if a later refresh fails.
      if (!assetUpdated) {
        if (versionCreated) {
          try { await api('/rest/v1/studio_asset_versions?asset_id=eq.' + encodeURIComponent(asset.id) + '&version_number=eq.' + nextVer, { method: 'DELETE' }); } catch (cleanupError) {}
        }
        if (objectCreated && bucket && storagePath) {
          try { await storageDelete(bucket, storagePath); } catch (cleanupError) {}
        }
      }
      st.busy = false;
      flash('err', 'Replacement failed: ' + e.message);
    }
  }

  async function restoreAssetVersion(assetId, versionObj) {
    const asset = st.assets.find(a => a.id === assetId);
    if (!asset || !versionObj || st.busy) return;
    st.busy = true;
    renderStudio();
    let targetBucket = null, newPath = null, objectCreated = false, versionCreated = false, assetUpdated = false, nextVer = null;
    try {
      const sess = deps.getSession ? deps.getSession() : null;
      const uid = sess && sess.user ? sess.user.id : null;
      nextVer = (asset.current_version || 1) + 1;

      const signed = await storageSignedUrl(versionObj.storage_bucket, versionObj.storage_path);
      if (!signed) throw new Error('Could not access historical file.');
      const resp = await fetch(signed);
      if (!resp.ok) throw new Error('Could not download historical version.');
      const blob = await resp.blob();

      targetBucket = asset.status === 'published' ? 'vault-assets-public' : 'vault-assets-private';
      newPath = asset.domain + '/' + asset.id + '/v' + nextVer + '.' + versionObj.file_type;
      objectCreated = true;
      const pubUrl = await storageUpload(targetBucket, newPath, blob, versionObj.mime_type);

      await api('/rest/v1/studio_asset_versions', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: {
          asset_id: asset.id,
          version_number: nextVer,
          storage_bucket: targetBucket,
          storage_path: newPath,
          public_url: pubUrl,
          file_type: versionObj.file_type,
          mime_type: versionObj.mime_type,
          file_size: blob.size,
          change_note: 'Restored from v' + versionObj.version_number,
          created_by: uid
        }
      });
      versionCreated = true;

      await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(asset.id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: {
          file_type: versionObj.file_type,
          mime_type: versionObj.mime_type,
          file_size: blob.size,
          storage_bucket: targetBucket,
          storage_path: newPath,
          public_url: pubUrl,
          current_version: nextVer,
          updated_by: uid,
          updated_at: new Date().toISOString()
        }
      });
      assetUpdated = true;

      await logActivity('restore_version', 'asset', asset.id, 'Restored "' + asset.name + '" v' + versionObj.version_number + ' as v' + nextVer);
      st.busy = false;
      await loadAllStudioData();
      if (asset.status === 'published') await VaultAssets.refresh();
      flash('ok', 'Restored v' + versionObj.version_number + ' as new current version v' + nextVer + '.');
    } catch (e) {
      if (!assetUpdated) {
        if (versionCreated) {
          try { await api('/rest/v1/studio_asset_versions?asset_id=eq.' + encodeURIComponent(asset.id) + '&version_number=eq.' + nextVer, { method: 'DELETE' }); } catch (cleanupError) {}
        }
        if (objectCreated && targetBucket && newPath) {
          try { await storageDelete(targetBucket, newPath); } catch (cleanupError) {}
        }
      }
      st.busy = false;
      flash('err', 'Restore failed: ' + e.message);
    }
  }

  async function moveAssetToPrivate(asset, nextStatus) {
    if (!asset) throw new Error('Asset not found.');
    const currentVersion = st.versions.find(v => v.asset_id === asset.id && Number(v.version_number) === Number(asset.current_version));
    if (!currentVersion) {
      if (asset.storage_bucket === 'vault-assets-private') {
        if (nextStatus) {
          await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(asset.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: { status: nextStatus, visibility: 'private', published_at: null, updated_at: new Date().toISOString() }
          });
        }
        return asset;
      }
      throw new Error('Current version record is missing; cannot safely unpublish this asset.');
    }

    let privatePath = currentVersion.storage_path;
    let uploadedPrivateCopy = false;
    if (currentVersion.storage_bucket !== 'vault-assets-private') {
      const signed = await storageSignedUrl(currentVersion.storage_bucket, currentVersion.storage_path);
      if (!signed) throw new Error('Could not access the current published file.');
      const response = await fetch(signed);
      if (!response.ok) throw new Error('Could not download the current published file.');
      const blob = await response.blob();
      privatePath = asset.domain + '/' + asset.id + '/v' + currentVersion.version_number + '.' + currentVersion.file_type;
      await storageUpload('vault-assets-private', privatePath, blob, currentVersion.mime_type);
      uploadedPrivateCopy = true;
    }

    const assetPatch = {
      storage_bucket: 'vault-assets-private',
      storage_path: privatePath,
      public_url: null,
      updated_at: new Date().toISOString()
    };
    if (nextStatus) Object.assign(assetPatch, {
      status: nextStatus,
      visibility: 'private',
      published_at: null
    });

    let assetPointerUpdated = false;
    let versionPointerUpdated = false;
    try {
      await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(asset.id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: assetPatch
      });
      assetPointerUpdated = true;

      if (currentVersion.storage_bucket !== 'vault-assets-private') {
        await api('/rest/v1/studio_asset_versions?id=eq.' + encodeURIComponent(currentVersion.id), {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: { storage_bucket: 'vault-assets-private', storage_path: privatePath, public_url: null }
        });
        versionPointerUpdated = true;
      }

      if (asset.storage_bucket === 'vault-assets-public' && asset.storage_path) {
        await storageDelete('vault-assets-public', asset.storage_path);
      }
    } catch (e) {
      // Restore both database pointers if removing the old public object fails or
      // the version-history update cannot be completed.
      const rollbackErrors = [];
      if (versionPointerUpdated) {
        try {
          await api('/rest/v1/studio_asset_versions?id=eq.' + encodeURIComponent(currentVersion.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: {
              storage_bucket: currentVersion.storage_bucket,
              storage_path: currentVersion.storage_path,
              public_url: currentVersion.public_url || null
            }
          });
        } catch (rollbackError) { rollbackErrors.push('version history: ' + rollbackError.message); }
      }
      if (assetPointerUpdated) {
        try {
          await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(asset.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: {
              storage_bucket: asset.storage_bucket,
              storage_path: asset.storage_path,
              public_url: asset.public_url,
              status: asset.status,
              visibility: asset.visibility,
              published_at: asset.published_at
            }
          });
        } catch (rollbackError) { rollbackErrors.push('asset record: ' + rollbackError.message); }
      }
      if (uploadedPrivateCopy) {
        try { await storageDelete('vault-assets-private', privatePath); }
        catch (cleanupError) { rollbackErrors.push('private copy cleanup: ' + cleanupError.message); }
      }
      if (rollbackErrors.length) {
        throw new Error(e.message + ' Rollback needs attention (' + rollbackErrors.join('; ') + ').');
      }
      throw e;
    }
    return Object.assign({}, asset, {
      storage_bucket: 'vault-assets-private',
      storage_path: privatePath,
      public_url: null,
      status: nextStatus || asset.status,
      visibility: 'private',
      published_at: null
    });
  }

  async function unpublishAsset(assetId) {
    const asset = st.assets.find(a => a.id === assetId);
    if (!asset) return;
    const liveRefs = liveAssetReferences(assetId);
    if (liveRefs.length) {
      await logActivity('unpublish_blocked', 'asset', assetId, 'Blocked unpublishing of asset "' + asset.name + '" because live content depends on it', { references: liveRefs });
      flash('err', 'This asset is used by live content: ' + liveRefs.join('; ') + '. Unpublish or unassign those items first.');
      return;
    }
    const ok = await studioConfirm('Unpublish Asset', 'Remove this asset from the public registry and move its active file back into private storage? Its ID and version history will be preserved.', 'Unpublish', false);
    if (!ok) return;
    st.busy = true;
    renderStudio();
    try {
      await moveAssetToPrivate(asset, 'draft');
      await logActivity('unpublish', 'asset', asset.id, 'Unpublished asset "' + asset.name + '" and moved its active file to private storage');
      st.busy = false;
      await loadAllStudioData();
      await VaultAssets.refresh();
      flash('ok', 'Asset unpublished and returned to private storage as a draft.');
    } catch (e) {
      st.busy = false;
      flash('err', 'Could not unpublish asset safely: ' + e.message);
    }
  }

  async function publishAsset(assetId) {
    const asset = st.assets.find(a => a.id === assetId);
    if (!asset) return;
    if (asset.assignment_target && st.assets.some(other => other.id !== asset.id && other.status === 'published' && other.assignment_target === asset.assignment_target)) {
      flash('err', 'Another published asset already owns the target "' + asset.assignment_target + '". Unassign or unpublish it first.');
      return;
    }
    if (st.settings.require_description && !String(asset.description || '').trim()) {
      flash('err', 'Studio Settings require a description before publishing.');
      return;
    }
    st.busy = true;
    renderStudio();
    try {
      let pubUrl = asset.public_url;
      let bucket = asset.storage_bucket;
      let path = asset.storage_path;

      if (bucket !== 'vault-assets-public') {
        const signed = await storageSignedUrl(bucket, path);
        const resp = await fetch(signed);
        if (!resp.ok) throw new Error('Source draft file missing in storage.');
        const blob = await resp.blob();
        bucket = 'vault-assets-public';
        path = asset.domain + '/' + asset.id + '/v' + asset.current_version + '.' + asset.file_type;
        pubUrl = await storageUpload(bucket, path, blob, asset.mime_type);
      }

      await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(asset.id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: {
          status: 'published',
          visibility: 'public',
          storage_bucket: bucket,
          storage_path: path,
          public_url: pubUrl,
          published_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }
      });

      await logActivity('publish', 'asset', asset.id, 'Published asset "' + asset.name + '"');
      st.busy = false;
      await loadAllStudioData();
      await VaultAssets.refresh();
      flash('ok', 'Published "' + asset.name + '". Now live in Central Asset Registry.');
    } catch (e) {
      st.busy = false;
      flash('err', 'Publish validation failed: ' + e.message);
    }
  }

  async function updateAssetMeta(assetId, patch) {
    const currentAsset = st.assets.find(a => a.id === assetId);
    if (currentAsset && currentAsset.status === 'published' && patch.assignment_target && st.assets.some(other => other.id !== assetId && other.status === 'published' && other.assignment_target === patch.assignment_target)) {
      flash('err', 'Another published asset already owns the target "' + patch.assignment_target + '".');
      return;
    }
    st.busy = true;
    renderStudio();
    try {
      patch.updated_at = new Date().toISOString();
      await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(assetId), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: patch
      });
      await logActivity('update', 'asset', assetId, 'Updated metadata for ' + assetId);
      st.busy = false;
      await loadAllStudioData();
      await VaultAssets.refresh();
      flash('ok', 'Asset changes saved.');
    } catch (e) {
      st.busy = false;
      flash('err', 'Update failed: ' + e.message);
    }
  }

  function themeLiveReferences(themeId) {
    const refs = [];
    const theme = st.themes.find(item => item.id === themeId);
    st.collections.forEach(collection => {
      if (collection.status === 'published' && st.collectionItems.some(item => item.collection_id === collection.id && item.item_type === 'theme' && item.ref_id === themeId)) {
        refs.push('Published collection: ' + collection.name);
      }
    });
    const linkedItems = st.shopItems.filter(item =>
      item.theme_id === themeId ||
      (theme && theme.shop_item_id === item.id) ||
      (theme && item.category === 'theme' && item.preview_configuration && item.preview_configuration.value === theme.slug)
    );
    linkedItems.forEach(item => {
      const usage = st.shopUsage.find(row => row.item_id === item.id);
      const hasOwners = st.shopUsageAvailable && usage && Number(usage.owner_count) > 0;
      if (!st.shopUsageAvailable || hasOwners || (item.available && !item.archived)) {
        refs.push('Shop listing or existing owners: ' + item.name);
      }
    });
    return refs;
  }

  function iconSetLiveReferences(setId) {
    const refs = [];
    st.themes.forEach(theme => {
      if (theme.status === 'published' && theme.icon_set_id === setId) refs.push('Published theme: ' + theme.name);
    });
    st.collections.forEach(collection => {
      if (collection.status === 'published' && st.collectionItems.some(item => item.collection_id === collection.id && item.item_type === 'icon_set' && item.ref_id === setId)) {
        refs.push('Published collection: ' + collection.name);
      }
    });
    const set = st.iconSets.find(item => item.id === setId);
    const linkedShopItem = set && set.shop_item_id ? st.shopItems.find(item => item.id === set.shop_item_id) : null;
    if (linkedShopItem) {
      const usage = st.shopUsage.find(row => row.item_id === linkedShopItem.id);
      const hasOwners = st.shopUsageAvailable && usage && Number(usage.owner_count) > 0;
      if (!st.shopUsageAvailable || hasOwners || (linkedShopItem.available && !linkedShopItem.archived)) {
        refs.push('Symbols shop listing or existing owners: ' + linkedShopItem.name);
      }
    }
    return refs;
  }

  function liveAssetReferences(assetId) {
    const refs = [];
    const asset = st.assets.find(a => a.id === assetId);
    if (asset && asset.status === 'published' && asset.assignment_target) refs.push('Live game assignment: ' + asset.assignment_target);
    st.themes.forEach(theme => {
      if (theme.status === 'published' && (theme.bg_asset_id === assetId || theme.decor_asset_id === assetId)) refs.push('Published theme: ' + theme.name);
    });
    st.iconSetItems.forEach(item => {
      if (item.asset_id === assetId) {
        const set = st.iconSets.find(s => s.id === item.set_id);
        if (set && set.status === 'published') refs.push('Published icon set: ' + set.name);
      }
    });
    st.shopItems.forEach(item => {
      if (item.asset_id === assetId && shopItemIsLive(item)) refs.push('Live shop listing: ' + item.name);
    });
    st.collections.forEach(collection => {
      if (collection.status !== 'published') return;
      if (collection.cover_asset_id === assetId) refs.push('Published collection cover: ' + collection.name);
      if (st.collectionItems.some(item => item.collection_id === collection.id && item.item_type === 'asset' && item.ref_id === assetId)) {
        refs.push('Published collection: ' + collection.name);
      }
    });
    return refs;
  }

  function assetReferences(assetId) {
    const refs = [];
    const asset = st.assets.find(a => a.id === assetId);
    if (asset && asset.assignment_target) refs.push('Live game assignment: ' + asset.assignment_target);
    st.themes.forEach(t => {
      if (t.bg_asset_id === assetId || t.decor_asset_id === assetId) refs.push('Theme: ' + t.name);
    });
    st.iconSetItems.forEach(item => {
      if (item.asset_id === assetId) {
        const set = st.iconSets.find(s => s.id === item.set_id);
        refs.push('Icon set: ' + (set ? set.name : item.set_id) + ' (' + item.slot_key + ')');
      }
    });
    st.shopItems.forEach(s => {
      if (s.asset_id === assetId) refs.push('Shop item: ' + s.name);
    });
    st.collections.forEach(c => {
      if (c.cover_asset_id === assetId) refs.push('Collection cover: ' + c.name);
    });
    st.collectionItems.forEach(item => {
      if (item.item_type === 'asset' && item.ref_id === assetId) {
        const collection = st.collections.find(c => c.id === item.collection_id);
        refs.push('Collection: ' + (collection ? collection.name : item.collection_id));
      }
    });
    return refs;
  }

  async function archiveOrDeleteAsset(assetId, mode) {
    const asset = st.assets.find(a => a.id === assetId);
    if (!asset) return;
    const refs = assetReferences(assetId);
    const liveRefs = liveAssetReferences(assetId);
    if (mode === 'archive' && liveRefs.length) {
      await logActivity('archive_blocked', 'asset', assetId, 'Blocked archiving of asset "' + asset.name + '" because live content depends on it', { references: liveRefs });
      flash('err', 'This asset is used by live content: ' + liveRefs.join('; ') + '. Unpublish or unassign those items first.');
      return;
    }
    if (mode === 'delete' && refs.length) {
      await logActivity('delete_blocked', 'asset', assetId, 'Blocked permanent deletion of referenced asset "' + asset.name + '"', { references: refs });
      flash('err', 'This asset is still referenced by ' + refs.join('; ') + '. Remove those links or archive the asset instead.');
      return;
    }
    const warn = refs.length ? ' It is referenced by ' + refs.join(', ') + '.' : '';
    const ok = await studioConfirm(
      mode === 'delete' ? 'Delete Asset Permanently' : 'Archive Asset',
      mode === 'delete'
        ? 'Permanently delete "' + asset.name + '" and remove all stored file versions?' + warn + ' This cannot be undone.'
        : 'Archive "' + asset.name + '"? It will be unpublished from live surfaces.' + warn,
      mode === 'delete' ? 'Delete Permanently' : 'Archive',
      mode === 'delete'
    );
    if (!ok) return;
    st.busy = true;
    renderStudio();
    try {
      if (mode === 'delete') {
        // Clean up storage objects for current + historical versions before deleting DB record
        const vers = st.versions.filter(v => v.asset_id === assetId);
        // Remove historical objects first and the current object last. If a
        // historical cleanup fails, the current asset remains intact.
        const targets = vers.map(v => ({ bucket: v.storage_bucket, path: v.storage_path })).concat(
          [{ bucket: asset.storage_bucket, path: asset.storage_path }]
        );
        const seen = new Set();
        for (const t of targets) {
          const key = t.bucket + ':' + t.path;
          if (!seen.has(key)) {
            seen.add(key);
            await storageDelete(t.bucket, t.path);
          }
        }
        await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(assetId), { method: 'DELETE' });
        await logActivity('delete', 'asset', assetId, 'Deleted asset "' + asset.name + '" and cleaned up storage');
        if (st.selectedAssetId === assetId) st.selectedAssetId = null;
      } else {
        await moveAssetToPrivate(asset, 'archived');
        await logActivity('archive', 'asset', assetId, 'Archived asset "' + asset.name + '" and moved its active file to private storage');
      }
      st.busy = false;
      await loadAllStudioData();
      await VaultAssets.refresh();
      flash('ok', mode === 'delete' ? 'Asset and stored files deleted.' : 'Asset archived.');
    } catch (e) {
      st.busy = false;
      flash('err', 'Action failed: ' + e.message);
    }
  }

  async function duplicateAsset(assetId) {
    const asset = st.assets.find(a => a.id === assetId);
    if (!asset) return;
    st.busy = true;
    renderStudio();
    let copiedBucket = null;
    let copiedPath = null;
    let copiedAssetId = null;
    let copiedRowCreated = false;
    let copiedObjectCreated = false;
    try {
      const newId = makeId(asset.domain === 'library' ? 'ast' : asset.domain.slice(0, 3), asset.name + '-copy');
      const sourceUrl = await storageSignedUrl(asset.storage_bucket, asset.storage_path);
      if (!sourceUrl) throw new Error('The original asset file is unavailable.');
      const response = await fetch(sourceUrl);
      if (!response.ok) throw new Error('Could not read the original asset file.');
      const blob = await response.blob();
      if (!blob.size) throw new Error('The original asset file is empty.');

      const bucket = 'vault-assets-private';
      const path = asset.domain + '/' + newId + '/v1.' + asset.file_type;
      copiedBucket = bucket;
      copiedPath = path;
      copiedAssetId = newId;
      await storageUpload(bucket, path, blob, asset.mime_type);
      copiedObjectCreated = true;

      await api('/rest/v1/studio_assets', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: {
          id: newId,
          name: asset.name + ' (Copy)',
          description: asset.description,
          domain: asset.domain,
          category: asset.category,
          file_type: asset.file_type,
          mime_type: asset.mime_type,
          file_size: blob.size,
          storage_bucket: bucket,
          storage_path: path,
          public_url: null,
          status: 'draft',
          visibility: 'private',
          assignment_target: null,
          behavior_config: asset.behavior_config || {},
          tags: asset.tags || [],
          current_version: 1
        }
      });
      copiedRowCreated = true;

      await api('/rest/v1/studio_asset_versions', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: {
          asset_id: newId,
          version_number: 1,
          storage_bucket: bucket,
          storage_path: path,
          public_url: null,
          file_type: asset.file_type,
          mime_type: asset.mime_type,
          file_size: blob.size,
          change_note: 'Created as an independent copy of ' + asset.id,
          created_by: (deps.getSession && deps.getSession() && deps.getSession().user) ? deps.getSession().user.id : null
        }
      });

      await logActivity('duplicate', 'asset', newId, 'Created an independent copy of "' + asset.name + '"');
      st.selectedAssetId = newId;
      st.busy = false;
      await loadAllStudioData();
      flash('ok', 'Created an independent draft copy of "' + asset.name + '".');
    } catch (e) {
      if (copiedRowCreated && copiedAssetId) {
        try { await api('/rest/v1/studio_assets?id=eq.' + encodeURIComponent(copiedAssetId), { method: 'DELETE' }); } catch (cleanupError) {}
      }
      if (copiedObjectCreated && copiedBucket && copiedPath) {
        try { await storageDelete(copiedBucket, copiedPath); } catch (cleanupError) {}
      }
      st.busy = false;
      flash('err', 'Duplicate failed: ' + e.message);
    }
  }

  /* -----------------------------------------------------------------------------------
     7. THEME BUILDER OPERATIONS
     ----------------------------------------------------------------------------------- */
  function defaultThemeDraft() {
    return {
      id: makeId('thm', 'editorial'),
      name: 'Untitled Theme',
      slug: 'theme-' + Math.random().toString(36).slice(2, 7),
      description: '',
      status: 'draft',
      bg_asset_id: '',
      icon_set_id: '',
      decor_asset_id: '',
      palette: {
        bg: '#111315',
        surface: '#191C1F',
        surface_raised: '#22272B',
        ink: '#E8E6DF',
        ink_secondary: '#A7AAAC',
        ink_muted: '#868D91',
        border: '#343A3E',
        accent: '#D0A85C',
        accent_hover: '#E2BC75',
        on_accent: '#17140C',
        success: '#739B83',
        danger: '#B76E6E'
      },
      typography: {
        heading_font: 'Newsreader',
        body_font: 'DM Sans',
        mono_font: 'JetBrains Mono'
      },
      board_style: {
        border_style: 'solid',
        radius: '2px'
      }
    };
  }

  function selectTheme(id) {
    st.selectedThemeId = id;
    const found = st.themes.find(t => t.id === id);
    if (found) {
      st.themeDraft = JSON.parse(JSON.stringify(found));
      st.themeDraft.palette = Object.assign(defaultThemeDraft().palette, st.themeDraft.palette || {});
      st.themeDraft.typography = Object.assign(defaultThemeDraft().typography, st.themeDraft.typography || {});
      st.themeDraft.board_style = Object.assign(defaultThemeDraft().board_style, st.themeDraft.board_style || {});
    }
  }

  async function saveThemeDraft(nextStatus) {
    const d = st.themeDraft;
    if (!d) return;
    if (d.id && d.status === 'published' && nextStatus !== 'published') {
      const refs = themeLiveReferences(d.id);
      if (refs.length) {
        flash('err', 'This theme is still used by live content: ' + refs.join('; ') + '. Unlink or unpublish those items first.');
        return;
      }
    }
    if (!String(d.name || '').trim()) {
      flash('err', 'Theme name is required.');
      return;
    }
    const normalizedSlug = slugify(d.slug || d.name);
    if (st.themes.some(theme => theme.id !== d.id && theme.slug === normalizedSlug)) {
      flash('err', 'That theme slug is already in use. Choose a unique slug.');
      return;
    }
    const invalidPalette = Object.entries(d.palette || {}).find(([key, value]) => value && !/^#[0-9a-fA-F]{6}$/.test(String(value)));
    if (invalidPalette) {
      flash('err', 'Invalid colour value for "' + invalidPalette[0] + '". Use a six-digit hexadecimal colour.');
      return;
    }
    if (d.bg_asset_id && !st.assets.some(asset => asset.id === d.bg_asset_id && asset.domain === 'background' && isRegistryVisibleAsset(asset))) {
      flash('err', 'The selected theme background must be published and publicly available to the game.');
      return;
    }
    if (d.decor_asset_id && !st.assets.some(asset => asset.id === d.decor_asset_id && isRegistryVisibleAsset(asset))) {
      flash('err', 'The selected theme decoration must be published and publicly available to the game.');
      return;
    }
    if (d.icon_set_id && !st.iconSets.some(set => set.id === d.icon_set_id && set.status === 'published')) {
      flash('err', 'The selected icon set is missing or unpublished.');
      return;
    }
    st.busy = true;
    renderStudio();
    try {
      const exists = st.themes.some(t => t.id === d.id);
      const slug = slugify(d.slug || d.name);
      const status = nextStatus || d.status || 'draft';
      const payload = {
        id: d.id,
        name: d.name.trim(),
        slug,
        description: d.description || '',
        status,
        palette: d.palette,
        typography: d.typography || {},
        board_style: d.board_style || {},
        bg_asset_id: d.bg_asset_id || null,
        icon_set_id: d.icon_set_id || null,
        decor_asset_id: d.decor_asset_id || null,
        updated_at: new Date().toISOString(),
        published_at: status === 'published' ? new Date().toISOString() : (d.published_at || null)
      };

      if (exists) {
        await api('/rest/v1/studio_themes?id=eq.' + encodeURIComponent(d.id), {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: payload
        });
      } else {
        await api('/rest/v1/studio_themes', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: payload
        });
      }

      await logActivity(status, 'theme', d.id, 'Set theme "' + payload.name + '" status to ' + status);
      st.busy = false;
      await loadAllStudioData();
      selectTheme(d.id);
      await VaultAssets.refresh();
      flash('ok', 'Theme "' + payload.name + '" saved (' + status.toUpperCase() + ').');
    } catch (e) {
      st.busy = false;
      flash('err', 'Theme save failed: ' + e.message);
    }
  }

  /* -----------------------------------------------------------------------------------
     8. UI HELPERS & RENDERING
     ----------------------------------------------------------------------------------- */
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function isRegistryVisibleAsset(asset) {
    return !!asset && asset.status === 'published' && (asset.visibility === 'public' || asset.visibility === 'shop_only');
  }

  function formatBytes(b) {
    if (!b) return '0 B';
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatDateShort(iso) {
    if (!iso) return '—';
    return String(iso).slice(0, 16).replace('T', ' ') + ' UTC';
  }

  function shopItemWindowState(item) {
    const now = Date.now();
    const from = item && item.available_from ? Date.parse(item.available_from) : null;
    const until = item && item.available_until ? Date.parse(item.available_until) : null;
    if (from != null && Number.isFinite(from) && from > now) return 'scheduled';
    if (until != null && Number.isFinite(until) && until < now) return 'ended';
    return 'active';
  }

  function shopItemIsLive(item) {
    return !!(item && item.available && !item.archived && shopItemWindowState(item) === 'active');
  }

  function statusBadge(status) {
    const s = String(status || 'draft').toUpperCase();
    return el('span', 'vcs-badge vcs-st-' + status, s);
  }

  function updateStudioEntryButton() {
    let btn = document.getElementById('navStudio');
    if (!st.authorized) {
      if (btn) btn.remove();
      if (st.open) closeStudio();
      return;
    }
    if (!btn) {
      const nav = document.querySelector('.site-header nav');
      if (!nav) return;
      btn = el('button', 'vcs-entry-btn', 'Creative Studio');
      btn.type = 'button';
      btn.id = 'navStudio';
      btn.setAttribute('aria-label', 'Open Vault Creative Studio');
      btn.addEventListener('click', openStudio);
      nav.appendChild(btn);
    }
  }

  function openStudio() {
    if (!st.authorized) return;
    st.open = true;
    const shell = ensureShell();
    shell.hidden = false;
    document.body.classList.add('vcs-active');
    loadAllStudioData();
  }

  function closeStudio() {
    st.open = false;
    const shell = document.getElementById('vcsShell');
    if (shell) shell.hidden = true;
    document.body.classList.remove('vcs-active');
    VaultAssets.applyPublishedOverrides();
  }

  function ensureShell() {
    let shell = document.getElementById('vcsShell');
    if (shell) return shell;
    shell = el('div', 'vcs-shell');
    shell.id = 'vcsShell';
    shell.setAttribute('role', 'dialog');
    shell.setAttribute('aria-modal', 'true');
    shell.setAttribute('aria-label', 'Vault Creative Studio');
    document.body.appendChild(shell);
    return shell;
  }

  function renderStudio() {
    const shell = document.getElementById('vcsShell');
    if (!shell || shell.hidden) return;
    shell.textContent = '';

    const side = el('aside', 'vcs-side');
    const brand = el('div', 'vcs-brand');
    brand.appendChild(el('span', 'vcs-kicker', 'COLOR-CODE VAULT'));
    brand.appendChild(el('h2', 'vcs-logo', 'Creative Studio'));
    brand.appendChild(el('span', 'vcs-role', 'ROLE: ' + String(st.role || 'ADMIN').toUpperCase()));
    side.appendChild(brand);

    const nav = el('nav', 'vcs-nav');
    nav.setAttribute('aria-label', 'Studio Sections');
    STUDIO_NAV.forEach(item => {
      const b = el('button', 'vcs-nav-btn' + (st.section === item.id ? ' active' : ''), item.label);
      b.type = 'button';
      b.setAttribute('aria-current', st.section === item.id ? 'page' : 'false');
      b.addEventListener('click', () => {
        st.section = item.id;
        st.banner = null;
        renderStudio();
      });
      nav.appendChild(b);
    });
    side.appendChild(nav);

    const foot = el('div', 'vcs-side-foot');
    const back = el('button', 'btn sm vcs-back-btn', 'Return to Game');
    back.type = 'button';
    back.addEventListener('click', closeStudio);
    foot.appendChild(back);
    side.appendChild(foot);
    shell.appendChild(side);

    const main = el('div', 'vcs-main');
    const topbar = el('header', 'vcs-topbar');
    const curNav = STUDIO_NAV.find(n => n.id === st.section) || STUDIO_NAV[0];
    topbar.appendChild(el('h1', 'vcs-page-title', curNav.label));
    const topActions = el('div', 'vcs-top-actions');
    const refBtn = el('button', 'btn sm', st.loading ? 'Refreshing…' : 'Sync Registry');
    refBtn.type = 'button';
    refBtn.disabled = st.loading || st.busy;
    refBtn.addEventListener('click', async () => {
      await loadAllStudioData();
      await VaultAssets.refresh();
      flash('ok', 'Registry synchronized.');
    });
    topActions.appendChild(refBtn);
    topbar.appendChild(topActions);
    main.appendChild(topbar);

    if (st.banner) {
      const bn = el('div', 'vcs-banner ' + st.banner.type, st.banner.text);
      bn.setAttribute('role', 'status');
      main.appendChild(bn);
    }

    const body = el('div', 'vcs-body');
    if (st.loading) {
      body.appendChild(el('p', 'vcs-muted', 'Loading Studio records from Supabase…'));
    } else {
      switch (st.section) {
        case 'overview': renderOverview(body); break;
        case 'library': renderAssetManager(body, 'library', 'All Assets', ['general','background','icon','illustration','texture','logo']); break;
        case 'backgrounds': renderBackgroundManager(body); break;
        case 'icons': renderIconLibrary(body); break;
        case 'illustrations': renderAssetManager(body, 'illustration', 'Illustrations & Textures', ILLUS_CATEGORIES); break;
        case 'themes': renderThemeBuilder(body); break;
        case 'collections': renderCollections(body); break;
        case 'shop': renderShopManager(body); break;
        case 'vaultpass': renderVaultPassManager(body); break;
        case 'preview': renderPreviewStudio(body); break;
        case 'history': renderVersionHistory(body); break;
        case 'settings': renderSettings(body); break;
      }
    }
    main.appendChild(body);
    shell.appendChild(main);
  }

  /* ---- SECTION 1: OVERVIEW ---- */
  function renderOverview(body) {
    const total = st.assets.length;
    const published = st.assets.filter(a => a.status === 'published').length;
    const drafts = st.assets.filter(a => a.status === 'draft').length;
    const archived = st.assets.filter(a => a.status === 'archived').length;
    const bgs = st.assets.filter(a => a.domain === 'background').length;
    const icons = st.assets.filter(a => a.domain === 'icon').length;
    const illus = st.assets.filter(a => a.domain === 'illustration' || a.domain === 'texture').length;
    const totalBytes = st.assets.reduce((acc, a) => acc + (Number(a.file_size) || 0), 0);

    const liveShop = st.shopItems.filter(shopItemIsLive).length;
    const unavailableShop = st.shopItems.filter(item => !item.archived && !shopItemIsLive(item)).length;
    const archivedShop = st.shopItems.filter(item => !!item.archived).length;
    const kpis = [
      ['Total Assets', total],
      ['Published', published],
      ['Drafts', drafts],
      ['Archived', archived],
      ['Backgrounds', bgs],
      ['Icons', icons],
      ['Icon Sets', st.iconSets.length],
      ['Illustrations', illus],
      ['Themes', st.themes.length],
      ['Collections', st.collections.length],
      ['Live Shop Listings', liveShop],
      ['Unavailable Listings', unavailableShop],
      ['Archived Listings', archivedShop]
    ];
    if (st.shopUsageAvailable) {
      const paidPurchases = st.shopUsage.reduce((sum, row) => sum + (Number(row.paid_purchase_count) || 0), 0);
      kpis.push(['Paid Purchases', paidPurchases]);
    }
    kpis.push(['Storage Used', formatBytes(totalBytes)]);

    const grid = el('div', 'vcs-kpi-grid');
    kpis.forEach(([lbl, val]) => {
      const card = el('div', 'vcs-kpi');
      card.appendChild(el('span', 'label', lbl));
      card.appendChild(el('strong', 'vcs-kpi-val', String(val)));
      grid.appendChild(card);
    });
    body.appendChild(grid);

    const qaSec = el('section', 'vcs-panel');
    qaSec.appendChild(el('h3', 'vcs-sec-h', 'Quick Actions'));
    const qaRow = el('div', 'vcs-btn-row');
    [
      ['Upload Asset', () => { st.section = 'library'; renderStudio(); }],
      ['Create Theme', () => { st.themeDraft = defaultThemeDraft(); st.selectedThemeId = null; st.section = 'themes'; renderStudio(); }],
      ['Create Collection', () => { st.section = 'collections'; renderStudio(); }],
      ['Add Shop Listing', () => { st.section = 'shop'; renderStudio(); }],
      ['Manage Icon Sets', () => { st.section = 'icons'; renderStudio(); }],
      ['Open Preview Studio', () => { st.section = 'preview'; renderStudio(); }]
    ].forEach(([lbl, fn]) => {
      const b = el('button', 'btn sm', lbl);
      b.type = 'button';
      b.addEventListener('click', fn);
      qaRow.appendChild(b);
    });
    qaSec.appendChild(qaRow);
    body.appendChild(qaSec);

    const cols = el('div', 'vcs-two-col');

    const recentAssets = el('section', 'vcs-panel');
    recentAssets.appendChild(el('h3', 'vcs-sec-h', 'Recently Modified Assets'));
    if (!st.assets.length) {
      recentAssets.appendChild(el('p', 'vcs-muted', 'No assets uploaded yet.'));
    } else {
      st.assets.slice(0, 6).forEach(a => {
        const row = el('div', 'vcs-list-row');
        const left = el('div');
        left.appendChild(el('strong', null, a.name));
        left.appendChild(el('span', 'vcs-meta', a.domain + ' · ' + a.file_type.toUpperCase() + ' · v' + a.current_version));
        row.appendChild(left);
        row.appendChild(statusBadge(a.status));
        recentAssets.appendChild(row);
      });
    }
    cols.appendChild(recentAssets);

    const recentAct = el('section', 'vcs-panel');
    recentAct.appendChild(el('h3', 'vcs-sec-h', 'Recent Administrative Activity'));
    if (!st.activity.length) {
      recentAct.appendChild(el('p', 'vcs-muted', 'No administrative actions recorded yet.'));
    } else {
      st.activity.slice(0, 10).forEach(act => {
        const row = el('div', 'vcs-list-row');
        const left = el('div');
        left.appendChild(el('strong', null, act.summary));
        left.appendChild(el('span', 'vcs-meta', String(act.action || 'action').toUpperCase() + ' · ' + String(act.entity_type || 'record') + ' · ' + String(act.entity_id || '')));
        left.appendChild(el('span', 'vcs-meta', formatDateShort(act.created_at)));
        row.appendChild(left);
        recentAct.appendChild(row);
      });
    }
    cols.appendChild(recentAct);
    body.appendChild(cols);
  }

  /* ---- SECTION 2 & 5: CENTRAL ASSET LIBRARY & ILLUSTRATIONS ---- */
  function renderAssetManager(body, domainFilter, heading, categories) {
    const upPanel = el('section', 'vcs-panel');
    const maxMb = Math.round((st.settings.max_upload_bytes || 5242880) / (1024 * 1024) * 10) / 10;
    upPanel.appendChild(el('h3', 'vcs-sec-h', 'Upload ' + heading));
    upPanel.appendChild(el('p', 'vcs-desc', 'Supported formats: ' + (st.settings.allowed_formats || []).join(', ').toUpperCase() + '. Max file size: ' + maxMb + ' MB. SVGs are automatically sanitized.'));

    const drop = el('div', 'vcs-dropzone');
    drop.tabIndex = 0;
    drop.setAttribute('role', 'button');
    drop.setAttribute('aria-label', 'Drop files here or click to select files');
    drop.appendChild(el('p', null, st.busy ? 'Uploading and validating files…' : 'Drag and drop files here, or click to browse'));

    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp';
    input.hidden = true;
    input.addEventListener('change', () => uploadFiles(input.files, domainFilter === 'library' ? 'library' : domainFilter, categories[0]));

    drop.addEventListener('click', () => input.click());
    drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', e => {
      e.preventDefault();
      drop.classList.remove('drag');
      if (e.dataTransfer && e.dataTransfer.files) uploadFiles(e.dataTransfer.files, domainFilter === 'library' ? 'library' : domainFilter, categories[0]);
    });
    upPanel.appendChild(drop);
    upPanel.appendChild(input);
    if (st.uploadProgress) {
      const progressWrap = el('div', 'vcs-sub-box');
      const progressText = el('span', 'vcs-meta', 'Preparing ' + st.uploadProgress.fileName);
      progressText.id = 'vcsUploadProgressText';
      const track = el('div');
      track.style.cssText = 'height:6px;background:var(--surface-raised);border:1px solid var(--border);overflow:hidden;margin:8px 0';
      const fill = el('div');
      fill.id = 'vcsUploadProgressFill';
      fill.style.cssText = 'height:100%;width:' + (st.uploadProgress.percent || 0) + '%;background:var(--accent);transition:width .12s linear';
      track.appendChild(fill);
      progressWrap.appendChild(progressText);
      progressWrap.appendChild(track);
      const cancel = el('button', 'btn sm danger', 'Cancel Upload');
      cancel.type = 'button';
      cancel.addEventListener('click', () => {
        st.uploadCancelled = true;
        if (st.uploadXhr) st.uploadXhr.abort();
        else {
          const label = document.getElementById('vcsUploadProgressText');
          if (label) label.textContent = 'Cancelling after the current operation…';
        }
      });
      progressWrap.appendChild(cancel);
      upPanel.appendChild(progressWrap);
    }
    body.appendChild(upPanel);

    const bar = el('div', 'vcs-filter-bar');
    const q = document.createElement('input');
    q.type = 'text';
    q.placeholder = 'Search by name, ID, or tag…';
    q.value = st.search;
    q.addEventListener('input', () => { st.search = q.value; renderStudio(); });
    bar.appendChild(q);

    const stSel = makeSelect([['all','All Statuses'],['draft','Draft'],['published','Published'],['archived','Archived']], st.filterStatus, v => { st.filterStatus = v; st.assetPage = 1; renderStudio(); });
    const tpSel = makeSelect([['all','All Formats'],['svg','SVG'],['png','PNG'],['jpg','JPG'],['jpeg','JPEG'],['webp','WebP']], st.filterType, v => { st.filterType = v; st.assetPage = 1; renderStudio(); });
    const categoryOptions = Array.from(new Set(st.assets
      .filter(a => domainFilter === 'library' || (domainFilter === 'illustration' ? ['illustration','texture'].includes(a.domain) : a.domain === domainFilter))
      .map(a => a.category).filter(Boolean))).sort();
    const catSel = makeSelect([['all','All Categories']].concat(categoryOptions.map(c => [c,c])), st.filterCategory, v => { st.filterCategory = v; st.assetPage = 1; renderStudio(); });
    const assignmentSel = makeSelect([['all','All Assignments'],['assigned','Assigned'],['unassigned','Unassigned']], st.filterAssignment, v => { st.filterAssignment = v; st.assetPage = 1; renderStudio(); });
    const srSel = makeSelect([
      ['updated_desc','Last Modified'],
      ['created_desc','Upload Date'],
      ['name_asc','Name (A–Z)'],
      ['category_asc','Category (A–Z)'],
      ['status_asc','Status']
    ], st.sortBy, v => { st.sortBy = v; st.assetPage = 1; renderStudio(); });
    const viewSel = makeSelect([['grid','Grid View'],['list','List View']], st.assetView, v => { st.assetView = v; renderStudio(); });
    bar.appendChild(stSel);
    bar.appendChild(tpSel);
    bar.appendChild(catSel);
    bar.appendChild(assignmentSel);
    bar.appendChild(srSel);
    bar.appendChild(viewSel);
    body.appendChild(bar);

    let list = st.assets.filter(a => {
      if (domainFilter === 'illustration' && a.domain !== 'illustration' && a.domain !== 'texture') return false;
      if (domainFilter === 'background' && a.domain !== 'background') return false;
      if (domainFilter === 'icon' && a.domain !== 'icon') return false;
      if (st.filterStatus !== 'all' && a.status !== st.filterStatus) return false;
      if (st.filterType !== 'all' && a.file_type !== st.filterType) return false;
      if (st.filterCategory !== 'all' && a.category !== st.filterCategory) return false;
      if (st.filterAssignment === 'assigned' && !a.assignment_target) return false;
      if (st.filterAssignment === 'unassigned' && a.assignment_target) return false;
      if (st.search) {
        const s = st.search.toLowerCase();
        const hay = (a.name + ' ' + a.id + ' ' + (a.tags || []).join(' ')).toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (st.sortBy === 'name_asc') return a.name.localeCompare(b.name);
      if (st.sortBy === 'created_desc') return String(b.created_at).localeCompare(String(a.created_at));
      if (st.sortBy === 'category_asc') return String(a.category || '').localeCompare(String(b.category || ''));
      if (st.sortBy === 'status_asc') return String(a.status || '').localeCompare(String(b.status || ''));
      return String(b.updated_at).localeCompare(String(a.updated_at));
    });

    const totalPages = Math.max(1, Math.ceil(list.length / st.assetPageSize));
    st.assetPage = Math.min(Math.max(1, st.assetPage || 1), totalPages);
    const pageStart = (st.assetPage - 1) * st.assetPageSize;
    const visibleAssets = list.slice(pageStart, pageStart + st.assetPageSize);

    const listMeta = el('div', 'vcs-meta');
    listMeta.style.margin = '0 0 10px';
    listMeta.textContent = list.length + ' asset(s) · Page ' + st.assetPage + ' of ' + totalPages;
    body.appendChild(listMeta);

    const split = el('div', 'vcs-split');
    const gridWrap = el('div', 'vcs-asset-grid');
    if (st.assetView === 'list') {
      gridWrap.style.display = 'flex';
      gridWrap.style.flexDirection = 'column';
      gridWrap.style.gap = '8px';
    }
    if (!list.length) {
      gridWrap.appendChild(el('p', 'vcs-muted', 'No assets match the current filters.'));
    } else {
      visibleAssets.forEach(a => {
        const card = el('button', 'vcs-asset-card' + (st.selectedAssetId === a.id ? ' sel' : ''));
        card.type = 'button';
        card.addEventListener('click', () => { st.selectedAssetId = a.id; renderStudio(); });

        const thumb = el('div', 'vcs-thumb');
        thumb.style.flex = '0 0 ' + (st.assetView === 'list' ? '72px' : 'auto');
        const img = document.createElement('img');
        img.alt = a.name;
        img.loading = 'lazy';
        thumb.appendChild(img);
        if (a.public_url) {
          img.src = a.public_url;
        } else {
          img.style.opacity = '0.55';
          storageSignedUrl(a.storage_bucket, a.storage_path).then(url => {
            if (url && img.isConnected) {
              img.src = url;
              img.style.opacity = '1';
            }
          }).catch(() => {
            if (img.isConnected) thumb.appendChild(el('span', 'vcs-meta', 'Private preview unavailable'));
          });
        }
        card.appendChild(thumb);

        const meta = el('div', 'vcs-card-meta');
        meta.style.flex = '1';
        meta.appendChild(el('strong', null, a.name));
        const sub = el('div', 'vcs-card-sub');
        sub.appendChild(el('span', 'vcs-meta', a.file_type.toUpperCase() + ' · ' + formatBytes(a.file_size)));
        sub.appendChild(statusBadge(a.status));
        meta.appendChild(sub);
        const detail = el('div', 'vcs-meta');
        detail.textContent = a.id + ' · ' + (a.category || 'Uncategorized') + ' · ' + (a.assignment_target || 'Unassigned') + ' · Updated ' + formatDateShort(a.updated_at);
        meta.appendChild(detail);
        card.appendChild(meta);
        if (st.assetView === 'list') {
          card.style.display = 'flex';
          card.style.alignItems = 'center';
          card.style.gap = '14px';
          card.style.width = '100%';
          card.style.textAlign = 'left';
        }
        gridWrap.appendChild(card);
      });
    }
    split.appendChild(gridWrap);

    const pager = el('div', 'vcs-btn-row');
    pager.style.marginTop = '12px';
    const prev = el('button', 'btn sm', 'Previous');
    prev.type = 'button';
    prev.disabled = st.assetPage <= 1;
    prev.addEventListener('click', () => { st.assetPage = Math.max(1, st.assetPage - 1); renderStudio(); });
    const next = el('button', 'btn sm', 'Next');
    next.type = 'button';
    next.disabled = st.assetPage >= totalPages;
    next.addEventListener('click', () => { st.assetPage = Math.min(totalPages, st.assetPage + 1); renderStudio(); });
    pager.appendChild(prev);
    pager.appendChild(el('span', 'vcs-meta', 'Showing ' + (list.length ? pageStart + 1 : 0) + '–' + Math.min(pageStart + st.assetPageSize, list.length) + ' of ' + list.length));
    pager.appendChild(next);
    body.appendChild(pager);

    const sel = st.assets.find(a => a.id === st.selectedAssetId) || list[0] || null;
    if (sel) {
      split.appendChild(buildAssetInspector(sel, categories));
    }
    body.appendChild(split);
  }

  function buildAssetInspector(asset, categories) {
    const insp = el('aside', 'vcs-inspector');
    insp.appendChild(el('h3', 'vcs-sec-h', 'Asset Inspector'));
    insp.appendChild(el('p', 'vcs-mono-id', asset.id + ' · v' + asset.current_version));
    const details = el('div', 'vcs-sub-box');
    [
      ['File', String(asset.file_type || '').toUpperCase() + ' · ' + formatBytes(asset.file_size)],
      ['Status', asset.status || 'unknown'],
      ['Assignment', asset.assignment_target || 'Unassigned'],
      ['Storage', asset.storage_bucket || 'Unknown bucket'],
      ['Path', asset.storage_path || 'Unknown path'],
      ['Created', formatDateShort(asset.created_at)],
      ['Modified', formatDateShort(asset.updated_at)]
    ].forEach(([label, value]) => {
      const line = el('div', 'vcs-list-row');
      line.appendChild(el('span', 'vcs-meta', label));
      line.appendChild(el('span', 'vcs-meta', value));
      details.appendChild(line);
    });
    const refs = assetReferences(asset.id);
    details.appendChild(el('strong', null, 'Associations'));
    details.appendChild(el('p', 'vcs-meta', refs.length ? refs.join(' · ') : 'No linked themes, icon mappings, collections or shop listings.'));
    insp.appendChild(details);

    const pv = el('div', 'vcs-insp-preview');
    if (asset.public_url) {
      const img = document.createElement('img');
      img.src = asset.public_url;
      img.alt = asset.name;
      pv.appendChild(img);
    } else {
      const loadBtn = el('button', 'btn sm', 'Load Private Draft Preview');
      loadBtn.type = 'button';
      loadBtn.addEventListener('click', async () => {
        const url = await storageSignedUrl(asset.storage_bucket, asset.storage_path);
        if (url) {
          pv.textContent = '';
          const img = document.createElement('img');
          img.src = url;
          img.alt = asset.name;
          pv.appendChild(img);
        }
      });
      pv.appendChild(loadBtn);
    }
    insp.appendChild(pv);

    const nmIn = makeInput('Name', asset.name);
    const descIn = makeInput('Description', asset.description || '');
    const tagsIn = makeInput('Tags (comma-separated)', (asset.tags || []).join(', '));
    const domSel = makeSelect([['library','Library'],['background','Background'],['icon','Icon'],['illustration','Illustration'],['texture','Texture']], asset.domain, () => {});
    const catIn = makeInput('Category', asset.category || 'general');

    insp.appendChild(nmIn.wrap);
    insp.appendChild(descIn.wrap);
    insp.appendChild(tagsIn.wrap);
    insp.appendChild(wrapLabel('Domain', domSel));
    insp.appendChild(catIn.wrap);

    let bgSize, bgPosition, bgRep, bgAtt, bgTarget, bgOp;
    if (asset.domain === 'background') {
      const bc = asset.behavior_config || {};
      bgTarget = makeSelect([['', 'Unassigned']].concat(BG_CATEGORIES), asset.assignment_target || '', () => {});
      bgSize = makeSelect([['cover','Cover'],['contain','Contain'],['auto','Center / Auto']], bc.size || 'cover', () => {});
      bgPosition = makeSelect([
        ['center center','Center'],
        ['top center','Top Center'],
        ['bottom center','Bottom Center'],
        ['left center','Left Center'],
        ['right center','Right Center'],
        ['center top','Center Top']
      ], bc.position || 'center center', () => {});
      bgRep = makeSelect([['no-repeat','No Repeat'],['repeat','Repeat']], bc.repeat || 'no-repeat', () => {});
      bgAtt = makeSelect([['fixed','Fixed'],['scroll','Scrolling']], bc.attachment || 'fixed', () => {});
      bgOp = makeInput('Readability Overlay (0.50 - 0.96)', String(bc.overlay_opacity != null ? bc.overlay_opacity : 0.86));
      insp.appendChild(wrapLabel('Assigned Game Location', bgTarget));
      insp.appendChild(wrapLabel('Sizing Mode', bgSize));
      insp.appendChild(wrapLabel('Position', bgPosition));
      insp.appendChild(wrapLabel('Repeat Mode', bgRep));
      insp.appendChild(wrapLabel('Scroll Behavior', bgAtt));
      insp.appendChild(bgOp.wrap);
    }

    const saveBtn = el('button', 'btn primary sm', 'Save Metadata');
    saveBtn.type = 'button';
    saveBtn.disabled = st.busy;
    saveBtn.addEventListener('click', () => {
      const patch = {
        name: nmIn.input.value.trim() || asset.name,
        description: descIn.input.value.trim(),
        domain: domSel.value,
        category: catIn.input.value.trim() || 'general',
        tags: tagsIn.input.value.split(',').map(t => t.trim()).filter(Boolean)
      };
      if (bgTarget) {
        patch.assignment_target = bgTarget.value || null;
        patch.behavior_config = Object.assign({}, asset.behavior_config || {}, {
          size: bgSize.value,
          position: bgPosition.value,
          repeat: bgRep.value,
          attachment: bgAtt.value,
          overlay_opacity: Math.min(0.98, Math.max(0.4, parseFloat(bgOp.input.value) || 0.86))
        });
      } else if (domSel.value !== 'background') {
        patch.assignment_target = null;
      }
      updateAssetMeta(asset.id, patch);
    });
    insp.appendChild(saveBtn);

    const repWrap = el('div', 'vcs-sub-box');
    repWrap.appendChild(el('span', 'label', 'Replace File (Preserves Version History)'));
    const repFile = document.createElement('input');
    repFile.type = 'file';
    repFile.accept = '.svg,.png,.jpg,.jpeg,.webp';
    const repNote = document.createElement('input');
    repNote.type = 'text';
    repNote.placeholder = 'Version note (optional)';
    const repBtn = el('button', 'btn sm', 'Upload New Version');
    repBtn.type = 'button';
    repBtn.disabled = st.busy;
    repBtn.addEventListener('click', () => {
      if (repFile.files && repFile.files[0]) replaceAssetFile(asset.id, repFile.files[0], repNote.value.trim());
    });
    repWrap.appendChild(repFile);
    repWrap.appendChild(repNote);
    repWrap.appendChild(repBtn);
    insp.appendChild(repWrap);

    const actRow = el('div', 'vcs-btn-row');
    if (asset.status !== 'published') {
      const pub = el('button', 'btn primary sm', 'Publish');
      pub.type = 'button';
      pub.addEventListener('click', () => publishAsset(asset.id));
      actRow.appendChild(pub);
    } else {
      const unpub = el('button', 'btn sm', 'Unpublish');
      unpub.type = 'button';
      unpub.addEventListener('click', () => unpublishAsset(asset.id));
      actRow.appendChild(unpub);
    }
    const dup = el('button', 'btn sm', 'Duplicate');
    dup.type = 'button';
    dup.addEventListener('click', () => duplicateAsset(asset.id));
    actRow.appendChild(dup);

    const histBtn = el('button', 'btn sm', 'Versions');
    histBtn.type = 'button';
    histBtn.addEventListener('click', () => { st.versionAssetId = asset.id; st.section = 'history'; renderStudio(); });
    actRow.appendChild(histBtn);

    if (asset.status !== 'archived') {
      const arc = el('button', 'btn sm', 'Archive');
      arc.type = 'button';
      arc.addEventListener('click', () => archiveOrDeleteAsset(asset.id, 'archive'));
      actRow.appendChild(arc);
    } else {
      const rst = el('button', 'btn sm', 'Restore to Draft');
      rst.type = 'button';
      rst.addEventListener('click', async () => {
        await updateAssetMeta(asset.id, { status: 'draft', visibility: 'private', published_at: null });
        await logActivity('restore', 'asset', asset.id, 'Restored asset "' + asset.name + '" as an unpublished draft');
      });
      actRow.appendChild(rst);
    }

    const del = el('button', 'btn sm danger', 'Delete');
    del.type = 'button';
    del.addEventListener('click', () => archiveOrDeleteAsset(asset.id, 'delete'));
    actRow.appendChild(del);
    insp.appendChild(actRow);

    return insp;
  }

  /* ---- SECTION 3: BACKGROUND MANAGER ---- */
  function renderBackgroundManager(body) {
    const info = el('section', 'vcs-panel');
    info.appendChild(el('h3', 'vcs-sec-h', 'Background Location Assignments'));
    info.appendChild(el('p', 'vcs-desc', 'Backgrounds are never applied automatically on upload. Assign a published background explicitly to a game location below.'));

    const mapGrid = el('div', 'vcs-map-grid');
    BG_CATEGORIES.forEach(([targetKey, targetLabel]) => {
      const assigned = st.assets.find(a => a.assignment_target === targetKey && a.status === 'published');
      const card = el('div', 'vcs-map-card');
      card.appendChild(el('span', 'label', targetLabel));
      card.appendChild(el('strong', null, assigned ? assigned.name : 'Default Dark Surface'));
      card.appendChild(el('span', 'vcs-meta', targetKey));
      mapGrid.appendChild(card);
    });
    info.appendChild(mapGrid);
    body.appendChild(info);

    renderAssetManager(body, 'background', 'Backgrounds', BG_CATEGORIES.map(c => c[1]));
  }

  /* ---- SECTION 4: ICON LIBRARY ---- */
  function renderIconLibrary(body) {
    const setPanel = el('section', 'vcs-panel');
    setPanel.appendChild(el('h3', 'vcs-sec-h', 'Icon Sets & Explicit Interface Mapping'));
    setPanel.appendChild(el('p', 'vcs-desc', 'Create named icon sets, switch between sets, publish them, and map icons explicitly to interface controls or puzzle symbols.'));

    const row = el('div', 'vcs-btn-row');
    const nameIn = document.createElement('input');
    nameIn.type = 'text';
    nameIn.placeholder = 'New icon set name (e.g., Editorial Line Set)';
    const createBtn = el('button', 'btn primary sm', 'Create Icon Set');
    createBtn.type = 'button';
    createBtn.addEventListener('click', async () => {
      const nm = nameIn.value.trim();
      if (!nm) return;
      const id = makeId('iset', nm);
      await api('/rest/v1/studio_icon_sets', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: { id, name: nm, status: 'draft' }
      });
      await logActivity('create', 'icon_set', id, 'Created icon set "' + nm + '"');
      st.selectedIconSetId = id;
      await loadAllStudioData();
      flash('ok', 'Icon set "' + nm + '" created.');
    });
    row.appendChild(nameIn);
    row.appendChild(createBtn);
    setPanel.appendChild(row);

    if (st.iconSets.length) {
      const activeSet = st.iconSets.find(s => s.id === st.selectedIconSetId) || st.iconSets[0];
      const setBar = el('div', 'vcs-btn-row');
      const setPicker = makeSelect(
        st.iconSets.map(s => [s.id, s.name + ' (' + s.status + ')']),
        activeSet.id,
        val => { st.selectedIconSetId = val; renderStudio(); }
      );
      const pubSetB = el('button', 'btn sm', activeSet.status === 'published' ? 'Unpublish Set' : 'Publish Set');
      pubSetB.type = 'button';
      pubSetB.addEventListener('click', async () => {
        const nextSt = activeSet.status === 'published' ? 'draft' : 'published';
        if (nextSt === 'published') {
          const mappings = st.iconSetItems.filter(item => item.set_id === activeSet.id);
          const invalid = mappings.filter(item => {
            const asset = st.assets.find(a => a.id === item.asset_id);
            return !asset || asset.domain !== 'icon' || !isRegistryVisibleAsset(asset);
          });
          if (invalid.length) {
            flash('err', 'Publish all mapped icon assets before publishing this set. Unmapped slots will use built-in defaults.');
            return;
          }
        } else {
          const refs = iconSetLiveReferences(activeSet.id);
          if (refs.length) {
            flash('err', 'This icon set is used by live content: ' + refs.join('; ') + '. Unlink or unpublish those items first.');
            return;
          }
        }
        try {
          await api('/rest/v1/studio_icon_sets?id=eq.' + encodeURIComponent(activeSet.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: { status: nextSt, updated_at: new Date().toISOString() }
          });
          await logActivity(nextSt === 'published' ? 'publish' : 'unpublish', 'icon_set', activeSet.id, 'Set icon set "' + activeSet.name + '" to ' + nextSt);
          await loadAllStudioData();
          await VaultAssets.refresh();
          flash('ok', 'Icon set "' + activeSet.name + '" is now ' + nextSt + '.');
        } catch (e) { flash('err', 'Could not change icon set status: ' + e.message); }
      });
      const shopLink = makeSelect(
        [['', 'Not linked to a shop item']].concat(
          st.shopItems.filter(item => item.slot === 'symbols').map(item => [item.id, 'Shop item: ' + item.name])
        ),
        activeSet.shop_item_id || '',
        async val => {
          const conflictingSet = val && st.iconSets.find(set => set.id !== activeSet.id && set.shop_item_id === val);
          if (conflictingSet) {
            shopLink.value = activeSet.shop_item_id || '';
            flash('err', 'That shop listing is already linked to icon set "' + conflictingSet.name + '". Each symbols listing can activate only one icon set.');
            return;
          }

          const oldShopItem = activeSet.shop_item_id
            ? st.shopItems.find(item => item.id === activeSet.shop_item_id)
            : null;
          const newShopItem = val ? st.shopItems.find(item => item.id === val) : null;

          if (val && !newShopItem) {
            shopLink.value = activeSet.shop_item_id || '';
            flash('err', 'The selected shop listing could not be verified. Refresh the Studio and try again.');
            return;
          }

          if (val && val !== activeSet.shop_item_id) {
            if (!st.shopUsageAvailable) {
              shopLink.value = activeSet.shop_item_id || '';
              flash('err', 'Ownership statistics are unavailable. Apply the reviewed management migration before changing shop links.');
              return;
            }
            const newUsage = st.shopUsage.find(row => row.item_id === val);
            if (newUsage && Number(newUsage.owner_count) > 0) {
              shopLink.value = activeSet.shop_item_id || '';
              flash('err', 'That shop listing already has owners. Do not change the cosmetic it activates for existing players.');
              return;
            }
            if (shopItemIsLive(newShopItem) && activeSet.status !== 'published') {
              shopLink.value = activeSet.shop_item_id || '';
              flash('err', 'Publish this icon set before linking it to an available shop listing, or make the listing unavailable first.');
              return;
            }
          }

          if (oldShopItem && val !== activeSet.shop_item_id) {
            const oldUsage = st.shopUsage.find(row => row.item_id === activeSet.shop_item_id);
            if (!st.shopUsageAvailable || (oldUsage && Number(oldUsage.owner_count) > 0) || shopItemIsLive(oldShopItem)) {
              shopLink.value = activeSet.shop_item_id || '';
              flash('err', 'Make the existing listing unavailable and verify that it has no owners before removing or changing this link.');
              return;
            }
          }

          try {
            await api('/rest/v1/studio_icon_sets?id=eq.' + encodeURIComponent(activeSet.id), {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: { shop_item_id: val || null, updated_at: new Date().toISOString() }
            });
            await loadAllStudioData();
            await VaultAssets.refresh();
            flash('ok', val ? 'Linked icon set to the selected shop item.' : 'Removed the shop link.');
          } catch (e) { flash('err', 'Could not update icon set shop link: ' + e.message); }
        }
      );
      shopLink.setAttribute('aria-label', 'Shop item that activates this icon set');
      pubSetB.disabled = activeSet.status === 'archived';
      setBar.appendChild(setPicker);
      setBar.appendChild(shopLink);
      setBar.appendChild(pubSetB);
      setPanel.appendChild(setBar);

      const detailsRow = el('div', 'vcs-btn-row');
      const setName = makeInput('Icon Set Name', activeSet.name);
      const setDescription = makeInput('Description', activeSet.description || '');
      const saveSetB = el('button', 'btn sm', 'Save Set Details');
      saveSetB.type = 'button';
      saveSetB.disabled = activeSet.status === 'archived';
      saveSetB.addEventListener('click', async () => {
        if (!setName.input.value.trim()) { flash('err', 'Icon set name is required.'); return; }
        try {
          await api('/rest/v1/studio_icon_sets?id=eq.' + encodeURIComponent(activeSet.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: { name: setName.input.value.trim(), description: setDescription.input.value.trim(), updated_at: new Date().toISOString() }
          });
          await logActivity('update', 'icon_set', activeSet.id, 'Updated icon set "' + setName.input.value.trim() + '"');
          await loadAllStudioData();
          flash('ok', 'Icon set details saved.');
        } catch (e) { flash('err', 'Could not save icon set: ' + e.message); }
      });
      detailsRow.appendChild(setName.wrap);
      detailsRow.appendChild(setDescription.wrap);
      detailsRow.appendChild(saveSetB);

      const duplicateSetB = el('button', 'btn sm', 'Duplicate Icon Set');
      duplicateSetB.type = 'button';
      duplicateSetB.disabled = st.busy;
      duplicateSetB.addEventListener('click', async () => {
        const newId = makeId('iset', activeSet.name + '-copy');
        const sourceItems = st.iconSetItems.filter(item => item.set_id === activeSet.id);
        try {
          await api('/rest/v1/studio_icon_sets', {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: { id: newId, name: activeSet.name + ' (Copy)', description: activeSet.description || '', status: 'draft', shop_item_id: null }
          });
          if (sourceItems.length) {
            await api('/rest/v1/studio_icon_set_items', {
              method: 'POST',
              headers: { Prefer: 'return=minimal' },
              body: sourceItems.map(item => ({ set_id: newId, slot_key: item.slot_key, asset_id: item.asset_id }))
            });
          }
          await logActivity('duplicate', 'icon_set', newId, 'Duplicated icon set "' + activeSet.name + '"');
          st.selectedIconSetId = newId;
          await loadAllStudioData();
          flash('ok', 'Duplicated icon set and copied ' + sourceItems.length + ' icon mapping(s) as a draft.');
        } catch (e) {
          try { await api('/rest/v1/studio_icon_sets?id=eq.' + encodeURIComponent(newId), { method: 'DELETE' }); } catch (cleanupError) {}
          flash('err', 'Icon set duplication failed: ' + e.message);
        }
      });
      detailsRow.appendChild(duplicateSetB);

      const archiveSetB = el('button', 'btn sm', activeSet.status === 'archived' ? 'Restore as Draft' : 'Archive Set');
      archiveSetB.type = 'button';
      archiveSetB.addEventListener('click', async () => {
        const archived = activeSet.status === 'archived';
        if (!archived) {
          const refs = iconSetLiveReferences(activeSet.id);
          if (refs.length) {
            flash('err', 'This icon set is used by live content: ' + refs.join('; ') + '. Unlink or unpublish those items first.');
            return;
          }
        }
        const ok = await studioConfirm(archived ? 'Restore Icon Set' : 'Archive Icon Set',
          archived ? 'Restore this icon set as a draft? It will not become active until published.' : 'Archive this icon set? Existing player inventory is preserved.',
          archived ? 'Restore as Draft' : 'Archive', false);
        if (!ok) return;
        try {
          const nextStatus = archived ? 'draft' : 'archived';
          await api('/rest/v1/studio_icon_sets?id=eq.' + encodeURIComponent(activeSet.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: { status: nextStatus, updated_at: new Date().toISOString() }
          });
          await logActivity(archived ? 'restore' : 'archive', 'icon_set', activeSet.id, (archived ? 'Restored' : 'Archived') + ' icon set "' + activeSet.name + '"');
          await loadAllStudioData();
          await VaultAssets.refresh();
          flash('ok', archived ? 'Icon set restored as a draft.' : 'Icon set archived.');
        } catch (e) { flash('err', 'Could not change icon set status: ' + e.message); }
      });
      detailsRow.appendChild(archiveSetB);
      setPanel.appendChild(detailsRow);

      const mapWrap = el('div', 'vcs-icon-map');
      mapWrap.appendChild(el('h4', 'vcs-sub-h', 'Slot Mappings for: ' + activeSet.name));
      const icons = st.assets.filter(a => a.domain === 'icon');
      ICON_SLOTS.forEach(([slotKey, slotLabel]) => {
        const curItem = st.iconSetItems.find(i => i.set_id === activeSet.id && i.slot_key === slotKey);
        const line = el('div', 'vcs-list-row');
        line.appendChild(el('span', null, slotLabel));
        const sel = makeSelect([['', 'Built-in Default']].concat(icons.map(ic => [ic.id, ic.name])), curItem ? curItem.asset_id : '', async val => {
          if (!val) {
            await api('/rest/v1/studio_icon_set_items?set_id=eq.' + encodeURIComponent(activeSet.id) + '&slot_key=eq.' + encodeURIComponent(slotKey), { method: 'DELETE' });
          } else {
            await api('/rest/v1/studio_icon_set_items?on_conflict=set_id,slot_key', {
              method: 'POST',
              headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
              body: { set_id: activeSet.id, slot_key: slotKey, asset_id: val }
            });
          }
          await logActivity('update', 'icon_set', activeSet.id, 'Updated icon mapping for ' + slotLabel, { slot_key: slotKey, asset_id: val || null });
          await loadAllStudioData();
          await VaultAssets.refresh();
          flash('ok', 'Updated icon mapping for ' + slotLabel + '.');
        });
        line.appendChild(sel);
        mapWrap.appendChild(line);
      });
      setPanel.appendChild(mapWrap);
    }

    body.appendChild(setPanel);
    renderAssetManager(body, 'icon', 'Icons', ICON_CATEGORIES);
  }

  /* ---- SECTION 6: THEME BUILDER ---- */
  function renderThemeBuilder(body) {
    if (!st.themeDraft) st.themeDraft = defaultThemeDraft();
    const d = st.themeDraft;

    const topBar = el('div', 'vcs-btn-row');
    const themeSel = makeSelect(
      [['__new__', '+ New Theme Draft']].concat(st.themes.map(t => [t.id, t.name + ' (' + t.status + ')'])),
      st.selectedThemeId || '__new__',
      val => {
        if (val === '__new__') {
          st.selectedThemeId = null;
          st.themeDraft = defaultThemeDraft();
        } else {
          selectTheme(val);
        }
        renderStudio();
      }
    );
    const dupThemeB = el('button', 'btn sm', 'Duplicate Theme');
    dupThemeB.type = 'button';
    dupThemeB.addEventListener('click', () => {
      const copy = JSON.parse(JSON.stringify(d));
      copy.id = makeId('thm', d.name + '-copy');
      copy.name = d.name + ' (Copy)';
      copy.slug = slugify(copy.name) + '-' + Math.random().toString(36).slice(2, 5);
      copy.status = 'draft';
      st.selectedThemeId = null;
      st.themeDraft = copy;
      flash('ok', 'Theme duplicated as unsaved draft. Click Save Draft to persist.');
    });
    topBar.appendChild(themeSel);
    topBar.appendChild(dupThemeB);
    body.appendChild(topBar);

    const split = el('div', 'vcs-split');

    const form = el('section', 'vcs-panel');
    form.appendChild(el('h3', 'vcs-sec-h', 'Theme Configuration (' + String(d.status || 'draft').toUpperCase() + ')'));

    const nm = makeInput('Theme Name', d.name);
    nm.input.addEventListener('input', () => { d.name = nm.input.value; });
    const slugIn = makeInput('Unique Theme Slug', d.slug || slugify(d.name));
    slugIn.input.addEventListener('input', () => { d.slug = slugIn.input.value; });
    const desc = makeInput('Description', d.description || '');
    desc.input.addEventListener('input', () => { d.description = desc.input.value; });
    form.appendChild(nm.wrap);
    form.appendChild(slugIn.wrap);
    form.appendChild(desc.wrap);

    const tokens = [
      ['bg', 'Main Background'],
      ['surface', 'Secondary / Surface'],
      ['surface_raised', 'Raised Card Surface'],
      ['ink', 'Primary Text'],
      ['ink_secondary', 'Secondary Text'],
      ['ink_muted', 'Muted Metadata Text'],
      ['border', 'Border Hairline'],
      ['accent', 'Accent / Primary Button'],
      ['accent_hover', 'Accent Hover'],
      ['on_accent', 'Button Text on Accent']
    ];

    const cGrid = el('div', 'vcs-color-grid');
    tokens.forEach(([key, label]) => {
      const cell = el('label', 'vcs-color-cell');
      cell.appendChild(el('span', 'label', label));
      const row = el('div', 'vcs-color-input');
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.value = d.palette[key] || '#111315';
      const hex = document.createElement('input');
      hex.type = 'text';
      hex.value = d.palette[key] || '#111315';
      picker.addEventListener('input', () => {
        d.palette[key] = picker.value;
        hex.value = picker.value;
        updateLiveThemePreview();
      });
      hex.addEventListener('change', () => {
        if (!/^#[0-9a-fA-F]{6}$/.test(hex.value)) {
          hex.value = d.palette[key] || '#111315';
          flash('err', 'Enter a valid six-digit hexadecimal colour.');
          return;
        }
        d.palette[key] = hex.value;
        picker.value = hex.value;
        updateLiveThemePreview();
      });
      row.appendChild(picker);
      row.appendChild(hex);
      cell.appendChild(row);
      cGrid.appendChild(cell);
    });
    form.appendChild(cGrid);

    // Typography & Board Styling
    const fontSel = makeSelect([
      ['Newsreader', 'Newsreader (Editorial Serif)'],
      ['Georgia', 'Georgia (Classic Serif)'],
      ['DM Sans', 'DM Sans (Clean Sans)']
    ], (d.typography && d.typography.heading_font) || 'Newsreader', v => {
      d.typography = Object.assign({}, d.typography, { heading_font: v });
      updateLiveThemePreview();
    });
    form.appendChild(wrapLabel('Heading Typography', fontSel));
    const bodyFontSel = makeSelect([
      ['DM Sans', 'DM Sans'],
      ['Arial', 'Arial'],
      ['Georgia', 'Georgia']
    ], (d.typography && d.typography.body_font) || 'DM Sans', v => {
      d.typography = Object.assign({}, d.typography, { body_font: v });
      updateLiveThemePreview();
    });
    const monoFontSel = makeSelect([
      ['JetBrains Mono', 'JetBrains Mono'],
      ['Courier New', 'Courier New'],
      ['monospace', 'System Monospace']
    ], (d.typography && d.typography.mono_font) || 'JetBrains Mono', v => {
      d.typography = Object.assign({}, d.typography, { mono_font: v });
      updateLiveThemePreview();
    });
    form.appendChild(wrapLabel('Body Typography', bodyFontSel));
    form.appendChild(wrapLabel('Monospace Typography', monoFontSel));

    const radSel = makeSelect([
      ['0px', '0px (Sharp Architectural)'],
      ['2px', '2px (Subtle Editorial)'],
      ['4px', '4px (Soft Chamfer)']
    ], (d.board_style && d.board_style.radius) || '2px', v => {
      d.board_style = Object.assign({}, d.board_style, { radius: v });
      updateLiveThemePreview();
    });
    form.appendChild(wrapLabel('Board Corner Radius', radSel));

    const bgs = st.assets.filter(a => a.domain === 'background' && a.status === 'published');
    const bgSel = makeSelect([['', 'None (Solid Color)']].concat(bgs.map(b => [b.id, b.name])), d.bg_asset_id || '', v => {
      d.bg_asset_id = v;
      updateLiveThemePreview();
    });
    form.appendChild(wrapLabel('Background Artwork', bgSel));
    const publishedIconSets = st.iconSets.filter(set => set.status === 'published');
    const iconSetSel = makeSelect([['', 'Default Game Icons']].concat(publishedIconSets.map(set => [set.id, set.name])), d.icon_set_id || '', v => {
      d.icon_set_id = v;
      updateLiveThemePreview();
    });
    form.appendChild(wrapLabel('Associated Published Icon Set', iconSetSel));

    const actions = el('div', 'vcs-btn-row');
    const saveDraftBtn = el('button', 'btn sm', 'Save Draft');
    saveDraftBtn.type = 'button';
    saveDraftBtn.disabled = st.busy;
    saveDraftBtn.addEventListener('click', () => saveThemeDraft('draft'));

    const pubBtn = el('button', 'btn primary sm', 'Publish Theme');
    pubBtn.type = 'button';
    pubBtn.disabled = st.busy;
    pubBtn.addEventListener('click', () => saveThemeDraft('published'));

    actions.appendChild(saveDraftBtn);
    actions.appendChild(pubBtn);

    if (d.status === 'published') {
      const unpubBtn = el('button', 'btn sm', 'Unpublish');
      unpubBtn.type = 'button';
      unpubBtn.addEventListener('click', () => saveThemeDraft('draft'));
      actions.appendChild(unpubBtn);
    }
    if (d.status !== 'archived') {
      const arcBtn = el('button', 'btn sm', 'Archive');
      arcBtn.type = 'button';
      arcBtn.addEventListener('click', () => saveThemeDraft('archived'));
      actions.appendChild(arcBtn);
    } else {
      const restoreBtn = el('button', 'btn sm', 'Restore as Draft');
      restoreBtn.type = 'button';
      restoreBtn.addEventListener('click', () => saveThemeDraft('draft'));
      actions.appendChild(restoreBtn);
    }
    form.appendChild(actions);
    split.appendChild(form);

    // Right: Isolated Live Game Component Preview
    const pvBox = el('section', 'vcs-panel');
    pvBox.appendChild(el('h3', 'vcs-sec-h', 'Isolated Live Component Preview'));
    pvBox.appendChild(el('p', 'vcs-desc', 'Changes reflect here immediately without altering the live game until published.'));

    const stage = el('div', 'vcs-theme-stage');
    stage.id = 'vcsThemeStage';
    stage.innerHTML =
      '<div class="vcs-pv-header"><span class="wordmark">THE VAULT</span><span class="label">DAILY No. 042 · EXPERT</span></div>' +
      '<h2 style="font-family:var(--font-serif);font-size:22px;font-weight:400;margin:8px 0">Four positions. Six colors.</h2>' +
      '<div class="vault" style="--n:4;margin:16px auto">' +
        '<div class="pos c-crimson"><i class="dot"></i></div>' +
        '<div class="pos c-azure selected"><i class="dot"></i></div>' +
        '<div class="pos c-emerald"><i class="dot"></i></div>' +
        '<div class="pos empty"></div>' +
      '</div>' +
      '<div class="actions" style="margin-top:12px">' +
        '<button type="button" class="btn sm">Clear Selection</button>' +
        '<button type="button" class="btn primary sm">Submit Guess</button>' +
      '</div>';
    pvBox.appendChild(stage);
    split.appendChild(pvBox);
    body.appendChild(split);
    setTimeout(updateLiveThemePreview, 0);
  }

  function updateLiveThemePreview() {
    const stage = document.getElementById('vcsThemeStage');
    if (!stage || !st.themeDraft) return;
    VaultAssets.applyThemeVariables(stage, st.themeDraft);
  }

  /* ---- SECTION 7: COLLECTIONS ---- */
  function renderCollections(body) {
    const createBar = el('div', 'vcs-panel');
    createBar.appendChild(el('h3', 'vcs-sec-h', 'Create Collection'));
    const row = el('div', 'vcs-btn-row');
    const nm = document.createElement('input');
    nm.type = 'text';
    nm.placeholder = 'Collection name (e.g., Winter Wonderland)';
    const btn = el('button', 'btn primary sm', 'Create Collection');
    btn.type = 'button';
    btn.addEventListener('click', async () => {
      const val = nm.value.trim();
      if (!val) { flash('err', 'Collection name is required.'); return; }
      const id = makeId('col', val);
      try {
        await api('/rest/v1/studio_collections', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: { id, name: val, slug: slugify(val) + '-' + Math.random().toString(36).slice(2, 5), description: '', status: 'draft', sort_order: st.collections.length * 10 }
        });
        await logActivity('create', 'collection', id, 'Created collection "' + val + '"');
        st.selectedCollectionId = id;
        await loadAllStudioData();
        flash('ok', 'Collection "' + val + '" created as a draft.');
      } catch (e) { flash('err', 'Could not create collection: ' + e.message); }
    });
    row.appendChild(nm);
    row.appendChild(btn);
    createBar.appendChild(row);
    body.appendChild(createBar);

    const split = el('div', 'vcs-split');
    const listPanel = el('div', 'vcs-panel');
    listPanel.appendChild(el('h3', 'vcs-sec-h', 'Collections (' + st.collections.length + ')'));
    st.collections.forEach(c => {
      const r = el('button', 'vcs-list-btn' + (st.selectedCollectionId === c.id ? ' active' : ''));
      r.type = 'button';
      r.appendChild(el('strong', null, c.name));
      r.appendChild(statusBadge(c.status));
      const count = st.collectionItems.filter(item => item.collection_id === c.id).length;
      r.appendChild(el('span', 'vcs-meta', count + ' associated item(s)'));
      r.addEventListener('click', () => { st.selectedCollectionId = c.id; renderStudio(); });
      listPanel.appendChild(r);
    });
    split.appendChild(listPanel);

    const cur = st.collections.find(c => c.id === st.selectedCollectionId) || st.collections[0];
    if (cur) {
      const ed = el('div', 'vcs-panel');
      ed.appendChild(el('h3', 'vcs-sec-h', 'Edit Collection: ' + cur.name));
      const nmIn = makeInput('Collection Name', cur.name);
      const slugIn = makeInput('Unique Slug', cur.slug || slugify(cur.name));
      const dsIn = makeInput('Description', cur.description || '');
      const covSel = makeSelect([['', 'No Cover Artwork']].concat(st.assets.map(a => [a.id, a.name + ' · ' + a.domain])), cur.cover_asset_id || '', () => {});
      ed.appendChild(nmIn.wrap);
      ed.appendChild(slugIn.wrap);
      ed.appendChild(dsIn.wrap);
      ed.appendChild(wrapLabel('Cover Artwork', covSel));
      const cover = st.assets.find(a => a.id === cur.cover_asset_id);
      if (cover && cover.public_url) {
        const coverImg = document.createElement('img');
        coverImg.src = cover.public_url;
        coverImg.alt = cur.name + ' cover';
        coverImg.loading = 'lazy';
        coverImg.style.cssText = 'width:100%;max-height:160px;object-fit:cover;border:1px solid var(--border);margin:8px 0';
        ed.appendChild(coverImg);
      }

      const act = el('div', 'vcs-btn-row');
      const saveB = el('button', 'btn sm', 'Save Collection');
      saveB.type = 'button';
      saveB.addEventListener('click', async () => {
        const name = nmIn.input.value.trim();
        const slug = slugify(slugIn.input.value || name);
        if (!name) { flash('err', 'Collection name is required.'); return; }
        if (st.collections.some(c => c.id !== cur.id && c.slug === slug)) { flash('err', 'That collection slug is already in use.'); return; }
        try {
          await api('/rest/v1/studio_collections?id=eq.' + encodeURIComponent(cur.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: { name, slug, description: dsIn.input.value.trim(), cover_asset_id: covSel.value || null, updated_at: new Date().toISOString() }
          });
          await logActivity('update', 'collection', cur.id, 'Updated collection "' + name + '"');
          await loadAllStudioData();
          flash('ok', 'Collection updated.');
        } catch (e) { flash('err', 'Could not save collection: ' + e.message); }
      });
      const pubB = el('button', 'btn primary sm', cur.status === 'published' ? 'Unpublish' : 'Publish Collection');
      pubB.type = 'button';
      pubB.disabled = cur.status === 'archived';
      pubB.addEventListener('click', async () => {
        const nextSt = cur.status === 'published' ? 'draft' : 'published';
        if (nextSt === 'published') {
          const linkedItems = st.collectionItems.filter(item => item.collection_id === cur.id);
          const invalidMembers = linkedItems.filter(item => {
            if (item.item_type === 'asset') {
              const asset = st.assets.find(a => a.id === item.ref_id);
              return !isRegistryVisibleAsset(asset);
            }
            if (item.item_type === 'theme') {
              const theme = st.themes.find(t => t.id === item.ref_id);
              return !theme || theme.status !== 'published';
            }
            if (item.item_type === 'icon_set') {
              const set = st.iconSets.find(s => s.id === item.ref_id);
              return !set || set.status !== 'published';
            }
            if (item.item_type === 'shop_item') {
              const shopItem = st.shopItems.find(s => s.id === item.ref_id);
              return !shopItem || !shopItemIsLive(shopItem);
            }
            return true;
          });
          const cover = st.assets.find(a => a.id === cur.cover_asset_id);
          if ((cur.cover_asset_id && !isRegistryVisibleAsset(cover)) || invalidMembers.length) {
            flash('err', 'Publish the collection cover and all linked assets, themes, icon sets and shop listings before publishing this collection.');
            return;
          }
        }
        try {
          await api('/rest/v1/studio_collections?id=eq.' + encodeURIComponent(cur.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: { status: nextSt, published_at: nextSt === 'published' ? new Date().toISOString() : null, updated_at: new Date().toISOString() }
          });
          await logActivity(nextSt === 'published' ? 'publish' : 'unpublish', 'collection', cur.id, 'Set collection "' + cur.name + '" to ' + nextSt);
          await loadAllStudioData();
          await VaultAssets.refresh();
          flash('ok', nextSt === 'published' ? 'Collection published.' : 'Collection unpublished.');
        } catch (e) { flash('err', 'Could not change collection publication: ' + e.message); }
      });
      const arcB = el('button', 'btn sm', cur.status === 'archived' ? 'Restore to Draft' : 'Archive');
      arcB.type = 'button';
      arcB.addEventListener('click', async () => {
        const archived = cur.status === 'archived';
        const ok = await studioConfirm(archived ? 'Restore Collection' : 'Archive Collection',
          archived ? 'Restore this collection as an unpublished draft?' : 'Archive this collection? Its contents and associations will be preserved.',
          archived ? 'Restore as Draft' : 'Archive', false);
        if (!ok) return;
        try {
          const nextSt = archived ? 'draft' : 'archived';
          await api('/rest/v1/studio_collections?id=eq.' + encodeURIComponent(cur.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: { status: nextSt, updated_at: new Date().toISOString() }
          });
          await logActivity(archived ? 'restore' : 'archive', 'collection', cur.id, (archived ? 'Restored' : 'Archived') + ' collection "' + cur.name + '"');
          await loadAllStudioData();
          await VaultAssets.refresh();
          flash('ok', archived ? 'Collection restored as a draft.' : 'Collection archived; its contents remain intact.');
        } catch (e) { flash('err', 'Could not change collection status: ' + e.message); }
      });
      const duplicateB = el('button', 'btn sm', 'Duplicate Collection');
      duplicateB.type = 'button';
      duplicateB.addEventListener('click', async () => {
        const newId = makeId('col', cur.name + '-copy');
        const members = st.collectionItems.filter(item => item.collection_id === cur.id);
        try {
          await api('/rest/v1/studio_collections', {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: { id: newId, name: cur.name + ' (Copy)', slug: slugify(cur.name + '-copy') + '-' + Math.random().toString(36).slice(2, 5), description: cur.description || '', cover_asset_id: cur.cover_asset_id || null, status: 'draft', sort_order: cur.sort_order || 0 }
          });
          if (members.length) {
            await api('/rest/v1/studio_collection_items', {
              method: 'POST',
              headers: { Prefer: 'return=minimal' },
              body: members.map((item, index) => ({ collection_id: newId, item_type: item.item_type, ref_id: item.ref_id, sort_order: (index + 1) * 10 }))
            });
          }
          await logActivity('duplicate', 'collection', newId, 'Duplicated collection "' + cur.name + '"');
          st.selectedCollectionId = newId;
          await loadAllStudioData();
          flash('ok', 'Duplicated collection and copied ' + members.length + ' association(s) as a draft.');
        } catch (e) {
          try { await api('/rest/v1/studio_collections?id=eq.' + encodeURIComponent(newId), { method: 'DELETE' }); } catch (cleanupError) {}
          flash('err', 'Collection duplication failed: ' + e.message);
        }
      });
      act.appendChild(saveB);
      act.appendChild(pubB);
      act.appendChild(arcB);
      act.appendChild(duplicateB);
      ed.appendChild(act);

      ed.appendChild(el('h4', 'vcs-sub-h', 'Associated Assets, Themes, Icon Sets & Shop Listings'));
      const addRow = el('div', 'vcs-btn-row');
      const typeSel = makeSelect([['asset','Asset'],['theme','Theme'],['icon_set','Icon Set'],['shop_item','Shop Item']], st.colLinkType, v => {
        st.colLinkType = v;
        renderStudio();
      });
      const candidates = st.colLinkType === 'theme'
        ? st.themes.map(t => [t.id, 'Theme: ' + t.name])
        : st.colLinkType === 'icon_set'
          ? st.iconSets.map(s => [s.id, 'Icon Set: ' + s.name])
          : st.colLinkType === 'shop_item'
            ? st.shopItems.map(s => [s.id, 'Shop: ' + s.name])
            : st.assets.map(a => [a.id, a.name + ' (' + a.domain + ')']);
      const refPick = makeSelect(candidates.length ? candidates : [['', 'None available']], candidates.length ? candidates[0][0] : '', () => {});
      const addB = el('button', 'btn sm', 'Add to Collection');
      addB.type = 'button';
      addB.addEventListener('click', async () => {
        if (!refPick.value) return;
        const members = st.collectionItems.filter(item => item.collection_id === cur.id);
        try {
          await api('/rest/v1/studio_collection_items?on_conflict=collection_id,item_type,ref_id', {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: { collection_id: cur.id, item_type: st.colLinkType, ref_id: refPick.value, sort_order: (members.length + 1) * 10 }
          });
          await logActivity('link', 'collection', cur.id, 'Linked ' + st.colLinkType + ' "' + refPick.value + '" to collection "' + cur.name + '"', { item_type: st.colLinkType, ref_id: refPick.value });
          await loadAllStudioData();
          flash('ok', 'Linked item to collection.');
        } catch (e) { flash('err', 'Could not link item. Apply the reviewed 10.6B migration if this is an icon set: ' + e.message); }
      });
      addRow.appendChild(typeSel);
      addRow.appendChild(refPick);
      addRow.appendChild(addB);
      ed.appendChild(addRow);

      const members = st.collectionItems.filter(m => m.collection_id === cur.id).sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
      members.forEach((m, index) => {
        let label = m.ref_id;
        if (m.item_type === 'asset') {
          const a = st.assets.find(x => x.id === m.ref_id);
          label = 'Asset: ' + (a ? a.name : m.ref_id);
        } else if (m.item_type === 'theme') {
          const t = st.themes.find(x => x.id === m.ref_id);
          label = 'Theme: ' + (t ? t.name : m.ref_id);
        } else if (m.item_type === 'icon_set') {
          const set = st.iconSets.find(x => x.id === m.ref_id);
          label = 'Icon Set: ' + (set ? set.name : m.ref_id);
        } else if (m.item_type === 'shop_item') {
          const s = st.shopItems.find(x => x.id === m.ref_id);
          label = 'Shop: ' + (s ? s.name : m.ref_id);
        }
        const lr = el('div', 'vcs-list-row');
        lr.appendChild(el('span', null, label));
        const moveUp = el('button', 'btn sm', '↑');
        moveUp.type = 'button';
        moveUp.disabled = index === 0;
        moveUp.setAttribute('aria-label', 'Move item up');
        moveUp.addEventListener('click', async () => reorderCollectionItems(cur.id, members, index, index - 1));
        const moveDown = el('button', 'btn sm', '↓');
        moveDown.type = 'button';
        moveDown.disabled = index === members.length - 1;
        moveDown.setAttribute('aria-label', 'Move item down');
        moveDown.addEventListener('click', async () => reorderCollectionItems(cur.id, members, index, index + 1));
        const rm = el('button', 'btn sm danger', 'Remove');
        rm.type = 'button';
        rm.addEventListener('click', async () => {
          try {
            await api('/rest/v1/studio_collection_items?id=eq.' + m.id, { method: 'DELETE' });
            await logActivity('unlink', 'collection', cur.id, 'Removed ' + m.item_type + ' "' + m.ref_id + '" from collection "' + cur.name + '"', { item_type: m.item_type, ref_id: m.ref_id });
            await loadAllStudioData();
            flash('ok', 'Removed item from collection.');
          } catch (e) { flash('err', 'Could not remove item: ' + e.message); }
        });
        lr.appendChild(moveUp);
        lr.appendChild(moveDown);
        lr.appendChild(rm);
        ed.appendChild(lr);
      });

      split.appendChild(ed);
    } else {
      const empty = el('div', 'vcs-panel');
      empty.appendChild(el('p', 'vcs-muted', 'No collections created yet.'));
      split.appendChild(empty);
    }
    body.appendChild(split);
  }

  async function reorderCollectionItems(collectionId, members, fromIndex, toIndex) {
    if (toIndex < 0 || toIndex >= members.length || fromIndex === toIndex) return;
    const reordered = members.slice();
    const moved = reordered.splice(fromIndex, 1)[0];
    reordered.splice(toIndex, 0, moved);
    try {
      await Promise.all(reordered.map((item, index) =>
        api('/rest/v1/studio_collection_items?id=eq.' + item.id, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: { sort_order: (index + 1) * 10 }
        })
      ));
      await logActivity('reorder', 'collection', collectionId, 'Reordered items in collection "' + collectionId + '"');
      await loadAllStudioData();
      flash('ok', 'Collection order updated.');
    } catch (e) { flash('err', 'Could not reorder collection items: ' + e.message); }
  }


  /* ---- SECTION 9: SEASONAL VAULT PASS MANAGER ---- */
  async function savePassRecord(table, payload) {
    if (!st.authorized || st.busy) return;
    st.busy = true;
    try {
      await api('/rest/v1/' + table + '?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: payload
      });
      st.busy = false;
      await loadAllStudioData();
      flash('ok', 'Vault Pass record saved.');
    } catch (e) {
      st.busy = false;
      flash('err', 'Could not save Vault Pass record: ' + e.message);
    }
  }

  async function deletePassRecord(table, id) {
    if (!st.authorized || st.busy || !id) return;
    if (!window.confirm('Delete this Vault Pass record? This cannot be undone.')) return;
    st.busy = true;
    try {
      await api('/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      st.busy = false;
      await loadAllStudioData();
      flash('ok', 'Vault Pass record deleted.');
    } catch (e) {
      st.busy = false;
      flash('err', 'Could not delete Vault Pass record: ' + e.message);
    }
  }

  function renderVaultPassManager(body) {
    const intro = el('section', 'vcs-panel');
    intro.appendChild(el('h3', 'vcs-sec-h', 'Seasonal Progression & Rewards'));
    intro.appendChild(el('p', 'vcs-desc', 'Build seasons, missions and reward tracks. Premium access uses in-game Vault Credits only; no real-money checkout is connected.'));
    if (!st.passMigrationReady) {
      intro.appendChild(el('p', 'vcs-muted', 'The Stage 10.6D database migration is not available yet. Apply the reviewed SQL migration before creating or publishing seasons.'));
      body.appendChild(intro);
      return;
    }
    body.appendChild(intro);

    const seasonPanel = el('section', 'vcs-panel');
    seasonPanel.appendChild(el('h3', 'vcs-sec-h', 'Season Configuration'));
    const seasonSelect = makeSelect([['', 'Create a new season']].concat(st.passSeasons.map(x => [x.id, x.name + ' · ' + x.status])), st.selectedPassSeasonId || '', value => {
      st.selectedPassSeasonId = value || null; renderStudio();
    });
    seasonPanel.appendChild(wrapLabel('Edit Existing Season', seasonSelect));
    const selected = st.passSeasons.find(x => x.id === st.selectedPassSeasonId) || null;
    const sid = makeInput('Season ID (unique)', selected ? selected.id : '');
    const name = makeInput('Season Name', selected ? selected.name : '');
    const desc = makeInput('Season Description', selected ? selected.description : '');
    const starts = makeInput('Starts (UTC)', selected && selected.starts_at ? selected.starts_at.slice(0,16) : '');
    const ends = makeInput('Ends (UTC)', selected && selected.ends_at ? selected.ends_at.slice(0,16) : '');
    starts.input.type = 'datetime-local'; ends.input.type = 'datetime-local';
    const status = makeSelect([['draft','Draft'],['scheduled','Scheduled'],['active','Active'],['ended','Ended']], selected ? selected.status : 'draft', () => {});
    const maxLevel = makeInput('Maximum Level', selected ? selected.max_level : '30');
    const xpLevel = makeInput('XP Per Level', selected ? selected.xp_per_level : '100');
    const premiumPrice = makeInput('Vault+ Unlock Price (Credits)', selected ? selected.premium_price_credits : '250');
    [sid.wrap,name.wrap,desc.wrap,starts.wrap,ends.wrap,wrapLabel('Publication Status',status),maxLevel.wrap,xpLevel.wrap,premiumPrice.wrap].forEach(x => seasonPanel.appendChild(x));
    const saveSeason = el('button', 'btn primary sm', selected ? 'Save Season Changes' : 'Create Season');
    saveSeason.type = 'button';
    saveSeason.addEventListener('click', () => {
      const id = sid.input.value.trim(), nm = name.input.value.trim();
      const stDate = starts.input.value, enDate = ends.input.value;
      const max = Number(maxLevel.input.value), per = Number(xpLevel.input.value), price = Number(premiumPrice.input.value);
      if (!id || !/^[a-z0-9][a-z0-9-]{2,59}$/.test(id) || !nm || !stDate || !enDate || Date.parse(enDate) <= Date.parse(stDate) ||
          !Number.isInteger(max) || max < 1 || max > 100 || !Number.isInteger(per) || per < 25 || per > 1000 ||
          !Number.isInteger(price) || price < 0 || price > 100000) {
        flash('err', 'Check the season ID, dates, level settings and credit price.'); return;
      }
      savePassRecord('vault_pass_seasons', { id, name:nm, description:desc.input.value.trim(), starts_at:new Date(stDate + 'Z').toISOString(),
        ends_at:new Date(enDate + 'Z').toISOString(), status:status.value, max_level:max, xp_per_level:per, premium_price_credits:price, updated_at:new Date().toISOString() });
    });
    seasonPanel.appendChild(saveSeason);
    if (selected) {
      const del = el('button', 'btn sm danger', 'Delete Season'); del.type = 'button';
      del.addEventListener('click', () => deletePassRecord('vault_pass_seasons', selected.id));
      seasonPanel.appendChild(del);
    }
    body.appendChild(seasonPanel);

    // Always show a visual pass preview, even before the first season exists.
    // Preview-only sample content is never written to Supabase and cannot be claimed.
    const previewSeason = st.passSeasons.find(x => x.id === st.selectedPassSeasonId) || st.passSeasons[0] || {
      name: 'The First Vault',
      description: 'A new season of daily challenges, exclusive cosmetics and rewards.',
      max_level: 30,
      xp_per_level: 100,
      premium_price_credits: 250
    };
    const previewRewards = st.passSeasons.length
      ? st.passRewards.filter(x => x.season_id === previewSeason.id)
      : [
          { level: 1, track: 'free', label: '25 Vault Credits', description: 'A starting boost' },
          { level: 3, track: 'premium', label: 'Midnight Theme', description: 'An exclusive board atmosphere' },
          { level: 5, track: 'free', label: '50 Vault Credits', description: 'Keep your progress moving' },
          { level: 8, track: 'premium', label: 'Aurora Symbols', description: 'A seasonal icon collection' },
          { level: 10, track: 'free', label: 'Profile Frame', description: 'Show your season progress' }
        ];
    const previewMissions = st.passSeasons.length
      ? st.passMissions.filter(x => x.season_id === previewSeason.id && x.active)
      : [
          { cadence: 'daily', title: 'Crack the Daily Vault', description: 'Win today’s puzzle', target_count: 1, xp_reward: 25, progress: 0 },
          { cadence: 'daily', title: 'Perfect Precision', description: 'Earn a PERFECT rank', target_count: 1, xp_reward: 35, progress: 0 },
          { cadence: 'weekly', title: 'A Week of Wins', description: 'Complete 5 daily vaults', target_count: 5, xp_reward: 100, progress: 2 }
        ];
    const preview = el('section', 'vcs-panel');
    preview.style.cssText = 'margin-top:16px;padding:18px;background:#111820;border:1px solid #39434d';
    const previewTop = el('div');
    previewTop.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px';
    previewTop.appendChild(el('h3', 'vcs-sec-h', 'PLAYER VIEW · PASS PREVIEW'));
    const previewTag = el('span', 'vcs-meta', st.passSeasons.length ? 'BASED ON SELECTED SEASON' : 'SAMPLE PREVIEW · NOT SAVED');
    previewTop.appendChild(previewTag);
    preview.appendChild(previewTop);
    const hero = el('div');
    hero.style.cssText = 'padding:22px;border:1px solid #46515c;background:linear-gradient(115deg,#202c39,#171d25 65%,#30291f);position:relative;overflow:hidden';
    hero.appendChild(el('div', null, 'THE VAULT  /  SEASONAL ACCESS')).style.cssText = 'font:10px/1.4 monospace;letter-spacing:.2em;color:#d4b77d';
    const heroTitle = el('h2', null, previewSeason.name || 'The First Vault');
    heroTitle.style.cssText = 'font:400 30px/1.1 Georgia,serif;color:#f1eee7;margin:12px 0 7px';
    hero.appendChild(heroTitle);
    const heroDesc = el('p', null, previewSeason.description || 'Complete daily vaults and missions to progress through the season.');
    heroDesc.style.cssText = 'font-size:12px;line-height:1.6;color:#c0c6cc;max-width:560px;margin:0';
    hero.appendChild(heroDesc);
    const progWrap = el('div');
    progWrap.style.cssText = 'display:flex;justify-content:space-between;gap:10px;margin-top:22px;color:#c7cbd0;font:10px monospace;letter-spacing:.08em';
    progWrap.append(el('span', null, 'LEVEL 04  /  ' + (previewSeason.max_level || 30)), el('span', null, '325 / ' + (previewSeason.xp_per_level || 100) + ' XP'));
    hero.appendChild(progWrap);
    const prog = el('div');
    prog.style.cssText = 'height:7px;background:#343d46;margin-top:8px;overflow:hidden';
    const progFill = el('div');
    progFill.style.cssText = 'height:100%;width:68%;background:linear-gradient(90deg,#9d8357,#e2c991)';
    prog.appendChild(progFill); hero.appendChild(prog);
    preview.appendChild(hero);

    const missionHead = el('div');
    missionHead.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin:20px 0 10px';
    missionHead.appendChild(el('h4', null, 'MISSIONS'));
    missionHead.appendChild(el('span', null, 'DAILY  /  WEEKLY'));
    missionHead.style.color = '#c9cdd2';
    missionHead.querySelector('h4').style.cssText = 'font:600 10px monospace;letter-spacing:.18em;margin:0';
    missionHead.querySelector('span').style.cssText = 'font:9px monospace;letter-spacing:.12em;color:#89939d';
    preview.appendChild(missionHead);
    const missionGrid = el('div');
    missionGrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px';
    previewMissions.slice(0,4).forEach(m => {
      const card = el('article');
      card.style.cssText = 'padding:13px;border:1px solid #39434d;background:#1a222b;color:#edf0f2';
      const tag = el('div', null, String(m.cadence || 'daily').toUpperCase() + ' MISSION');
      tag.style.cssText = 'font:9px monospace;letter-spacing:.14em;color:#c8aa73';
      card.appendChild(tag);
      const title = el('strong', null, m.title || 'Complete a vault');
      title.style.cssText = 'display:block;font-size:12px;margin:9px 0 4px';
      card.appendChild(title);
      const desc = el('p', null, m.description || 'Make progress in the daily game.');
      desc.style.cssText = 'font-size:10px;color:#aeb7c0;margin:0 0 12px';
      card.appendChild(desc);
      const foot = el('div', null, (m.progress || 0) + ' / ' + (m.target_count || 1) + '  ·  +' + (m.xp_reward || 25) + ' XP');
      foot.style.cssText = 'font:10px monospace;color:#e3c88f';
      card.appendChild(foot); missionGrid.appendChild(card);
    });
    preview.appendChild(missionGrid);

    const trackTitle = el('h4', null, 'REWARD TRACK');
    trackTitle.style.cssText = 'font:600 10px monospace;letter-spacing:.18em;color:#c9cdd2;margin:22px 0 10px';
    preview.appendChild(trackTitle);
    const tracks = el('div');
    tracks.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px';
    ['free','premium'].forEach(trackName => {
      const panel = el('div');
      panel.style.cssText = 'padding:14px;border:1px solid ' + (trackName === 'premium' ? '#796746' : '#39434d') + ';background:' + (trackName === 'premium' ? '#26231e' : '#1a222b');
      const heading = el('h5', null, trackName === 'free' ? 'FREE TRACK' : 'VAULT+ TRACK');
      heading.style.cssText = 'font:600 10px monospace;letter-spacing:.15em;color:' + (trackName === 'premium' ? '#e2c991' : '#c9cdd2') + ';margin:0 0 10px';
      panel.appendChild(heading);
      const items = previewRewards.filter(x => x.track === trackName);
      if (!items.length) panel.appendChild(el('p', null, 'Rewards will appear here as you add them.'));
      items.slice(0,5).forEach(reward => {
        const row = el('div');
        row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #39434d';
        const level = el('span', null, 'LV ' + reward.level);
        level.style.cssText = 'font:10px monospace;color:#c8aa73;min-width:36px';
        const copy = el('div');
        const label = el('strong', null, reward.label || 'Season reward');
        label.style.cssText = 'display:block;font-size:11px;color:#edf0f2';
        const detail = el('small', null, reward.description || 'Unlock this reward as you progress.');
        detail.style.cssText = 'display:block;font-size:10px;color:#9da7b0;margin-top:3px';
        copy.append(label,detail); row.append(level,copy); panel.appendChild(row);
      });
      if (trackName === 'premium') {
        const price = el('p', null, 'Vault+ · ' + Number(previewSeason.premium_price_credits || 250).toLocaleString() + ' Vault Credits');
        price.style.cssText = 'font:10px monospace;color:#e2c991;margin:12px 0 0';
        panel.appendChild(price);
      }
      tracks.appendChild(panel);
    });
    preview.appendChild(tracks);
    preview.appendChild(el('p', 'vcs-meta', 'Preview only. Sample progress and sample rewards are illustrative; nothing here is published, claimed or saved.'));
    body.appendChild(preview);

    if (!st.passSeasons.length) {
      body.appendChild(el('p', 'vcs-muted', 'Create a season above to configure its real reward levels and missions. This sample preview is only here to show the player experience.'));
      return;
    }
    const activeSeason = st.passSeasons.find(x => x.id === st.selectedPassSeasonId) || st.passSeasons[0];
    const rewardsPanel = el('section', 'vcs-panel');
    rewardsPanel.appendChild(el('h3', 'vcs-sec-h', 'Reward Track · ' + activeSeason.name));
    const rid = makeInput('Reward ID (unique)', '');
    const rlevel = makeInput('Level', '1');
    const rtrack = makeSelect([['free','Free Track'],['premium','Vault+ Track']], 'free', () => {});
    const rtype = makeSelect([['credits','Vault Credits'],['shop_item','Shop Cosmetic']], 'credits', () => {});
    const rvalue = makeInput('Reward Value (credit amount or shop item ID)', '50');
    const rlabel = makeInput('Reward Label', 'Vault Credits');
    const rdesc = makeInput('Reward Description', '');
    [rid.wrap,rlevel.wrap,wrapLabel('Track',rtrack),wrapLabel('Reward Type',rtype),rvalue.wrap,rlabel.wrap,rdesc.wrap].forEach(x => rewardsPanel.appendChild(x));
    const saveReward = el('button', 'btn primary sm', 'Add / Update Reward'); saveReward.type = 'button';
    saveReward.addEventListener('click', () => {
      const level = Number(rlevel.input.value), id = rid.input.value.trim();
      if (!id || !/^[a-z0-9][a-z0-9-]{2,79}$/.test(id) || !Number.isInteger(level) || level < 1 || level > Number(activeSeason.max_level) ||
          !rlabel.input.value.trim() || !rvalue.input.value.trim() || (rtype.value === 'credits' && (!/^[0-9]{1,6}$/.test(rvalue.input.value) || Number(rvalue.input.value) < 1))) {
        flash('err', 'Check the reward ID, level, label and value.'); return;
      }
      savePassRecord('vault_pass_rewards', { id, season_id:activeSeason.id, level, track:rtrack.value, reward_type:rtype.value,
        reward_value:rvalue.input.value.trim(), label:rlabel.input.value.trim(), description:rdesc.input.value.trim() });
    });
    rewardsPanel.appendChild(saveReward);
    st.passRewards.filter(x => x.season_id === activeSeason.id).forEach(item => {
      const row = el('div', 'vcs-list-row');
      const left = el('div'); left.appendChild(el('strong', null, 'LEVEL ' + item.level + ' · ' + item.track.toUpperCase() + ' · ' + item.label));
      left.appendChild(el('span', 'vcs-meta', item.reward_type + ' · ' + item.reward_value));
      row.appendChild(left);
      const del = el('button', 'btn sm danger', 'Delete'); del.type = 'button'; del.addEventListener('click', () => deletePassRecord('vault_pass_rewards', item.id)); row.appendChild(del);
      rewardsPanel.appendChild(row);
    });
    body.appendChild(rewardsPanel);

    const missionsPanel = el('section', 'vcs-panel');
    missionsPanel.appendChild(el('h3', 'vcs-sec-h', 'Daily & Weekly Missions'));
    const mid = makeInput('Mission ID (unique)', '');
    const mcadence = makeSelect([['daily','Daily'],['weekly','Weekly']], 'daily', () => {});
    const metric = makeSelect([['daily_wins','Daily Vault Wins'],['expert_wins','Expert Vault Wins'],['perfect_wins','Perfect Rank Wins']], 'daily_wins', () => {});
    const mtitle = makeInput('Mission Title', 'Crack a Daily Vault');
    const mdesc = makeInput('Mission Description', 'Win today’s daily vault.');
    const target = makeInput('Target Count', '1');
    const mxp = makeInput('XP Reward', '25');
    [mid.wrap,wrapLabel('Cadence',mcadence),wrapLabel('Progress Metric',metric),mtitle.wrap,mdesc.wrap,target.wrap,mxp.wrap].forEach(x => missionsPanel.appendChild(x));
    const saveMission = el('button', 'btn primary sm', 'Add / Update Mission'); saveMission.type = 'button';
    saveMission.addEventListener('click', () => {
      const id = mid.input.value.trim(), count = Number(target.input.value), xp = Number(mxp.input.value);
      if (!id || !/^[a-z0-9][a-z0-9-]{2,79}$/.test(id) || !mtitle.input.value.trim() ||
          !Number.isInteger(count) || count < 1 || count > 20 || !Number.isInteger(xp) || xp < 1 || xp > 1000) {
        flash('err', 'Check the mission ID, title, target and XP reward.'); return;
      }
      savePassRecord('vault_pass_missions', { id, season_id:activeSeason.id, cadence:mcadence.value, metric:metric.value,
        title:mtitle.input.value.trim(), description:mdesc.input.value.trim(), target_count:count, xp_reward:xp, active:true, sort_order:st.passMissions.length });
    });
    missionsPanel.appendChild(saveMission);
    st.passMissions.filter(x => x.season_id === activeSeason.id).forEach(item => {
      const row = el('div', 'vcs-list-row');
      const left = el('div'); left.appendChild(el('strong', null, item.cadence.toUpperCase() + ' · ' + item.title));
      left.appendChild(el('span', 'vcs-meta', item.metric + ' · Target ' + item.target_count + ' · ' + item.xp_reward + ' XP'));
      row.appendChild(left);
      const del = el('button', 'btn sm danger', 'Delete'); del.type = 'button'; del.addEventListener('click', () => deletePassRecord('vault_pass_missions', item.id)); row.appendChild(del);
      missionsPanel.appendChild(row);
    });
    body.appendChild(missionsPanel);
  }

  /* ---- SECTION 8: VAULT SHOP MANAGER ---- */
  function renderShopManager(body) {
    const info = el('section', 'vcs-panel');
    info.appendChild(el('h3', 'vcs-sec-h', 'Vault Shop Catalogue Management'));
    info.appendChild(el('p', 'vcs-desc', 'Manage the existing Stage 10 catalogue. Listing publication, player availability and archival are separate controls. Purchases, Vault Credits and inventory remain server-authoritative.'));
    body.appendChild(info);

    const split = el('div', 'vcs-split');
    const list = el('div', 'vcs-panel');
    list.appendChild(el('h3', 'vcs-sec-h', 'Shop Catalogue (' + st.shopItems.length + ')'));

    const newBtn = el('button', 'btn primary sm', '+ New Shop Listing');
    newBtn.type = 'button';
    newBtn.style.marginBottom = '12px';
    newBtn.addEventListener('click', async () => {
      const id = makeId('item', 'cosmetic');
      try {
        await api('/rest/v1/shop_items', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: {
            id,
            name: 'New Cosmetic Item',
            description: '',
            category: 'theme',
            slot: 'theme',
            price: 60,
            preview_configuration: { attr: 'theme', value: 'vault', featured: false, studio_status: 'draft' },
            is_default: false,
            collection: 'core',
            available: false,
            available_from: null,
            available_until: null,
            archived: false,
            sort_order: 50
          }
        });
        st.selectedShopId = id;
        await logActivity('create', 'shop_item', id, 'Created draft shop listing');
        await loadAllStudioData();
        flash('ok', 'Created a draft listing. Complete its details before publishing.');
      } catch (e) {
        flash('err', 'Could not create listing: ' + e.message);
      }
    });
    list.appendChild(newBtn);

    const toolbar = el('div', 'vcs-shop-toolbar');
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Search listings by name or ID…';
    search.setAttribute('aria-label', 'Search shop listings');
    search.className = 'vcs-shop-search';
    const categoryFilter = makeSelect([
      ['', 'All categories'], ['theme','Themes'], ['board','Boards'],
      ['symbols','Symbols'], ['profile','Profile cosmetics']
    ], '', () => applyShopFilters());
    const statusFilter = makeSelect([
      ['', 'All statuses'], ['published','Published'], ['draft','Draft'],
      ['unavailable','Unavailable'], ['archived','Archived']
    ], '', () => applyShopFilters());
    toolbar.append(search, categoryFilter, statusFilter);
    list.appendChild(toolbar);

    const shopCards = [];
    function applyShopFilters() {
      const q = search.value.trim().toLowerCase();
      const cat = categoryFilter.value;
      const status = statusFilter.value;
      let visible = 0;
      shopCards.forEach(card => {
        const match = (!q || card.dataset.search.includes(q))
          && (!cat || card.dataset.category === cat)
          && (!status || card.dataset.status === status);
        card.hidden = !match;
        if (match) visible++;
      });
      emptyResults.hidden = visible > 0;
      resultCount.textContent = visible + ' OF ' + shopCards.length + ' LISTINGS';
    }
    const resultCount = el('p', 'vcs-meta', st.shopItems.length + ' LISTINGS');
    list.appendChild(resultCount);

    st.shopItems.forEach(it => {
      const meta = it.preview_configuration || {};
      const studioStatus = meta.studio_status || (it.available ? 'published' : 'draft');
      const status = it.archived ? 'archived' : studioStatus;
      const b = el('button', 'vcs-list-btn vcs-shop-item' + (st.selectedShopId === it.id ? ' active' : ''));
      b.dataset.search = (String(it.name || '') + ' ' + String(it.id || '') + ' ' + String(it.category || '')).toLowerCase();
      b.dataset.category = it.category || '';
      b.dataset.status = status;
      b.type = 'button';
      b.style.textAlign = 'left';
      const artworkAsset = st.assets.find(asset => asset.id === it.asset_id);
      if (artworkAsset && artworkAsset.public_url) {
        const thumb = document.createElement('img');
        thumb.src = artworkAsset.public_url;
        thumb.alt = '';
        thumb.loading = 'lazy';
        thumb.style.cssText = 'width:42px;height:42px;object-fit:contain;flex:0 0 42px';
        b.appendChild(thumb);
      }
      const titleLine = el('strong', null, it.name + ' (' + (it.price === 0 ? 'Free' : it.price + ' CR') + ')');
      b.appendChild(titleLine);
      b.appendChild(statusBadge(status));
      const usage = st.shopUsage.find(row => row.item_id === it.id);
      const usageLabel = st.shopUsageAvailable && usage
        ? ' · ' + (Number(usage.owner_count) || 0) + ' owners · ' + (Number(usage.paid_purchase_count) || 0) + ' paid purchases'
        : '';
      const windowState = shopItemWindowState(it);
      const availabilityLabel = it.archived ? 'Archived' : (shopItemIsLive(it) ? 'Available to players' : windowState === 'scheduled' ? 'Scheduled' : windowState === 'ended' ? 'Availability ended' : 'Unavailable to players');
      const sub = el('span', 'vcs-meta', it.id + ' · ' + it.category + ' · ' + availabilityLabel + (meta.featured ? ' · Featured' : '') + (it.is_default ? ' · Default item' : '') + usageLabel);
      b.appendChild(sub);
      b.addEventListener('click', () => { st.selectedShopId = it.id; renderStudio(); });
      list.appendChild(b);
      shopCards.push(b);
    });
    const emptyResults = el('p', 'vcs-muted vcs-shop-empty', 'No listings match these filters.');
    emptyResults.hidden = true;
    list.appendChild(emptyResults);
    search.addEventListener('input', applyShopFilters);
    applyShopFilters();
    split.appendChild(list);

    const cur = st.shopItems.find(i => i.id === st.selectedShopId) || st.shopItems[0];
    if (cur) {
      const ed = el('div', 'vcs-panel');
      ed.classList.add('vcs-shop-editor');
      ed.appendChild(el('h3', 'vcs-sec-h', 'LISTING WORKSPACE'));
      ed.appendChild(el('h2', 'vcs-shop-editor-title', cur.name));
      ed.appendChild(el('p', 'vcs-mono-id', 'LISTING ID · ' + cur.id));
      const config = Object.assign({}, cur.preview_configuration || {});
      const studioStatus = config.studio_status || (cur.available ? 'published' : 'draft');
      const nm = makeInput('Product Name', cur.name);
      const ds = makeInput('Description', cur.description || '');
      const pr = makeInput('Vault Credit Price (0 = Free)', String(cur.price));
      pr.input.type = 'number';
      pr.input.min = '0';
      pr.input.step = '1';
      pr.input.disabled = !!cur.is_default;

      const catSel = makeSelect([['theme','Themes'],['board','Boards'],['symbols','Symbols'],['profile','Profile Cosmetics']], cur.category, () => {});
      const slotSel = makeSelect([['theme','Theme'],['board','Board'],['symbols','Symbols'],['frame','Frame'],['avatar','Avatar'],['pbg','Profile Background'],['ach','Achievement Style']], cur.slot, () => {});
      const themeSel = makeSelect([['', 'No Linked Theme']].concat(st.themes.map(t => [t.id, t.name + ' (' + t.slug + ')'])), cur.theme_id || '', () => {});
      const assetSel = makeSelect([['', 'No Linked Artwork']].concat(st.assets.map(a => [a.id, a.name + ' · ' + a.domain])), cur.asset_id || '', () => {});
      const collectionIn = makeInput('Collection Key', cur.collection || 'core');
      const statusSel = makeSelect([['draft','Draft / Unpublished'],['published','Published']], studioStatus, () => {});
      const availSel = makeSelect([['true','Available to players'],['false','Published but unavailable']], String(!!cur.available), () => {});
      const fromIn = makeInput('Available From (local date and time)', cur.available_from ? toLocalDateTimeInput(cur.available_from) : '');
      fromIn.input.type = 'datetime-local';
      const untilIn = makeInput('Available Until (local date and time)', cur.available_until ? toLocalDateTimeInput(cur.available_until) : '');
      untilIn.input.type = 'datetime-local';
      const unlockCondition = document.createElement('textarea');
      unlockCondition.rows = 2;
      unlockCondition.value = JSON.stringify(cur.unlock_condition || {}, null, 2);
      unlockCondition.setAttribute('aria-label', 'Unlock condition JSON');
      unlockCondition.hidden = true;
      const initialUnlock = cur.unlock_condition || {};
      const dailyEnabled = document.createElement('input');
      dailyEnabled.type = 'checkbox';
      dailyEnabled.checked = Object.prototype.hasOwnProperty.call(initialUnlock, 'min_daily_wins');
      const dailyWins = document.createElement('input');
      dailyWins.type = 'number';
      dailyWins.min = '0';
      dailyWins.max = '2147483647';
      dailyWins.step = '1';
      dailyWins.value = dailyEnabled.checked ? String(initialUnlock.min_daily_wins) : '10';
      dailyWins.disabled = !dailyEnabled.checked;
      dailyWins.className = 'vcs-shop-small-input';
      const itemEnabled = document.createElement('input');
      itemEnabled.type = 'checkbox';
      itemEnabled.checked = Object.prototype.hasOwnProperty.call(initialUnlock, 'required_item_id');
      const requiredItem = makeSelect([['', 'Choose required item…']].concat(st.shopItems.filter(item => item.id !== cur.id).map(item => [item.id, item.name])), initialUnlock.required_item_id || '', () => {});
      requiredItem.disabled = !itemEnabled.checked;
      const syncUnlock = () => {
        const value = {};
        if (dailyEnabled.checked) value.min_daily_wins = Number(dailyWins.value);
        if (itemEnabled.checked && requiredItem.value) value.required_item_id = requiredItem.value;
        unlockCondition.value = JSON.stringify(value);
      };
      dailyEnabled.addEventListener('change', () => { dailyWins.disabled = !dailyEnabled.checked; syncUnlock(); });
      dailyWins.addEventListener('input', syncUnlock);
      itemEnabled.addEventListener('change', () => { requiredItem.disabled = !itemEnabled.checked; syncUnlock(); });
      requiredItem.addEventListener('change', syncUnlock);
      syncUnlock();
      const unlockControls = el('div', 'vcs-shop-unlock-controls');
      const dailyRow = el('label', 'vcs-shop-check-row');
      dailyRow.append(dailyEnabled, el('span', null, 'Require a number of daily wins'), dailyWins);
      const itemRow = el('label', 'vcs-shop-check-row');
      itemRow.append(itemEnabled, el('span', null, 'Require ownership of another item'));
      unlockControls.append(dailyRow, itemRow, requiredItem);
      const featured = document.createElement('input');
      featured.type = 'checkbox';
      featured.checked = !!config.featured;
      featured.setAttribute('aria-label', 'Feature this listing');

      const identityGroup = el('section', 'vcs-shop-form-section');
      identityGroup.appendChild(el('h4', 'vcs-shop-group-title', '01  PRODUCT DETAILS'));
      identityGroup.append(nm.wrap, ds.wrap, pr.wrap);
      const classificationGroup = el('section', 'vcs-shop-form-section');
      classificationGroup.appendChild(el('h4', 'vcs-shop-group-title', '02  CLASSIFICATION & CONTENT'));
      classificationGroup.append(wrapLabel('Product Category', catSel), wrapLabel('Customization Slot', slotSel),
        wrapLabel('Linked Theme', themeSel), wrapLabel('Linked Artwork Asset', assetSel), collectionIn.wrap);
      const releaseGroup = el('section', 'vcs-shop-form-section');
      releaseGroup.appendChild(el('h4', 'vcs-shop-group-title', '03  PUBLICATION & AVAILABILITY'));
      releaseGroup.append(wrapLabel('Publication Status', statusSel), wrapLabel('Player Availability', availSel),
        fromIn.wrap, untilIn.wrap);
      const unlockGroup = el('section', 'vcs-shop-form-section');
      unlockGroup.appendChild(el('h4', 'vcs-shop-group-title', '04  UNLOCK REQUIREMENTS'));
      unlockGroup.appendChild(el('p', 'vcs-desc', 'Optional requirements players must meet before purchasing this listing.'));
      unlockGroup.appendChild(unlockControls);
      ed.append(identityGroup, classificationGroup, releaseGroup, unlockGroup);
      const featureWrap = wrapLabel('Featured Listing', featured);
      featureWrap.style.display = 'flex';
      featureWrap.style.alignItems = 'center';
      featureWrap.style.gap = '10px';
      const merchandisingGroup = el('section', 'vcs-shop-form-section');
      merchandisingGroup.appendChild(el('h4', 'vcs-shop-group-title', '05  MERCHANDISING'));
      merchandisingGroup.appendChild(featureWrap);
      ed.appendChild(merchandisingGroup);
      if (cur.is_default) {
        ed.appendChild(el('p', 'vcs-meta', 'This is a built-in default item. Its price is locked to preserve the existing free default catalogue.'));
      }

      const act = el('div', 'vcs-btn-row');
      const saveB = el('button', 'btn primary sm', 'Save Listing');
      saveB.type = 'button';
      saveB.disabled = st.busy;
      saveB.addEventListener('click', async () => {
        const name = nm.input.value.trim();
        const priceValue = Number(pr.input.value);
        if (!name) { flash('err', 'Product name is required.'); return; }
        if (!Number.isInteger(priceValue) || priceValue < 0) { flash('err', 'Price must be a whole number of zero or greater.'); return; }
        if (cur.is_default && priceValue !== Number(cur.price)) { flash('err', 'The price of a default item cannot be changed.'); return; }
        const fromIso = fromIn.input.value ? localDateTimeToIso(fromIn.input.value) : null;
        const untilIso = untilIn.input.value ? localDateTimeToIso(untilIn.input.value) : null;
        if (fromIn.input.value && !fromIso) { flash('err', 'The start date is invalid.'); return; }
        if (untilIn.input.value && !untilIso) { flash('err', 'The end date is invalid.'); return; }
        if (fromIso && untilIso && new Date(fromIso) >= new Date(untilIso)) { flash('err', 'The end date must be later than the start date.'); return; }
        let unlockJson;
        try {
          unlockJson = JSON.parse(unlockCondition.value || '{}');
          if (!unlockJson || typeof unlockJson !== 'object' || Array.isArray(unlockJson)) throw new Error('Unlock condition must be a JSON object.');
          const allowedKeys = ['min_daily_wins', 'required_item_id'];
          const unknownKeys = Object.keys(unlockJson).filter(key => !allowedKeys.includes(key));
          if (unknownKeys.length) throw new Error('Unsupported key(s): ' + unknownKeys.join(', '));
          if (Object.prototype.hasOwnProperty.call(unlockJson, 'min_daily_wins') && (!Number.isSafeInteger(unlockJson.min_daily_wins) || unlockJson.min_daily_wins < 0 || unlockJson.min_daily_wins > 2147483647)) throw new Error('min_daily_wins must be a non-negative whole number.');
          if (Object.prototype.hasOwnProperty.call(unlockJson, 'required_item_id')) {
            if (typeof unlockJson.required_item_id !== 'string' || !unlockJson.required_item_id.trim()) throw new Error('required_item_id must be a non-empty shop item ID.');
            if (unlockJson.required_item_id === cur.id) throw new Error('A listing cannot require ownership of itself.');
            if (!st.shopItems.some(item => item.id === unlockJson.required_item_id)) throw new Error('required_item_id must match an existing shop listing.');
          }
        } catch (e) { flash('err', 'Unlock condition is invalid: ' + e.message); return; }

        const linkedTheme = st.themes.find(t => t.id === themeSel.value);
        const linkedAsset = st.assets.find(a => a.id === assetSel.value);
        const willBeAvailable = !cur.archived && statusSel.value === 'published' && availSel.value === 'true';
        if (willBeAvailable && linkedAsset && !isRegistryVisibleAsset(linkedAsset)) {
          flash('err', 'The linked artwork must be published and publicly available before this shop listing can be made available.');
          return;
        }
        if (willBeAvailable && themeSel.value && (!linkedTheme || linkedTheme.status !== 'published')) {
          flash('err', 'Publish the linked theme before making this shop listing available.');
          return;
        }
        const linkedIconSet = st.iconSets.find(set => set.shop_item_id === cur.id);
        if (willBeAvailable && linkedIconSet && linkedIconSet.status !== 'published') {
          flash('err', 'Publish the linked icon set before making this Symbols shop listing available.');
          return;
        }
        const nextConfig = Object.assign({}, config, {
          featured: !!featured.checked,
          studio_status: statusSel.value
        });
        if (linkedTheme) {
          nextConfig.attr = 'theme';
          nextConfig.value = linkedTheme.slug;
        }
        // Archived listings must remain unavailable even if their edit form is open.
        const available = !cur.archived && statusSel.value === 'published' && availSel.value === 'true';
        try {
          await api('/rest/v1/shop_items?id=eq.' + encodeURIComponent(cur.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: {
              name,
              description: ds.input.value.trim(),
              price: cur.is_default ? cur.price : priceValue,
              category: catSel.value,
              slot: slotSel.value,
              theme_id: themeSel.value || null,
              asset_id: assetSel.value || null,
              collection: collectionIn.input.value.trim() || 'core',
              available,
              available_from: fromIso,
              available_until: untilIso,
              unlock_condition: unlockJson,
              preview_configuration: nextConfig
            }
          });
          await logActivity('update', 'shop_item', cur.id, 'Updated shop listing "' + name + '"');
          await loadAllStudioData();
          flash('ok', 'Listing saved. ' + (statusSel.value === 'published' ? (available ? 'It is published and available.' : 'It is published but unavailable to players.') : 'It remains an unpublished draft.'));
        } catch (e) {
          flash('err', 'Could not save listing: ' + e.message);
        }
      });

      const pvShopB = el('button', 'btn sm', 'Preview Listing');
      pvShopB.type = 'button';
      pvShopB.addEventListener('click', () => {
        st.pvLocation = 'vault_shop';
        st.pvShopId = cur.id;
        st.section = 'preview';
        renderStudio();
      });

      const archiveB = el('button', 'btn sm', cur.archived ? 'Restore as Draft' : 'Archive Listing');
      archiveB.type = 'button';
      archiveB.disabled = st.busy;
      archiveB.addEventListener('click', async () => {
        const ok = await studioConfirm(cur.archived ? 'Restore Shop Listing' : 'Archive Shop Listing',
          cur.archived
            ? 'Restore this listing as an unpublished draft and keep it unavailable to players until you explicitly publish and enable it?'
            : 'Archive this listing? Existing player ownership and purchase history will be preserved.',
          cur.archived ? 'Restore as Draft' : 'Archive', false);
        if (!ok) return;
        try {
          const restoredConfig = Object.assign({}, config, { studio_status: 'draft' });
          await api('/rest/v1/shop_items?id=eq.' + encodeURIComponent(cur.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: cur.archived
              ? { archived: false, available: false, preview_configuration: restoredConfig }
              : { archived: true, available: false }
          });
          await logActivity(cur.archived ? 'restore' : 'archive', 'shop_item', cur.id, (cur.archived ? 'Restored' : 'Archived') + ' shop listing "' + cur.name + '"');
          await loadAllStudioData();
          flash('ok', cur.archived ? 'Listing restored as a draft and remains unavailable. Choose Published and Available when ready.' : 'Listing archived. Player ownership and purchase history are unchanged.');
        } catch (e) {
          flash('err', 'Could not change listing status: ' + e.message);
        }
      });

      const deleteB = el('button', 'btn sm danger', 'Delete if Unused');
      deleteB.type = 'button';
      deleteB.disabled = !!cur.is_default || st.busy;
      deleteB.addEventListener('click', async () => {
        const ok = await studioConfirm('Permanently Delete Listing',
          'The server will refuse deletion if this item has ever been owned, purchased, or referenced by a theme, icon set or collection. Otherwise it will delete only this unused catalogue record.',
          'Check and Delete', true);
        if (!ok) return;
        try {
          const result = await api('/rest/v1/rpc/studio_delete_shop_item', { method: 'POST', body: { p_item: cur.id } });
          if (!result || !result.ok) {
            await logActivity('delete_blocked', 'shop_item', cur.id, 'Blocked deletion attempt for shop listing "' + cur.name + '"', { code: result && result.code ? result.code : 'unknown' });
            const reason = result && result.code === 'owned' ? 'This item has player ownership or purchase history. Archive it instead.' :
              result && result.code === 'referenced' ? 'This item is linked to a theme, icon set or collection. Remove those links or archive it.' :
              result && result.code === 'default' ? 'Built-in default items cannot be deleted.' : 'The server did not approve deletion.';
            flash('err', reason);
            return;
          }
          await logActivity('delete', 'shop_item', cur.id, 'Deleted unused shop listing "' + cur.name + '"');
          st.selectedShopId = null;
          await loadAllStudioData();
          flash('ok', 'Unused shop listing permanently deleted.');
        } catch (e) {
          flash('err', 'Deletion unavailable. Apply the reviewed Stage 10.6B SQL migration first. Details: ' + e.message);
        }
      });

      act.appendChild(saveB);
      act.appendChild(pvShopB);
      act.appendChild(archiveB);
      act.appendChild(deleteB);
      ed.appendChild(act);
      split.appendChild(ed);
    } else {
      const empty = el('div', 'vcs-panel');
      empty.appendChild(el('p', 'vcs-muted', 'No shop listings are available.'));
      split.appendChild(empty);
    }
    body.appendChild(split);
  }

  function toLocalDateTimeInput(iso) {
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  function localDateTimeToIso(value) {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }

  /* ---- SECTION 9: PREVIEW STUDIO (All 7 Locations + Viewports + Themes/BGs/Icons/Collections/Shop) ---- */
  function renderPreviewStudio(body) {
    const controls = el('div', 'vcs-filter-bar');
    const locSel = makeSelect([
      ['daily_puzzle', 'Daily Puzzle'],
      ['game_board', 'Game Board'],
      ['statistics', 'Statistics'],
      ['archive', 'Archive'],
      ['profile', 'Profile'],
      ['vault_shop', 'Vault Shop']
    ], st.pvLocation, v => { st.pvLocation = v; renderStudio(); });

    const vpSel = makeSelect([
      ['desktop', 'Desktop (1200px)'],
      ['tablet', 'Tablet (768px)'],
      ['mobile', 'Mobile (390px)']
    ], st.pvViewport, v => { st.pvViewport = v; renderStudio(); });

    const thSel = makeSelect([['', 'Current Active Theme']].concat(st.themes.map(t => [t.id, 'Theme: ' + t.name])), st.pvThemeId, v => { st.pvThemeId = v; renderStudio(); });
    const bgSel = makeSelect([['', 'Default Background']].concat(st.assets.filter(a => a.domain === 'background').map(b => [b.id, 'BG: ' + b.name])), st.pvBgId, v => { st.pvBgId = v; renderStudio(); });
    const icSel = makeSelect([['', 'Default Icons']].concat(st.iconSets.map(s => [s.id, 'Icons: ' + s.name])), st.pvIconSetId, v => { st.pvIconSetId = v; renderStudio(); });
    const colSel = makeSelect([['', 'Collection: None']].concat(st.collections.map(c => [c.id, 'Collection: ' + c.name])), st.pvCollectionId, v => { st.pvCollectionId = v; renderStudio(); });
    const shpSel = makeSelect([['', 'Shop Item: Featured']].concat(st.shopItems.map(i => [i.id, 'Shop: ' + i.name])), st.pvShopId, v => { st.pvShopId = v; renderStudio(); });

    [locSel, vpSel, thSel, bgSel, icSel, colSel, shpSel].forEach(c => controls.appendChild(c));
    body.appendChild(controls);

    const previewNotice = el('p', 'vcs-desc', 'Isolated visual preview using Studio records. It does not modify the live game and is not a pixel-perfect live-game simulation. Only the background targets listed here and in Background Manager are connected to the current renderer.');
    previewNotice.style.padding = '10px 12px';
    previewNotice.style.border = '1px solid var(--border)';
    body.appendChild(previewNotice);

    const frame = el('div', 'vcs-pv-frame vp-' + st.pvViewport);
    const th = st.themes.find(t => t.id === st.pvThemeId);
    if (th) VaultAssets.applyThemeVariables(frame, th);
    const bg = st.assets.find(a => a.id === st.pvBgId);
    if (bg) VaultAssets.applyBackgroundToElement(frame, bg);

    const inner = el('div', 'vcs-pv-inner');
    inner.innerHTML = '<div class="brand" style="justify-content:center;margin-bottom:8px"><span class="wordmark">THE VAULT</span></div>' +
      '<p class="label" style="margin-bottom:18px">ISOLATED PREVIEW · ' + st.pvLocation.replace('_', ' ').toUpperCase() + ' · ' + st.pvViewport.toUpperCase() + '</p>';

    if (st.pvCollectionId) {
      const colObj = st.collections.find(c => c.id === st.pvCollectionId);
      if (colObj) {
        const banner = el('div', 'vcs-panel');
        banner.style.marginBottom = '16px';
        banner.appendChild(el('span', 'label', 'PREVIEWING COLLECTION'));
        banner.appendChild(el('strong', null, colObj.name + (colObj.description ? ' — ' + colObj.description : '')));
        const coverAsset = st.assets.find(a => a.id === colObj.cover_asset_id);
        if (coverAsset && coverAsset.public_url) {
          const coverImg = document.createElement('img');
          coverImg.src = coverAsset.public_url;
          coverImg.alt = colObj.name + ' cover artwork';
          coverImg.loading = 'lazy';
          coverImg.style.cssText = 'display:block;width:100%;max-height:150px;object-fit:cover;margin-top:10px';
          banner.appendChild(coverImg);
        }
        const colMembers = st.collectionItems.filter(item => item.collection_id === colObj.id).sort((a,b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
        banner.appendChild(el('p', 'vcs-meta', colMembers.length + ' associated item(s)'));
        colMembers.forEach(item => {
          let label = item.ref_id, linkedAsset = null;
          if (item.item_type === 'asset') {
            linkedAsset = st.assets.find(a => a.id === item.ref_id);
            label = linkedAsset ? linkedAsset.name : 'Missing asset: ' + item.ref_id;
          } else if (item.item_type === 'theme') {
            const linkedTheme = st.themes.find(t => t.id === item.ref_id);
            label = linkedTheme ? 'Theme: ' + linkedTheme.name : 'Missing theme: ' + item.ref_id;
          } else if (item.item_type === 'icon_set') {
            const linkedSet = st.iconSets.find(s => s.id === item.ref_id);
            label = linkedSet ? 'Icon set: ' + linkedSet.name : 'Missing icon set: ' + item.ref_id;
          } else if (item.item_type === 'shop_item') {
            const linkedShop = st.shopItems.find(s => s.id === item.ref_id);
            label = linkedShop ? 'Shop: ' + linkedShop.name : 'Missing shop listing: ' + item.ref_id;
          }
          const memberRow = el('div', 'vcs-list-row');
          memberRow.appendChild(el('span', null, label));
          if (linkedAsset && linkedAsset.public_url) {
            const thumb = document.createElement('img');
            thumb.src = linkedAsset.public_url;
            thumb.alt = linkedAsset.name;
            thumb.loading = 'lazy';
            thumb.style.cssText = 'width:38px;height:38px;object-fit:contain';
            memberRow.appendChild(thumb);
          } else if (linkedAsset) {
            memberRow.appendChild(el('span', 'vcs-meta', linkedAsset.status === 'published' ? 'Artwork URL unavailable' : 'Not published'));
          }
          banner.appendChild(memberRow);
        });
        inner.appendChild(banner);
      }
    }

    const selectedThemeForPreview = st.themes.find(t => t.id === st.pvThemeId);
    const selectedIconSetId = st.pvIconSetId || (selectedThemeForPreview && selectedThemeForPreview.icon_set_id) || '';
    const selectedIconSet = st.iconSets.find(set => set.id === selectedIconSetId);
    if (selectedIconSet) {
      const iconPanel = el('div', 'vcs-panel');
      iconPanel.style.marginBottom = '16px';
      iconPanel.appendChild(el('span', 'label', 'ICON SET PREVIEW · ' + selectedIconSet.name.toUpperCase()));
      ICON_SLOTS.forEach(([slotKey, slotLabel]) => {
        const mapping = st.iconSetItems.find(item => item.set_id === selectedIconSet.id && item.slot_key === slotKey);
        const iconAsset = mapping ? st.assets.find(a => a.id === mapping.asset_id) : null;
        const iconRow = el('div', 'vcs-list-row');
        iconRow.appendChild(el('span', null, slotLabel));
        if (!mapping) {
          iconRow.appendChild(el('span', 'vcs-meta', 'Built-in default (intentionally unmapped)'));
        } else if (!iconAsset || iconAsset.status !== 'published' || !iconAsset.public_url) {
          iconRow.appendChild(el('span', 'vcs-meta', 'Mapped asset missing or unpublished'));
        } else {
          const iconImg = document.createElement('img');
          iconImg.src = iconAsset.public_url;
          iconImg.alt = iconAsset.name;
          iconImg.loading = 'lazy';
          iconImg.style.cssText = 'width:34px;height:34px;object-fit:contain';
          iconRow.appendChild(iconImg);
        }
        iconPanel.appendChild(iconRow);
      });
      inner.appendChild(iconPanel);
    }

    const viewBox = el('div');
    if (st.pvLocation === 'main_menu') {
      viewBox.innerHTML =
        '<h2 style="font-family:var(--font-serif);font-weight:400;font-size:28px;margin:12px 0">Four positions. Six colors. <em>One order that holds.</em></h2>' +
        '<p class="tagline" style="margin-bottom:20px">ONE VAULT. ONE DAY. ONE SOLUTION.</p>' +
        '<div class="actions"><button type="button" class="btn primary">Enter Today\'s Vault</button><button type="button" class="btn">Archive</button></div>';
    } else if (st.pvLocation === 'daily_puzzle' || st.pvLocation === 'game_board') {
      viewBox.innerHTML =
        '<p class="meta" style="margin-bottom:10px"><span>DAILY No. 042</span><span>DIFFICULTY: CHALLENGING</span><span>MODIFIER: TWIN LOCK</span></p>' +
        '<div class="vault" style="--n:4;margin:12px auto">' +
          '<div class="pos c-crimson"><i class="dot"></i></div>' +
          '<div class="pos c-amber"><i class="dot"></i></div>' +
          '<div class="pos c-azure selected"><i class="dot"></i></div>' +
          '<div class="pos c-ivory"><i class="dot"></i></div>' +
        '</div>' +
        '<div class="swatches" style="margin:16px auto">' +
          ['crimson','amber','emerald','azure','violet','ivory'].map(c => '<div class="swatch c-' + c + '"><span class="g"><i class="dot"></i></span><span class="nm">' + c.toUpperCase() + '</span></div>').join('') +
        '</div>' +
        '<div class="actions"><button type="button" class="btn">Clear Selection</button><button type="button" class="btn primary">Submit Guess</button></div>';
    } else if (st.pvLocation === 'statistics') {
      viewBox.innerHTML =
        '<div class="grid c4" style="max-width:480px;margin:0 auto">' +
          '<div><span class="label">PLAYED</span><span class="num">42</span></div>' +
          '<div><span class="label">CRACKED</span><span class="num">39</span></div>' +
          '<div><span class="label">STREAK</span><span class="num">14</span></div>' +
          '<div><span class="label">PERFECT</span><span class="num">11</span></div>' +
        '</div>';
    } else if (st.pvLocation === 'archive') {
      viewBox.innerHTML =
        '<div style="max-width:460px;margin:0 auto;text-align:left">' +
          '<div class="rec"><span>No. 041 · 15 DEC 2026 · Master Vault</span><b>PERFECT · 3/8</b></div>' +
          '<div class="rec"><span>No. 040 · 14 DEC 2026 · Hidden Variable</span><b>EXCEPTIONAL · 4/7</b></div>' +
          '<div class="rec"><span>No. 039 · 13 DEC 2026 · Shifting Vault</span><b>EXPERT · 5/7</b></div>' +
        '</div>';
    } else if (st.pvLocation === 'profile') {
      viewBox.innerHTML =
        '<div style="max-width:420px;margin:0 auto;text-align:left;border:var(--hair);padding:16px">' +
          '<div class="who"><div><b>architect_01</b><div class="meta">Member since 1 January 2026</div></div></div>' +
          '<div class="grid c3"><div><span class="label">COMPLETED</span><span class="num">39</span></div><div><span class="label">STREAK</span><span class="num">14</span></div><div><span class="label">PERFECT</span><span class="num">11</span></div></div>' +
        '</div>';
    } else if (st.pvLocation === 'vault_shop') {
      const shopIt = st.shopItems.find(i => i.id === st.pvShopId) || st.shopItems[0];
      const product = el('div', 'vcs-panel');
      product.style.maxWidth = '420px';
      product.style.margin = '0 auto';
      product.style.textAlign = 'left';
      if (shopIt) {
        product.appendChild(el('span', 'cat', String(shopIt.category || 'cosmetic').toUpperCase()));
        product.appendChild(el('h3', 'vcs-sec-h', shopIt.name || 'Untitled Listing'));
        product.appendChild(el('p', 'vcs-desc', shopIt.description || 'No description supplied.'));
        const linkedAsset = st.assets.find(a => a.id === shopIt.asset_id);
        if (linkedAsset && linkedAsset.public_url) {
          const artwork = document.createElement('img');
          artwork.src = linkedAsset.public_url;
          artwork.alt = linkedAsset.name;
          artwork.loading = 'lazy';
          artwork.style.cssText = 'display:block;width:100%;max-height:220px;object-fit:contain;margin:12px 0;border:1px solid var(--border)';
          product.appendChild(artwork);
        } else if (shopIt.theme_id) {
          const linkedTheme = st.themes.find(t => t.id === shopIt.theme_id);
          if (linkedTheme) {
            const themeSample = el('div', 'vcs-theme-stage');
            themeSample.style.margin = '12px 0';
            themeSample.appendChild(el('strong', null, linkedTheme.name));
            themeSample.appendChild(el('p', 'vcs-meta', 'Representative theme palette preview'));
            VaultAssets.applyThemeVariables(themeSample, linkedTheme);
            product.appendChild(themeSample);
          }
        }
        const priceRow = el('div', 'vcs-btn-row');
        priceRow.appendChild(el('span', 'price', Number(shopIt.price) === 0 ? 'FREE' : Number(shopIt.price) + ' CREDITS'));
        priceRow.appendChild(el('span', 'vcs-meta', shopItemIsLive(shopIt) ? 'Available' : shopItemWindowState(shopIt) === 'scheduled' ? 'Scheduled' : 'Not available to players'));
        product.appendChild(priceRow);
      } else {
        product.appendChild(el('p', 'vcs-muted', 'Select a shop listing to preview it.'));
      }
      viewBox.appendChild(product);
    }

    inner.appendChild(viewBox);
    frame.appendChild(inner);
    body.appendChild(frame);
  }

  /* ---- SECTION 10: ASSET VERSION HISTORY ---- */
  function renderVersionHistory(body) {
    const bar = el('div', 'vcs-filter-bar');
    const astSel = makeSelect(
      st.assets.map(a => [a.id, a.name + ' (' + a.id + ' · v' + a.current_version + ')']),
      st.versionAssetId || (st.assets[0] ? st.assets[0].id : ''),
      v => { st.versionAssetId = v; st.compareVersionId = null; renderStudio(); }
    );
    bar.appendChild(astSel);
    body.appendChild(bar);

    const targetId = st.versionAssetId || (st.assets[0] && st.assets[0].id);
    const asset = st.assets.find(a => a.id === targetId);
    if (!asset) {
      body.appendChild(el('p', 'vcs-muted', 'No assets available to inspect version history.'));
      return;
    }

    const vers = st.versions.filter(v => v.asset_id === asset.id).sort((a, b) => b.version_number - a.version_number);
    const panel = el('section', 'vcs-panel');
    panel.appendChild(el('h3', 'vcs-sec-h', 'Version History for "' + asset.name + '"'));
    panel.appendChild(el('p', 'vcs-desc', 'Restoring an older version creates a new current version so history is never destroyed. Compare opens an isolated side-by-side preview; it does not change the live asset.'));

    const compareVersion = vers.find(v => String(v.id) === String(st.compareVersionId));
    if (compareVersion) {
      const compareWrap = el('div', 'vcs-two-col');
      compareWrap.style.margin = '14px 0';
      const currentCard = el('div', 'vcs-sub-box');
      const previousCard = el('div', 'vcs-sub-box');
      currentCard.appendChild(el('strong', null, 'Current · v' + asset.current_version));
      previousCard.appendChild(el('strong', null, 'Selected · v' + compareVersion.version_number));
      const addVersionImage = async (target, bucket, path, alt) => {
        const placeholder = el('p', 'vcs-meta', 'Loading private preview…');
        target.appendChild(placeholder);
        try {
          const url = await storageSignedUrl(bucket, path);
          if (!url) throw new Error('Preview unavailable.');
          const img = document.createElement('img');
          img.src = url;
          img.alt = alt;
          img.loading = 'lazy';
          img.style.cssText = 'display:block;width:100%;max-height:240px;object-fit:contain;margin-top:10px';
          placeholder.remove();
          target.appendChild(img);
        } catch (e) {
          placeholder.textContent = 'Preview unavailable: ' + e.message;
        }
      };
      addVersionImage(currentCard, asset.storage_bucket, asset.storage_path, asset.name + ' current version');
      addVersionImage(previousCard, compareVersion.storage_bucket, compareVersion.storage_path, asset.name + ' version ' + compareVersion.version_number);
      compareWrap.appendChild(currentCard);
      compareWrap.appendChild(previousCard);
      panel.appendChild(compareWrap);
      const clearCompare = el('button', 'btn sm', 'Close Comparison');
      clearCompare.type = 'button';
      clearCompare.addEventListener('click', () => { st.compareVersionId = null; renderStudio(); });
      panel.appendChild(clearCompare);
    }

    if (!vers.length) {
      panel.appendChild(el('p', 'vcs-muted', 'No historical versions recorded for this asset.'));
    } else {
      vers.forEach(v => {
        const isCurrent = v.version_number === asset.current_version;
        const row = el('div', 'vcs-list-row');
        const info = el('div');
        info.appendChild(el('strong', null, 'Version ' + v.version_number + (isCurrent ? ' (Current)' : '')));
        info.appendChild(el('span', 'vcs-meta', v.file_type.toUpperCase() + ' · ' + formatBytes(v.file_size) + ' · ' + formatDateShort(v.created_at) + (v.created_by ? ' · Administrator recorded' : '') + (v.change_note ? ' · ' + v.change_note : '')));
        row.appendChild(info);

        const btns = el('div', 'vcs-btn-row');
        const pvB = el('button', 'btn sm', 'Preview');
        pvB.type = 'button';
        pvB.addEventListener('click', async () => {
          try {
            const url = await storageSignedUrl(v.storage_bucket, v.storage_path);
            if (url) window.open(url, '_blank', 'noopener');
            else flash('err', 'This version preview is unavailable.');
          } catch (e) { flash('err', 'Could not preview version: ' + e.message); }
        });
        btns.appendChild(pvB);

        if (!isCurrent) {
          const compareB = el('button', 'btn sm', 'Compare');
          compareB.type = 'button';
          compareB.addEventListener('click', () => { st.compareVersionId = v.id; renderStudio(); });
          btns.appendChild(compareB);
          const rstB = el('button', 'btn primary sm', 'Restore This Version');
          rstB.type = 'button';
          rstB.disabled = st.busy;
          rstB.addEventListener('click', () => restoreAssetVersion(asset.id, v));
          btns.appendChild(rstB);
        }
        row.appendChild(btns);
        panel.appendChild(row);
      });
    }
    body.appendChild(panel);
  }

  /* ---- SECTION 11: SETTINGS ---- */
  function renderSettings(body) {
    const panel = el('section', 'vcs-panel');
    panel.appendChild(el('h3', 'vcs-sec-h', 'Studio Governance & Upload Enforcement'));
    panel.appendChild(el('p', 'vcs-desc', 'These settings are enforced during file validation and publication checks.'));

    const maxMbIn = makeInput('Maximum Upload Size (MB)', String(Math.round((st.settings.max_upload_bytes || 5242880) / (1024 * 1024) * 10) / 10));
    maxMbIn.input.type = 'number';
    maxMbIn.input.min = '1';
    maxMbIn.input.max = '10';

    const defCatIn = makeInput('Default Upload Category', st.settings.default_category || 'general');
    const reqDescSel = makeSelect([['false','Optional before publish'],['true','Required before publish']], String(!!st.settings.require_description), () => {});
    const vpDefSel = makeSelect([['desktop','Desktop'],['tablet','Tablet'],['mobile','Mobile']], st.settings.preview_default_vp || 'desktop', () => {});

    panel.appendChild(maxMbIn.wrap);
    panel.appendChild(defCatIn.wrap);
    panel.appendChild(wrapLabel('Description Requirement', reqDescSel));
    panel.appendChild(wrapLabel('Default Preview Viewport', vpDefSel));

    const saveB = el('button', 'btn primary sm', 'Save Studio Settings');
    saveB.type = 'button';
    saveB.addEventListener('click', async () => {
      const mb = Math.min(10, Math.max(1, parseFloat(maxMbIn.input.value) || 5));
      await api('/rest/v1/studio_settings?id=eq.1', {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: {
          max_upload_bytes: Math.round(mb * 1024 * 1024),
          default_category: defCatIn.input.value.trim() || 'general',
          require_description: reqDescSel.value === 'true',
          preview_default_vp: vpDefSel.value,
          updated_at: new Date().toISOString()
        }
      });
      await logActivity('update', 'settings', '1', 'Updated Studio Settings');
      await loadAllStudioData();
      flash('ok', 'Studio settings saved and enforced.');
    });
    panel.appendChild(saveB);
    body.appendChild(panel);
  }

  /* ---- FORM WIDGET HELPERS ---- */
  function makeInput(labelText, val) {
    const wrap = el('div', 'vcs-field');
    wrap.appendChild(el('span', 'label', labelText));
    const input = document.createElement('input');
    input.type = 'text';
    input.value = val != null ? val : '';
    wrap.appendChild(input);
    return { wrap, input };
  }

  function wrapLabel(labelText, node) {
    const wrap = el('div', 'vcs-field');
    wrap.appendChild(el('span', 'label', labelText));
    wrap.appendChild(node);
    return wrap;
  }

  function makeSelect(options, currentVal, onChange) {
    const sel = document.createElement('select');
    options.forEach(([val, lbl]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      if (String(val) === String(currentVal)) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }

  /* -----------------------------------------------------------------------------------
     9. PUBLIC INITIALIZER (Immediate execution — avoids DOMContentLoaded race)
     ----------------------------------------------------------------------------------- */
  window.VaultStudio = {
    init(options) {
      deps = Object.assign(deps, options || {});
      VaultAssets.init(deps.cfg);
      verifyAdmin();
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && st.open) closeStudio();
      });
    },
    onAuthChange() {
      // Never reuse private signed preview URLs across account changes.
      signedUrlCache.clear();
      verifyAdmin();
    },
    open: openStudio,
    close: closeStudio
  };

  if (window.__VAULT_STUDIO_BOOT__) {
    window.VaultStudio.init(window.__VAULT_STUDIO_BOOT__);
  }
})();

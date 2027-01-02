/* Sculpture Myra: quick preview viewer, work page views, contact form. */
(function () {
  'use strict';
  var root = document.body.getAttribute('data-root') || '';
  var dataEl = document.getElementById('works-data');
  var works = dataEl ? JSON.parse(dataEl.textContent) : [];
  var bySlug = {};
  works.forEach(function (w) { bySlug[w.slug] = w; });
  var src = function (name, size) { return root + 'img/web/' + (size || 'lg') + '/' + name; };
  var webp = function (name) { return name.replace(/\.jpg$/, '.webp'); };
  /* Same candidates as img() in scripts/build.py, so phones get the 900px copy and desktops the 2000px one.
     el is the <img> inside a <picture>: update the WebP <source> first, or the browser keeps showing its old srcset. */
  var setPic = function (el, name, sizes) {
    var source = el.parentNode.querySelector('source');
    source.sizes = sizes;
    source.srcset = src(webp(name), 'sm') + ' 900w, ' + src(webp(name), 'lg') + ' 2000w';
    el.sizes = sizes;
    el.srcset = src(name, 'sm') + ' 900w, ' + src(name, 'lg') + ' 2000w';
    el.src = src(name);
    return el;
  };
  /* A detached <picture> to warm the cache with, so it fetches the same file (WebP or JPEG) the page will show. */
  var warmPic = function () {
    var pic = document.createElement('picture');
    var source = document.createElement('source');
    source.type = 'image/webp';
    pic.appendChild(source);
    return pic.appendChild(new Image());
  };
  var VIEWER_SIZES = '(max-width: 900px) 100vw, calc(100vw - 22rem)'; // see .viewer in css/site.css
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; };
  /* Same wording as img() in scripts/build.py: no trailing ", " when the material is empty. */
  var altText = function (w, view) {
    return (w.material ? w.title + ', ' + w.material : w.title) + (view ? ' (angle ' + (view + 1) + ')' : '');
  };

  /* ---------- Tiles: second photo on hover ----------
     Only for devices that hover. The photo is fetched on the first hover, so pages load no extra images. */
  if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
    document.addEventListener('pointerover', function (ev) {
      var t = ev.target.closest && ev.target.closest('.tile[data-alt]');
      if (!t || t.dataset.altLoaded) return;
      t.dataset.altLoaded = '1';
      var first = t.querySelector('.tile-img img');
      var alt = warmPic();
      alt.className = 'tile-alt';
      alt.alt = '';
      alt.addEventListener('load', function () { alt.classList.add('ready'); });
      t.querySelector('.tile-img').appendChild(alt.parentNode);
      setPic(alt, t.dataset.alt, first.sizes);
      alt.src = src(t.dataset.alt, 'sm');
    });
  }

  /* ---------- Gallery: sort by title or material, filter by material ---------- */
  var sorter = document.getElementById('sorter');
  var grid = document.getElementById('grid');
  if (sorter && grid) {
    var sortBy = document.getElementById('sort-by');
    var byMaterial = document.getElementById('filter-material');
    var sortCount = document.getElementById('sorter-count');
    var tiles = Array.prototype.slice.call(grid.querySelectorAll('.tile'));
    var cmp = function (a, b) { return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }); };
    var apply = function () {
      var mode = sortBy.value;
      var mat = byMaterial.value;
      var list = tiles.slice(); // tiles keeps the built ("Featured") order
      if (mode === 'az' || mode === 'za') {
        list.sort(function (a, b) { return cmp(a.dataset.title, b.dataset.title) * (mode === 'za' ? -1 : 1); });
      } else if (mode === 'material') {
        list.sort(function (a, b) { // works with no material listed go last
          var ma = a.dataset.material, mb = b.dataset.material;
          if (!ma !== !mb) return ma ? -1 : 1;
          return cmp(ma, mb) || cmp(a.dataset.title, b.dataset.title);
        });
      }
      var shown = 0;
      list.forEach(function (t) {
        t.hidden = !!mat && t.dataset.groups.split('|').indexOf(mat) < 0;
        if (!t.hidden) shown++;
        grid.appendChild(t);
      });
      sortCount.textContent = mat ? 'Showing ' + shown + ' of ' + tiles.length : '';
    };
    sortBy.addEventListener('change', apply);
    byMaterial.addEventListener('change', apply);
    sorter.addEventListener('submit', function (ev) { ev.preventDefault(); });
    sorter.hidden = false;
    // On Back or Forward the browser can restore the menus after this script runs, but before pageshow.
    window.addEventListener('pageshow', function () {
      if (sortBy.value || byMaterial.value) apply();
    });
  }

  /* ---------- Viewer (quick preview + zoom) ----------
     Arrows, arrow keys and swipes step through the angles of the open sculpture only. */
  var viewer = document.getElementById('viewer');
  var state = { w: null, view: 0 };
  var wrap = function (i, n) { return (i + n) % n; };
  /* One finger, mostly sideways, at normal zoom. Pinching, panning a zoomed page and scrolling are left alone. */
  var onSwipe = function (el, fn) {
    var start = null;
    // On document, because the second finger of a pinch can land outside el. It ends the swipe.
    document.addEventListener('touchstart', function (ev) {
      start = ev.touches.length === 1 && el.contains(ev.target) ? ev.touches[0] : null;
    }, { passive: true });
    el.addEventListener('touchcancel', function () { start = null; });
    el.addEventListener('touchend', function (ev) {
      if (!start) return;
      var end = ev.changedTouches[0];
      var dx = end.clientX - start.clientX;
      var dy = end.clientY - start.clientY;
      start = null;
      if (window.visualViewport && window.visualViewport.scale > 1.01) return; // 1.01: pinching out can stop just above 1
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) fn(dx < 0 ? 1 : -1);
    });
  };
  /* Alt+Left is the browser's Back, and other combinations are its shortcuts too. */
  var hasModifier = function (ev) { return ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey; };
  if (viewer) {
    var vImg = document.getElementById('viewer-img');
    var vTitle = document.getElementById('viewer-title');
    var vFacts = document.getElementById('viewer-facts');
    var vThumbs = document.getElementById('viewer-thumbs');
    var vPage = document.getElementById('viewer-page');
    var vAsk = document.getElementById('viewer-ask');
    var vCount = document.getElementById('viewer-count');

    var render = function () {
      var w = state.w;
      var pic = w.pics[state.view];
      setPic(vImg, pic[0], VIEWER_SIZES);
      vImg.width = pic[1]; vImg.height = pic[2];
      vImg.alt = altText(w, state.view);
      vThumbs.querySelectorAll('button').forEach(function (b) {
        if (+b.dataset.view === state.view) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      });
      vCount.textContent = 'Angle ' + (state.view + 1) + ' of ' + w.pics.length;
      // warm the neighbouring angles so stepping feels instant
      if (w.pics.length > 1) {
        setPic(warmPic(), w.pics[wrap(state.view + 1, w.pics.length)][0], VIEWER_SIZES);
        setPic(warmPic(), w.pics[wrap(state.view - 1, w.pics.length)][0], VIEWER_SIZES);
      }
    };
    var open = function (w, view, single) {
      state = { w: w, view: view || 0 };
      viewer.classList.toggle('single', !!single);
      viewer.classList.toggle('one-view', w.pics.length < 2);
      vTitle.textContent = w.title;
      vFacts.innerHTML = [['Material', w.material], ['Dimensions', w.dimensions], ['Collection', w.cat]]
        .filter(function (r) { return r[1]; })
        .map(function (r) {
          // same markup as build.py's dimensions_html(): screen readers get the spoken form, not "23 times 7 times 9"
          var dd = r[0] === 'Dimensions' && w.dimsSpoken ?
            '<span aria-hidden="true">' + esc(r[1]) + '</span><span class="sr-only">' + esc(w.dimsSpoken) + '</span>' : esc(r[1]);
          return '<div><dt>' + r[0] + '</dt><dd>' + dd + '</dd></div>';
        }).join('');
      vThumbs.innerHTML = w.pics.length < 2 ? '' : w.pics.map(function (p, k) {
        return '<button type="button" data-view="' + k + '" aria-label="Show angle ' + (k + 1) + '">' +
          '<picture><source type="image/webp" srcset="' + src(webp(p[0]), 'sm') + '">' +
          '<img src="' + src(p[0], 'sm') + '" alt=""></picture></button>';
      }).join('');
      vPage.href = root + 'works/' + w.slug + '.html';
      vAsk.href = root + 'contact.html?piece=' + w.slug;
      render();
      if (!viewer.open) viewer.showModal();
    };
    var step = function (d) {
      if (!state.w || state.w.pics.length < 2) return;
      state.view = wrap(state.view + d, state.w.pics.length);
      render();
      if (onViewerStep) onViewerStep(state.view);
    };
    var onViewerStep = null;
    viewer.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (b && b.dataset.step) step(+b.dataset.step);
      else if (b && b.dataset.view) { state.view = +b.dataset.view; render(); if (onViewerStep) onViewerStep(state.view); }
      else if (b && b.classList.contains('v-close')) viewer.close();
      else if (ev.target.classList.contains('viewer-stage')) viewer.close();
    });
    viewer.addEventListener('keydown', function (ev) {
      if (hasModifier(ev)) return;
      if (ev.key === 'ArrowRight') { ev.preventDefault(); step(1); }
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); step(-1); }
    });
    onSwipe(viewer, step);

    // Tiles open a preview on plain click; modified clicks still open the work's own page.
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest('.tile');
      if (!t || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return;
      var w = bySlug[t.dataset.slug];
      if (!w || !document.getElementById('grid') || !t.closest('#grid')) return; // e.g. "More" tiles navigate
      ev.preventDefault();
      open(w, 0);
    });

    /* Work page: arrows, thumbnails, keys and swipes change the angle; clicking the photo opens it full screen. */
    var stage = document.querySelector('.stage-img');
    var zoom = document.getElementById('zoom');
    if (stage && works.length === 1) {
      var w = works[0];
      var current = 0;
      var count = document.getElementById('stage-count');
      var thumbs = document.querySelectorAll('.thumb');
      var show = function (i) {
        current = wrap(i, w.pics.length);
        var p = w.pics[current];
        setPic(stage, p[0], stage.sizes); stage.width = p[1]; stage.height = p[2];
        stage.alt = altText(w, current);
        thumbs.forEach(function (x) {
          if (+x.dataset.i === current) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current');
        });
        if (count) count.textContent = 'Angle ' + (current + 1) + ' of ' + w.pics.length;
        if (w.pics.length > 1) setPic(warmPic(), w.pics[wrap(current + 1, w.pics.length)][0], stage.sizes);
      };
      thumbs.forEach(function (b) { b.addEventListener('click', function () { show(+b.dataset.i); }); });
      document.querySelectorAll('[data-stage-step]').forEach(function (b) {
        b.addEventListener('click', function () { show(current + +b.dataset.stageStep); });
      });
      if (w.pics.length > 1) {
        onSwipe(zoom, function (d) { show(current + d); });
        document.addEventListener('keydown', function (ev) {
          if (hasModifier(ev) || viewer.open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
          if (ev.key === 'ArrowRight') show(current + 1);
          if (ev.key === 'ArrowLeft') show(current - 1);
        });
      }
      onViewerStep = show; // keep the page in sync with the angle viewed full screen
      zoom.addEventListener('click', function () { open(w, current, true); });
    }
  }

  /* ---------- Contact form ---------- */
  var form = document.getElementById('contact-form');
  if (form) {
    var sel = document.getElementById('f-piece');
    var fig = document.getElementById('piece-fig');
    var price = document.getElementById('price-field');
    var status = document.getElementById('form-status');
    var syncPiece = function () {
      var w = bySlug[sel.value];
      price.hidden = sel.value === '';
      if (w) {
        fig.innerHTML = '<div class="pic"><picture><source type="image/webp" srcset="' + src(webp(w.pics[0][0]), 'sm') + '">' +
          '<img src="' + src(w.pics[0][0], 'sm') + '" alt="' + esc(w.title) + '"></picture></div>' +
          '<figcaption>' + esc(w.material ? w.title + ', ' + w.material.toLowerCase() : w.title) + '</figcaption>';
        fig.hidden = false;
      } else { fig.hidden = true; fig.innerHTML = ''; }
    };
    var params = new URLSearchParams(location.search);
    // The form was submitted before this script ran, so /api/contact sent it back unsent (see api/contact.js).
    if (params.get('status') === 'needs-js') {
      status.textContent = 'Your message wasn\'t sent because the page hadn\'t finished loading. Please send it again.';
      status.className = 'form-status err';
      history.replaceState(null, '', location.pathname);
    }
    var piece = params.get('piece');
    if (piece && sel.querySelector('option[value="' + CSS.escape(piece) + '"]')) sel.value = piece;
    sel.addEventListener('change', syncPiece);
    syncPiece();

    /* Field errors: the message sits in the field's own #<id>-err element, linked by aria-describedby. */
    var fieldMsg = function (el) {
      if (el.validity.valueMissing) {
        return { name: 'Fill in your name.', email: 'Fill in your email address.', msg: 'Fill in your message.' }[el.name] ||
          'Fill in ' + el.labels[0].textContent.toLowerCase() + '.';
      }
      if (el.validity.typeMismatch && el.type === 'email') return 'Enter a valid email address, like name@example.com.';
      return el.validationMessage;
    };
    var showErr = function (el, text) {
      var out = document.getElementById(el.id + '-err');
      if (!out) return false;
      out.textContent = text; out.hidden = false;
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', out.id);
      return true;
    };
    var clearErr = function (el) {
      var out = document.getElementById(el.id + '-err');
      if (out) { out.textContent = ''; out.hidden = true; }
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    };
    form.addEventListener('input', function (ev) {
      var el = ev.target;
      if (el.getAttribute('aria-invalid') !== 'true') return;
      if (el.validity.valid) clearErr(el); else showErr(el, fieldMsg(el));
    });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      status.className = 'form-status';
      status.textContent = '';
      Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), clearErr);
      var bad = form.querySelectorAll(':invalid');
      if (bad.length) {
        Array.prototype.forEach.call(bad, function (el) { showErr(el, fieldMsg(el)); });
        bad[0].focus();
        return;
      }
      if (!window.turnstile || !turnstile.getResponse()) {
        status.textContent = 'Please wait for the security check under the message to finish, then send again.';
        status.className = 'form-status err';
        return;
      }
      var data = Object.fromEntries(new FormData(form));
      var opt = sel.selectedOptions[0];
      data.piece = sel.value === 'custom' ? 'Commissioning a new piece' : (opt.dataset.title || '');
      var btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      status.textContent = 'Sending…';
      fetch('/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data)
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (out) {
            if (res.ok) return;
            var err = new Error(out.error || 'Your message could not be sent.');
            err.field = out.field;
            err.retry = res.status >= 500; // 4xx: the message says what to fix, so show it as it is
            throw err;
          });
        })
        .then(function () {
          form.reset(); if (window.turnstile) turnstile.reset(); syncPiece();
          status.textContent = 'Message sent. You\'ll get a reply by email.';
        })
        .catch(function (err) {
          if (window.turnstile) turnstile.reset(); // a token works only once
          if (err.retry === false) {
            var el = err.field && form.elements[err.field];
            if (el && el.id && showErr(el, err.message)) { status.textContent = ''; el.focus(); return; }
            status.textContent = err.message;
          } else { // network failure or 5xx
            status.textContent = (err.retry ? err.message : 'Your message could not be sent.') + ' Please try again in a few minutes.';
          }
          status.className = 'form-status err';
        })
        .then(function () { btn.disabled = false; });
    });
  }
})();

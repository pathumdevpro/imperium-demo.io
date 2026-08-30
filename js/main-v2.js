/* ===========================================================
   IMPERIUM GROUP — main-v2.js
   v2: scroll-scrubbed drone-flight hero + a single pin-scroll
   engine that drives the story tabs, the 3D flip, and the
   services accordion by scroll position instead of hover/timers.
   =========================================================== */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------------------------------------------------
     PIN-SCROLL ENGINE
     One rAF-throttled scroll loop drives every pinned section.
     Each handler gets progress 0..1 across its wrapper's travel.
     --------------------------------------------------------- */
  var pinHandlers = [];
  function registerPin(el, onProgress) {
    if (!el) return;
    pinHandlers.push({ el: el, onProgress: onProgress });
  }
  // Shared by updatePins() below and by anything that needs to know a pin
  // wrap's current progress on demand (e.g. the hero canvas forcing one
  // paint the instant its frames finish loading, rather than waiting for
  // the next scroll event).
  function computePinProgress(el) {
    var rect = el.getBoundingClientRect();
    var total = rect.height - window.innerHeight;
    var p = total > 0 ? (-rect.top) / total : 0;
    if (p < 0) p = 0; else if (p > 1) p = 1;
    return p;
  }
  var pinRafPending = false;
  function updatePins() {
    pinHandlers.forEach(function (h) {
      h.onProgress(computePinProgress(h.el));
    });
    pinRafPending = false;
  }
  function requestPinUpdate() {
    if (!pinRafPending) {
      pinRafPending = true;
      window.requestAnimationFrame(updatePins);
    }
  }
  window.addEventListener("scroll", requestPinUpdate, { passive: true });
  window.addEventListener("resize", requestPinUpdate);

  /* ---------------------------------------------------------
     PRELOADER — longer, and gated on real readiness
     (hero video fetched + fonts loaded), not just a timer, so
     it never cuts to a black flash before the hero can paint.
     --------------------------------------------------------- */
  var preloadLabelEl = null;
  var preloaderDone = false;

  function preloader() {
    var el = document.getElementById("preloader");
    var barEl = document.getElementById("preloadBar");
    preloadLabelEl = document.getElementById("preloadLabel");
    if (!el) return;

    var seen = false;
    try { seen = sessionStorage.getItem("imp_visited_v2") === "1"; } catch (e) {}

    function finish() {
      if (preloaderDone) return;
      preloaderDone = true;
      el.classList.add("is-leaving");
      window.setTimeout(function () {
        el.classList.add("is-done");
        document.body.classList.add("loaded");
        tryAutoplay();
      }, 1100);
      try { sessionStorage.setItem("imp_visited_v2", "1"); } catch (e) {}
    }

    if (reduceMotion) {
      barEl.style.width = "100%";
      window.setTimeout(finish, 300);
      return;
    }

    // Minimum on-screen time so the preloader reads as an intentional
    // moment rather than a flicker — even on a fast connection.
    var MIN_MS = seen ? 1400 : 3400;
    var MAX_MS = seen ? 2200 : 6000; // hard cap so a slow/failed asset never hangs it

    var labels = ["Preparing the flight…", "Loading the interiors…", "Almost there…"];
    var start = null;
    var minDone = false;
    var readyDone = false;

    function tick(ts) {
      if (!start) start = ts;
      var elapsed = ts - start;
      var progress = Math.min(1, elapsed / MIN_MS);
      var eased = 1 - Math.pow(1 - progress, 2.2);
      var pct = eased * (readyDone ? 100 : 92); // hold just under 100 until actually ready
      barEl.style.width = pct + "%";

      var labelIdx = progress < 0.35 ? 0 : progress < 0.75 ? 1 : 2;
      if (preloadLabelEl) preloadLabelEl.textContent = labels[labelIdx];

      if (elapsed >= MIN_MS) minDone = true;

      if (minDone && readyDone) {
        barEl.style.width = "100%";
        window.setTimeout(finish, 260);
        return;
      }
      if (elapsed >= MAX_MS) {
        barEl.style.width = "100%";
        finish();
        return;
      }
      window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);

    Promise.all([
      window.heroVideoReady ? window.heroVideoReady.catch(function () {}) : Promise.resolve(),
      document.fonts && document.fonts.ready ? document.fonts.ready.catch(function () {}) : Promise.resolve()
    ]).then(function () { readyDone = true; });
  }

  /* ---------------------------------------------------------
     HERO FLIGHT — scroll-scrubbed
     Desktop: a real drone video, seeked live (smooth there — plenty of
     decode headroom).
     Mobile: a pre-decoded WebP frame sequence blitted to a <canvas>
     instead. Live video seeking is fundamentally decode-bound — on a
     weak phone CPU (mostly software decode, no desktop-class pipeline)
     every scroll tick asks for a fresh, non-trivial decode, and no
     amount of throttling fully escapes that ceiling: slow it down and
     the picture visibly trails the finger instead. A canvas blit of an
     already-decoded bitmap is essentially free by comparison, on any
     device — that's what actually removes the lag, not a smaller or
     lower-quality clip (the mobile frames are pulled from the same
     source at the same resolution and a comparable total file weight to
     the video it replaces).
     --------------------------------------------------------- */
  var heroBeats = [
    { max: 0.22 },
    { max: 0.48 },
    { max: 0.75 },
    { max: 1.01 }
  ];

  // Decided once at load time (not re-evaluated on resize/rotate) so a
  // mid-scroll orientation change never swaps the whole rendering path out
  // from under the scrubber.
  var HERO_IS_MOBILE = window.matchMedia("(max-width: 760px)").matches;
  var HERO_VIDEO_SRC = "assets/video/hero-scroll-video-building-view-desktop.mp4";
  var HERO_FRAME_COUNT = 80;
  var HERO_FRAME_BASE = "assets/img/hero-frames-mobile/f-";
  var HERO_FRAME_EXT = ".webp";

  function pad3(n) { return (n < 10 ? "00" : n < 100 ? "0" : "") + n; }

  // Wires up loadedmetadata -> prime frame 0 -> reveal. Desktop only.
  function armHeroVideo(video, poster, resolve) {
    video.addEventListener("loadedmetadata", function onMeta() {
      video.removeEventListener("loadedmetadata", onMeta);
      // Prime a frame at t=0 so the very first scroll tick has something
      // decoded to seek from (avoids a first-frame stall).
      video.currentTime = 0.001;
      var reveal = function () {
        if (poster) poster.classList.add("is-hidden");
        resolve({ kind: "video", video: video, duration: video.duration });
      };
      if (video.readyState >= 2) reveal();
      else video.addEventListener("seeked", reveal, { once: true });
    }, { once: true });
    video.addEventListener("error", function () { resolve(null); }, { once: true });
  }

  // Plain <video src> with preload="auto". A real static host serves byte
  // -range requests, so this is fully seekable for scroll-scrubbing without
  // ever downloading the whole file first. Desktop only — see the block
  // comment above for why mobile takes a different path entirely.
  function loadHeroVideo() {
    var video = document.getElementById("heroVideo");
    var poster = document.getElementById("heroPoster");
    if (!video) return Promise.resolve(null);

    return new Promise(function (resolve) {
      armHeroVideo(video, poster, resolve);
      video.preload = "auto";
      video.src = HERO_VIDEO_SRC;
      video.load();
    });
  }

  // Preloads every frame as a plain Image() — each one decodes exactly
  // once, on load, then just sits in memory as a ready-to-blit bitmap.
  // Reveals the hero specifically once frame 0 (images[0]) is in — that's
  // the one the canvas actually draws at scroll position zero, so revealing
  // on any *other* frame finishing first (network completion order isn't
  // guaranteed) would hide the poster in front of a still-blank canvas,
  // showing a flash of solid black instead. The rest keep loading in the
  // background regardless.
  function loadHeroFrames() {
    var poster = document.getElementById("heroPoster");
    var images = new Array(HERO_FRAME_COUNT);
    var settled = 0;
    var revealed = false;

    return new Promise(function (resolve) {
      for (var i = 1; i <= HERO_FRAME_COUNT; i++) {
        (function (idx) {
          var img = new Image();
          img.decoding = "async";
          img.onload = img.onerror = function () {
            settled++;
            if (!revealed && images[0] && images[0].complete) {
              revealed = true;
              if (poster) poster.classList.add("is-hidden");
            }
            if (settled === HERO_FRAME_COUNT) {
              if (!revealed && poster) poster.classList.add("is-hidden"); // safety net if frame 0 itself failed
              resolve({ kind: "frames", images: images, frameCount: HERO_FRAME_COUNT });
            }
          };
          img.src = HERO_FRAME_BASE + pad3(idx) + HERO_FRAME_EXT;
          images[idx - 1] = img;
        })(i);
      }
    });
  }

  // Kick this off immediately (in parallel with the preloader), so the
  // visual is very likely already ready by the time the flight starts.
  window.heroVideoReady = HERO_IS_MOBILE ? loadHeroFrames() : loadHeroVideo();

  function heroFlight() {
    var wrap = document.getElementById("heroPinWrap");
    var video = document.getElementById("heroVideo");
    var canvas = document.getElementById("heroCanvas");
    var progressBar = document.getElementById("heroProgressBar");
    var topRow = document.querySelector(".hero-flight__top");
    var cue = document.getElementById("scrollCue");
    var beats = document.querySelectorAll(".hero-flight__beat");
    if (!wrap) return;

    var ready = false;
    var duration = 0;
    var frames = null;
    var frameCount = 0;
    var ctx = null;
    var lastFrameIdx = -1;

    function resizeCanvas() {
      if (!canvas || !ctx) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2); // cap DPR: this is exactly the
      var w = canvas.clientWidth;                            // per-pixel cost we're trying to
      var h = canvas.clientHeight;                            // avoid — no need for 3x on a
      canvas.width = Math.max(1, Math.round(w * dpr));        // phone screen no one will
      canvas.height = Math.max(1, Math.round(h * dpr));       // inspect that closely.
      var idx = lastFrameIdx;
      lastFrameIdx = -1; // force a redraw at the new size
      if (idx >= 0) drawFrame(idx);
    }

    function drawFrame(idx) {
      if (!ctx || !frames) return;
      var img = frames[idx];
      if (!img || !img.complete || !img.naturalWidth) return; // not loaded yet — keep showing the last good frame
      if (idx === lastFrameIdx) return;
      lastFrameIdx = idx;
      var cw = canvas.width, ch = canvas.height;
      var iw = img.naturalWidth, ih = img.naturalHeight;
      // object-fit: cover, computed by hand since canvas has no CSS equivalent.
      var scale = Math.max(cw / iw, ch / ih);
      var dw = iw * scale, dh = ih * scale;
      var dx = (cw - dw) / 2, dy = (ch - dh) / 2;
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, dx, dy, dw, dh);
    }

    window.heroVideoReady.then(function (result) {
      if (!result) return;
      ready = true;
      if (result.kind === "frames") {
        frames = result.images;
        frameCount = result.frameCount;
        if (canvas) {
          video.style.display = "none";
          canvas.style.display = "block";
          ctx = canvas.getContext("2d");
          resizeCanvas();
          // resizeCanvas() only redraws if a frame had already been painted
          // (lastFrameIdx >= 0) — on this very first setup nothing has been
          // drawn yet, so without this the canvas would just sit blank
          // (rendering as solid black, the section's own background) until
          // the next scroll event happened to call drawFrame again. Force
          // one paint now, at wherever the page currently is scrolled to.
          drawFrame(Math.round(computePinProgress(wrap) * (frameCount - 1)));
          window.addEventListener("resize", resizeCanvas, { passive: true });
        }
      } else {
        duration = result.duration;
      }
    });

    var activeBeat = -1;
    function setBeat(idx) {
      if (idx === activeBeat) return;
      activeBeat = idx;
      beats.forEach(function (b, i) { b.classList.toggle("is-active", i === idx); });
    }

    // ---------------------------------------------------------------
    // DESKTOP ONLY below this point: video scrubbing runs on its own
    // continuous rAF loop, decoupled from the scroll-event-driven pin
    // updates further down. Two reasons:
    //  1. Seeking a compressed mp4 is comparatively expensive (the decoder
    //     has to walk back to the nearest keyframe and decode forward), so
    //     firing a new seek every single scroll tick — and simply DROPPING
    //     any tick that lands while a previous seek is still resolving —
    //     is exactly what reads as "laggy": the picture visibly jump-cuts
    //     to catch up in bursts instead of tracking the scroll smoothly.
    //  2. A dedicated loop keeps re-checking every frame (scrolling or
    //     not), so the instant a seek resolves it immediately starts
    //     closing the gap to wherever the scroll position is *now* —
    //     instead of waiting for another scroll event to even notice.
    // Mobile doesn't need any of this — see drawFrame() above, called
    // directly from the pin handler with no throttling required at all.
    var heroTargetP = 0;
    if (!HERO_IS_MOBILE) {
      var HERO_SEEK_MIN_INTERVAL = 42; // ~24 seeks/sec ceiling
      var HERO_DEADBAND = 0.012;
      var heroLastSeekAt = 0;

      // fastSeek() (Safari/iOS, Firefox — not yet Chrome) asks the decoder
      // for "close enough, quickly" instead of a frame-exact seek. During
      // fast scroll-scrubbing the couple-of-frames difference is
      // imperceptible, but it's genuinely cheaper to decode. Falls back to
      // a normal precise seek wherever fastSeek isn't implemented.
      var HERO_HAS_FASTSEEK = typeof HTMLMediaElement !== "undefined" &&
        typeof HTMLMediaElement.prototype.fastSeek === "function";

      var heroVideoTick = function (now) {
        window.requestAnimationFrame(heroVideoTick);
        if (!ready || !duration || !video || video.seeking) return;
        var target = heroTargetP * duration;
        // Never seek past what's actually buffered — on a slower connection
        // this avoids a stall/black-frame; clamp to the buffered edge
        // instead so the flight just eases up rather than freezing.
        var buffered = video.buffered;
        if (buffered && buffered.length) {
          var end = buffered.end(buffered.length - 1);
          if (target > end) target = end;
        }
        var diff = target - video.currentTime;
        if (Math.abs(diff) < HERO_DEADBAND) return; // already close enough — skip a needless seek
        if (now - heroLastSeekAt < HERO_SEEK_MIN_INTERVAL) return;
        heroLastSeekAt = now;
        try {
          if (HERO_HAS_FASTSEEK) video.fastSeek(target);
          else video.currentTime = target;
        } catch (e) {
          try { video.currentTime = target; } catch (e2) {}
        }
      };
      window.requestAnimationFrame(heroVideoTick);
    }

    registerPin(wrap, function (p) {
      if (HERO_IS_MOBILE) {
        if (ready && frameCount) {
          drawFrame(Math.round(p * (frameCount - 1)));
        }
      } else {
        heroTargetP = p;
      }

      if (progressBar) progressBar.style.width = (p * 100).toFixed(1) + "%";

      var idx = 0;
      for (var i = 0; i < heroBeats.length; i++) { if (p < heroBeats[i].max) { idx = i; break; } idx = i; }
      setBeat(idx);

      if (topRow) topRow.style.opacity = p < 0.05 ? "1" : "0";
      if (cue) cue.style.opacity = p < 0.035 ? "1" : "0";
    });
  }

  /* ---------------------------------------------------------
     HEADER — scroll state
     --------------------------------------------------------- */
  (function header() {
    var header = document.getElementById("siteHeader");
    if (!header) return;
    function onScroll() {
      if (window.scrollY > 40) header.classList.add("is-scrolled");
      else header.classList.remove("is-scrolled");
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  })();

  /* ---------------------------------------------------------
     MOBILE MENU
     --------------------------------------------------------- */
  (function mobileMenu() {
    var toggle = document.getElementById("menuToggle");
    var menu = document.getElementById("mobileMenu");
    if (!toggle || !menu) return;

    function close() {
      toggle.setAttribute("aria-expanded", "false");
      menu.classList.remove("is-open");
      document.body.style.overflow = "";
    }
    function open() {
      toggle.setAttribute("aria-expanded", "true");
      menu.classList.add("is-open");
      document.body.style.overflow = "hidden";
    }
    toggle.addEventListener("click", function () {
      var expanded = toggle.getAttribute("aria-expanded") === "true";
      expanded ? close() : open();
    });
    menu.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", close);
    });
  })();

  /* ---------------------------------------------------------
     SCROLL CUE — jump past the whole flight in one click
     --------------------------------------------------------- */
  (function scrollCue() {
    var cue = document.getElementById("scrollCue");
    var wrap = document.getElementById("heroPinWrap");
    if (!cue || !wrap) return;
    cue.addEventListener("click", function () {
      var target = wrap.getBoundingClientRect().bottom + window.scrollY - window.innerHeight * 0.05;
      window.scrollTo({ top: target, behavior: "smooth" });
    });
  })();

  /* ---------------------------------------------------------
     GENERIC SCROLL REVEALS (for the non-pinned sections)
     --------------------------------------------------------- */
  (function reveals() {
    var selector = ".reveal, .reveal-zoom, .reveal-left, .reveal-right";
    var items = document.querySelectorAll(selector);
    if (!items.length) return;

    if (reduceMotion || !("IntersectionObserver" in window)) {
      items.forEach(function (el) { el.classList.add("is-visible"); });
      return;
    }

    var parents = new Map();
    items.forEach(function (el) {
      var parent = el.parentElement;
      if (!parents.has(parent)) parents.set(parent, []);
      parents.get(parent).push(el);
    });
    parents.forEach(function (children) {
      if (children.length > 1) {
        children.forEach(function (child, idx) {
          if (!child.style.transitionDelay) child.style.transitionDelay = (idx * 0.1) + "s";
        });
      }
    });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -50px 0px" });

    items.forEach(function (el) { io.observe(el); });
  })();

  /* ---------------------------------------------------------
     STORY PRINCIPLES — scroll-driven (pinned), click still works
     --------------------------------------------------------- */
  function principlesPinned() {
    var wrap = document.getElementById("principlesPinWrap");
    var root = document.getElementById("principles");
    if (!wrap || !root) return;
    var tabs = root.querySelectorAll(".principles__tab");
    var imgs = root.querySelectorAll(".principles__img");
    var dots = document.querySelectorAll("#principlesDots span");

    var current = -1;
    function activate(n) {
      if (n === current) return;
      current = n;
      tabs.forEach(function (t, i) { t.classList.toggle("is-active", i === n); });
      imgs.forEach(function (im, i) { im.classList.toggle("is-active", i === n); });
      dots.forEach(function (d, i) { d.classList.toggle("is-active", i === n); });
    }
    activate(0);

    tabs.forEach(function (tab, n) {
      tab.addEventListener("click", function () { activate(n); });
    });

    registerPin(wrap, function (p) {
      var idx = Math.min(tabs.length - 1, Math.floor(p * tabs.length));
      activate(idx);
    });
  }

  /* ---------------------------------------------------------
     SIGNATURE PROJECT — scroll-driven 3D flip (no timer, no bugs
     on repeated scroll — progress maps directly to rotateY)
     --------------------------------------------------------- */
  function showcasePinned() {
    var wrap = document.getElementById("showcasePinWrap");
    var card = document.getElementById("showcaseCard");
    if (!wrap || !card) return;

    registerPin(wrap, function (p) {
      // Ease the middle of the flip slightly so it doesn't feel linear/robotic.
      var eased = p < 0.5
        ? 2 * p * p
        : 1 - Math.pow(-2 * p + 2, 2) / 2;
      card.style.setProperty("--flip", (eased * 180).toFixed(2) + "deg");
    });
  }

  /* ---------------------------------------------------------
     SERVICES ACCORDION — scroll-driven reveal (pinned), hover
     and click still work as a manual override afterward
     --------------------------------------------------------- */
  function accordionPinned() {
    var wrap = document.getElementById("accordionPinWrap");
    var root = document.getElementById("accordion");
    if (!wrap || !root) return;
    var items = root.querySelectorAll(".accordion__item");
    var isTouch = window.matchMedia("(hover: none)").matches;

    var current = -1;
    function activate(n) {
      if (n === current) return;
      current = n;
      items.forEach(function (it, i) {
        var active = i === n;
        it.classList.toggle("is-active", active);
        it.setAttribute("aria-expanded", active ? "true" : "false");
      });
    }
    activate(0);

    items.forEach(function (item, n) {
      if (!isTouch) item.addEventListener("mouseenter", function () { activate(n); });
      item.addEventListener("click", function () { activate(n); });
      item.addEventListener("focus", function () { activate(n); });
    });

    registerPin(wrap, function (p) {
      var idx = Math.min(items.length - 1, Math.floor(p * items.length));
      activate(idx);
    });
  }

  /* ---------------------------------------------------------
     WHY US — count-up stats
     --------------------------------------------------------- */
  (function counters() {
    var nums = document.querySelectorAll(".why__stat-num");
    if (!nums.length || !("IntersectionObserver" in window)) {
      nums.forEach(function (n) { n.textContent = n.dataset.count; });
      return;
    }
    function animate(el) {
      var target = parseInt(el.dataset.count, 10) || 0;
      if (reduceMotion) { el.textContent = target; return; }
      var startTs = null;
      var duration = 1100;
      function tick(ts) {
        if (!startTs) startTs = ts;
        var p = Math.min(1, (ts - startTs) / duration);
        el.textContent = Math.round(p * target);
        if (p < 1) window.requestAnimationFrame(tick);
        else el.textContent = target;
      }
      window.requestAnimationFrame(tick);
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { animate(entry.target); io.unobserve(entry.target); }
      });
    }, { threshold: 0.6 });
    nums.forEach(function (n) { io.observe(n); });
  })();

  /* ---------------------------------------------------------
     TESTIMONIALS carousel
     --------------------------------------------------------- */
  (function testimonials() {
    var track = document.getElementById("testimonialTrack");
    var dotsWrap = document.getElementById("testimonialDots");
    if (!track || !dotsWrap) return;
    var items = track.querySelectorAll(".testimonial");
    var idx = 0;
    var timer = null;

    items.forEach(function (_, n) {
      var dot = document.createElement("button");
      dot.type = "button";
      dot.setAttribute("aria-label", "Show testimonial " + (n + 1));
      if (n === 0) dot.classList.add("is-active");
      dot.addEventListener("click", function () { go(n); restart(); });
      dotsWrap.appendChild(dot);
    });
    var dots = dotsWrap.querySelectorAll("button");

    function go(n) {
      idx = n;
      items.forEach(function (it, i) { it.classList.toggle("is-active", i === n); });
      dots.forEach(function (d, i) { d.classList.toggle("is-active", i === n); });
    }
    function restart() {
      if (timer) window.clearInterval(timer);
      if (reduceMotion) return;
      timer = window.setInterval(function () { go((idx + 1) % items.length); }, 6000);
    }
    restart();
  })();

  /* ---------------------------------------------------------
     CONTACT FORM — static mockup, no backend
     --------------------------------------------------------- */
  (function contactForm() {
    var form = document.getElementById("contactForm");
    var submitBtn = document.getElementById("formSubmit");
    if (!form || !submitBtn) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      if (submitBtn.classList.contains("is-sent")) return;

      submitBtn.querySelector(".form-submit__text").textContent = "Sending…";
      window.setTimeout(function () {
        submitBtn.classList.add("is-sent");
        submitBtn.querySelector(".form-submit__text").textContent = "Message received ✓";
        submitBtn.querySelector(".form-submit__hint").textContent = "we'll be in touch";
      }, 700);

      window.setTimeout(function () {
        form.reset();
        submitBtn.classList.remove("is-sent");
        submitBtn.querySelector(".form-submit__text").textContent = "Send message";
        submitBtn.querySelector(".form-submit__hint").textContent = "press enter";
      }, 4200);
    });
  })();

  /* ---------------------------------------------------------
     AMBIENT AUDIO — plays as soon as possible: on real autoplay
     permission if the browser grants it, otherwise on the very
     first genuine user gesture ANYWHERE on the page (tap, click,
     key, or scroll) — whichever comes first. A scroll event alone
     does not count as "user activation" in Chrome/Safari's autoplay
     policy, so the listeners below always pair it with a real
     activation gesture (pointerdown/touchstart/keydown) armed from
     the very start of the page, not only after a failed attempt —
     so an interaction during the preloader itself isn't lost.
     Only the toggle button can stop it once it's playing.
     --------------------------------------------------------- */
  var soundUserPaused = false; // true once the visitor explicitly hits pause

  (function armAmbientAudioUnlock() {
    var audioEl = document.getElementById("bgAudio");
    if (!audioEl) return;
    audioEl.volume = 0.28;

    var unlocked = false;
    function unlock() {
      if (unlocked || soundUserPaused) return;
      unlocked = true;
      audioEl.play().then(function () {
        setSoundToggleState(true);
        hideSoundHint();
      }).catch(function () { unlocked = false; });
    }
    // Real activation gestures — these are what browsers actually honour.
    document.addEventListener("pointerdown", unlock, { passive: true });
    document.addEventListener("touchstart", unlock, { passive: true });
    document.addEventListener("keydown", unlock);
    // Scroll is included per the brief ("or when I scroll"): it won't pass
    // the browser's own autoplay gate by itself, but the moment it's paired
    // with any prior page interaction (or on browsers/engagement scores
    // that do allow it) this still catches it — free to try, never harmful.
    window.addEventListener("scroll", unlock, { passive: true });
  })();

  function setSoundToggleState(playing) {
    var btn = document.getElementById("soundToggle");
    if (!btn) return;
    btn.classList.toggle("is-playing", playing);
    btn.setAttribute("aria-pressed", playing ? "true" : "false");
    btn.setAttribute("aria-label", playing ? "Pause ambient sound" : "Play ambient sound");
  }

  function tryAutoplay() {
    var audioEl = document.getElementById("bgAudio");
    var btn = document.getElementById("soundToggle");
    if (!audioEl || !btn) return;

    audioEl.volume = 0.28;

    // Best-effort immediate autoplay once the preloader clears — succeeds
    // outright on browsers/engagement scores that allow it; otherwise the
    // gesture listeners armed above take over and the hint stays visible
    // until then.
    var playPromise = audioEl.play();
    if (playPromise !== undefined) {
      playPromise.then(function () { setSoundToggleState(true); }).catch(function () {
        setSoundToggleState(false);
        if (!soundUserPaused) showSoundHint();
      });
    }

    btn.addEventListener("click", function () {
      if (audioEl.paused) {
        soundUserPaused = false;
        audioEl.play().then(function () { setSoundToggleState(true); }).catch(function () { setSoundToggleState(false); });
      } else {
        soundUserPaused = true; // only this click may stop it from here on
        audioEl.pause();
        setSoundToggleState(false);
      }
      hideSoundHint();
    });
  }

  // Only a real desktop mouse gets cursor-following — touch has no cursor,
  // and a device with neither hover nor a fine pointer should just get the
  // static bottom pill from CSS (see .sound-hint's default position).
  var HAS_FINE_POINTER = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  var soundHintMoveHandler = null;
  function showSoundHint() {
    var hint = document.getElementById("soundHint");
    if (!hint) return;
    hint.classList.add("is-visible");
    if (HAS_FINE_POINTER) {
      hint.classList.add("follow-cursor");
      soundHintMoveHandler = function (e) {
        hint.style.transform = "translate(" + e.clientX + "px," + e.clientY + "px) translate(-50%,-150%)";
      };
      document.addEventListener("pointermove", soundHintMoveHandler);
    }
    // Persistent by design (v2): no auto-hide timer — it stays until the
    // visitor interacts (click/tap/key/scroll all unlock it, see tryAutoplay).
  }
  function hideSoundHint() {
    var hint = document.getElementById("soundHint");
    if (!hint) return;
    hint.classList.remove("is-visible");
    if (soundHintMoveHandler) {
      document.removeEventListener("pointermove", soundHintMoveHandler);
      soundHintMoveHandler = null;
    }
  }

  /* ---------------------------------------------------------
     CURSOR GLOW (desktop only, decorative)
     --------------------------------------------------------- */
  (function cursorGlow() {
    if (window.matchMedia("(hover: none)").matches || reduceMotion) return;
    var glow = document.createElement("div");
    glow.className = "cursor-glow";
    document.body.appendChild(glow);
    var raf = null, cx = 0, cy = 0;
    window.addEventListener("pointermove", function (e) {
      cx = e.clientX; cy = e.clientY;
      glow.classList.add("is-active");
      if (raf) return;
      raf = requestAnimationFrame(function () {
        glow.style.transform = "translate(" + cx + "px," + cy + "px) translate(-50%,-50%)";
        raf = null;
      });
    }, { passive: true });
    window.addEventListener("pointerleave", function () { glow.classList.remove("is-active"); });
  })();

  /* ---------------------------------------------------------
     BOOT
     --------------------------------------------------------- */
  preloader();
  heroFlight();
  principlesPinned();
  showcasePinned();
  accordionPinned();
  requestPinUpdate();

})();

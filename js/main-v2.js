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
  var pinRafPending = false;
  function updatePins() {
    var vh = window.innerHeight;
    pinHandlers.forEach(function (h) {
      var rect = h.el.getBoundingClientRect();
      var total = rect.height - vh;
      var p = total > 0 ? (-rect.top) / total : 0;
      if (p < 0) p = 0; else if (p > 1) p = 1;
      h.onProgress(p);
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
     HERO FLIGHT — scroll-scrubbed real drone video
     --------------------------------------------------------- */
  var heroBeats = [
    { max: 0.22 },
    { max: 0.48 },
    { max: 0.75 },
    { max: 1.01 }
  ];

  // Two dedicated clips — a wide desktop flight and a tighter, taller-framed
  // mobile cut — chosen once up front by viewport, not by UA sniffing.
  // Decided at load time (not re-evaluated on resize/rotate) so a mid-scroll
  // orientation change never swaps the source out from under the scrubber.
  var HERO_IS_MOBILE = window.matchMedia("(max-width: 760px)").matches;
  var HERO_VIDEO_SRC = HERO_IS_MOBILE
    ? "assets/video/hero-scroll-video-building-view-mobile.mp4"
    : "assets/video/hero-scroll-video-building-view-desktop.mp4";

  // Wires up loadedmetadata -> prime frame 0 -> reveal.
  function armHeroVideo(video, poster, resolve) {
    video.addEventListener("loadedmetadata", function onMeta() {
      video.removeEventListener("loadedmetadata", onMeta);
      // Prime a frame at t=0 so the very first scroll tick has something
      // decoded to seek from (avoids a first-frame stall).
      video.currentTime = 0.001;
      var reveal = function () {
        if (poster) poster.classList.add("is-hidden");
        resolve({ video: video, duration: video.duration });
      };
      if (video.readyState >= 2) reveal();
      else video.addEventListener("seeked", reveal, { once: true });
    }, { once: true });
    video.addEventListener("error", function () { resolve(null); }, { once: true });
  }

  // Plain <video src> with preload="auto". A real static host serves byte
  // -range requests, so this is fully seekable for scroll-scrubbing without
  // ever downloading the whole file first — important on mobile data. This
  // also just works for local files opened via file://, where fetch()-as-
  // -Blob is blocked by CORS anyway.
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

  // Kick this off immediately (in parallel with the preloader), so the
  // clip is very likely already decoded by the time the flight starts.
  window.heroVideoReady = loadHeroVideo();

  function heroFlight() {
    var wrap = document.getElementById("heroPinWrap");
    var video = document.getElementById("heroVideo");
    var progressBar = document.getElementById("heroProgressBar");
    var topRow = document.querySelector(".hero-flight__top");
    var cue = document.getElementById("scrollCue");
    var beats = document.querySelectorAll(".hero-flight__beat");
    if (!wrap) return;

    var ready = false;
    var duration = 0;
    window.heroVideoReady.then(function (result) {
      if (result) { ready = true; duration = result.duration; }
    });

    var activeBeat = -1;
    function setBeat(idx) {
      if (idx === activeBeat) return;
      activeBeat = idx;
      beats.forEach(function (b, i) { b.classList.toggle("is-active", i === idx); });
    }

    // ---------------------------------------------------------------
    // Video scrubbing runs on its OWN continuous rAF loop, decoupled from
    // the scroll-event-driven pin updates below. Two reasons:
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
    // A light throttle caps how often we actually call the (expensive)
    // seek, which in practice reads smoother than seeking on every frame
    // for most H.264 GOP structures.
    var heroTargetP = 0;
    var HERO_SEEK_MIN_INTERVAL = 42; // ~24 seeks/sec ceiling, same on mobile and desktop —
    var HERO_DEADBAND = 0.012;       // slowing this down on mobile made the video visibly
                                      // trail behind the finger, which read as MORE laggy, not less.
    var heroLastSeekAt = 0;

    // fastSeek() (Safari/iOS, Firefox — not yet Chrome) asks the decoder for
    // "close enough, quickly" instead of a frame-exact seek. During fast
    // scroll-scrubbing the couple-of-frames difference is imperceptible,
    // but it's genuinely cheaper to decode — a real smoothness win with no
    // change to the video file itself. Falls back to a normal precise seek
    // wherever fastSeek isn't implemented.
    var HERO_HAS_FASTSEEK = typeof HTMLMediaElement !== "undefined" &&
      typeof HTMLMediaElement.prototype.fastSeek === "function";

    function heroVideoTick(now) {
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
    }
    window.requestAnimationFrame(heroVideoTick);

    registerPin(wrap, function (p) {
      heroTargetP = p;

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

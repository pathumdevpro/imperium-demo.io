/* ===========================================================
   IMPERIUM GROUP — main.js
   Preloader, nav, hero slideshow, story tabs, services accordion,
   scroll reveals, parallax zoom, marquee, counters, testimonials,
   form, audio (auto-play), cursor glow.
   =========================================================== */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------------------------------------------------
     PRELOADER — premium cinematic
     --------------------------------------------------------- */
  (function preloader() {
    var el = document.getElementById("preloader");
    var countEl = document.getElementById("preloadCount");
    var barEl = document.getElementById("preloadBar");
    if (!el) return;

    var seen = false;
    try { seen = sessionStorage.getItem("imp_visited") === "1"; } catch (e) {}

    function finish() {
      el.classList.add("is-leaving");
      window.setTimeout(function () {
        el.classList.add("is-done");
        document.body.classList.add("loaded");
        // Try autoplay after preloader exits
        tryAutoplay();
      }, 1100);
      try { sessionStorage.setItem("imp_visited", "1"); } catch (e) {}
    }

    if (seen || reduceMotion) {
      countEl.textContent = "100";
      barEl.style.width = "100%";
      window.setTimeout(finish, 300);
      return;
    }

    var pct = 0;
    var duration = 2200;
    var start = null;

    function tick(ts) {
      if (!start) start = ts;
      var elapsed = ts - start;
      // Ease-out curve for organic feel
      var progress = elapsed / duration;
      var eased = 1 - Math.pow(1 - Math.min(progress, 1), 2.4);
      pct = Math.min(100, Math.round(eased * 100));
      countEl.textContent = pct;
      barEl.style.width = pct + "%";
      if (pct < 100) {
        window.requestAnimationFrame(tick);
      } else {
        window.setTimeout(finish, 400);
      }
    }
    window.requestAnimationFrame(tick);
  })();

  /* ---------------------------------------------------------
     AMBIENT AUDIO — auto-play with user-interaction fallback
     --------------------------------------------------------- */
  var audioPlaying = false;

  function tryAutoplay() {
    var audioEl = document.getElementById("bgAudio");
    var btn = document.getElementById("soundToggle");
    if (!audioEl || !btn) return;

    audioEl.volume = 0.28;

    function setPlaying(playing) {
      audioPlaying = playing;
      btn.classList.toggle("is-playing", playing);
      btn.setAttribute("aria-pressed", playing ? "true" : "false");
      btn.setAttribute("aria-label", playing ? "Pause ambient sound" : "Play ambient sound");
    }

    // Attempt autoplay
    var playPromise = audioEl.play();
    if (playPromise !== undefined) {
      playPromise
        .then(function () {
          setPlaying(true);
        })
        .catch(function () {
          // Browser blocked autoplay — wait for first user interaction
          setPlaying(false);
          showSoundHint();
          var unlocker = function () {
            audioEl.play()
              .then(function () { setPlaying(true); })
              .catch(function () {});
            hideSoundHint();
            document.removeEventListener("click", unlocker);
            document.removeEventListener("touchstart", unlocker);
            document.removeEventListener("keydown", unlocker);
          };
          document.addEventListener("click", unlocker, { once: true });
          document.addEventListener("touchstart", unlocker, { once: true, passive: true });
          document.addEventListener("keydown", unlocker, { once: true });
        });
    }

    // Toggle button
    btn.addEventListener("click", function () {
      if (audioEl.paused) {
        audioEl.play().then(function () { setPlaying(true); }).catch(function () { setPlaying(false); });
      } else {
        audioEl.pause();
        setPlaying(false);
      }
      hideSoundHint();
    });
  }

  /* ---------------------------------------------------------
     SOUND HINT — cursor-follow "click anywhere for sound" toast.
     Only ever shown when the browser actually blocked autoplay.
     --------------------------------------------------------- */
  var soundHintTimer = null;
  function showSoundHint() {
    var hint = document.getElementById("soundHint");
    if (!hint) return;
    hint.classList.add("is-visible");

    function move(e) {
      var x = e.clientX, y = e.clientY;
      hint.style.transform = "translate(" + x + "px," + y + "px) translate(-50%,-150%)";
    }
    document.addEventListener("pointermove", move);
    hint._move = move;

    // Auto-fade after a while even without interaction, so it never nags.
    soundHintTimer = window.setTimeout(hideSoundHint, 6000);
  }
  function hideSoundHint() {
    var hint = document.getElementById("soundHint");
    if (!hint) return;
    hint.classList.remove("is-visible");
    if (hint._move) {
      document.removeEventListener("pointermove", hint._move);
      hint._move = null;
    }
    if (soundHintTimer) { window.clearTimeout(soundHintTimer); soundHintTimer = null; }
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
     HERO SLIDESHOW
     --------------------------------------------------------- */
  var heroData = [
    { name: "Crystal Crossing", loc: "Dubai — Architecture" },
    { name: "Solace Villa", loc: "Abu Dhabi — Residential" },
    { name: "Private Residence", loc: "Golden Hour Study" },
    { name: "Nocturne Façade", loc: "Dubai — Architecture" }
  ];
  (function heroSlideshow() {
    var slides = document.querySelectorAll(".hero__slide");
    var nowEl = document.getElementById("slideNow");
    var nameEl = document.getElementById("slideName");
    var locEl = document.getElementById("slideLoc");
    if (!slides.length) return;

    var i = 0;
    var interval = 5200;

    function show(idx) {
      slides.forEach(function (s, n) { s.classList.toggle("is-active", n === idx); });
      nowEl.textContent = String(idx + 1).padStart(2, "0");
      if (heroData[idx]) {
        nameEl.textContent = heroData[idx].name;
        locEl.textContent = heroData[idx].loc;
      }
    }
    if (reduceMotion) return;

    window.setInterval(function () {
      i = (i + 1) % slides.length;
      show(i);
    }, interval);
  })();

  /* ---------------------------------------------------------
     SCROLL CUE
     --------------------------------------------------------- */
  (function scrollCue() {
    var cue = document.getElementById("scrollCue");
    if (!cue) return;
    cue.addEventListener("click", function () {
      var story = document.getElementById("story");
      if (story) story.scrollIntoView({ behavior: "smooth" });
    });
  })();

  /* ---------------------------------------------------------
     GENERIC SCROLL REVEALS — supports reveal, reveal-zoom,
     reveal-left, reveal-right with optional stagger delay
     --------------------------------------------------------- */
  (function reveals() {
    var selector = ".reveal, .reveal-zoom, .reveal-left, .reveal-right";
    var items = document.querySelectorAll(selector);
    if (!items.length) return;

    if (reduceMotion || !("IntersectionObserver" in window)) {
      items.forEach(function (el) { el.classList.add("is-visible"); });
      return;
    }

    // Stagger siblings with same class parent
    function applyStagger(el, idx) {
      if (!el.style.transitionDelay) {
        el.style.transitionDelay = (idx * 0.1) + "s";
      }
    }

    // Group children of same parent for stagger
    var parents = new Map();
    items.forEach(function (el) {
      var parent = el.parentElement;
      if (!parents.has(parent)) parents.set(parent, []);
      parents.get(parent).push(el);
    });
    parents.forEach(function (children) {
      if (children.length > 1) {
        children.forEach(function (child, idx) {
          applyStagger(child, idx);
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
     PARALLAX SCROLL — zoom effect on story images + hero
     --------------------------------------------------------- */
  (function parallax() {
    if (reduceMotion || !("IntersectionObserver" in window)) return;

    var FACTOR = 0.06; // How much to shift per scroll unit
    var ticking = false;
    var frames = [];

    // Principles frame image
    var principlesFrame = document.querySelector(".principles__frame");
    if (principlesFrame) {
      frames.push({
        el: principlesFrame,
        visible: false,
        rect: null
      });
    }

    // NOTE: accordion images are intentionally excluded here — they already
    // own their transform via the CSS hover/active zoom rule, and setting an
    // inline transform from this loop would permanently stomp that state.

    if (!frames.length) return;

    // Observe visibility
    var visIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var frame = frames.find(function (f) { return f.el === entry.target; });
        if (frame) {
          frame.visible = entry.isIntersecting;
          frame.rect = entry.boundingClientRect;
        }
      });
    }, { threshold: 0 });

    frames.forEach(function (f) { visIO.observe(f.el); });

    function updateParallax() {
      var scrollY = window.scrollY;
      var vh = window.innerHeight;

      frames.forEach(function (frame) {
        if (!frame.visible) return;
        var rect = frame.el.getBoundingClientRect();
        var center = rect.top + rect.height / 2;
        // Normalized position: 0 = center of viewport
        var norm = (center - vh / 2) / vh;
        var shift = norm * FACTOR * 100;
        // Apply as scale + subtle Y shift for depth.
        // Written as custom properties (not `transform` directly) so this
        // composes cleanly with the pointer-tilt effect on the same element
        // instead of one overwriting the other's inline style.
        var scale = 1 + Math.abs(norm) * 0.04;
        frame.el.style.setProperty("--px-y", shift.toFixed(2) + "%");
        frame.el.style.setProperty("--px-scale", scale.toFixed(4));
        frame.el.style.willChange = "transform";
      });

      ticking = false;
    }

    window.addEventListener("scroll", function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateParallax);
      }
    }, { passive: true });

    updateParallax();
  })();

  /* ---------------------------------------------------------
     STORY — principles tabs
     --------------------------------------------------------- */
  (function principles() {
    var root = document.getElementById("principles");
    if (!root) return;
    var tabs = root.querySelectorAll(".principles__tab");
    var imgs = root.querySelectorAll(".principles__img");
    var autoTimer = null;
    var idx = 0;

    function activate(n) {
      idx = n;
      tabs.forEach(function (t, i) { t.classList.toggle("is-active", i === n); });
      imgs.forEach(function (im, i) { im.classList.toggle("is-active", i === n); });
    }
    tabs.forEach(function (tab, n) {
      tab.addEventListener("click", function () {
        activate(n);
        restartAuto();
      });
    });

    function restartAuto() {
      if (autoTimer) window.clearInterval(autoTimer);
      if (reduceMotion) return;
      autoTimer = window.setInterval(function () {
        activate((idx + 1) % tabs.length);
      }, 5000);
    }
    restartAuto();
  })();

  /* ---------------------------------------------------------
     SERVICES ACCORDION
     --------------------------------------------------------- */
  (function accordion() {
    var root = document.getElementById("accordion");
    if (!root) return;
    var items = root.querySelectorAll(".accordion__item");
    var isTouch = window.matchMedia("(hover: none)").matches;

    function activate(el) {
      items.forEach(function (it) {
        var active = it === el;
        it.classList.toggle("is-active", active);
        it.setAttribute("aria-expanded", active ? "true" : "false");
      });
    }

    items.forEach(function (item) {
      if (!isTouch) {
        item.addEventListener("mouseenter", function () { activate(item); });
      }
      item.addEventListener("click", function () {
        if (isTouch) {
          var already = item.classList.contains("is-active");
          activate(already ? null : item);
        } else {
          activate(item);
        }
      });
      item.addEventListener("focus", function () { activate(item); });
    });
  })();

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
        if (entry.isIntersecting) {
          animate(entry.target);
          io.unobserve(entry.target);
        }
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
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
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
     POINTER TILT — subtle interactive 3D depth on premium
     image frames (desktop / hover-capable devices only).
     --------------------------------------------------------- */
  (function pointerTilt() {
    if (window.matchMedia("(hover: none)").matches || reduceMotion) return;

    var MAX_DEG = 6;

    // .principles__frame composes tilt with scroll-parallax via CSS custom
    // properties (see updateParallax above + the CSS rule for this class).
    document.querySelectorAll(".principles__frame").forEach(function (el) {
      el.addEventListener("mousemove", function (e) {
        var rect = el.getBoundingClientRect();
        var px = (e.clientX - rect.left) / rect.width - 0.5;
        var py = (e.clientY - rect.top) / rect.height - 0.5;
        el.style.setProperty("--tilt-x", (-py * MAX_DEG).toFixed(2) + "deg");
        el.style.setProperty("--tilt-y", (px * MAX_DEG).toFixed(2) + "deg");
      });
      el.addEventListener("mouseleave", function () {
        el.style.setProperty("--tilt-x", "0deg");
        el.style.setProperty("--tilt-y", "0deg");
      });
    });

    // .showcase__stage owns its transform outright (nothing else touches it —
    // the auto-flip animation lives on the child .showcase__card instead).
    document.querySelectorAll(".showcase__stage").forEach(function (el) {
      el.addEventListener("mousemove", function (e) {
        var rect = el.getBoundingClientRect();
        var px = (e.clientX - rect.left) / rect.width - 0.5;
        var py = (e.clientY - rect.top) / rect.height - 0.5;
        var rotX = (-py * MAX_DEG).toFixed(2);
        var rotY = (px * MAX_DEG).toFixed(2);
        el.style.transform = "perspective(1200px) rotateX(" + rotX + "deg) rotateY(" + rotY + "deg)";
      });
      el.addEventListener("mouseleave", function () {
        el.style.transform = "perspective(1200px) rotateX(0deg) rotateY(0deg)";
      });
    });
  })();

  /* ---------------------------------------------------------
     CURSOR GLOW (desktop only, decorative)
     --------------------------------------------------------- */
  (function cursorGlow() {
    if (window.matchMedia("(hover: none)").matches || reduceMotion) return;
    var glow = document.createElement("div");
    glow.className = "cursor-glow";
    document.body.appendChild(glow);
    var raf = null;
    var cx = 0, cy = 0;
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

})();

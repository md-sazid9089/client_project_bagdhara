import {
  ASSETS,
  FEATURE_SLIDES,
  BAND_MEMBERS,
  TOUR_HISTORY,
  DISCOGRAPHY,
  UPCOMING_TOUR_DATES,
  INITIAL_FAN_PHOTOS,
  MERCH_CATALOG,
  calculateDynamicShipping,
} from './data.js';

const INVENTORY_KEY = 'bagdhara_inventory_v1';
const CART_KEY = 'bagdhara_cart_v1';
const FAN_PHOTOS_KEY = 'bagdhara_fan_photos_v3';

// Google Maps Platform Tier 1 Auth & Quota Listeners
window.gm_authFailure = () => {
  const banner = document.getElementById('gmp-quota-banner');
  if (banner) banner.classList.remove('hidden');
};

const origConsoleError = console.error;
console.error = (...args) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    const banner = document.getElementById('gmp-quota-banner');
    if (banner) banner.classList.remove('hidden');
  }
};

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}

// Persistent App State
const state = {
  heroSlideIdx: 0,
  featureSlideIdx: 0,
  sliderAutoPlay: true,
  selectedAlbumId: DISCOGRAPHY[0].id,
  platformTab: 'spotify',
  youtubeCam: 'cover',
  youtubePlaying: false,
  playingTrackKey: null,
  openLyricsKey: null,
  audioProgressPct: 0,
  reelsPlaying: true,
  activeReelMemberId: BAND_MEMBERS[0].id,
  tourRegion: 'All',
  selectedTourId: UPCOMING_TOUR_DATES[0].id,
  ticketModalTour: null,
  ticketTier: 'GA',
  ticketQty: 2,
  fanPhotos: loadJson(FAN_PHOTOS_KEY, INITIAL_FAN_PHOTOS),
  merchCategory: 'All',
  products: loadProducts(),
  selectedVariants: {},
  cart: loadJson(CART_KEY, []),
  shippingZone: 'SA',
  shippingSpeed: 'standard',
  orderReceipt: null,
  inquiryType: 'booking',
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

function loadProducts() {
  const stockMap = loadJson(INVENTORY_KEY, null);
  if (!stockMap) return MERCH_CATALOG.map((item) => ({...item}));
  return MERCH_CATALOG.map((item) => ({
    ...item,
    stock: typeof stockMap[item.id] === 'number' ? stockMap[item.id] : item.stock,
  }));
}

function saveInventory() {
  const map = {};
  state.products.forEach((p) => {
    map[p.id] = p.stock;
  });
  saveJson(INVENTORY_KEY, map);
}

// Resolve all static [data-asset] URLs cleanly
function hydrateAssetUrls() {
  document.querySelectorAll('[data-asset]').forEach((img) => {
    const key = img.getAttribute('data-asset');
    if (key && ASSETS[key]) {
      img.setAttribute('src', ASSETS[key]);
    }
  });
}

// ---------------------------------------------------------------------------
// 1. Heartbeat Loader Sequence
// ---------------------------------------------------------------------------
let loaderRaf = 0;

function startHeartbeatLoader() {
  const loaderEl = document.getElementById('heartbeat-loader');
  const barEl = document.getElementById('loader-bar');
  const pctEl = document.getElementById('loader-percent');
  const stageEl = document.getElementById('loader-stage-text');
  if (!loaderEl || !barEl || !pctEl || !stageEl) return;

  loaderEl.classList.remove('hidden', 'opacity-0', 'pointer-events-none');
  loaderEl.classList.add('opacity-100');

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const finishLoader = () => {
    loaderEl.classList.add('opacity-0', 'pointer-events-none');
    window.setTimeout(() => loaderEl.classList.add('hidden'), 320);
  };

  if (prefersReduced) {
    pctEl.textContent = '100%';
    barEl.style.transform = 'scaleX(1)';
    window.setTimeout(finishLoader, 180);
    return;
  }

  const start = performance.now();
  const duration = 1850;
  if (loaderRaf) cancelAnimationFrame(loaderRaf);

  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 2.3);
    const pct = Math.min(100, Math.round(eased * 100));

    pctEl.textContent = `${pct}%`;
    barEl.style.transform = `scaleX(${pct / 100})`;
    stageEl.textContent =
      pct < 35
        ? 'Calibrating stage amplifiers'
        : pct < 72
          ? 'Syncing 124 BPM pulse monitor'
          : pct < 96
            ? 'Loading Bagdhara archive'
            : 'Signal locked';

    if (t < 1) {
      loaderRaf = requestAnimationFrame(tick);
    } else {
      window.setTimeout(finishLoader, 300);
    }
  };

  loaderRaf = requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------
// 2. Hero Slides & Feature Band Photo Carousel
// ---------------------------------------------------------------------------
const heroSlides = FEATURE_SLIDES.slice(1, 6);

function initSliders() {
  const heroTrack = document.getElementById('hero-slider-track');
  const heroDots = document.getElementById('hero-slide-dots');
  const featureTrack = document.getElementById('feature-slider-track');
  const thumbsRail = document.getElementById('feature-thumbs-rail');

  if (heroTrack && heroDots) {
    heroTrack.innerHTML = heroSlides
      .map(
        (s) => `
        <div class="w-full h-full shrink-0 relative">
          <img
            src="${escapeHtml(s.imageUrl)}"
            alt="${escapeHtml(s.title)}"
            referrerPolicy="no-referrer"
            class="w-full h-full object-cover ${s.objectPosition || 'object-center'}"
          />
        </div>
      `
      )
      .join('');

    heroDots.innerHTML = heroSlides
      .map(
        (s, idx) => `
        <button
          type="button"
          data-hero-dot="${idx}"
          aria-label="Show hero slide ${idx + 1}: ${escapeHtml(s.title)}"
          class="h-1.5 rounded-full transition-all cursor-pointer ${
            idx === 0 ? 'w-7 bg-red-500' : 'w-2 bg-zinc-600 hover:bg-zinc-400'
          }"
        ></button>
      `
      )
      .join('');

    heroDots.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hero-dot]');
      if (!btn) return;
      state.heroSlideIdx = Number(btn.getAttribute('data-hero-dot'));
      updateSliderPositions();
    });
  }

  if (featureTrack && thumbsRail) {
    featureTrack.innerHTML = FEATURE_SLIDES.map(
      (s) => `
        <div class="w-full h-full shrink-0 relative bg-zinc-950">
          <img
            src="${escapeHtml(s.imageUrl)}"
            alt="${escapeHtml(s.title)}"
            referrerPolicy="no-referrer"
            class="w-full h-full object-cover ${s.objectPosition || 'object-center'}"
          />
        </div>
      `
    ).join('');

    thumbsRail.innerHTML = FEATURE_SLIDES.map(
      (s, idx) => `
        <button
          type="button"
          data-feature-thumb="${idx}"
          aria-label="Select photo ${idx + 1}: ${escapeHtml(s.title)}"
          class="w-16 h-12 rounded overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
            idx === 0 ? 'border-red-500 opacity-100 scale-[1.03]' : 'border-zinc-800 opacity-60 hover:opacity-95'
          }"
        >
          <img
            src="${escapeHtml(s.imageUrl)}"
            alt=""
            referrerPolicy="no-referrer"
            class="w-full h-full object-cover"
          />
        </button>
      `
    ).join('');

    thumbsRail.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-feature-thumb]');
      if (!btn) return;
      state.featureSlideIdx = Number(btn.getAttribute('data-feature-thumb'));
      updateSliderPositions();
    });
  }

  document.getElementById('feature-prev-btn')?.addEventListener('click', () => {
    state.featureSlideIdx = (state.featureSlideIdx - 1 + FEATURE_SLIDES.length) % FEATURE_SLIDES.length;
    updateSliderPositions();
  });

  document.getElementById('feature-next-btn')?.addEventListener('click', () => {
    state.featureSlideIdx = (state.featureSlideIdx + 1) % FEATURE_SLIDES.length;
    updateSliderPositions();
  });

  document.getElementById('feature-autoplay-btn')?.addEventListener('click', (e) => {
    state.sliderAutoPlay = !state.sliderAutoPlay;
    e.currentTarget.textContent = state.sliderAutoPlay ? 'Pause Slide' : 'Auto Slide';
  });

  updateSliderPositions();

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!prefersReduced) {
    window.setInterval(() => {
      if (!state.sliderAutoPlay) return;
      state.heroSlideIdx = (state.heroSlideIdx + 1) % heroSlides.length;
      state.featureSlideIdx = (state.featureSlideIdx + 1) % FEATURE_SLIDES.length;
      updateSliderPositions();
    }, 4200);
  }
}

function updateSliderPositions() {
  const heroTrack = document.getElementById('hero-slider-track');
  if (heroTrack) {
    heroTrack.style.transform = `translateX(-${state.heroSlideIdx * 100}%)`;
  }
  document.querySelectorAll('[data-hero-dot]').forEach((dot) => {
    const idx = Number(dot.getAttribute('data-hero-dot'));
    dot.className = `h-1.5 rounded-full transition-all cursor-pointer ${
      idx === state.heroSlideIdx ? 'w-7 bg-red-500' : 'w-2 bg-zinc-600 hover:bg-zinc-400'
    }`;
  });

  const featureTrack = document.getElementById('feature-slider-track');
  if (featureTrack) {
    featureTrack.style.transform = `translateX(-${state.featureSlideIdx * 100}%)`;
  }

  const current = FEATURE_SLIDES[state.featureSlideIdx] || FEATURE_SLIDES[0];
  const counterEl = document.getElementById('feature-slide-counter');
  const titleEl = document.getElementById('feature-slide-title');
  const subtitleEl = document.getElementById('feature-slide-subtitle');
  const creditEl = document.getElementById('feature-slide-credit');

  if (counterEl) {
    counterEl.textContent = `${String(state.featureSlideIdx + 1).padStart(2, '0')} / ${String(FEATURE_SLIDES.length).padStart(2, '0')}`;
  }
  if (titleEl) titleEl.textContent = current.title;
  if (subtitleEl) subtitleEl.textContent = current.subtitle;
  if (creditEl) creditEl.textContent = current.credit;

  document.querySelectorAll('[data-feature-thumb]').forEach((btn) => {
    const idx = Number(btn.getAttribute('data-feature-thumb'));
    btn.className = `w-16 h-12 rounded overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
      idx === state.featureSlideIdx
        ? 'border-red-500 opacity-100 scale-[1.03]'
        : 'border-zinc-800 opacity-60 hover:opacity-95'
    }`;
  });
}

// ---------------------------------------------------------------------------
// 3. Tour History & 7-Member Lineup
// ---------------------------------------------------------------------------
function renderBioAndLineup() {
  const historyEl = document.getElementById('tour-history-list');
  if (historyEl) {
    historyEl.innerHTML = TOUR_HISTORY.map(
      (item) => `
      <div class="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-6">
        <div class="flex items-baseline gap-4">
          <span class="font-mono-tabular text-sm font-semibold text-red-400 shrink-0">${escapeHtml(item.year)}</span>
          <div>
            <div class="text-sm font-semibold text-zinc-100">${escapeHtml(item.tourName)}</div>
            <div class="text-xs text-zinc-400 mt-0.5">${escapeHtml(item.highlight)}</div>
          </div>
        </div>
        <div class="text-xs text-zinc-400 font-mono-tabular whitespace-nowrap shrink-0">
          ${escapeHtml(item.region)} · ${escapeHtml(item.shows)}
        </div>
      </div>
    `
    ).join('');
  }

  const lineupEl = document.getElementById('lineup-grid');
  if (lineupEl) {
    lineupEl.innerHTML = BAND_MEMBERS.map(
      (member, idx) => `
      <article class="rounded-lg border border-zinc-800 bg-[#111114] overflow-hidden flex flex-col justify-between">
        <div>
          <div class="aspect-[4/3] w-full overflow-hidden bg-zinc-950 border-b border-zinc-800 relative">
            <img
              src="${escapeHtml(member.photoUrl)}"
              alt="${escapeHtml(member.name)} — ${escapeHtml(member.role)}"
              referrerPolicy="no-referrer"
              class="w-full h-full object-cover object-top"
            />
            <span class="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 font-mono-tabular text-[11px] text-zinc-300">
              ${String(idx + 1).padStart(2, '0')}
            </span>
            <span class="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/75 font-mono-tabular text-[11px] text-zinc-300">
              ${escapeHtml(member.years)}
            </span>
          </div>
          <div class="p-5 space-y-2">
            <div>
              <h3 class="font-display text-xl font-bold uppercase tracking-wide text-zinc-100 leading-tight">${escapeHtml(member.name)}</h3>
              <p class="text-xs font-medium text-red-400 mt-0.5">${escapeHtml(member.role)}</p>
            </div>
            <p class="text-xs text-zinc-400 leading-relaxed">${escapeHtml(member.bio)}</p>
          </div>
        </div>
        <div class="px-5 pb-5 pt-3 border-t border-zinc-800/80 space-y-1">
          <div class="text-[11px] text-zinc-500 uppercase tracking-wider">Setup &amp; Craft</div>
          <p class="text-[11px] font-mono-tabular text-zinc-300 leading-relaxed">${escapeHtml(member.rig)}</p>
        </div>
      </article>
    `
    ).join('');
  }
}

// ---------------------------------------------------------------------------
// 4. Discography + Web Audio Synth Preview
// ---------------------------------------------------------------------------
let audioCtx = null;
let noteInterval = null;
let progressTimer = null;

function stopAudioPreview() {
  if (noteInterval) {
    clearInterval(noteInterval);
    noteInterval = null;
  }
  if (progressTimer) {
    clearInterval(progressTimer);
    progressTimer = null;
  }
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
  state.playingTrackKey = null;
  state.youtubePlaying = false;
  state.audioProgressPct = 0;
  renderDiscography();
}

function toggleTrackPreview(albumId, track) {
  const key = `${albumId}-${track.number}`;
  if (state.playingTrackKey === key) {
    stopAudioPreview();
    return;
  }
  stopAudioPreview();

  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextClass();
    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.14;
    masterGain.connect(audioCtx.destination);

    const beatMs = Math.round((60 / track.bpm) * 1000);
    const intervals = [1, 1.189, 1.335, 1.498, 1.189, 1, 0.891, 1];
    let step = 0;

    const triggerNote = () => {
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const sub = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const env = audioCtx.createGain();
      const freq = track.rootHz * intervals[step % intervals.length];

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(freq / 2, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(820, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + beatMs / 1000);

      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.75, now + 0.025);
      env.gain.exponentialRampToValueAtTime(0.001, now + (beatMs / 1000) * 0.92);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(env);
      env.connect(masterGain);

      osc.start(now);
      sub.start(now);
      osc.stop(now + beatMs / 1000);
      sub.stop(now + beatMs / 1000);
      step += 1;
    };

    triggerNote();
    noteInterval = window.setInterval(triggerNote, beatMs);

    const startedAt = Date.now();
    progressTimer = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - startedAt) / 15000) * 100);
      state.audioProgressPct = pct;
      const bar = document.querySelector(`[data-track-progress="${key}"]`);
      if (bar) bar.style.transform = `scaleX(${pct / 100})`;
      const ytBar = document.getElementById('youtube-progress-bar');
      if (ytBar && state.youtubePlaying) ytBar.style.transform = `scaleX(${pct / 100})`;
      if (pct >= 100) stopAudioPreview();
    }, 100);

    state.playingTrackKey = key;
  } catch {
    state.playingTrackKey = key;
  }
  renderDiscography();
}

function renderDiscography() {
  const album = DISCOGRAPHY.find((a) => a.id === state.selectedAlbumId) || DISCOGRAPHY[0];

  const selectorEl = document.getElementById('album-selector');
  if (selectorEl) {
    selectorEl.innerHTML = DISCOGRAPHY.map((a) => {
      const active = a.id === album.id;
      return `
        <button
          type="button"
          data-select-album="${a.id}"
          class="text-left rounded-lg border p-3.5 flex items-center gap-4 transition-all cursor-pointer ${
            active ? 'border-red-600 bg-[#18181B]' : 'border-zinc-800 bg-[#111114] hover:border-zinc-700'
          }"
        >
          <div class="w-20 h-20 rounded-md overflow-hidden border border-zinc-800 shrink-0 bg-black">
            <img src="${escapeHtml(a.coverImage)}" alt="${escapeHtml(a.title)}" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
          </div>
          <div class="min-w-0">
            <div class="flex items-baseline gap-2">
              <span class="font-display text-xl font-bold uppercase tracking-wide text-zinc-100 truncate">${escapeHtml(a.title)}</span>
              <span class="font-mono-tabular text-xs text-red-400 shrink-0">${a.year}</span>
            </div>
            <div class="text-xs text-zinc-300 truncate">${escapeHtml(a.banglaSubtitle || '')}</div>
            <p class="text-xs text-zinc-400 font-mono-tabular mt-1">${a.tracks.length} tracks · ${escapeHtml(a.streamsCount)}</p>
          </div>
        </button>
      `;
    }).join('');
  }

  const coverImg = document.getElementById('featured-album-cover');
  const discWrap = document.getElementById('featured-album-disc');
  const metaEl = document.getElementById('featured-album-meta');
  const titleEl = document.getElementById('featured-album-title');
  const subEl = document.getElementById('featured-album-subtitle');
  const sumEl = document.getElementById('featured-album-summary');
  const formatEl = document.getElementById('featured-album-format');
  const spLink = document.getElementById('featured-spotify-link');
  const ytLink = document.getElementById('featured-youtube-link');
  const ytExtLink = document.getElementById('youtube-external-link');
  const ytTitle = document.getElementById('youtube-session-title');
  const ytStreams = document.getElementById('youtube-streams-count');

  if (coverImg) coverImg.src = album.coverImage;
  if (discWrap) {
    discWrap.classList.toggle('animate-vinyl-spin', Boolean(state.playingTrackKey?.startsWith(album.id)));
  }
  if (metaEl) metaEl.textContent = `${album.year} · ${album.label} · ${album.streamsCount}`;
  if (titleEl) titleEl.textContent = album.title;
  if (subEl) subEl.textContent = album.banglaSubtitle || '';
  if (sumEl) sumEl.textContent = album.summary;
  if (formatEl) formatEl.textContent = album.format;
  if (spLink) spLink.href = album.spotifyUrl;
  if (ytLink) ytLink.href = album.youtubeUrl;
  if (ytExtLink) ytExtLink.href = album.youtubeUrl;
  if (ytTitle) ytTitle.textContent = album.youtubeSessionTitle;
  if (ytStreams) ytStreams.textContent = album.streamsCount;

  const spTabBtn = document.getElementById('tab-spotify-btn');
  const ytTabBtn = document.getElementById('tab-youtube-btn');
  const trackContainer = document.getElementById('tracklist-container');
  const ytPanel = document.getElementById('youtube-player-panel');

  if (spTabBtn && ytTabBtn && trackContainer && ytPanel) {
    if (state.platformTab === 'spotify') {
      spTabBtn.className = 'px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer bg-[#1DB954] text-zinc-950';
      ytTabBtn.className = 'px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer text-zinc-400 hover:text-zinc-100';
      trackContainer.classList.remove('hidden');
      ytPanel.classList.add('hidden');
    } else {
      ytTabBtn.className = 'px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer bg-red-600 text-white';
      spTabBtn.className = 'px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer text-zinc-400 hover:text-zinc-100';
      trackContainer.classList.add('hidden');
      ytPanel.classList.remove('hidden');
    }
  }

  if (trackContainer) {
    trackContainer.innerHTML = album.tracks
      .map((track) => {
        const key = `${album.id}-${track.number}`;
        const isPlaying = state.playingTrackKey === key;
        const isLyricsOpen = state.openLyricsKey === key;
        return `
          <div class="py-3 first:pt-0 last:pb-0">
            <div class="flex items-center justify-between gap-4">
              <div class="flex items-center gap-3.5 min-w-0">
                <button
                  type="button"
                  data-play-track="${track.number}"
                  class="w-9 h-9 rounded-md flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    isPlaying
                      ? 'bg-[#1DB954] text-zinc-950 font-bold'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-200 hover:border-[#1DB954]'
                  }"
                  aria-label="${isPlaying ? 'Pause' : 'Play preview'} ${escapeHtml(track.title)}"
                >
                  ${isPlaying ? '❚❚' : '▶'}
                </button>
                <div class="min-w-0">
                  <div class="flex items-baseline gap-2.5 flex-wrap">
                    <span class="font-mono-tabular text-xs text-zinc-500">বং ${track.number}</span>
                    <span class="text-sm sm:text-base font-medium text-zinc-100 truncate">${escapeHtml(track.title)}</span>
                    ${
                      track.banglaTitle
                        ? `<span class="text-xs text-zinc-400">(${escapeHtml(track.banglaTitle)})</span>`
                        : ''
                    }
                  </div>
                  <div class="text-xs text-zinc-400 font-mono-tabular">
                    Bagdhara Band${track.views ? ` · ${escapeHtml(track.views)}` : ''}
                  </div>
                </div>
              </div>
              <div class="flex items-center gap-4 shrink-0">
                <button
                  type="button"
                  data-toggle-lyrics="${key}"
                  class="text-xs text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap px-2 py-1"
                >
                  ${isLyricsOpen ? 'Hide Note' : 'Story Note'}
                </button>
                <span class="font-mono-tabular text-xs text-zinc-400">${escapeHtml(track.duration)}</span>
              </div>
            </div>
            ${
              isPlaying
                ? `
              <div class="mt-2.5 pl-12 pr-2">
                <div class="h-1 w-full bg-zinc-800 rounded-sm overflow-hidden">
                  <div data-track-progress="${key}" class="h-full bg-[#1DB954] origin-left" style="transform: scaleX(${state.audioProgressPct / 100});"></div>
                </div>
              </div>
            `
                : ''
            }
            ${
              isLyricsOpen
                ? `<p class="mt-2.5 ml-12 text-xs italic text-zinc-300 bg-zinc-900/80 border border-zinc-800 rounded-md px-3.5 py-2.5">“${escapeHtml(track.lyricsExcerpt)}”</p>`
                : ''
            }
          </div>
        `;
      })
      .join('');
  }

  const ytScreen = document.getElementById('youtube-screen-img');
  const ytPlayBtn = document.getElementById('youtube-play-btn');
  if (ytScreen) {
    ytScreen.src =
      state.youtubeCam === 'cover'
        ? album.coverImage
        : state.youtubeCam === 'stage'
          ? ASSETS.liveVocalsAcoustic
          : state.youtubeCam === 'crowd'
            ? ASSETS.liveCrowdSide
            : ASSETS.cdDisc;
    ytScreen.className = `w-full h-full ${
      state.youtubeCam === 'disc' ? 'object-contain p-4 bg-black' : 'object-cover'
    } ${state.youtubePlaying ? 'animate-reel-a' : ''}`;
  }
  if (ytPlayBtn) ytPlayBtn.textContent = state.youtubePlaying ? '❚❚' : '▶';

  document.querySelectorAll('.yt-cam-btn').forEach((btn) => {
    const cam = btn.getAttribute('data-cam');
    btn.className = `yt-cam-btn px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
      cam === state.youtubeCam ? 'bg-red-600 text-white' : 'bg-zinc-900/90 text-zinc-300 hover:text-white'
    }`;
  });
}

function initDiscographyEvents() {
  document.getElementById('album-selector')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-select-album]');
    if (!btn) return;
    state.selectedAlbumId = btn.getAttribute('data-select-album');
    renderDiscography();
  });

  document.getElementById('tab-spotify-btn')?.addEventListener('click', () => {
    state.platformTab = 'spotify';
    renderDiscography();
  });

  document.getElementById('tab-youtube-btn')?.addEventListener('click', () => {
    state.platformTab = 'youtube';
    renderDiscography();
  });

  document.getElementById('tracklist-container')?.addEventListener('click', (e) => {
    const playBtn = e.target.closest('[data-play-track]');
    if (playBtn) {
      const trackNum = Number(playBtn.getAttribute('data-play-track'));
      const album = DISCOGRAPHY.find((a) => a.id === state.selectedAlbumId) || DISCOGRAPHY[0];
      const track = album.tracks.find((t) => t.number === trackNum);
      if (track) toggleTrackPreview(album.id, track);
      return;
    }

    const lyricsBtn = e.target.closest('[data-toggle-lyrics]');
    if (lyricsBtn) {
      const key = lyricsBtn.getAttribute('data-toggle-lyrics');
      state.openLyricsKey = state.openLyricsKey === key ? null : key;
      renderDiscography();
    }
  });

  document.getElementById('youtube-cam-buttons')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cam]');
    if (!btn) return;
    state.youtubeCam = btn.getAttribute('data-cam');
    renderDiscography();
  });

  document.getElementById('youtube-play-btn')?.addEventListener('click', () => {
    const album = DISCOGRAPHY.find((a) => a.id === state.selectedAlbumId) || DISCOGRAPHY[0];
    const firstTrack = album.tracks[0];
    const firstKey = `${album.id}-${firstTrack.number}`;
    if (!state.youtubePlaying) {
      if (state.playingTrackKey !== firstKey) {
        toggleTrackPreview(album.id, firstTrack);
      }
      state.youtubePlaying = true;
    } else {
      stopAudioPreview();
    }
    renderDiscography();
  });
}

// ---------------------------------------------------------------------------
// 5. Stage Action Reels + Canvas Equalizer
// ---------------------------------------------------------------------------
let reelAnimRaf = 0;

function renderStageReels() {
  const stagePerformers = BAND_MEMBERS.filter((m) => m.isStagePerformer);
  const grid = document.getElementById('stage-reels-grid');
  if (grid) {
    grid.innerHTML = stagePerformers
      .map((member, index) => {
        const selected = member.id === state.activeReelMemberId;
        const motionClass = state.reelsPlaying
          ? index % 2 === 0
            ? 'animate-reel-a'
            : 'animate-reel-b'
          : '';
        return `
          <div
            data-reel-id="${member.id}"
            role="button"
            tabindex="0"
            class="group rounded-lg border overflow-hidden bg-[#111114] transition-colors cursor-pointer ${
              selected ? 'border-red-600' : 'border-zinc-800 hover:border-zinc-700'
            }"
          >
            <div class="relative aspect-[4/5] overflow-hidden bg-zinc-950">
              <img
                src="${escapeHtml(member.photoUrl)}"
                alt="${escapeHtml(member.name)} performing live on stage"
                referrerPolicy="no-referrer"
                class="w-full h-full object-cover object-top ${motionClass}"
              />
              ${
                state.reelsPlaying
                  ? '<div class="pointer-events-none absolute inset-0 bg-red-500/20 mix-blend-screen animate-strobe" aria-hidden="true"></div>'
                  : ''
              }
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/35 to-black/35" aria-hidden="true"></div>
              <div class="absolute top-3 left-3.5 right-3.5 flex items-center justify-between text-[11px] font-mono-tabular text-zinc-200">
                <span>${state.reelsPlaying ? '● LOOP' : 'PAUSED'}</span>
                <span>${member.bpmSync} BPM</span>
              </div>
              <div class="absolute bottom-0 left-0 right-0 p-3.5 space-y-2">
                <canvas
                  data-waveform-bpm="${member.bpmSync}"
                  data-waveform-color="${member.accentHue}"
                  width="220"
                  height="36"
                  class="w-full h-9 block"
                  aria-hidden="true"
                ></canvas>
                <div>
                  <h3 class="font-display text-xl font-bold uppercase tracking-wide text-zinc-50 leading-tight">${escapeHtml(member.name)}</h3>
                  <p class="text-[11px] text-red-400 mt-0.5 truncate">${escapeHtml(member.role)}</p>
                </div>
              </div>
            </div>
            <div class="p-3.5 border-t border-zinc-800/80 space-y-1">
              <div class="text-xs font-medium text-zinc-200 truncate">${escapeHtml(member.reelCaption)}</div>
              <div class="text-[11px] font-mono-tabular text-zinc-400 truncate">${escapeHtml(member.reelFrameLabel)}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const active = stagePerformers.find((m) => m.id === state.activeReelMemberId) || stagePerformers[0];
  document.getElementById('reel-spotlight-role').textContent = `Selected Stage Reel · ${active.role}`;
  document.getElementById('reel-spotlight-title').textContent = `${active.name} — ${active.reelCaption}`;
  document.getElementById('reel-spotlight-bio').textContent = active.bio;
  document.getElementById('reel-spotlight-rig').textContent = `Rig: ${active.rig}`;
}

function startWaveformLoop() {
  if (reelAnimRaf) cancelAnimationFrame(reelAnimRaf);

  const drawFrame = (timeMs) => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canvases = document.querySelectorAll('canvas[data-waveform-bpm]');
    canvases.forEach((canvas) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const bpm = Number(canvas.getAttribute('data-waveform-bpm')) || 120;
      const color = canvas.getAttribute('data-waveform-color') || '#DC2626';
      const w = canvas.width;
      const h = canvas.height;
      const bars = 24;
      const barWidth = w / bars;
      const t = (timeMs / 1000) * (bpm / 60) * Math.PI;
      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < bars; i++) {
        const amp =
          state.reelsPlaying && !prefersReduced
            ? 0.25 + 0.72 * Math.abs(Math.sin(t + i * 0.45) * Math.cos(t * 0.5 - i * 0.315))
            : 0.3;
        const barH = Math.max(4, amp * (h - 6));
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(i * barWidth + 1.5, h - barH, Math.max(2, barWidth - 3), barH);
      }
    });

    if (state.reelsPlaying) {
      reelAnimRaf = requestAnimationFrame(drawFrame);
    }
  };

  reelAnimRaf = requestAnimationFrame(drawFrame);
}

function initReelsEvents() {
  document.getElementById('toggle-reels-btn')?.addEventListener('click', (e) => {
    state.reelsPlaying = !state.reelsPlaying;
    e.currentTarget.textContent = state.reelsPlaying ? 'Pause Motion Reels' : 'Play Motion Reels';
    renderStageReels();
    startWaveformLoop();
  });

  document.getElementById('stage-reels-grid')?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-reel-id]');
    if (!card) return;
    state.activeReelMemberId = card.getAttribute('data-reel-id');
    renderStageReels();
  });
}

// ---------------------------------------------------------------------------
// 6. Tour Dates, Google Maps JavaScript API & Ticket Modal
// ---------------------------------------------------------------------------
let gmapInstance = null;
let gmapMarkers = [];
let gmapInfoWindow = null;

function getFilteredTours() {
  return state.tourRegion === 'All'
    ? UPCOMING_TOUR_DATES
    : UPCOMING_TOUR_DATES.filter((t) => t.region === state.tourRegion);
}

function renderTourSection() {
  const tours = getFilteredTours();
  const selected = tours.find((t) => t.id === state.selectedTourId) || tours[0] || UPCOMING_TOUR_DATES[0];
  state.selectedTourId = selected.id;

  const listEl = document.getElementById('tour-dates-list');
  if (listEl) {
    listEl.innerHTML = tours
      .map((tour) => {
        const active = tour.id === selected.id;
        return `
        <div
          data-tour-id="${tour.id}"
          role="button"
          tabindex="0"
          class="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors cursor-pointer ${
            active ? 'bg-zinc-900/90' : 'hover:bg-zinc-900/40'
          }"
        >
          <div class="space-y-1 min-w-0">
            <div class="flex items-center gap-2 text-xs font-mono-tabular text-zinc-400">
              <span class="${active ? 'text-red-400 font-semibold' : ''}">${escapeHtml(tour.displayDate)}</span>
              <span>·</span>
              <span>${escapeHtml(tour.doorsTime)}</span>
              <span>·</span>
              <span class="${
                tour.ticketStatus === 'Few Left' || tour.ticketStatus === 'Selling Fast'
                  ? 'text-amber-400'
                  : 'text-zinc-400'
              }">${escapeHtml(tour.ticketStatus)}</span>
            </div>
            <div class="text-base font-semibold text-zinc-100 truncate">
              ${escapeHtml(tour.venue)} — ${escapeHtml(tour.city)}
            </div>
            <div class="text-xs text-zinc-400 truncate">${escapeHtml(tour.address)}</div>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <button
              type="button"
              data-locate-tour="${tour.id}"
              class="px-3 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 border border-zinc-800 rounded-md hover:border-zinc-700 whitespace-nowrap cursor-pointer"
            >
              Locate
            </button>
            <button
              type="button"
              data-ticket-tour="${tour.id}"
              class="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              Tickets ($${tour.ticketPrice})
            </button>
          </div>
        </div>
      `;
      })
      .join('');
  }

  document.querySelectorAll('.tour-region-btn').forEach((btn) => {
    const reg = btn.getAttribute('data-region');
    btn.className = `tour-region-btn px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
      reg === state.tourRegion ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
    }`;
  });

  document.getElementById('selected-venue-meta').textContent = `Selected Venue · ${selected.capacity}`;
  document.getElementById('selected-venue-name').textContent = `${selected.venue} (${selected.city}, ${selected.country})`;
  document.getElementById('selected-venue-directions').href =
    `https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`;

  syncGoogleMapMarkers(tours, selected);
}

function renderMapFallback(selected) {
  const container = document.getElementById('venue-map-container');
  if (!container) return;
  container.innerHTML = `
    <div class="h-full w-full p-6 flex flex-col justify-between bg-[#111114]">
      <div>
        <p class="text-xs font-medium text-red-400 mb-2">Interactive Venue Coordinates</p>
        <h3 class="font-display text-2xl font-bold uppercase text-zinc-100">${escapeHtml(selected.venue)}</h3>
        <p class="text-sm text-zinc-400 mt-1">${escapeHtml(selected.address)}</p>
      </div>
      <div class="font-mono-tabular text-xs text-zinc-400 space-y-1">
        <div>GPS: ${selected.lat.toFixed(4)}, ${selected.lng.toFixed(4)}</div>
        <div>Capacity: ${escapeHtml(selected.capacity)}</div>
      </div>
      <a
        href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${selected.venue} ${selected.address}`)}"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-zinc-100 bg-zinc-800 hover:bg-zinc-700 rounded-md w-fit"
      >
        Open Venue in Google Maps ↗
      </a>
    </div>
  `;
}

async function initGoogleMaps() {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const container = document.getElementById('venue-map-container');
  const selected = UPCOMING_TOUR_DATES[0];
  if (!apiKey || !container) {
    renderMapFallback(selected);
    return;
  }

  try {
    if (!window.google?.maps?.importLibrary) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async`;
        script.async = true;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
      });
    }

    const {Map, InfoWindow} = await window.google.maps.importLibrary('maps');
    gmapInstance = new Map(container, {
      center: {lat: selected.lat, lng: selected.lng},
      zoom: 11,
      mapId: 'DEMO_MAP_ID',
      gestureHandling: 'greedy',
      internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
    });
    gmapInfoWindow = new InfoWindow({maxWidth: 270});
    syncGoogleMapMarkers(getFilteredTours(), selected);
  } catch {
    renderMapFallback(selected);
  }
}

async function syncGoogleMapMarkers(tours, selected) {
  if (!gmapInstance || !window.google?.maps?.importLibrary) return;
  try {
    const {AdvancedMarkerElement, PinElement} = await window.google.maps.importLibrary('marker');
    gmapMarkers.forEach((m) => {
      m.map = null;
    });
    gmapMarkers = [];

    gmapInstance.panTo({lat: selected.lat, lng: selected.lng});
    gmapInstance.setZoom(11);

    tours.forEach((tour) => {
      const isSelected = tour.id === selected.id;
      const pin = new PinElement({
        background: isSelected ? '#EF4444' : '#18181B',
        borderColor: isSelected ? '#FCA5A5' : '#DC2626',
        glyphColor: '#F4F4F5',
        scale: isSelected ? 1.25 : 1.0,
      });

      const marker = new AdvancedMarkerElement({
        map: gmapInstance,
        position: {lat: tour.lat, lng: tour.lng},
        title: `${tour.venue} — ${tour.city}`,
        content: pin.element,
      });

      marker.addListener('click', () => {
        state.selectedTourId = tour.id;
        renderTourSection();
      });

      if (isSelected && gmapInfoWindow) {
        const infoDiv = document.createElement('div');
        infoDiv.style.color = '#18181B';
        infoDiv.style.padding = '4px';
        infoDiv.innerHTML = `
          <div style="font-size:11px;font-weight:600;color:#b91c1c;text-transform:uppercase;">${escapeHtml(tour.displayDate)} · ${escapeHtml(tour.doorsTime)}</div>
          <div style="font-size:14px;font-weight:700;margin:3px 0;">${escapeHtml(tour.venue)}</div>
          <div style="font-size:12px;color:#52525b;">${escapeHtml(tour.address)}</div>
          <div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span style="font-size:12px;font-weight:600;">$${tour.ticketPrice} · ${escapeHtml(tour.ticketStatus)}</span>
          </div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Tickets';
        btn.style.cssText = 'padding:4px 10px;background:#dc2626;color:#fff;border:none;border-radius:4px;font-size:12px;font-weight:600;cursor:pointer;';
        btn.onclick = () => openTicketModal(tour);
        infoDiv.lastElementChild.appendChild(btn);
        gmapInfoWindow.setContent(infoDiv);
        gmapInfoWindow.open({anchor: marker, map: gmapInstance});
      }

      gmapMarkers.push(marker);
    });
  } catch {
    renderMapFallback(selected);
  }
}

function openTicketModal(tour) {
  state.ticketModalTour = tour;
  state.ticketTier = 'GA';
  state.ticketQty = 2;
  document.getElementById('ticket-modal-venue').textContent = tour.venue;
  document.getElementById('ticket-modal-meta').textContent = `${tour.displayDate} · ${tour.city}`;
  document.getElementById('tier-ga-price').textContent = `$${tour.ticketPrice} each`;
  document.getElementById('tier-vip-price').textContent = `$${tour.ticketPrice + 65} each`;
  document.getElementById('ticket-qty-select').value = '2';
  document.getElementById('ticket-form').classList.remove('hidden');
  document.getElementById('ticket-success-box').classList.add('hidden');
  updateTicketTotals();
  document.getElementById('ticket-modal').classList.remove('hidden');
}

function updateTicketTotals() {
  const tour = state.ticketModalTour;
  if (!tour) return;
  const price = tour.ticketPrice + (state.ticketTier === 'VIP' ? 65 : 0);
  document.getElementById('ticket-total-due').textContent = `$${(price * state.ticketQty).toFixed(2)}`;
  document.getElementById('tier-ga-btn').className = `p-3 rounded-md border text-left cursor-pointer ${
    state.ticketTier === 'GA' ? 'border-red-600 bg-zinc-900' : 'border-zinc-800 bg-zinc-950'
  }`;
  document.getElementById('tier-vip-btn').className = `p-3 rounded-md border text-left cursor-pointer ${
    state.ticketTier === 'VIP' ? 'border-red-600 bg-zinc-900' : 'border-zinc-800 bg-zinc-950'
  }`;
}

function initTourEvents() {
  document.getElementById('tour-region-tabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-region]');
    if (!btn) return;
    state.tourRegion = btn.getAttribute('data-region');
    const list = getFilteredTours();
    if (list.length > 0) state.selectedTourId = list[0].id;
    renderTourSection();
  });

  document.getElementById('tour-dates-list')?.addEventListener('click', (e) => {
    const ticketBtn = e.target.closest('[data-ticket-tour]');
    if (ticketBtn) {
      const id = ticketBtn.getAttribute('data-ticket-tour');
      const tour = UPCOMING_TOUR_DATES.find((t) => t.id === id);
      if (tour) openTicketModal(tour);
      return;
    }

    const locateBtn = e.target.closest('[data-locate-tour]');
    if (locateBtn) {
      state.selectedTourId = locateBtn.getAttribute('data-locate-tour');
      renderTourSection();
      document.getElementById('venue-map-container')?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      return;
    }

    const row = e.target.closest('[data-tour-id]');
    if (row) {
      state.selectedTourId = row.getAttribute('data-tour-id');
      renderTourSection();
    }
  });

  document.getElementById('close-ticket-modal')?.addEventListener('click', () => {
    document.getElementById('ticket-modal').classList.add('hidden');
  });
  document.getElementById('ticket-done-btn')?.addEventListener('click', () => {
    document.getElementById('ticket-modal').classList.add('hidden');
  });
  document.getElementById('tier-ga-btn')?.addEventListener('click', () => {
    state.ticketTier = 'GA';
    updateTicketTotals();
  });
  document.getElementById('tier-vip-btn')?.addEventListener('click', () => {
    state.ticketTier = 'VIP';
    updateTicketTotals();
  });
  document.getElementById('ticket-qty-select')?.addEventListener('change', (e) => {
    state.ticketQty = Number(e.target.value);
    updateTicketTotals();
  });
  document.getElementById('ticket-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('ticket-buyer-email').value.trim();
    if (!email || !state.ticketModalTour) return;
    const code = `TKT-${Math.floor(100000 + Math.random() * 900000)}`;
    const tierLabel =
      state.ticketTier === 'VIP' ? 'VIP Soundcheck & Signed Laminate' : 'General Admission Floor';
    document.getElementById('ticket-success-details').textContent =
      `Your ${state.ticketQty}× ${tierLabel} passes for ${state.ticketModalTour.venue} are confirmed. Confirmation ${code} sent to ${email}.`;
    document.getElementById('ticket-form').classList.add('hidden');
    document.getElementById('ticket-success-box').classList.remove('hidden');
  });
}

// ---------------------------------------------------------------------------
// 7. Minimal Fan Photos Strip
// ---------------------------------------------------------------------------
function renderFanGallery() {
  const grid = document.getElementById('fan-gallery-grid');
  if (!grid) return;
  grid.innerHTML = state.fanPhotos
    .slice(0, 4)
    .map(
      (photo) => `
      <button
        type="button"
        data-lightbox-id="${escapeHtml(photo.id)}"
        class="group relative aspect-[16/10] w-full rounded-md overflow-hidden border border-zinc-800 bg-zinc-950 cursor-pointer"
      >
        <img
          src="${escapeHtml(photo.imageUrl)}"
          alt="${escapeHtml(photo.title)}"
          referrerPolicy="no-referrer"
          class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div class="pointer-events-none absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/85 to-transparent text-left">
          <p class="text-[11px] font-medium text-zinc-100 truncate">${escapeHtml(photo.venue)}</p>
        </div>
      </button>
    `
    )
    .join('');
}

function initFanGalleryEvents() {
  document.getElementById('minimal-fan-upload')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        state.fanPhotos = [
          {
            id: `fan-${Date.now()}`,
            title: file.name.replace(/\.[^.]+$/, '') || 'Fan Concert Moment',
            venue: 'Live Tour',
            imageUrl: reader.result,
          },
          ...state.fanPhotos.slice(0, 7),
        ];
        saveJson(FAN_PHOTOS_KEY, state.fanPhotos);
        renderFanGallery();
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });

  document.getElementById('fan-gallery-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lightbox-id]');
    if (!btn) return;
    const photo = state.fanPhotos.find((p) => p.id === btn.getAttribute('data-lightbox-id'));
    if (!photo) return;
    document.getElementById('fan-lightbox-img').src = photo.imageUrl;
    document.getElementById('fan-lightbox-img').alt = photo.title;
    document.getElementById('fan-lightbox-title').textContent = photo.title;
    document.getElementById('fan-lightbox-venue').textContent = photo.venue;
    document.getElementById('fan-lightbox').classList.remove('hidden');
  });

  document.getElementById('close-fan-lightbox')?.addEventListener('click', () => {
    document.getElementById('fan-lightbox').classList.add('hidden');
  });
  document.getElementById('fan-lightbox')?.addEventListener('click', (e) => {
    if (e.target.id === 'fan-lightbox') {
      document.getElementById('fan-lightbox').classList.add('hidden');
    }
  });
}

// ---------------------------------------------------------------------------
// 8. Official Merchandise Store (Real Image URLs + Overlay Branding)
// ---------------------------------------------------------------------------
function renderMerchCardVisual(product) {
  let badgeHtml = '';

  if (product.overlayStyle === 'vinyl-disc') {
    badgeHtml = `
      <div class="absolute right-3 bottom-3 w-20 h-20 rounded-full overflow-hidden border border-red-900/70 bg-black shadow-2xl transition-transform duration-500 group-hover:rotate-12">
        <img src="${escapeHtml(ASSETS.cdDisc)}" alt="Pochish Bochhor Disc" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
      </div>
    `;
  } else if (product.overlayStyle === 'poster-cover') {
    badgeHtml = `
      <div class="absolute right-3 bottom-3 w-20 h-20 rounded overflow-hidden border border-zinc-600 shadow-2xl">
        <img src="${escapeHtml(ASSETS.pochishCover)}" alt="Pochish Bochhor Cover" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
      </div>
      <div class="absolute top-3 left-3 bg-black/70 px-2 py-1 rounded">
        <span class="bagdhara-typo-wrap w-16"><img src="${escapeHtml(ASSETS.bandTypography)}" alt="বাগধারা" referrerPolicy="no-referrer" class="bagdhara-typo-img" /></span>
      </div>
    `;
  } else if (product.overlayStyle === 'patches-pack') {
    badgeHtml = `
      <div class="absolute inset-0 bg-black/45 flex items-center justify-center gap-3 p-4">
        <div class="w-16 h-16 rounded-full overflow-hidden border-2 border-red-500 shadow-xl">
          <img src="${escapeHtml(ASSETS.bandLogo)}" alt="Crest Patch" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
        </div>
        <div class="w-16 h-16 rounded-full overflow-hidden border-2 border-amber-400 shadow-xl bg-black">
          <img src="${escapeHtml(ASSETS.cdDisc)}" alt="CD Patch" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
        </div>
        <div class="w-16 h-16 rounded border-2 border-zinc-500 bg-black flex items-center justify-center px-1 shadow-xl">
          <span class="bagdhara-typo-wrap w-12"><img src="${escapeHtml(ASSETS.bandTypography)}" alt="বাগধারা" referrerPolicy="no-referrer" class="bagdhara-typo-img" /></span>
        </div>
      </div>
    `;
  } else if (product.overlayStyle === 'apparel-cd' || product.overlayStyle === 'acc-cd') {
    badgeHtml = `
      <div class="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <span class="bg-black/75 px-2.5 py-1 rounded">
          <span class="bagdhara-typo-wrap w-14"><img src="${escapeHtml(ASSETS.bandTypography)}" alt="বাগধারা" referrerPolicy="no-referrer" class="bagdhara-typo-img" /></span>
        </span>
        <div class="w-12 h-12 rounded-full overflow-hidden border border-red-700/80 bg-black shadow-xl">
          <img src="${escapeHtml(ASSETS.cdDisc)}" alt="CD Artwork" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
        </div>
      </div>
    `;
  } else {
    badgeHtml = `
      <div class="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <span class="bg-black/75 px-2.5 py-1 rounded">
          <span class="bagdhara-typo-wrap w-14"><img src="${escapeHtml(ASSETS.bandTypography)}" alt="বাগধারা" referrerPolicy="no-referrer" class="bagdhara-typo-img" /></span>
        </span>
        <div class="w-12 h-12 rounded-full overflow-hidden border border-zinc-600 bg-black shadow-xl">
          <img src="${escapeHtml(ASSETS.bandLogo)}" alt="Bagdhara Crest" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
        </div>
      </div>
    `;
  }

  return `
    <div class="relative aspect-[4/3] w-full overflow-hidden border-b border-zinc-800 bg-zinc-950">
      <img
        src="${escapeHtml(product.imageUrl)}"
        alt="${escapeHtml(product.name)}"
        referrerPolicy="no-referrer"
        class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
      />
      <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/15" aria-hidden="true"></div>
      ${badgeHtml}
    </div>
  `;
}

function renderMerchStore() {
  const visible =
    state.merchCategory === 'All'
      ? state.products
      : state.products.filter((p) => p.category === state.merchCategory);

  const grid = document.getElementById('merch-grid');
  if (grid) {
    grid.innerHTML = visible
      .map((product) => {
        const activeVariant = state.selectedVariants[product.id] || product.variants[0];
        const outOfStock = product.stock <= 0;
        const lowStock = product.stock > 0 && product.stock <= 7;
        return `
        <article class="group rounded-lg border border-zinc-800 bg-[#111114] overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5">
          ${renderMerchCardVisual(product)}
          <div class="p-5 flex-1 flex flex-col justify-between gap-4">
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="text-zinc-400">
                  ${escapeHtml(product.typeLabel)}${product.limitedEdition ? ' · Limited Edition' : ''}
                </span>
                <span class="font-mono-tabular ${outOfStock ? 'text-red-400' : lowStock ? 'text-amber-400' : 'text-zinc-400'}">
                  ${outOfStock ? 'Sold Out' : `${product.stock} in stock`}
                </span>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <h3 class="text-base font-semibold text-zinc-100 leading-snug">${escapeHtml(product.name)}</h3>
                <span class="font-mono-tabular text-base font-semibold text-zinc-50 shrink-0">$${product.price}</span>
              </div>
              <p class="text-xs text-zinc-400 leading-relaxed">${escapeHtml(product.description)}</p>
            </div>

            <div class="space-y-3 pt-2 border-t border-zinc-800/80">
              <div class="flex items-center justify-between gap-2">
                <label for="variant-${escapeHtml(product.id)}" class="text-xs text-zinc-400 shrink-0">Option</label>
                <select
                  id="variant-${escapeHtml(product.id)}"
                  data-variant-select="${escapeHtml(product.id)}"
                  ${outOfStock ? 'disabled' : ''}
                  class="max-w-[200px] rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 disabled:opacity-50"
                >
                  ${product.variants
                    .map(
                      (v) =>
                        `<option value="${escapeHtml(v)}" ${v === activeVariant ? 'selected' : ''}>${escapeHtml(v)}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <button
                type="button"
                data-add-cart="${escapeHtml(product.id)}"
                ${outOfStock ? 'disabled' : ''}
                class="w-full py-2.5 px-4 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  outOfStock
                    ? 'bg-zinc-800 text-zinc-400 cursor-not-allowed'
                    : 'bg-zinc-100 hover:bg-white text-zinc-950'
                }"
              >
                ${outOfStock ? 'Out of Stock' : `+ Add to Bag — $${product.price}`}
              </button>
            </div>
          </div>
        </article>
      `;
      })
      .join('');
  }

  document.querySelectorAll('.merch-cat-btn').forEach((btn) => {
    const cat = btn.getAttribute('data-cat');
    btn.className = `merch-cat-btn px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
      cat === state.merchCategory ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
    }`;
  });

  const summaryEl = document.getElementById('merch-count-summary');
  if (summaryEl) {
    summaryEl.textContent = `Showing ${visible.length} of ${state.products.length} store items · Weight-verified fulfillment`;
  }
}

function initMerchEvents() {
  document.getElementById('merch-category-tabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.merchCategory = btn.getAttribute('data-cat');
    renderMerchStore();
  });

  document.getElementById('merch-grid')?.addEventListener('change', (e) => {
    const select = e.target.closest('[data-variant-select]');
    if (!select) return;
    state.selectedVariants[select.getAttribute('data-variant-select')] = select.value;
  });

  document.getElementById('merch-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add-cart]');
    if (!btn) return;
    const product = state.products.find((p) => p.id === btn.getAttribute('data-add-cart'));
    if (!product || product.stock <= 0) return;

    const variant = state.selectedVariants[product.id] || product.variants[0];
    const existing = state.cart.find((c) => c.productId === product.id && c.variant === variant);
    if (existing) {
      existing.quantity = Math.min(product.stock, existing.quantity + 1);
    } else {
      state.cart.push({productId: product.id, variant, quantity: 1});
    }
    saveJson(CART_KEY, state.cart);
    updateCartBadge();
    btn.textContent = '✓ Added to Bag';
    btn.classList.add('bg-emerald-600', 'text-white');
    btn.classList.remove('bg-zinc-100', 'text-zinc-950');
    window.setTimeout(() => renderMerchStore(), 800);
  });

  document.getElementById('restock-store-btn')?.addEventListener('click', () => {
    state.products = MERCH_CATALOG.map((item) => ({...item}));
    localStorage.removeItem(INVENTORY_KEY);
    renderMerchStore();
  });
}

// ---------------------------------------------------------------------------
// 9. Cart & Dynamic Shipping Drawer
// ---------------------------------------------------------------------------
function updateCartBadge() {
  const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const badge = document.getElementById('nav-cart-count');
  if (badge) badge.textContent = `(${count})`;
}

function renderCartDrawer() {
  const detailed = state.cart
    .map((item) => {
      const product = state.products.find((p) => p.id === item.productId);
      return product ? {item, product} : null;
    })
    .filter(Boolean);

  const count = detailed.reduce((sum, d) => sum + d.item.quantity, 0);
  const subtotal = detailed.reduce((sum, d) => sum + d.product.price * d.item.quantity, 0);
  const totalWeight = detailed.reduce((sum, d) => sum + d.product.weightGrams * d.item.quantity, 0);
  const shipping = calculateDynamicShipping(subtotal, totalWeight, state.shippingZone, state.shippingSpeed);
  const grandTotal = subtotal + shipping.totalShipping;

  document.getElementById('cart-meta-summary').textContent = `${count} items · ${(totalWeight / 1000).toFixed(2)} kg parcel`;
  const body = document.getElementById('cart-body');
  if (!body) return;

  if (state.orderReceipt) {
    body.innerHTML = `
      <div class="rounded-lg border border-emerald-800/70 bg-emerald-950/25 p-6 space-y-4">
        <div class="text-emerald-400 font-semibold text-base">Order Confirmed</div>
        <p class="text-xs text-zinc-300 leading-relaxed">
          Thank you, <strong class="text-zinc-100">${escapeHtml(state.orderReceipt.name)}</strong>. Your Bagdhara shipment is queued via ${escapeHtml(state.orderReceipt.method)}.
        </p>
        <div class="font-mono-tabular text-xs bg-zinc-900 border border-zinc-800 rounded p-3 space-y-1 text-zinc-300">
          <div>Order ID: <span class="text-zinc-100">${escapeHtml(state.orderReceipt.id)}</span></div>
          <div>Total Charged: <span class="text-zinc-100">$${state.orderReceipt.total.toFixed(2)}</span></div>
        </div>
        <button id="cart-done-btn" type="button" class="w-full py-2.5 text-xs font-semibold bg-zinc-100 text-zinc-950 rounded-md hover:bg-white cursor-pointer">
          Return to Store
        </button>
      </div>
    `;
    document.getElementById('cart-done-btn')?.addEventListener('click', () => {
      state.orderReceipt = null;
      document.getElementById('cart-drawer').classList.add('hidden');
    });
    return;
  }

  if (detailed.length === 0) {
    body.innerHTML = `
      <div class="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
        <p class="text-sm font-medium text-zinc-300">Your merchandise bag is empty</p>
        <p class="text-xs text-zinc-500 max-w-xs">
          Add hoodies, t-shirts, denim jackets, Pochish Bochhor vinyl/CDs, or patches to calculate shipping.
        </p>
      </div>
    `;
    return;
  }

  body.innerHTML = `
    <div class="divide-y divide-zinc-800/80">
      ${detailed
        .map(
          ({item, product}) => `
        <div class="py-4 first:pt-0 flex items-start justify-between gap-4">
          <div class="space-y-1 min-w-0">
            <div class="text-sm font-semibold text-zinc-100 leading-snug">${escapeHtml(product.name)}</div>
            <div class="text-xs text-zinc-400 font-mono-tabular">${escapeHtml(item.variant)} · ${product.weightGrams}g each</div>
            <div class="flex items-center gap-2 pt-1.5">
              <button type="button" data-cart-dec="${escapeHtml(product.id)}" data-cart-var="${escapeHtml(item.variant)}" class="w-7 h-7 rounded border border-zinc-800 bg-zinc-950 text-zinc-200 hover:bg-zinc-900 cursor-pointer">-</button>
              <span class="font-mono-tabular text-xs text-zinc-200 w-6 text-center">${item.quantity}</span>
              <button type="button" data-cart-inc="${escapeHtml(product.id)}" data-cart-var="${escapeHtml(item.variant)}" class="w-7 h-7 rounded border border-zinc-800 bg-zinc-950 text-zinc-200 hover:bg-zinc-900 cursor-pointer">+</button>
              <button type="button" data-cart-del="${escapeHtml(product.id)}" data-cart-var="${escapeHtml(item.variant)}" class="ml-2 text-xs text-zinc-500 hover:text-red-400 cursor-pointer">Remove</button>
            </div>
          </div>
          <div class="font-mono-tabular text-sm font-semibold text-zinc-100 shrink-0">
            $${(product.price * item.quantity).toFixed(2)}
          </div>
        </div>
      `
        )
        .join('')}
    </div>

    <div class="rounded-lg border border-zinc-800 bg-zinc-950 p-4 space-y-3">
      <div class="text-xs font-semibold uppercase tracking-wider text-zinc-300">
        Dynamic Shipping Calculator
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label for="shipping-zone-select" class="block text-[11px] text-zinc-400 mb-1">Destination Region</label>
          <select id="shipping-zone-select" class="w-full rounded border border-zinc-800 bg-[#111114] px-2.5 py-2 text-xs text-zinc-200">
            <option value="SA" ${state.shippingZone === 'SA' ? 'selected' : ''}>Bangladesh &amp; South Asia</option>
            <option value="NA" ${state.shippingZone === 'NA' ? 'selected' : ''}>North America</option>
            <option value="EU" ${state.shippingZone === 'EU' ? 'selected' : ''}>Europe &amp; UK</option>
            <option value="ROW" ${state.shippingZone === 'ROW' ? 'selected' : ''}>Rest of World</option>
          </select>
        </div>
        <div>
          <label for="shipping-speed-select" class="block text-[11px] text-zinc-400 mb-1">Courier Tier</label>
          <select id="shipping-speed-select" class="w-full rounded border border-zinc-800 bg-[#111114] px-2.5 py-2 text-xs text-zinc-200">
            <option value="standard" ${state.shippingSpeed === 'standard' ? 'selected' : ''}>Standard Tracked</option>
            <option value="express" ${state.shippingSpeed === 'express' ? 'selected' : ''}>Express Courier</option>
          </select>
        </div>
      </div>

      <div class="text-xs text-zinc-400 space-y-1 pt-2 border-t border-zinc-800/80 font-mono-tabular">
        <div class="flex justify-between"><span>Base Rate (${escapeHtml(shipping.zoneLabel)})</span><span>$${shipping.baseRate.toFixed(2)}</span></div>
        <div class="flex justify-between"><span>Weight Tier (${(totalWeight / 1000).toFixed(2)} kg)</span><span>$${shipping.weightSurcharge.toFixed(2)}</span></div>
        <div class="flex justify-between text-zinc-200"><span>ETA: ${escapeHtml(shipping.estimatedDays)}</span><span>${shipping.freeShippingApplied ? 'FREE STANDARD' : `$${shipping.totalShipping.toFixed(2)}`}</span></div>
      </div>
    </div>

    <form id="checkout-form" class="space-y-4 pt-2 border-t border-zinc-800">
      <div class="text-xs font-semibold uppercase tracking-wider text-zinc-300">
        Encrypted Order Checkout
      </div>
      <input id="checkout-name" type="text" required placeholder="Full Name (e.g. Tariq Rahman)" class="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500" />
      <input id="checkout-email" type="email" required placeholder="Receipt Email" class="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500" />
      <input id="checkout-address" type="text" required placeholder="Street Address, City &amp; Postal Code" class="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500" />
      <div class="grid grid-cols-2 gap-3">
        <input id="checkout-card" type="text" required placeholder="Card •••• 4242" maxlength="19" class="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm font-mono-tabular text-zinc-100 placeholder:text-zinc-500" />
        <input id="checkout-exp" type="text" required placeholder="MM / YY" maxlength="7" class="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm font-mono-tabular text-zinc-100 placeholder:text-zinc-500" />
      </div>

      <div class="space-y-1.5 pt-2 text-xs font-mono-tabular">
        <div class="flex justify-between text-zinc-400"><span>Merchandise Subtotal</span><span>$${subtotal.toFixed(2)}</span></div>
        <div class="flex justify-between text-zinc-400"><span>Calculated Shipping</span><span>$${shipping.totalShipping.toFixed(2)}</span></div>
        <div class="flex justify-between text-base font-semibold text-zinc-50 pt-1.5 border-t border-zinc-800"><span>Total Due</span><span>$${grandTotal.toFixed(2)}</span></div>
      </div>

      <button type="submit" class="w-full py-3 rounded-md bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors cursor-pointer">
        Complete Order — $${grandTotal.toFixed(2)}
      </button>
    </form>
  `;

  body.querySelectorAll('[data-cart-dec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateCartItemQty(btn.getAttribute('data-cart-dec'), btn.getAttribute('data-cart-var'), -1);
    });
  });
  body.querySelectorAll('[data-cart-inc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateCartItemQty(btn.getAttribute('data-cart-inc'), btn.getAttribute('data-cart-var'), 1);
    });
  });
  body.querySelectorAll('[data-cart-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-cart-del');
      const v = btn.getAttribute('data-cart-var');
      state.cart = state.cart.filter((c) => !(c.productId === id && c.variant === v));
      saveJson(CART_KEY, state.cart);
      updateCartBadge();
      renderCartDrawer();
    });
  });

  document.getElementById('shipping-zone-select')?.addEventListener('change', (e) => {
    state.shippingZone = e.target.value;
    renderCartDrawer();
  });
  document.getElementById('shipping-speed-select')?.addEventListener('change', (e) => {
    state.shippingSpeed = e.target.value;
    renderCartDrawer();
  });

  document.getElementById('checkout-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const buyerName = document.getElementById('checkout-name').value.trim();
    if (!buyerName) return;
    state.products = state.products.map((prod) => {
      const ordered = state.cart
        .filter((c) => c.productId === prod.id)
        .reduce((sum, c) => sum + c.quantity, 0);
      return ordered > 0 ? {...prod, stock: Math.max(0, prod.stock - ordered)} : prod;
    });
    saveInventory();
    state.orderReceipt = {
      id: `BGD-${Math.floor(100000 + Math.random() * 900000)}`,
      name: buyerName,
      total: grandTotal,
      method: `${shipping.zoneLabel} · ${shipping.speedLabel}`,
    };
    state.cart = [];
    saveJson(CART_KEY, state.cart);
    updateCartBadge();
    renderMerchStore();
    renderCartDrawer();
  });
}

function updateCartItemQty(productId, variant, delta) {
  const prod = state.products.find((p) => p.id === productId);
  const maxStock = prod ? prod.stock : 99;
  state.cart = state.cart
    .map((item) => {
      if (item.productId !== productId || item.variant !== variant) return item;
      return {...item, quantity: Math.min(maxStock, item.quantity + delta)};
    })
    .filter((item) => item.quantity > 0);
  saveJson(CART_KEY, state.cart);
  updateCartBadge();
  renderCartDrawer();
}

function initCartDrawerEvents() {
  document.getElementById('open-cart-btn')?.addEventListener('click', () => {
    renderCartDrawer();
    document.getElementById('cart-drawer').classList.remove('hidden');
  });
  document.getElementById('close-cart-btn')?.addEventListener('click', () => {
    document.getElementById('cart-drawer').classList.add('hidden');
  });
  document.getElementById('cart-drawer')?.addEventListener('click', (e) => {
    if (e.target.id === 'cart-drawer') {
      document.getElementById('cart-drawer').classList.add('hidden');
    }
  });
}

// ---------------------------------------------------------------------------
// 10. Booking & Contact Form + Mobile Nav
// ---------------------------------------------------------------------------
function initBookingAndNavEvents() {
  document.getElementById('mobile-menu-toggle')?.addEventListener('click', () => {
    const mobileNav = document.getElementById('mobile-nav');
    mobileNav.classList.toggle('hidden');
    mobileNav.classList.toggle('flex');
  });

  document.querySelectorAll('.mobile-nav-link').forEach((link) => {
    link.addEventListener('click', () => {
      const mobileNav = document.getElementById('mobile-nav');
      mobileNav.classList.add('hidden');
      mobileNav.classList.remove('flex');
    });
  });

  document.getElementById('skip-loader-btn')?.addEventListener('click', () => {
    const loader = document.getElementById('heartbeat-loader');
    if (loader) loader.classList.add('hidden');
  });

  document.getElementById('replay-loader-btn')?.addEventListener('click', () => {
    startHeartbeatLoader();
  });

  document.getElementById('copy-booking-phone-btn')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    navigator.clipboard?.writeText('+880 1711-000-420').catch(() => {});
    btn.textContent = 'Copied';
    window.setTimeout(() => {
      btn.textContent = 'Copy';
    }, 1800);
  });

  const setInquiryTab = (type) => {
    state.inquiryType = type;
    const isBooking = type === 'booking';
    document.getElementById('inquiry-tab-booking').className = `px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
      isBooking ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
    }`;
    document.getElementById('inquiry-tab-contact').className = `px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
      !isBooking ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
    }`;
    document.getElementById('booking-form-heading').textContent = isBooking
      ? 'Request Show Booking'
      : 'Send Direct Contact Message';
    document.getElementById('booking-date-field').classList.toggle('hidden', !isBooking);
    document.getElementById('booking-venue-field').classList.toggle('hidden', !isBooking);
  };

  document.getElementById('inquiry-tab-booking')?.addEventListener('click', () => setInquiryTab('booking'));
  document.getElementById('inquiry-tab-contact')?.addEventListener('click', () => setInquiryTab('contact'));

  document.getElementById('booking-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('contact-name').value.trim();
    const email = document.getElementById('contact-email').value.trim();
    if (!name || !email) return;
    const ref = `BGD-${state.inquiryType === 'booking' ? 'SHOW' : 'MSG'}-${Math.floor(1000 + Math.random() * 9000)}`;
    document.getElementById('booking-confirmation-text').textContent =
      `Thank you, ${name}. Management logged your dossier (${ref}) and will reply to ${email} within 24 hours.`;
    document.getElementById('booking-form').classList.add('hidden');
    document.getElementById('booking-confirmation').classList.remove('hidden');
  });

  document.getElementById('reset-booking-form-btn')?.addEventListener('click', () => {
    document.getElementById('booking-form').reset();
    document.getElementById('booking-confirmation').classList.add('hidden');
    document.getElementById('booking-form').classList.remove('hidden');
  });
}

// ---------------------------------------------------------------------------
// Initialize Bagdhara Frontend UI
// ---------------------------------------------------------------------------
function initApp() {
  hydrateAssetUrls();
  startHeartbeatLoader();
  initSliders();
  renderBioAndLineup();
  renderDiscography();
  initDiscographyEvents();
  renderStageReels();
  initReelsEvents();
  startWaveformLoop();
  renderTourSection();
  initTourEvents();
  initGoogleMaps();
  renderFanGallery();
  initFanGalleryEvents();
  renderMerchStore();
  initMerchEvents();
  updateCartBadge();
  initCartDrawerEvents();
  initBookingAndNavEvents();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

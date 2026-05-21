/* ═══════════════════════════════════════════════════
   VideoVault — Main Application JS
   Communicates with FastAPI backend on /api/*
   ═══════════════════════════════════════════════════ */

'use strict';

// ── Config ──────────────────────────────────────────
const API = '';          // same origin; change to http://localhost:8000 for dev
const POLL_MS = 900;     // status polling interval

// ── Site metadata ────────────────────────────────────
const SITES = [
  { name:'YouTube',     icon:'fab fa-youtube',     color:'#ff4444', rx:/youtube\.com|youtu\.be/ },
  { name:'Facebook',    icon:'fab fa-facebook',    color:'#4285f4', rx:/facebook\.com|fb\.watch/ },
  { name:'Instagram',   icon:'fab fa-instagram',   color:'#e1306c', rx:/instagram\.com/ },
  { name:'TikTok',      icon:'fab fa-tiktok',      color:'#00f2ea', rx:/tiktok\.com/ },
  { name:'Twitter/X',   icon:'fab fa-x-twitter',   color:'#e7e9ea', rx:/twitter\.com|x\.com/ },
  { name:'Vimeo',       icon:'fab fa-vimeo-v',     color:'#1ab7ea', rx:/vimeo\.com/ },
  { name:'Dailymotion', icon:'fas fa-play-circle', color:'#0066dc', rx:/dailymotion\.com/ },
  { name:'Twitch',      icon:'fab fa-twitch',      color:'#9146ff', rx:/twitch\.tv/ },
  { name:'Reddit',      icon:'fab fa-reddit',      color:'#ff4500', rx:/reddit\.com/ },
  { name:'LinkedIn',    icon:'fab fa-linkedin',    color:'#0a66c2', rx:/linkedin\.com/ },
  { name:'Pinterest',   icon:'fab fa-pinterest',   color:'#e60023', rx:/pinterest\.com/ },
  { name:'Snapchat',    icon:'fab fa-snapchat',    color:'#fffc00', rx:/snapchat\.com/ },
  { name:'Tumblr',      icon:'fab fa-tumblr',      color:'#36465d', rx:/tumblr\.com/ },
  { name:'WhatsApp',    icon:'fab fa-whatsapp',    color:'#25d366', rx:/whatsapp\.com/ },
  { name:'Telegram',    icon:'fab fa-telegram',    color:'#229ed9', rx:/t\.me|telegram\.me/ },
  { name:'SoundCloud',  icon:'fab fa-soundcloud',  color:'#ff5500', rx:/soundcloud\.com/ },
  { name:'Bilibili',    icon:'fas fa-play',        color:'#00a1d6', rx:/bilibili\.com/ },
  { name:'Rumble',      icon:'fas fa-video',       color:'#85c742', rx:/rumble\.com/ },
  { name:'Likee',       icon:'fas fa-heart',       color:'#ff5f5f', rx:/likee\.video/ },
  { name:'Douyin',      icon:'fas fa-music',       color:'#fe2c55', rx:/douyin\.com/ },
];

// ── State ────────────────────────────────────────────
let currentInfo   = null;   // video info from /api/info
let currentJobId  = null;   // active download job id
let pollTimer     = null;   // setInterval handle for polling
let downloadQueue = [];     // [{id, info, quality, format, audioOnly, audioFmt, status, progress}]
let history       = [];     // saved in localStorage
let scheduledTimer = null;
let selectedQuality = 'best';

// ── DOM refs ─────────────────────────────────────────
const $ = id => document.getElementById(id);

const urlInput     = $('urlInput');
const btnAnalyze   = $('btnAnalyze');
const btnClear     = $('btnClear');
const btnPaste     = $('btnPaste');
const analyzeIcon  = $('analyzeIcon');
const analyzeSpinner=$('analyzeSpinner');
const analyzeLabel = $('analyzeLabel');

const detectedRow  = $('detectedRow');
const detectedText = $('detectedText');
const optionsGrid  = $('optionsGrid');

const videoCard    = $('videoCard');
const videoThumb   = $('videoThumb');
const thumbDuration= $('thumbDuration');
const siteBadge    = $('siteBadge');
const videoTitle   = $('videoTitle');
const videoStats   = $('videoStats');
const qualityChips = $('qualityChips');

const dlCard       = $('dlCard');
const dlFilename   = $('dlFilename');
const dlStatusPill = $('dlStatusPill');
const progressFill = $('progressFill');
const progressBar  = $('progressBar');
const dlPct        = $('dlPct');
const dlSpeed      = $('dlSpeed');
const dlSize       = $('dlSize');
const dlEta        = $('dlEta');
const btnSaveFile  = $('btnSaveFile');
const btnCancelDl  = $('btnCancelDl');

const queueSection = $('queue-section');
const queueList    = $('queueList');
const queueBadge   = $('queueBadge');
const navQueue     = $('navQueue');
const navQueueCount= $('navQueueCount');

const historyContainer = $('historyContainer');
const statTotal    = $('statTotal');
const statSize     = $('statSize');

const scheduleModal= $('scheduleModal');
const schedTime    = $('schedTime');

// ════════════════════════════════════════════════════
//  INIT
// ════════════════════════════════════════════════════
function init() {
  loadHistory();
  loadStats();
  buildMarquee();
  renderHistory();
  applyTheme(localStorage.getItem('vv-theme') || 'dark');

  // Events
  urlInput.addEventListener('input', onUrlInput);
  urlInput.addEventListener('keydown', e => { if (e.key === 'Enter') analyzeURL(); });
  btnAnalyze.addEventListener('click', analyzeURL);
  btnClear.addEventListener('click', clearInput);
  btnPaste.addEventListener('click', pasteURL);
  $('btnCopyUrl').addEventListener('click', copyURL);
  $('btnDownload').addEventListener('click', startDownload);
  $('btnAddQueue').addEventListener('click', addToQueue);
  $('btnSchedule').addEventListener('click', openSchedule);
  $('btnCancelDl').addEventListener('click', cancelDownload);
  $('btnDownloadAll').addEventListener('click', downloadAllQueue);
  $('btnClearQueue').addEventListener('click', clearQueue);
  $('btnClearHistory').addEventListener('click', clearHistory);
  $('themeToggle').addEventListener('click', toggleTheme);
  $('closeSchedule').addEventListener('click', () => closeModal(scheduleModal));
  $('btnCancelSchedule').addEventListener('click', () => closeModal(scheduleModal));
  $('btnConfirmSchedule').addEventListener('click', confirmSchedule);

  scheduleModal.addEventListener('click', e => { if (e.target === scheduleModal) closeModal(scheduleModal); });

  // Health check
  checkHealth();

  toast('مرحباً بك في VideoVault ⚡', 'الصق رابط الفيديو وابدأ التحميل فوراً', 'info');
}

// ════════════════════════════════════════════════════
//  HEALTH CHECK
// ════════════════════════════════════════════════════
async function checkHealth() {
  try {
    const res = await fetch(`${API}/api/health`);
    if (!res.ok) throw new Error();
    const data = await res.json();
    console.log(`✅ VideoVault API v${data.version} — yt-dlp ${data.yt_dlp}`);
  } catch {
    toast('تحذير', 'تعذّر الاتصال بالخادم — تأكد من تشغيل الـ Backend', 'warning');
  }
}

// ════════════════════════════════════════════════════
//  URL INPUT HANDLING
// ════════════════════════════════════════════════════
function onUrlInput() {
  const url = urlInput.value.trim();
  btnClear.style.display = url ? 'flex' : 'none';

  if (url.startsWith('http')) {
    const site = detectSite(url);
    detectedText.innerHTML = site
      ? `<i class="${site.icon}" style="color:${site.color}"></i>&nbsp; تم الكشف: <strong>${site.name}</strong>`
      : `<i class="fas fa-globe"></i>&nbsp; موقع مخصص`;
    detectedRow.hidden = false;
  } else {
    detectedRow.hidden = true;
  }
}

function clearInput() {
  urlInput.value = '';
  btnClear.style.display = 'none';
  detectedRow.hidden = true;
  optionsGrid.hidden = true;
  videoCard.hidden = true;
  dlCard.hidden = true;
  currentInfo = null;
  stopPolling();
}

async function pasteURL() {
  try {
    const text = await navigator.clipboard.readText();
    if (text.startsWith('http')) {
      urlInput.value = text;
      onUrlInput();
      toast('تم اللصق', 'تم لصق الرابط بنجاح', 'success');
    } else {
      toast('تنبيه', 'لم يُعثر على رابط في الحافظة', 'warning');
    }
  } catch {
    toast('تنبيه', 'الرجاء لصق الرابط يدوياً في الحقل', 'warning');
  }
}

function copyURL() {
  const url = urlInput.value.trim();
  if (!url) return;
  navigator.clipboard.writeText(url)
    .then(() => toast('تم النسخ', 'تم نسخ الرابط للحافظة', 'success'))
    .catch(() => toast('خطأ', 'تعذّر النسخ', 'error'));
}

function detectSite(url) {
  return SITES.find(s => s.rx.test(url)) || null;
}

// ════════════════════════════════════════════════════
//  ANALYZE URL  →  POST /api/info
// ════════════════════════════════════════════════════
async function analyzeURL() {
  const url = urlInput.value.trim();
  if (!url) { toast('تنبيه', 'الرجاء إدخال رابط الفيديو', 'warning'); return; }
  if (!url.startsWith('http')) { toast('خطأ', 'رابط غير صالح — يجب أن يبدأ بـ http', 'error'); return; }

  setAnalyzeLoading(true);

  try {
    const res = await fetch(`${API}/api/info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `HTTP ${res.status}`);
    }

    currentInfo = await res.json();
    renderVideoCard(currentInfo);
    optionsGrid.hidden = false;
    videoCard.hidden = false;
    videoCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    toast('✅ تم التحليل', currentInfo.title.substring(0, 55) + '…', 'success');

  } catch (err) {
    toast('فشل التحليل', err.message || 'تعذّر جلب معلومات الفيديو', 'error');
  } finally {
    setAnalyzeLoading(false);
  }
}

function setAnalyzeLoading(on) {
  btnAnalyze.disabled = on;
  analyzeIcon.style.display    = on ? 'none'   : 'inline-block';
  analyzeSpinner.style.display = on ? 'inline-block' : 'none';
  analyzeLabel.textContent     = on ? 'جاري التحليل…' : 'تحليل';
}

// ════════════════════════════════════════════════════
//  RENDER VIDEO CARD
// ════════════════════════════════════════════════════
function renderVideoCard(info) {
  // Thumbnail
  videoThumb.src = info.thumbnail || 'https://picsum.photos/seed/vv/640/360';
  videoThumb.onerror = () => { videoThumb.src = 'https://picsum.photos/seed/vv/640/360'; };
  thumbDuration.textContent = info.duration || '—';

  // Site badge
  const site = detectSite(info.webpage_url || urlInput.value);
  siteBadge.innerHTML = site
    ? `<i class="${site.icon}"></i> ${site.name}`
    : `<i class="fas fa-globe"></i> ${info.site || 'Unknown'}`;
  const sc = site?.color || '#94a3b8';
  siteBadge.style.cssText = `background:${hex2rgba(sc,.14)};color:${sc};border:1px solid ${hex2rgba(sc,.3)}`;

  // Title
  videoTitle.textContent = info.title;

  // Stats
  videoStats.innerHTML = [
    info.view_count !== '—' ? `<div class="video-stat"><i class="fas fa-eye"></i>${info.view_count} مشاهدة</div>` : '',
    `<div class="video-stat"><i class="fas fa-user"></i>${info.channel}</div>`,
    info.estimated_size !== '—' ? `<div class="video-stat"><i class="fas fa-hdd"></i>~${info.estimated_size}</div>` : '',
    info.like_count !== '—' ? `<div class="video-stat"><i class="fas fa-thumbs-up"></i>${info.like_count}</div>` : '',
    info.is_playlist ? `<div class="video-stat"><i class="fas fa-list"></i>${info.playlist_count || '?'} فيديو</div>` : '',
  ].join('');

  // Quality chips
  selectedQuality = 'best';
  qualityChips.innerHTML = info.qualities.map((q, i) => {
    const cls = q === '4K' ? 'uhd' : (q === '2K' || q === '1080p') ? 'hd' : '';
    return `<button class="q-chip ${cls} ${i === 0 ? 'active' : ''}"
      onclick="selectQuality(this,'${q}')">${q}</button>`;
  }).join('');
}

function selectQuality(el, q) {
  document.querySelectorAll('.q-chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  selectedQuality = q;
}

// ════════════════════════════════════════════════════
//  START DOWNLOAD  →  POST /api/download  → poll /api/status/:id
// ════════════════════════════════════════════════════
async function startDownload() {
  if (!currentInfo) return;

  const audioFmt  = $('selAudio').value;
  const audioOnly = !!audioFmt;
  const payload = {
    url:          urlInput.value.trim(),
    quality:      $('selQuality').value,
    format:       $('selFormat').value,
    audio_only:   audioOnly,
    audio_format: audioFmt || 'mp3',
    playlist:     $('selMode').value === 'playlist',
  };

  try {
    const res = await fetch(`${API}/api/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error((await res.json()).detail);
    const { job_id } = await res.json();
    currentJobId = job_id;
    showDlCard('جاري التحضير…', 'queued');
    dlCard.hidden = false;
    dlCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    startPolling(job_id);
    toast('بدأ التحميل', currentInfo.title.substring(0, 45) + '…', 'info');
  } catch (err) {
    toast('خطأ', err.message || 'فشل بدء التحميل', 'error');
  }
}

function showDlCard(name, status) {
  dlFilename.textContent = name;
  setDlStatus(status);
  setProgress(0);
  btnSaveFile.style.display = 'none';
  dlCard.hidden = false;
}

function setDlStatus(status) {
  const labels = { queued:'في الانتظار', downloading:'جاري التحميل', processing:'معالجة…', done:'مكتمل ✓', error:'خطأ' };
  dlStatusPill.textContent  = labels[status] || status;
  dlStatusPill.className    = `status-pill ${status}`;
}

function setProgress(pct) {
  progressFill.style.width = pct + '%';
  progressBar.setAttribute('aria-valuenow', pct);
  dlPct.textContent = pct + '%';
}

// ── Polling ──────────────────────────────────────────
function startPolling(jobId) {
  stopPolling();
  pollTimer = setInterval(() => pollStatus(jobId), POLL_MS);
}

function stopPolling() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

async function pollStatus(jobId) {
  try {
    const res = await fetch(`${API}/api/status/${jobId}`);
    if (!res.ok) return;
    const job = await res.json();
    updateDlCard(job);

    if (job.status === 'done' || job.status === 'error') {
      stopPolling();
      if (job.status === 'done') onDownloadDone(job);
      else toast('خطأ في التحميل', job.error || 'حدث خطأ غير متوقع', 'error');
    }
  } catch { /* network hiccup — keep polling */ }
}

function updateDlCard(job) {
  if (job.filename) dlFilename.textContent = job.filename;
  setDlStatus(job.status);
  setProgress(job.progress || 0);
  dlSpeed.textContent = job.speed  || '—';
  dlSize.textContent  = `${job.downloaded || '0 B'} / ${job.total || '—'}`;
  dlEta.textContent   = job.eta    || '—';
}

function onDownloadDone(job) {
  setProgress(100);
  dlSpeed.textContent = '—';
  dlEta.textContent   = '—';
  btnSaveFile.style.display = 'flex';
  btnSaveFile.onclick = () => triggerFileSave(job.id);
  toast('🎉 اكتمل التحميل', job.filename || 'تم التحميل بنجاح', 'success');
  saveHistory(currentInfo, job);
  updateStats(job);
  updateQueueItemDone(job.id);
}

function triggerFileSave(jobId) {
  window.location.href = `${API}/api/file/${jobId}`;
}

async function cancelDownload() {
  if (currentJobId) {
    await fetch(`${API}/api/job/${currentJobId}`, { method: 'DELETE' }).catch(() => {});
    stopPolling();
    currentJobId = null;
  }
  dlCard.hidden = true;
  toast('إلغاء', 'تم إلغاء التحميل', 'warning');
}

// ════════════════════════════════════════════════════
//  DOWNLOAD QUEUE
// ════════════════════════════════════════════════════
function addToQueue() {
  if (!currentInfo) return;

  const audioFmt  = $('selAudio').value;
  const audioOnly = !!audioFmt;

  const item = {
    id:        Date.now(),
    jobId:     null,
    info:      currentInfo,
    url:       urlInput.value.trim(),
    quality:   $('selQuality').value,
    format:    $('selFormat').value,
    audioOnly,
    audioFmt:  audioFmt || 'mp3',
    playlist:  $('selMode').value === 'playlist',
    status:    'waiting',
    progress:  0,
  };
  downloadQueue.push(item);
  renderQueue();
  toast('تمت الإضافة', `${currentInfo.title.substring(0,40)}… أُضيف للقائمة`, 'info');
}

function renderQueue() {
  const count = downloadQueue.length;
  queueBadge.textContent   = count;
  navQueueCount.textContent = count;
  queueSection.hidden       = count === 0;
  navQueue.style.display    = count > 0 ? 'flex' : 'none';

  queueList.innerHTML = downloadQueue.map(item => `
    <li class="queue-item" id="qi-${item.id}">
      <img class="qi-thumb"
        src="${item.info.thumbnail || ''}"
        onerror="this.src='https://picsum.photos/seed/${item.id}/120/80'"
        alt="" loading="lazy" />
      <div class="qi-info">
        <div class="qi-title">${escHtml(item.info.title)}</div>
        <div class="qi-meta">
          <span><i class="fas fa-film" style="font-size:10px"></i> ${item.quality}</span>
          <span><i class="fas fa-file" style="font-size:10px"></i> ${item.audioOnly ? item.audioFmt.toUpperCase() : item.format.toUpperCase()}</span>
          <span>${statusLabel(item.status)}</span>
        </div>
      </div>
      <div class="qi-progress">
        <div class="mini-bar"><div class="mini-fill" style="width:${item.progress}%"></div></div>
        <span class="mini-pct">${item.progress}%</span>
      </div>
      <div class="qi-status ${item.status}">
        <i class="${statusIcon(item.status)}"></i>
      </div>
      <button class="qi-remove" onclick="removeQueueItem(${item.id})" aria-label="حذف">
        <i class="fas fa-times"></i>
      </button>
    </li>
  `).join('');
}

function removeQueueItem(id) {
  downloadQueue = downloadQueue.filter(i => i.id !== id);
  renderQueue();
}

function clearQueue() {
  downloadQueue = [];
  renderQueue();
  toast('تم المسح', 'تم مسح قائمة التحميل', 'info');
}

async function downloadAllQueue() {
  const waiting = downloadQueue.filter(i => i.status === 'waiting');
  if (!waiting.length) { toast('تنبيه', 'لا توجد عناصر في الانتظار', 'warning'); return; }

  toast('بدأ التحميل', `جاري تحميل ${waiting.length} عنصر…`, 'info');
  for (const item of waiting) {
    item.status = 'active';
    renderQueue();
    try {
      const res = await fetch(`${API}/api/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: item.url, quality: item.quality,
          format: item.format, audio_only: item.audioOnly,
          audio_format: item.audioFmt, playlist: item.playlist,
        }),
      });
      if (!res.ok) throw new Error();
      const { job_id } = await res.json();
      item.jobId = job_id;
      pollQueueItem(item);
    } catch {
      item.status = 'error';
      renderQueue();
    }
  }
}

function pollQueueItem(item) {
  const t = setInterval(async () => {
    try {
      const res = await fetch(`${API}/api/status/${item.jobId}`);
      if (!res.ok) return;
      const job = await res.json();
      item.progress = job.progress || 0;
      item.status   = job.status === 'done' ? 'done' : job.status === 'error' ? 'error' : 'active';

      // Update mini bar in DOM without full re-render
      const row = document.getElementById(`qi-${item.id}`);
      if (row) {
        row.querySelector('.mini-fill').style.width = item.progress + '%';
        row.querySelector('.mini-pct').textContent  = item.progress + '%';
        const si = row.querySelector('.qi-status');
        si.className = `qi-status ${item.status}`;
        si.innerHTML = `<i class="${statusIcon(item.status)}"></i>`;
      }

      if (job.status === 'done' || job.status === 'error') {
        clearInterval(t);
        renderQueue();
        if (job.status === 'done') {
          saveHistory(item.info, job);
          updateStats(job);
          toast('✅ اكتمل', item.info.title.substring(0,40) + '…', 'success');
        }
      }
    } catch { clearInterval(t); }
  }, POLL_MS);
}

function updateQueueItemDone(jobId) {
  const item = downloadQueue.find(i => i.jobId === jobId);
  if (item) { item.status = 'done'; item.progress = 100; renderQueue(); }
}

function statusLabel(s) { return { waiting:'انتظار', active:'جاري', done:'مكتمل', error:'خطأ' }[s] || s; }
function statusIcon(s)  { return { waiting:'fas fa-clock', active:'fas fa-circle-notch fa-spin', done:'fas fa-check', error:'fas fa-exclamation' }[s] || 'fas fa-clock'; }

// ════════════════════════════════════════════════════
//  SCHEDULE
// ════════════════════════════════════════════════════
function openSchedule() {
  if (!currentInfo) return;
  const now = new Date(Date.now() + 30 * 60 * 1000);
  schedTime.value = now.toISOString().slice(0, 16);
  openModal(scheduleModal);
}

function confirmSchedule() {
  if (!schedTime.value) { toast('تنبيه', 'الرجاء تحديد وقت', 'warning'); return; }
  const when  = new Date(schedTime.value);
  const delay = when - Date.now();
  if (delay <= 0) { toast('خطأ', 'الوقت المحدد في الماضي', 'error'); return; }

  if (scheduledTimer) clearTimeout(scheduledTimer);
  scheduledTimer = setTimeout(() => {
    toast('⏰ تحميل مجدول', 'بدأ التحميل المجدول…', 'info');
    startDownload();
  }, delay);

  closeModal(scheduleModal);
  toast('📅 مجدول', `سيبدأ في ${when.toLocaleTimeString('ar-EG')}`, 'success');
}

// ════════════════════════════════════════════════════
//  HISTORY
// ════════════════════════════════════════════════════
function saveHistory(info, job) {
  if (!info) return;
  const entry = {
    id:       job.id || Date.now(),
    title:    info.title,
    thumb:    info.thumbnail,
    site:     info.site || 'Unknown',
    filename: job.filename,
    size:     job.file_size || '—',
    url:      urlInput.value.trim(),
    date:     new Date().toLocaleString('ar-EG'),
  };
  history.unshift(entry);
  if (history.length > 60) history = history.slice(0, 60);
  localStorage.setItem('vv-history', JSON.stringify(history));
  renderHistory();
}

function loadHistory() {
  try { history = JSON.parse(localStorage.getItem('vv-history') || '[]'); }
  catch { history = []; }
}

function renderHistory() {
  if (!history.length) {
    historyContainer.innerHTML = `
      <div class="history-empty">
        <i class="fas fa-film"></i>
        <p>لا يوجد سجل تحميلات بعد.<br>حمّل أول فيديو!</p>
      </div>`;
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'history-grid';
  grid.innerHTML = history.map(e => `
    <div class="history-card" onclick="redownload('${escAttr(e.url)}')" title="${escAttr(e.title)}">
      <img src="${escAttr(e.thumb || '')}" onerror="this.src='https://picsum.photos/seed/${e.id}/300/200'" alt="" loading="lazy" />
      <div class="hc-info">
        <div class="hc-title">${escHtml(e.title)}</div>
        <div class="hc-meta">
          <span>${escHtml(e.site)}</span>
          <span style="font-family:'Space Mono',monospace">${escHtml(e.size)}</span>
        </div>
        <div class="hc-date">${escHtml(e.date)}</div>
      </div>
    </div>
  `).join('');
  historyContainer.innerHTML = '';
  historyContainer.appendChild(grid);
}

function clearHistory() {
  if (!history.length) return;
  history = [];
  localStorage.removeItem('vv-history');
  renderHistory();
  toast('تم المسح', 'تم مسح سجل التحميلات', 'info');
}

function redownload(url) {
  urlInput.value = url;
  onUrlInput();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(analyzeURL, 400);
}

// ════════════════════════════════════════════════════
//  STATS
// ════════════════════════════════════════════════════
function loadStats() {
  const s = getStats();
  statTotal.textContent = s.total;
  statSize.textContent  = fmtBytes(s.bytes);
}

function updateStats(job) {
  const s = getStats();
  s.total++;
  // rough byte count from size string
  const match = (job.file_size || '').match(/([\d.]+)\s*(B|KB|MB|GB)/);
  if (match) {
    const units = { B:1, KB:1024, MB:1048576, GB:1073741824 };
    s.bytes += parseFloat(match[1]) * (units[match[2]] || 1);
  }
  localStorage.setItem('vv-stats', JSON.stringify(s));
  loadStats();
}

function getStats() {
  try { return JSON.parse(localStorage.getItem('vv-stats') || '{"total":0,"bytes":0}'); }
  catch { return { total:0, bytes:0 }; }
}

function fmtBytes(b) {
  if (b < 1024) return b.toFixed(0) + ' B';
  if (b < 1048576) return (b/1024).toFixed(1) + ' KB';
  if (b < 1073741824) return (b/1048576).toFixed(1) + ' MB';
  return (b/1073741824).toFixed(2) + ' GB';
}

// ════════════════════════════════════════════════════
//  MARQUEE
// ════════════════════════════════════════════════════
function buildMarquee() {
  const pills = [
    ...SITES,
    { name:'Likee', icon:'fas fa-heart', color:'#ff5f5f' },
    { name:'Odysee', icon:'fas fa-play', color:'#e73446' },
    { name:'Peertube', icon:'fas fa-server', color:'#f2690d' },
  ];
  const html = pills.map(s =>
    `<div class="site-pill" style="color:${s.color};border-color:${hex2rgba(s.color,.22)}">
       <i class="${s.icon}"></i>${s.name}
     </div>`
  ).join('');
  $('marqueeTrack').innerHTML = html + html; // duplicate for seamless loop
}

// ════════════════════════════════════════════════════
//  THEME
// ════════════════════════════════════════════════════
function toggleTheme() {
  const current = document.body.dataset.theme;
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

function applyTheme(theme) {
  document.body.dataset.theme = theme;
  $('themeIcon').className = theme === 'dark' ? 'fas fa-moon' : 'fas fa-sun';
  localStorage.setItem('vv-theme', theme);
}

// ════════════════════════════════════════════════════
//  MODAL HELPERS
// ════════════════════════════════════════════════════
function openModal(el)  { el.hidden = false; }
function closeModal(el) { el.hidden = true; }

// ════════════════════════════════════════════════════
//  TOAST SYSTEM
// ════════════════════════════════════════════════════
const TOAST_ICONS = { success:'fas fa-check', error:'fas fa-times', info:'fas fa-info', warning:'fas fa-exclamation-triangle' };

function toast(title, msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <div class="toast-ico"><i class="${TOAST_ICONS[type]}"></i></div>
    <div class="toast-body">
      <div class="toast-title">${escHtml(title)}</div>
      <div class="toast-msg">${escHtml(msg)}</div>
    </div>
    <button class="toast-x" aria-label="إغلاق"><i class="fas fa-times"></i></button>
  `;
  el.querySelector('.toast-x').addEventListener('click', () => dismissToast(el));
  $('toastContainer').appendChild(el);
  setTimeout(() => dismissToast(el), 5000);
}

function dismissToast(el) {
  if (!el.parentElement) return;
  el.classList.add('removing');
  setTimeout(() => el.remove(), 300);
}

// ════════════════════════════════════════════════════
//  UTILS
// ════════════════════════════════════════════════════
function hex2rgba(hex, alpha) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c+c).join('');
  const [r,g,b] = [0,2,4].map(i => parseInt(hex.slice(i,i+2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
}

function escHtml(str = '') {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function escAttr(str = '') {
  return String(str).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ════════════════════════════════════════════════════
//  BOOTSTRAP
// ════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', init);

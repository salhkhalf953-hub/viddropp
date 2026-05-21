# ⚡ VideoVault — محمّل الفيديوهات الاحترافي

مشروع كامل لتحميل الفيديوهات من أكثر من 50 موقعاً مدعوم بـ **yt-dlp** و **FastAPI**.

---

## 📁 هيكل المشروع

```
videovault/
├── backend/
│   ├── main.py              # FastAPI application + كل الـ API routes
│   └── requirements.txt     # Python dependencies
├── frontend/
│   ├── index.html           # الصفحة الرئيسية
│   └── static/
│       ├── css/style.css    # كامل التصميم (Glassmorphism + Dark/Light)
│       └── js/app.js        # كامل منطق الواجهة + التواصل مع API
├── downloads/               # الملفات المحمّلة (تُنشأ تلقائياً)
├── Dockerfile
├── docker-compose.yml
└── README.md
```

---

## 🚀 التشغيل السريع

### الطريقة 1: Docker (موصى به)

```bash
# 1. بناء وتشغيل
docker-compose up --build

# 2. افتح المتصفح على
http://localhost:8000
```

### الطريقة 2: يدوي (بدون Docker)

**المتطلبات:** Python 3.11+، ffmpeg

```bash
# 1. تثبيت ffmpeg
# Ubuntu/Debian:
sudo apt install ffmpeg

# macOS:
brew install ffmpeg

# Windows:
# حمّل من https://ffmpeg.org/download.html وأضفه لـ PATH

# 2. تثبيت Python packages
cd backend
pip install -r requirements.txt

# 3. تشغيل الخادم (من مجلد videovault/)
cd ..
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload

# 4. افتح المتصفح
http://localhost:8000
```

---

## 🌐 المواقع المدعومة

| الموقع | الدعم |
|--------|-------|
| YouTube | ✅ فيديو + صوت + Shorts + Playlists |
| Facebook | ✅ فيديوهات عامة |
| Instagram | ✅ Reels + Posts |
| TikTok | ✅ فيديوهات |
| Twitter/X | ✅ فيديوهات |
| Vimeo | ✅ جودة عالية |
| Dailymotion | ✅ |
| Twitch | ✅ VODs + Clips |
| Reddit | ✅ |
| LinkedIn | ✅ |
| SoundCloud | ✅ صوت |
| Bilibili | ✅ |
| Rumble | ✅ |
| + 1000 موقع آخر | ✅ مدعوم بـ yt-dlp |

---

## 📡 API Endpoints

| Method | Endpoint | الوصف |
|--------|----------|-------|
| GET | `/api/health` | فحص حالة الخادم |
| POST | `/api/info` | جلب معلومات الفيديو |
| POST | `/api/download` | بدء تحميل جديد |
| GET | `/api/status/{job_id}` | حالة التحميل |
| GET | `/api/file/{job_id}` | تنزيل الملف |
| DELETE | `/api/job/{job_id}` | حذف تحميل |
| GET | `/api/jobs` | كل التحميلات |
| DELETE | `/api/jobs` | مسح المكتمل |

**توثيق Swagger التفاعلي:** `http://localhost:8000/docs`

---

## 🎛️ الجودات المدعومة

`144p · 360p · 480p · 720p · 1080p · 2K · 4K`

## 🎵 صيغ الصوت

`MP3 · M4A · WAV · AAC · FLAC · OGG`

## 🎬 صيغ الفيديو

`MP4 · MKV · WebM · AVI · MOV · 3GP`

---

## ⚙️ المتغيرات البيئية

| المتغير | القيمة الافتراضية | الوصف |
|---------|-------------------|-------|
| `DOWNLOADS_DIR` | `./downloads` | مجلد حفظ الملفات |

---

## 🔧 للتطوير

```bash
# تشغيل مع إعادة التحميل التلقائي
uvicorn backend.main:app --reload --port 8000

# لفتح الـ API docs
open http://localhost:8000/docs

# لتحديث yt-dlp (مهم جداً)
pip install -U yt-dlp
```

---

## ⚠️ إخلاء مسؤولية

هذا المشروع مخصص **للأغراض التعليمية والشخصية فقط**. يُرجى:
- احترام حقوق الملكية الفكرية
- عدم توزيع المحتوى المحمي بحقوق النشر
- الالتزام بشروط استخدام كل موقع
- الالتزام بالقوانين المحلية المعمول بها

المطور مسؤول مسؤولية كاملة عن طريقة استخدامه للبرنامج.

---

## 📦 التقنيات المستخدمة

- **Backend:** Python 3.12 · FastAPI · yt-dlp · uvicorn
- **Frontend:** HTML5 · CSS3 (Glassmorphism) · Vanilla JS (ES2022)
- **Infrastructure:** Docker · docker-compose
- **Icons:** Font Awesome 6
- **Fonts:** Cairo (عربي) · Space Mono

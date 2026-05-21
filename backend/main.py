import asyncio
import os
import re
import uuid
import json
import shutil
from pathlib import Path
from typing import Optional
from datetime import datetime

import yt_dlp
from fastapi import FastAPI, HTTPException, BackgroundTasks, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

# ─────────────────────────────────────────────
#  App setup
# ─────────────────────────────────────────────
app = FastAPI(
    title="VideoVault API",
    description="Professional video downloader powered by yt-dlp",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DOWNLOADS_DIR = Path(os.getenv("DOWNLOADS_DIR", "./downloads"))
DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)

# In-memory job store (use Redis in production)
jobs: dict[str, dict] = {}


# ─────────────────────────────────────────────
#  Schemas
# ─────────────────────────────────────────────
class InfoRequest(BaseModel):
    url: str

class DownloadRequest(BaseModel):
    url: str
    quality: str = "best"          # best | 4k | 2k | 1080 | 720 | 480 | 360 | 144
    format: str = "mp4"            # mp4 | mkv | webm | avi | mov | 3gp
    audio_only: bool = False
    audio_format: str = "mp3"      # mp3 | m4a | wav | aac | flac | ogg
    playlist: bool = False


# ─────────────────────────────────────────────
#  Helpers
# ─────────────────────────────────────────────
def quality_to_format_string(quality: str, fmt: str, audio_only: bool, audio_fmt: str) -> dict:
    if audio_only:
        return {
            "format": "bestaudio/best",
            "postprocessors": [{
                "key": "FFmpegExtractAudio",
                "preferredcodec": audio_fmt,
                "preferredquality": "320" if audio_fmt == "mp3" else "0",
            }],
        }

    height_map = {
        "best": None,
        "4k":   2160,
        "2k":   1440,
        "1080": 1080,
        "720":  720,
        "480":  480,
        "360":  360,
        "144":  144,
    }
    h = height_map.get(quality)

    if h:
        # كل السلسلة محصورة داخل height <= h
        fmt_str = (
            f"bestvideo[vcodec^=avc1][height<={h}]+bestaudio[acodec^=mp4a]/"
            f"bestvideo[vcodec^=avc1][height<={h}]+bestaudio/"
            f"bestvideo[height<={h}]+bestaudio[acodec^=mp4a]/"
            f"bestvideo[height<={h}]+bestaudio/"
            f"best[height<={h}]"
        )
    else:
        # best = من غير قيود
        fmt_str = (
            "bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/"
            "bestvideo[vcodec^=avc1]+bestaudio/"
            "bestvideo+bestaudio/best"
        )

    output_fmt = fmt if fmt in ("mp4", "mkv", "avi", "mov", "webm", "3gp") else "mp4"

    opts = {
        "format": fmt_str,
        "merge_output_format": output_fmt,
        "postprocessors": [],
    }

    if fmt == "mp4":
        opts["postprocessor_args"] = {
            "ffmpeg": [
                "-c:v", "libx264",
                "-c:a", "aac",
                "-movflags", "+faststart",
                "-preset", "fast",
            ]
        }
    elif fmt in ("mkv", "avi", "mov", "3gp"):
        opts["postprocessors"].append({
            "key": "FFmpegVideoConvertor",
            "preferedformat": fmt,
        })

    return opts


def sanitize(name: str) -> str:
    return re.sub(r'[\\/*?:"<>|]', "_", name)[:80]


def format_duration(seconds: Optional[int]) -> str:
    if not seconds:
        return "—"
    h, r = divmod(int(seconds), 3600)
    m, s = divmod(r, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def format_size(bytes_val: Optional[int]) -> str:
    if not bytes_val:
        return "—"
    for unit in ("B", "KB", "MB", "GB"):
        if bytes_val < 1024:
            return f"{bytes_val:.1f} {unit}"
        bytes_val /= 1024
    return f"{bytes_val:.1f} TB"


def detect_site(url: str) -> str:
    patterns = {
        "YouTube": r"youtube\.com|youtu\.be",
        "Facebook": r"facebook\.com|fb\.watch",
        "Instagram": r"instagram\.com",
        "TikTok": r"tiktok\.com",
        "Twitter/X": r"twitter\.com|x\.com",
        "Vimeo": r"vimeo\.com",
        "Dailymotion": r"dailymotion\.com",
        "Twitch": r"twitch\.tv",
        "Reddit": r"reddit\.com",
        "LinkedIn": r"linkedin\.com",
        "Pinterest": r"pinterest\.com",
        "Snapchat": r"snapchat\.com",
        "Tumblr": r"tumblr\.com",
        "SoundCloud": r"soundcloud\.com",
        "Bilibili": r"bilibili\.com",
        "Rumble": r"rumble\.com",
        "Telegram": r"t\.me|telegram\.me",
    }
    for site, pattern in patterns.items():
        if re.search(pattern, url, re.I):
            return site
    return "Unknown"


# ─────────────────────────────────────────────
#  Progress hook (updates jobs dict)
# ─────────────────────────────────────────────
def make_progress_hook(job_id: str):
    def hook(d):
        job = jobs.get(job_id)
        if not job:
            return

        if d["status"] == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 1
            downloaded = d.get("downloaded_bytes", 0)
            speed = d.get("speed") or 0
            eta = d.get("eta") or 0
            pct = min(int(downloaded / total * 100), 99)

            job.update({
                "status": "downloading",
                "progress": pct,
                "speed": format_size(int(speed)) + "/s" if speed else "—",
                "eta": f"{eta}s" if eta else "—",
                "downloaded": format_size(downloaded),
                "total": format_size(total),
            })

        elif d["status"] == "finished":
            job.update({
                "status": "processing",
                "progress": 99,
                "speed": "—",
                "eta": "—",
            })

        elif d["status"] == "error":
            job.update({"status": "error", "error": str(d.get("error", "Unknown error"))})

    return hook


# ─────────────────────────────────────────────
#  Background download task
# ─────────────────────────────────────────────
def run_download(job_id: str, url: str, quality: str, fmt: str,
                 audio_only: bool, audio_fmt: str, playlist: bool):
    job = jobs[job_id]
    out_dir = DOWNLOADS_DIR / job_id
    out_dir.mkdir(parents=True, exist_ok=True)

    extra = quality_to_format_string(quality, fmt, audio_only, audio_fmt)

    ydl_opts = {
        "outtmpl": str(out_dir / "%(title)s.%(ext)s"),
        "noplaylist": not playlist,
        "quiet": True,
        "no_warnings": True,
        "progress_hooks": [make_progress_hook(job_id)],
        "http_headers": {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
            )
        },
        **extra,
    }

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.download([url])

        # Collect output files
        files = list(out_dir.glob("*"))
        if not files:
            raise RuntimeError("No file downloaded")

        file_path = files[0]
        job.update({
            "status": "done",
            "progress": 100,
            "filename": file_path.name,
            "file_path": str(file_path),
            "file_size": format_size(file_path.stat().st_size),
            "completed_at": datetime.now().isoformat(),
        })

    except Exception as e:
        jobs[job_id].update({"status": "error", "error": str(e), "progress": 0})


# ─────────────────────────────────────────────
#  API Routes
# ─────────────────────────────────────────────

@app.get("/api/health")
def health():
    return {"status": "ok", "version": "2.0.0", "yt_dlp": yt_dlp.version.__version__}


@app.post("/api/info")
def get_info(req: InfoRequest):
    """Fetch video metadata without downloading."""
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "extract_flat": False,
        "http_headers": {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
            )
        },
    }

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(req.url, download=False)
    except yt_dlp.utils.DownloadError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    # Extract available formats / qualities
    formats = info.get("formats", [])
    available_heights = sorted(
        {f.get("height") for f in formats if f.get("height") and f.get("vcodec") != "none"},
        reverse=True,
    )
    quality_labels = []
    for h in available_heights:
        if h >= 2160:
            quality_labels.append("4K")
        elif h >= 1440:
            quality_labels.append("2K")
        elif h >= 1080:
            quality_labels.append("1080p")
        elif h >= 720:
            quality_labels.append("720p")
        elif h >= 480:
            quality_labels.append("480p")
        elif h >= 360:
            quality_labels.append("360p")
        else:
            quality_labels.append(f"{h}p")
    quality_labels = list(dict.fromkeys(quality_labels))  # dedupe

    # Thumbnail: prefer highest-res
    thumbnails = info.get("thumbnails", [])
    thumbnail = info.get("thumbnail") or (thumbnails[-1]["url"] if thumbnails else None)

    # Filesize estimate from best format
    best_fmt = next(
        (f for f in reversed(formats) if f.get("filesize")),
        None,
    )

    return {
        "title": info.get("title", "Unknown"),
        "channel": info.get("uploader") or info.get("channel") or "—",
        "duration": format_duration(info.get("duration")),
        "duration_raw": info.get("duration"),
        "view_count": f"{info.get('view_count', 0):,}" if info.get("view_count") else "—",
        "like_count": f"{info.get('like_count', 0):,}" if info.get("like_count") else "—",
        "thumbnail": thumbnail,
        "site": detect_site(req.url),
        "webpage_url": info.get("webpage_url", req.url),
        "is_live": info.get("is_live", False),
        "qualities": quality_labels or ["360p", "720p", "1080p"],
        "estimated_size": format_size(best_fmt["filesize"]) if best_fmt else "—",
        "description": (info.get("description") or "")[:300],
        "upload_date": info.get("upload_date", ""),
        "is_playlist": info.get("_type") == "playlist",
        "playlist_count": info.get("playlist_count"),
    }


@app.post("/api/download")
def start_download(req: DownloadRequest, background_tasks: BackgroundTasks):
    """Enqueue a download job and return job_id."""
    job_id = str(uuid.uuid4())
    jobs[job_id] = {
        "id": job_id,
        "url": req.url,
        "status": "queued",
        "progress": 0,
        "speed": "—",
        "eta": "—",
        "downloaded": "0 B",
        "total": "—",
        "filename": None,
        "file_size": None,
        "error": None,
        "created_at": datetime.now().isoformat(),
    }
    background_tasks.add_task(
        run_download,
        job_id, req.url, req.quality, req.format,
        req.audio_only, req.audio_format, req.playlist,
    )
    return {"job_id": job_id}


@app.get("/api/status/{job_id}")
def job_status(job_id: str):
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.get("/api/file/{job_id}")
def download_file(job_id: str):
    """Stream the completed file to the browser."""
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job["status"] != "done":
        raise HTTPException(status_code=400, detail=f"Job status: {job['status']}")

    file_path = Path(job["file_path"])
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    return FileResponse(
        path=str(file_path),
        filename=job["filename"],
        media_type="application/octet-stream",
    )


@app.delete("/api/job/{job_id}")
def delete_job(job_id: str):
    """Remove job and its files."""
    job = jobs.pop(job_id, None)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    out_dir = DOWNLOADS_DIR / job_id
    if out_dir.exists():
        shutil.rmtree(out_dir)
    return {"deleted": True}


@app.get("/api/jobs")
def list_jobs():
    return list(jobs.values())


@app.delete("/api/jobs")
def clear_all_jobs():
    """Clear all finished or errored jobs and their files."""
    to_delete = [jid for jid, j in jobs.items() if j["status"] in ("done", "error")]
    for jid in to_delete:
        out_dir = DOWNLOADS_DIR / jid
        if out_dir.exists():
            shutil.rmtree(out_dir)
        jobs.pop(jid, None)
    return {"cleared": len(to_delete)}


# ─────────────────────────────────────────────
#  Serve frontend (last — catch-all)
# ─────────────────────────────────────────────
_HERE = Path(__file__).resolve().parent
_CANDIDATE_1 = _HERE.parent / "frontend"
_CANDIDATE_2 = _HERE / "frontend"

if _CANDIDATE_1.exists():
    FRONTEND_DIR = _CANDIDATE_1
elif _CANDIDATE_2.exists():
    FRONTEND_DIR = _CANDIDATE_2
else:
    FRONTEND_DIR = _HERE / "frontend"
    FRONTEND_DIR.mkdir(parents=True, exist_ok=True)

STATIC_DIR = FRONTEND_DIR / "static"
STATIC_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

@app.get("/{full_path:path}", include_in_schema=False)
def serve_frontend(full_path: str):
    index = FRONTEND_DIR / "index.html"
    if not index.exists():
        raise HTTPException(status_code=404, detail=f"index.html not found at {index}")
    return FileResponse(str(index))
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
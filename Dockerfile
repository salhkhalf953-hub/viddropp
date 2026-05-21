# ═══════════════════════════════════════════════
#  VideoVault — Dockerfile
#  Single container: FastAPI + yt-dlp + ffmpeg
# ═══════════════════════════════════════════════

FROM python:3.12-slim

# System deps: ffmpeg (required by yt-dlp for merging/conversion)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY backend/ ./backend/
COPY frontend/ ./frontend/
COPY downloads/ ./downloads/

# Create downloads directory (writable)
RUN mkdir -p /app/downloads && chmod 777 /app/downloads

# Expose port
EXPOSE 8000

# Environment
ENV PYTHONUNBUFFERED=1
ENV DOWNLOADS_DIR=/app/downloads

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:8000/api/health || exit 1

# Start server
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]

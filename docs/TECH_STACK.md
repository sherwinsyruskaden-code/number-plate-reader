# Runtime stack

Python 3.11 on Windows, PostgreSQL 17 in Compose, SQLAlchemy Core with psycopg, FastAPI and Uvicorn, React 19 with TypeScript and Vite, Vitest, pytest, Playwright and Edge. See requirements.lock.txt and frontend/package-lock.json.

OpenCV decodes recordings. FFprobe checks the input. FFmpeg encodes browser-compatible H.264. Open Image Models provides the pretrained detector through ONNX Runtime. RapidOCR reads license plate crops. The separately installed optional onnxruntime-gpu 1.22.0 runs the detector with the existing PyTorch CUDA DLLs. Ultralytics YOLO11n was evaluated using GPU training. See MODEL_AND_TRAINING.md and DECISIONS.md before changing models or distributing the application.

SQL schema is versioned in Git. There is no migration tool. Association is implemented in recognition.py. No separate tracking package or queue server is needed.


# Detection, OCR and grouping

## What ran

The default detector is Open Image Models YOLOv9-s 608 end-to-end, 0.35 confidence threshold. The 27.3 MiB ONNX file is stored under models/, SHA-256 2b878b38d9aa07b6ddc3ea75c4ffcb39869bc5c218e0a14002f60ab2f7b0be9a. See the [release](https://github.com/ankandrew/open-image-models/releases/tag/assets). RapidOCR ONNX Runtime 1.4.4 supplies PP-OCRv4 recognition. The detector can use ONNX Runtime GPU 1.22.0 with PyTorch's CUDA DLLs. CPU inference remains available. OCR runs on CPU.

Training entry point is .venv/Scripts/python.exe train.py. Only the Gujarat archive described in DATASET_AND_VIDEO_SOURCES.md was used. The script checks labels and image format and deduplicates by SHA-256, giving validation priority. 283 train images and 71 validation images (73 validation boxes). No extraction of arbitrary ZIP paths. YOLO11n ran 12 epochs at 640, batch 8, zero loader workers, explicit GPU, no mirroring or RAM image cache. Best checkpoint validation P 0.986, R 0.984, mAP50 0.997, mAP50–95 0.657. This is a small source-specific validation split. Similar scenes may inflate those scores.

## Transfer check

Run vision.py without arguments and then with runs/gujarat/weights/best.pt. The nine zero-based probes are Mumbai 52/156/364/468/572, highway 30/152 and Delhi 131/393. Initial baseline returned 17, 4 and 4 candidate boxes respectively. The trained model returned 8, 0 and 0 and included text on vehicle bodies. The pretrained detector remains the default. CUDA baseline sampling also returned 25 boxes. These totals do not measure recall. No demonstration footage entered training.

## Rules and limitations

Sample approximately nine frames per second. Use full-frame and overlapping high-resolution tiles on wide footage. Associate by overlap, velocity and short-range proximity. Read the 18 best crops per track using padded crops and occasional contrast enhancement. Output is limited to A-Z and 0-9. Two-row plates are split adaptively; uncertain reads are retried with trimmed margins and, for two-row shapes, with text detection. Exclude weak single-frame flashes. Keep raw readings and scores for retained evidence. A confirmed string needs a supported registration layout and region or BH series, at least three agreeing frames, a mean winning score of 0.80 or better, at least half of nonempty votes and no strong competing valid string. Scores are recognizer output, not calibrated probabilities. Overlapping or nearby confirmed tracks with identical text are merged within two seconds. Distinct plates with similar appearance, prolonged occlusions and split uncertain tracks are unresolved risks.

Measured results and their limits are in [MODEL_EVALUATION.md](../MODEL_EVALUATION.md). No model weights or driving footage are redistributed.


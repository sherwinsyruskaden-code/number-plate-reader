# Number Plate Reader feasibility report

2026-12-26

## Verdict: READY WITH LIMITATIONS
Free Indian footage with human-readable plates exists, and there is enough licensed Indian detection data to start. **Whether OCR reads those plates reliably is not yet proven**; that is the first thing to establish in implementation.

## 1-3. Video
11 Indian clips downloaded and frames inspected. Three recommended: p30381636 (best), p30628022, p5009674. Two more look promising. Details, links, licences and resolutions: [DATASET_AND_VIDEO_SOURCES.md](DATASET_AND_VIDEO_SOURCES.md).

Representative frames (local, not in git):
![sampled frames, best clip](../data/evidence/sheet_p30381636.jpg)
![plate crops at native resolution](../data/evidence/crops.jpg)

## 4. Datasets
The suggested Hugging Face set is empty. Best licensed candidates: Gujarat (Apache-2.0, 354 images), deepakat002 (CC0, 160), DataCluster sample (CC0 on Kaggle, 47). Annotations inspected. Detection boxes are not OCR labels; the only text-labelled set found and downloaded has no licence.

## 5. OCR feasibility: PENDING
The test was stopped before producing results. No accuracy figure exists. PaddleOCR is a reasonable first choice, not a verified one.

## 6. Foreign fallback
AGH downloads freely, is readable and has ground truth. Use it only to test the video pipeline; European plates say nothing about Indian accuracy.

## 7-8. Architecture and scope
The proposed stack stands, with PaddleOCR models run through ONNX Runtime and no queue service. See [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md), [TECH_STACK.md](TECH_STACK.md), [REQUIREMENTS.md](REQUIREMENTS.md).

## 9. Risks
| Risk | Response |
|---|---|
| OCR accuracy unknown | Baseline first (milestone 1), decide before building the rest |
| Short clips, few distinct vehicles (7-21 s for the recommended ones) | Present as a demonstration, not a benchmark |
| Small, narrow Indian detection data; licences uploader-declared | Pretrained baseline; audit labels; optional international pre-training |
| Stock footage is handheld or moving, daylight, not CCTV | State it; no night or CCTV claims |
| Cross-video matching cannot be shown with unrelated clips | Demonstrate by processing two segments of one clip as separate uploads, and say so |
| Ultralytics AGPL-3.0; company use needs an Enterprise licence | Owner decides (DECISIONS D1) |
| Plates are personal data | Local only; blur in published material |

## 10. Resources
- Downloaded: videos 601 MB, datasets 393 MB, evidence images 17 MB.
- Still needed (estimates): PyTorch CUDA and Python packages about 3-4 GB, PostgreSQL image and Node packages under 1 GB, optional international train split 163 MB.
- Training and inference time on this laptop: not measured.

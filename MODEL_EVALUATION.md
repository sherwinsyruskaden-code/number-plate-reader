# Model evaluation

[Machine-readable results](evaluation.json) drive Models. All results below are local development measurements. No model was trained in this upgrade. The earlier 12-epoch YOLO11n experiment reported Ultralytics mAP50 0.997 on its own Gujarat split. The evaluator here integrates the precision envelope at recall changes and uses its own matching and inference settings. The numbers are not interchangeable.

## Detector transfer

IoU 0.50. Precision and recall use score 0.35. Columns show AP50 / precision / recall.

| Images and evaluated boxes | Pretrained YOLOv9-s 608 | Gujarat YOLO11n |
|---|---|---|
| Gujarat validation 71 / 73 | .940 / .854 / .959 | 1.000 / 1.000 / .986 |
| DataCluster 47 / 52 | .918 / .918 / .865 | .530 / .913 / .404 |
| deepakat002 160 / 260 | .313 / .638 / .319 | .061 / .889 / .031 |
| Kedarsai scenes 134 / 248 | .8859 / .9071 / .8266 | .2188 / .7234 / .1371 |

Kedarsai excludes images with invalid or oversized boxes above 25% of image area. A 256-bit difference hash rejects distances up to 14 from Gujarat or an earlier retained scene. This reduces duplicate risk without ruling out shared scenes or unknown pretraining overlap. Sparse and noisy labels, correlated frames and limited geography restrict inference.

On that subset the full frame plus four overlapping 60% crops raised recall to .8952 at precision .4847 and AP50 .6185. Mean latency was 222.4 ms versus 58.4 ms full-frame and 71.7 ms YOLO11n. Retain pretrained YOLOv9-s and limit production tiling to widths above 1920, where the existing 55% crops serve distant plates. This experiment does not validate that exact 4K policy. No suitable directly comparable RT-DETR checkpoint was established.

## OCR and tracking

Each method uses the same voting rules. Exact counts distinct certain registrations recovered per video across all statuses. Confirmed counts the certain subset automatically linked. Ambiguous counts linked tracks matching incomplete references. Every row had zero linked tracks contradicting all references. Two ambiguous matches cannot establish perfect precision.

| Method | Reads | Exact / 22 | Confirmed / 22 | Ambiguous |
|---|---:|---:|---:|---:|
| Stored review evidence |538|17|11|2|
| Single-line PP-OCRv4 |538|13|10|1|
| Hough deskew and sharpening with adaptive OCR |538|17|10|2|
| Adaptive RapidOCR 1.4.4 |538|17|11|2|
| Tesseract 5.2 PSM 7 |538|6|1|0|
| Full run with weak detection bridging |540|17|11|2|

The first five rows share boxes and tracks reconstructed from the saved library. The last recomputes the tracker from source. It gained two reads and no extra exact matches. Keep adaptive OCR and inspect weak evidence manually. No synthetic characters or super-resolution. Rotation correction did not help. There is no reliable independent calibration set or exhaustive tracking annotation for IDF1. OCR scores, detector scores and same-position agreement are distinct diagnostics.

| Full analysis clip | Frames | Tracks | Exact / certain | Verified reference matches among confirmations | Seconds | FPS | Sampled device MiB / °C |
|---|---:|---:|---|---:|---:|---:|---|
| p30381636 |624|35|12 / 17|9|137.60|4.53|481 / 57|
| p30628022 |367|8|2 / 2|1|49.38|7.43|994 / 63|
| p5009674 |525|8|3 / 3|1|23.03|22.80|481 / 58|

Analysis excludes encoding. ONNX CUDA detector, CPU OCR. Device-wide samples can miss peaks. Distant plates, blur, occlusion, logos, perspective and split rows remain failure modes. Five certain registrations were missed and six more were recovered without confirmation. Future work needs rights-cleared full scenes with transcriptions, exhaustive boxes and track IDs, held out by source video, registration, city and lighting before tuning. Do not train on demonstration clips.

## Reproduce in the existing workspace

Start the database. Keep the original three demo jobs and local ground truth intact. Requires local archives, the Gujarat checkpoint and extracted images, Tesseract on PATH for its row, and nvidia-smi. Use PowerShell 7 for UTF-8 log redirection or the following Python wrapper on Windows PowerShell.

```powershell
$py = '.\.venv\Scripts\python.exe'
& $py -c "import subprocess,sys; subprocess.run([sys.executable,'evaluate_detector.py'],stdout=open('.local/upgrade-det.log','wb'),check=True)"
& $py external_eval.py
& $py benchmark.py
& $py evaluate_upgrade.py
```

Compare .local/evaluation.json with evaluation.json before updating the snapshot. Runtime measurements vary. Intermediate paired and motion files contain private readings. Do not commit them. See [source register](DATASET_AND_LICENCE_REGISTER.md) and [earlier training notes](docs/MODEL_AND_TRAINING.md).

## Grouping change (2026-12-28)

The full analysis pass was rerun on the three development clips without saving. Joining same-registration fragments gave 48 sightings instead of 51, with 11 certain registrations confirmed, 17 read exactly, no contradiction and no duplicate confirmation. The stored library was then reprocessed with the same result: 48 sightings, 13 confirmed, 24 uncertain, 11 unreadable, 538 reads, 458 of them with glyph scores. `evaluation.json` still records the earlier run (35 tracks on the first clip; now 32).

## Frame selection experiment (2026-12-28)

`experiments.py` reads every detected crop of the three development clips once, then lets each policy vote on its own subset. 22 certain registrations.

| Policy | Crops voted | Exact | Confirmed | Contradictions | Character accuracy |
|---|---:|---:|---:|---:|---:|
| Quality top 18 (current) | 579 | 17 | 11 | 0 | 95.0% |
| Evenly spaced 18 | 578 | 17 | 10 | 0 | 95.9% |
| Time diverse 18 | 579 | 16 | 10 | 0 | 95.0% |
| Sharpest 18 | 579 | 13 | 8 | 0 | 91.4% |
| Largest 18 | 579 | 17 | 11 | 0 | 95.0% |
| Quality top 9 | 371 | 15 | 11 | 0 | 90.9% |
| Every detected frame | 1177 | 16 | 10 | 0 | 94.5% |

Production selection is unchanged. The differences are a few plates on clips used during development, which cannot justify a change. No model was trained.

# Dataset and licence register

See the [local inventory and original links](docs/DATASET_AND_VIDEO_SOURCES.md) for acquisition details. This upgrade reused local files without new dataset, package or model downloads. No rights to redistribute third-party material are assumed.

| Source | Recorded terms and scope | Use |
|---|---|---|
| [Gujarat](https://www.kaggle.com/datasets/paneraghanshyam/gujarat-vehicle-number-plates-yolo-ready) | Apache-2.0 listing, preserve licence and notices | Historical YOLO11n training 283 unique images, 71 validation. YOLO boxes. |
| [Kedarsai](https://www.kaggle.com/datasets/kedarsai/indian-license-plates-with-labels) | CC0 listing | Filtered transfer test only, 134 scenes, 248 boxes |
| [deepakat002](https://www.kaggle.com/datasets/deepakat002/indian-vehicle-number-plate-yolo-annotation) | CC0 listing | 160 correlated frames, 260 evaluated boxes. Archive inventory reports 262. Audit discrepancy before training. |
| [DataCluster](https://www.kaggle.com/datasets/dataclusterlabs/indian-number-plates-dataset) | Kaggle CC0 conflicts with a more restrictive mirror | Local comparison on 47 images, 52 VOC annotations. Exclude from training and redistribution pending clarification. |
| [Pexels](https://www.pexels.com/terms-of-service/) | Keep local. No training, mining or redistribution | Demo inference and playback tests on 30381636, 30628022 and 5009674. Hand labels stay private. |
| Historical unlicensed crop archive | No verified licence | Excluded from upgrade runs and distribution |

## Software and research

- [Open Image Models](https://github.com/ankandrew/open-image-models) supplies the ONNX detector. Check separate checkpoint rights before release. [RapidOCR](https://github.com/RapidAI/RapidOCR) and [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) use Apache-2.0 code. Check weight provenance separately. [Tesseract](https://github.com/tesseract-ocr/tesseract) Apache-2.0 CLI was used for evaluation only.
- [ByteTrack](https://github.com/FoundationVision/ByteTrack/blob/main/yolox/tracker/byte_tracker.py) MIT inspired high-score priority and weak continuation. The project uses its own geometry tracker. [RT-DETR](https://github.com/lyuwenyu/RT-DETR) was considered but no verified, comparable Indian plate checkpoint was established. No performance claim for it.
- [OpenCV](https://github.com/opencv/opencv/blob/4.x/modules/imgproc/src/clahe.cpp) modern releases use Apache-2.0. ONNX Runtime, React, Vite, SQLAlchemy and FastAPI use MIT licences. Psycopg uses LGPL. Check the local FFmpeg build for GPL/LGPL options. Ultralytics and experimental weights require an AGPL compliance review before sharing or network use. No weights are included.
- [Recharts](https://github.com/recharts/recharts) and [Video.js](https://github.com/videojs/video.js) were considered. Browser SVG and video already handle the required visuals and playback. No third-party dashboard or tracker code was imported.

Do not publish plates, faces, unredacted reports, screenshots or media. Dataset licences do not settle privacy rights. This inventory records project decisions and outstanding checks.

Version 2 adds no datasets, models or runtime packages, and removes the unused react-router-dom. Images added through the annotation API are stored locally with the source and permission the user states; Pexels is refused.

The visual upgrade adds three bundled frontend packages: [lucide-react](https://github.com/lucide-icons/lucide) 1.96.0 (ISC) for icons, and [@fontsource-variable/geist and geist-mono](https://github.com/fontsource/font-files) 6.0.1 (OFL-1.1) for the Geist fonts. They are served from this computer.

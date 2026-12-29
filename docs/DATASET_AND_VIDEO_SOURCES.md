# Dataset and video sources

Checked 2026-12-26. Paths are relative to the project root. Absolute paths for this machine are listed in `data/PATHS.txt`.
`data/` is git-ignored.

## Licences
- **Pexels** ([licence](https://www.pexels.com/license/)): free use and modification, no attribution required, no redistribution of unaltered copies. The [terms](https://www.pexels.com/terms-of-service/) prohibit bulk/systematic copying and data mining (including for machine learning). So: use these clips as demo and test input, **never as training data**, download manually, do not commit them.
- **Pixabay** ([summary](https://pixabay.com/service/license-summary/)): free use, no attribution, no standalone redistribution; trademark and privacy rights are not cleared.
- **AGH** ([page](https://qoe.agh.edu.pl/parking-database/)): no formal licence. Offered "to the research community free of charge"; asks for a citation (Leszczuk et al., 2011). Treat as research/testing only.
- Plates and faces are personal data. No source clears privacy rights.

## Videos: recommended (all in `data/videos/india/`)
Frames were inspected. Plate readability means a person could read it; **no OCR result is implied**.

| Rank | File | Source | Format | Size | Findings |
|---|---|---|---|---|---|
| 1 | p30381636.mp4 | [Pexels 30381636](https://www.pexels.com/video/busy-indian-street-with-traffic-and-vehicles-30381636/) | 3840x2160, 30 fps, 20.8 s | 103 MB | Mumbai street, rear plates. Several different plates clearly readable at native resolution, white and yellow, one- and two-line (including hand-painted). Some occlusion. |
| 2 | p30628022.mp4 | [Pexels 30628022](https://www.pexels.com/video/busy-indian-highway-with-traffic-vehicles-in-motion-30628022/) | 3840x2160, 30 fps, 12.2 s | 83 MB | Highway, front plates. Two plates readable, visible through the sampled span: good for testing grouping. Few distinct vehicles; second plate is marginal. |
| 3 | p5009674.mp4 | [Pexels 5009674](https://www.pexels.com/video/vehicles-on-the-road-in-india-5009674/) | 1920x1080, 25 fps, 21.0 s | 14 MB | Delhi junction, static camera (closest to CCTV). Front plates about 80-90 px wide, soft but legible on the two checked. A harder test. |

## Videos: promising, checked only on downscaled frames
| File | Source | Format | Note |
|---|---|---|---|
| p16177622.mp4 | [Pexels 16177622](https://www.pexels.com/video/indian-city-bengaluru-hsr-layout-main-road-traffic-16177622/) | 1080p, 25 fps, 10.7 s, 8 MB | Bengaluru; at least one rear plate looks readable. Confirm at full resolution. |
| p30263317.mp4 | [Pexels 30263317](https://www.pexels.com/video/busy-urban-street-traffic-in-mumbai-india-30263317/) | 4K, 31.6 fps, 6.9 s, 39 MB | Mumbai; front plate visible. Confirm. |

## Videos: marginal or unsuitable
| File | Source | Format | Verdict |
|---|---|---|---|
| p35605549.mp4 | [Pexels 35605549](https://www.pexels.com/video/busy-urban-traffic-on-indian-highway-35605549/) | 1080p, 25 fps, 57.7 s | Marginal: moving camera, plates small; one read at about 65 px wide. |
| x126434.mp4 | [Pixabay 126434](https://pixabay.com/videos/traffic-motorcycle-scooter-126434/) | 4K, 29.97 fps, 26.8 s | Marginal: dense two-wheeler traffic, small angled plates. Possible stress test. |
| p3077387.mp4 | [Pexels 3077387](https://www.pexels.com/video/traffic-of-motor-vehicles-in-a-street-3077387/) | 4K, 23.98 fps, 6.8 s | No: vehicles behind a railing. |
| p35407936.mp4 | [Pexels 35407936](https://www.pexels.com/video/busy-morning-traffic-on-indian-highway-35407936/) | 2160x3840, 30 fps, 10.8 s | No readable plate seen in sampled frames. |
| p31046764.mp4 | [Pexels 31046764](https://www.pexels.com/video/busy-urban-highway-traffic-in-mumbai-city-31046764/) | 4K, 30 fps, 10.0 s | Overhead, distant; plates appear too small (not zoomed). |
| p30608729.mp4 | [Pexels 30608729](https://www.pexels.com/video/bustling-urban-traffic-on-a-busy-city-street-30608729/) | 4K, 30 fps, 10.6 s | Overhead, distant; plates appear too small (not zoomed). |

Not downloaded: Pexels 30608914 (540 MB), 30400506 (203 MB), 30249541 (126 MB), 34430025 (92 MB), for size.

## Foreign test footage: AGH (`data/videos/agh/`)
s1, s4, s5, s6 (of 22 sources, 429 MB in total): 1280x720, 25 fps, about 20 s, 18-20 MB each. Polish plates, clearly readable, one car at a barrier. `gt.csv` gives the true registration per source. Download pattern: `https://qoe.agh.edu.pl/wp-content/uploads/2021/02/agh_src<N>_hrc0.avi`.

## Detection datasets (`data/datasets/`)
Licences are as declared by the uploader and provenance is not verified.

| File | Source | Licence | Checked content | Verdict |
|---|---|---|---|---|
| paneraghanshyam.zip | [Kaggle](https://www.kaggle.com/datasets/paneraghanshyam/gujarat-vehicle-number-plates-yolo-ready) | Apache-2.0 | 355 images (354 unique), 359 boxes, YOLO, train 284 / val 71, no format errors | **Best.** Real scenes, tight boxes. Gujarat only, mostly parked; some visible plates unlabelled. |
| deepakat002.zip | [Kaggle](https://www.kaggle.com/datasets/deepakat002/indian-vehicle-number-plate-yolo-annotation) | CC0 | 160 images, 262 boxes, YOLO, no split | Good road viewpoint; frames from 3 videos (correlated; split by video). Some boxes look wrong: audit all. |
| dataclusterlabs.zip | [Kaggle](https://www.kaggle.com/datasets/dataclusterlabs/indian-number-plates-dataset) | CC0 on Kaggle | 47 annotated images, 52 boxes, Pascal VOC | Small, varied, good. The same vendor's Hugging Face copy is tagged CC BY-NC-ND: licence conflict. |
| kedarsai.zip | [Kaggle](https://www.kaggle.com/datasets/kedarsai/indian-license-plates-with-labels) | CC0 | 2,083 files, 1,132 unique, 2,168 boxes | Weak for detection: 1,834 boxes cover over half the image (plate crops). Deduplicate; use only the rest. |
| kere_valid.zip | [Hugging Face](https://huggingface.co/datasets/keremberke/license-plate-object-detection) | CC BY 4.0 | Validation split only: 1,765 images, 1,840 boxes, COCO | International (sample is mostly Vietnamese). Optional pre-training; train split (163 MB) not downloaded or inspected. |

## OCR evaluation data
`zenitsu.parquet` ([Hugging Face](https://huggingface.co/datasets/zenitsu09/indian-number-plate)): 1,709 rows, 965 unique plate texts, plate crops with text labels; 12 sampled labels matched. **No licence stated**: local evaluation only, no training, no redistribution. `Gamester03/indian-number-plate` appears to be a copy.

## Rejected or not obtained
| Source | Reason |
|---|---|
| [thundarstrom detection](https://huggingface.co/datasets/thundarstrom/indian-license-plate-detection) (the suggested candidate) | **Contains no images or labels**: only README, `data.yaml`, `.gitattributes`, despite describing 3,742 images. Its three sibling OCR repos also list only a README. |
| [Indian_LPR](https://github.com/sanchit2843/Indian_LPR) (16,192 images, character labels) | Authors state the dataset cannot be made public. |
| [Kaggle sunrajbishnolia](https://www.kaggle.com/datasets/sunrajbishnolia/license-plate-detection) (15,338, 918 MB) | Licence "Other" with no terms given. Not downloaded. |
| [saisirishan](https://www.kaggle.com/datasets/saisirishan/indian-vehicle-dataset), witvix sample | Non-commercial (and no-derivatives for saisirishan); witvix is gated. |
| [Zenodo 13954136](https://zenodo.org/records/13954136) (1,700 photos, CC BY 4.0) | 1.47 GB, not downloaded; described for text recognition, box labels unconfirmed. |
| [Zenodo 14534656](https://zenodo.org/records/14534656) | Only a paper PDF. |
| Roboflow Universe sets | Page returned 403; download needs an account. |
| [India Driving Dataset](https://indiadrivingdata.org/) | Needs a free account and licence acceptance; 2.2-99 GB; plate labels not advertised. |
| [IIITS Google Drive](https://drive.google.com/drive/folders/1roseEnOTW7dPQ_dtyIUZb5bVYuCyiRKW) | Listing shows road, IMU and pothole data; no licence stated. Not downloaded or inspected. |

## Evidence images (`data/evidence/`)
`sheet_<video>.jpg` sampled frames; `crops.jpg` native-resolution plate crops; `more.jpg`, `agh_all.jpg` overviews; `ds*.jpg`, `kere_dc.jpg` annotation checks. Blur plates before publishing any of them.

# Virtual Glass Board MVP

A local-first prototype for a tutor's phone to act as a touch/stylus writing tablet while a laptop captures the tutor and displays a glass-board composition.

## What this MVP does
- FastAPI serves a mobile writing pad (`/pad`) and a studio view (`/studio`).
- Phone touch/stylus input is converted into normalized board coordinates.
- WebSocket transports stroke events over local Wi-Fi.
- Laptop webcam is shown as an MJPEG stream.
- Studio overlays the writing canvas on the camera preview.
- Clear and undo commands are supported.

## Current limitation
This starter overlays writing **over** the camera image. It does not yet segment the tutor to render strokes behind their body/hands. That is the next milestone: add person segmentation and composite `background + strokes + tutor foreground`. The app also does not estimate physical distance yet; its current board is a 2D calibrated region in the camera view.

## Requirements
- Python 3.10+
- Laptop/desktop with a webcam
- Phone and computer on the same Wi-Fi network (USB tethering can also provide a local network)
- Modern browser on both devices

## Setup

```bash
python -m venv .venv
# macOS/Linux
source .venv/bin/activate
# Windows PowerShell
# .venv\Scripts\Activate.ps1

pip install -r requirements.txt
```

## Run

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

On the laptop, open:
- `http://127.0.0.1:8000/studio`

Find the laptop's LAN IP (for example `192.168.1.20`). On the phone connected to the same network, open:
- `http://192.168.1.20:8000/pad`

Allow webcam access only on the laptop if prompted by the OS. The backend uses OpenCV to access the webcam. If another application is using it, close that app. Set `CAMERA_INDEX=1` in your environment if the default camera is not correct.

### USB option
USB can be used if it provides network connectivity between the phone and laptop (for example, Android USB tethering). Then open the laptop's reachable tethering IP from the phone. This prototype does not implement Android USB accessory mode or USB serial.

## Controls
- Phone pad: draw with finger or stylus; Clear and Undo buttons.
- Studio: `C` clears the board, `U` undoes the last stroke.
- Use the phone in landscape orientation for a 16:9 board.

## API overview
- `GET /health` — health status.
- `GET /pad` — phone writing UI.
- `GET /studio` — camera + board preview.
- `GET /video_feed` — MJPEG webcam stream.
- `WS /ws/strokes` — mobile client sends events; server broadcasts to connected clients.
- `WS /ws/studio` — studio sends commands and receives stroke events.

### WebSocket messages
Client-to-server:
```json
{"type":"stroke_start","stroke_id":"uuid","color":"#ffffff","width":4,"x":0.2,"y":0.3}
{"type":"stroke_point","stroke_id":"uuid","x":0.21,"y":0.31}
{"type":"stroke_end","stroke_id":"uuid"}
{"type":"clear"}
{"type":"undo"}
```
Coordinates `x` and `y` are normalized to `[0,1]` relative to the board canvas, not phone screen pixels.

Server-to-client:
```json
{"type":"state","strokes":[]}
{"type":"stroke_start","stroke_id":"uuid","color":"#ffffff","width":4,"x":0.2,"y":0.3}
{"type":"stroke_point","stroke_id":"uuid","x":0.21,"y":0.31}
{"type":"stroke_end","stroke_id":"uuid"}
{"type":"clear"}
{"type":"undo"}
{"type":"error","message":"..."}
```

## Suggested milestones
1. Validate phone-to-laptop stroke latency and writing feel.
2. Add studio-side board rectangle calibration and perspective transform.
3. Add person segmentation to put the tutor in front of the writing.
4. Add calibrated camera/depth estimation for tutor-distance guidance.
5. Add recording/export and OBS integration.

# **AI Virtual Glass Board — Product and Engineering Design**

I recommend building this as a **mobile-controlled, AI-composited teaching studio**. The phone sits on a desk or stand and acts as a digital writing tablet, while a separate camera captures the tutor. Your software combines the tutor's video and the phone's writing into a single output that looks like the tutor is writing on transparent glass.

The most important architectural decision is that **the phone captures the writing, but the computer controls the visual composition**. This keeps handwriting accurate while allowing the AI system to handle tutor positioning, segmentation, and the glass-board illusion.

## **1. The intended tutor experience**

[lezione-lavagna-luminosa.jpg | ICoN - Italian Culture on the Net](https://images.openai.com/static-rsc-4/-1xDONTMSchIxX_IudHd9m_Bv8pBzCfA1VgPjPjJTKoFNgZFeAoYX67-NAlpgupr5F3-17uaJngoPr2qcN1XzYyWAcu7-MYF9tNe48VuSTGoSde-0WRsb13UlP0N1sse77ibIjxcZHFZDhsKjq-rcQfr-EgSLCOhjM-YVtrErr4?purpose=inline)

[italicon.it](https://www.italicon.it/it/file/lezione-lavagna-luminosajpg?utm_source=chatgpt.com)

Here's how a tutor would use the product:

1. **Set up the studio.** The tutor places their phone on a stand and positions the camera in front of their teaching area.
2. **Calibrate the space.** The application detects the tutor, guides them into the correct camera distance, and displays a virtual board frame.
3. **Start writing.** The tutor draws with a finger or stylus on the phone's touchscreen. Strokes appear on the virtual board in the live preview.
4. **Teach naturally.** The tutor looks toward the camera and gestures as they explain concepts. The compositing engine places the writing behind their body and hand where appropriate.
5. **Record or stream.** The final video can be saved, streamed to a live class, or exported for an online course.

The tutor should not need to look down at the phone throughout the lesson. Use a large, high-contrast writing canvas, optional palm-rest support, undo/redo, and a live preview on the computer.

## **2. Hardware layout**

[Lisen 2 Clamps Tablet Phone Stand for Desk](https://images.openai.com/static-rsc-4/-w51GM0675k3xu7sJe_1TDna71e2q5eHzomKwB1pW5vJMt20JRZGtsAOKbk3aNiwU-CsqML3zt6gF1pXAYpGaSNhJqLWkI__6PPQ6lGyDPlhsGdN6VhE29FMmJAIXV3znkJvyxpeo9kddiObg1Hcel8DbFoNLEA2GxAmfcoUXcM?purpose=inline)

**A. Phone writing station**

- Smartphone mounted horizontally on an adjustable desk stand.
- Touchscreen or compatible stylus for drawing.
- Connected to the same local Wi-Fi network as the computer.
- USB power so the device stays charged during long lessons.

[One male professor holding online class for e-learning students during coronavirus pandemic period.](https://images.openai.com/static-rsc-4/quejeudnX3PRdhC3hgkizRCsJ7i5-NfOjmZbQu-kcCVVvOKItaU8l-rtjLOQJQYPMVeMB3AzplNte83H1O_uVxKL8sA9S8FZ_RTYY1A9k9oQhR_8bm81OZUsGUS1APptsRDfgFf81Ly9LQjoxf9H4sbBSydLkjUUOzHztjlvfxY1HuB_zXDhcX6vCHZhHU50?purpose=inline)

**B. Tutor camera**

- Webcam or camera at approximately eye level.
- Wide enough to capture the tutor's upper body and intended writing area.
- Fixed mount to prevent calibration drift.

[Supercharge Your Delivery: 6 Tips To Improve Your On-Camera Presence | About Udemy](https://images.openai.com/static-rsc-4/JNU8w2gx0_3bi76EIvPxBcUs23SoJOTXKn1mIu1iYk7Kby6klPiBnzMfHhGB2tV9Vr_QngxfO6kkobu9swozABNb1EiROkTx4efB5nhBEVSjoEloJeKDVCD9qJn9r76j23ynuSLtoPUFw8oGaNrk9gPKpfQGrpuGHG9fckNVZSQ?purpose=inline)

**C. Lighting and background**

- Two diffused lights placed to reduce harsh facial shadows.
- Plain, contrasting background for reliable person segmentation.
- Avoid bright windows directly behind the tutor.

[– DI ĐỘNG 3 TỐT](https://images.openai.com/static-rsc-4/LYzO9Rzceut9r_ujIKfAq4JylW7sPLo5aZY11cbaGegk3_Lh0IrqLF-BXy3ZKw_JBujo8IIRC6WZjAmjEstNYshem0RHQxlxzWzLjU8c3fsmws7XpoRvxL7-rNow3Yz_rdDggTS0LE-_r_4ruO9CiWv0eGiw6uM093gJRnIOSlY?purpose=inline)

**D. Processing computer**

Runs the camera capture, computer vision, rendering, live preview, and recording. An ordinary computer is sufficient for the initial prototype; higher-resolution segmentation may require more processing power.

You do not need a depth camera, physical glass panel, or dedicated graphics workstation to begin.

## **3. Software architecture**

I would build a local-first application with three main parts: the phone interface, the computer vision engine, and the studio interface.

**Mobile writing client**

Touch events · Stroke canvas · Undo/redo · Board controls

**FastAPI + WebSocket**

Stroke events · Session state · Connection health

**Vision engine**

OpenCV · MediaPipe · Segmentation

**Renderer**

Board projection · Stroke layer · Occlusion

**Studio preview and output**

Live video · Recording · Optional OBS integration

### **Recommended stack**

| Layer                         | Technology                                                       |
| ----------------------------- | ---------------------------------------------------------------- |
| Mobile app                    | React Native, or a responsive web app/PWA for the first version  |
| Studio interface              | React + TypeScript                                               |
| API and session management    | Python + FastAPI                                                 |
| Live communication            | WebSocket                                                        |
| Video capture and composition | OpenCV                                                           |
| Person segmentation           | MediaPipe or another lightweight segmentation model              |
| Video export                  | FFmpeg                                                           |
| Optional persistent storage   | SQLite initially; PostgreSQL when multi-user features are needed |

**My recommendation:** Start with a mobile-friendly web application rather than building a native Android app immediately. You can open it on the phone's browser, test touch input, and later package it as a dedicated app if needed.

## **4. How writing will align with the tutor**

This is the core of the product. The phone and camera do not share the same coordinate system, so you need a virtual board that acts as the common reference.

[eGlass 35" Transparent Lightboard with Built-in Camera  – HoverCam](https://images.openai.com/static-rsc-4/xH21yj3ePfdtzECGuzQ2h0Eq3K0EMQfawqJXO_gd93kcL0cxk_1Or7aR6-0CYbScj1iGO6HAPG-MJoGb6IBZFHSDxKnIuqJ9ZiPXdHxBnkBjHPFjBo2gOch7dxrmFTlM57JtpjIUIeTtlBgR7xAxoq1Z-k7c1cW2MhSRCJGRD50?purpose=inline)

[buy.hovercam.com](https://buy.hovercam.com/products/eglass-35?utm_source=chatgpt.com)

### **Step 1: Define a virtual board**

For example, define a board canvas of \\(1920 \times 1080\\) pixels. The phone sends normalized coordinates between 0 and 1, regardless of its screen resolution.

A stroke point \\((u,v)\\) becomes:

\\[ x=uW_b,\qquad y=vH_b \\]

where \\(W_b,H_b\\) are the virtual board dimensions.

### **Step 2: Map the board onto the video**

Configure a rectangular board region in the camera frame. For the initial version, use a fixed 2D rectangle. Later, use a perspective transform to place the writing on an angled virtual plane.

Crucially, the phone should send writing coordinates in **board space**, not screen pixels. That makes the writing independent of the phone's screen size.

### **Step 3: Segment the tutor**

Generate a foreground mask that identifies the tutor. Render the writing on the virtual background, then composite the tutor over it.

This makes the tutor's body appear in front of the writing. Hands can be treated as part of the foreground, although segmentation errors around fingers and hair will need attention.

### **Step 4: Add spatial guidance**

Use body landmarks, a calibrated camera, and preferably known reference dimensions to estimate the tutor's distance and framing. Display guidance such as “move back,” “shift left,” or “your writing area is out of frame.”

One limitation to account for: because the writing originates on a separate phone, the system will not automatically know the physical position of the tutor's finger relative to the camera. You are creating a virtual board controlled by touch, rather than directly tracking a physical writing hand in 3D.

## **5. Implementation roadmap**

**Phase 1 — Mobile writing MVP**

Build the phone canvas with touch drawing, colors, brush sizes, undo/redo, and clear. Send stroke events to a computer over WebSocket.

**Phase 2 — Video compositor**

Capture the tutor, render the writing on a virtual board, and produce a live preview. Add recording and export.

**Phase 3 — Spatial intelligence**

Add person segmentation, camera calibration, tutor distance estimation, board boundaries, and real-time positioning instructions.

**Phase 4 — Teaching platform**

Add saved lessons, lesson templates, live streaming, clean equation rendering, and optional AI assistance.

## **6. A few decisions to finalize the first prototype**

Where will the AI processing run?

On a laptop or desktop connected to the camera

Entirely on the phone

On a cloud server

What should the final video look like?

Tutor facing the camera, with writing appearing on a glass-like layer in front of them

Tutor beside a digital writing board

How will the tutor write on the phone?

Finger touch

Stylus or digital pen

Both

How should the phone connect?

Local Wi-Fi

USB connection where supported

Either, with Wi-Fi as the default

Generate the technical specification

My strongest recommendation is to get the **phone-to-computer writing pipeline working first**, with a live tutor video and virtual board. Once the writing is reliable, the spatial guidance and transparent-glass effect can be developed on top of a stable foundation.
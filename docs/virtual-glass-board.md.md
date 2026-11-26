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

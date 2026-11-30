"""POST /api/grade — predict a Homewall boulder's grade.

Request:  {"frames": "p4131r42p4200r43...", "angle": 40}
          frames = Kilter frames string (placement id + role id 42 start / 43 middle / 44 finish / 45 foot)
Response: {"grade": "6c/V5", "v": 5, "difficulty": 20.37, "model": "tf-large-lf-holds",
           "spread": 0.21, "unusual": false,
           "confidence": {"within_1v": 0.91, "within_3": 0.97}}   # confidence only with a --dist model, else null
  spread   = std of the 5 fold models' predictions. On real climbs it barely tracks error, but it jumps on
             climbs unlike anything in the data (e.g. impossible reaches): unusual = spread above the 99th
             percentile of real test climbs, i.e. "don't trust this grade".
  within_1v = probability the true V grade is within ±1 of `v`; within_3 = probability the true difficulty
             is within ±3 sub-grades of `difficulty`. Both from the model's grade-probability head.

The model (api/model/grader.int8.onnx) is a 5-fold transformer ensemble trained on the 10x12 Full Ride
Homewall (holds + angle only), exported from grademe-ML with `python -m grademe.hw.export`.

The class is named `handler` so the file works as a Vercel Python function unchanged. Locally:
    python api/grade.py            # serves http://127.0.0.1:8000/api/grade
"""
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np
import onnxruntime as ort

MODEL_DIR = Path(__file__).resolve().parent / "model"
META = json.loads((MODEL_DIR / "grader.json").read_text())
HOLDS = {int(k): v for k, v in META["holds"].items()}  # placement id -> [token id, set id, x, y]
ROLES = {int(k): v for k, v in META["roles"].items()}  # Kilter role id -> model role id
GRADES = {int(k): v for k, v in META["grades"].items()}
LO, HI = min(GRADES), max(GRADES)
BAND = 3  # sub-grades either side of the prediction for confidence.within_3
ANGLES = range(0, 71, 5)
MAX_BODY = 4096
FRAME_RE = re.compile(r"p(\d+)r(\d+)")

_opts = ort.SessionOptions()
_opts.intra_op_num_threads = 1  # one climb per call: extra threads only add overhead
_opts.inter_op_num_threads = 1
SESSION = ort.InferenceSession(str(MODEL_DIR / "grader.int8.onnx"), _opts, providers=["CPUExecutionProvider"])


class BadRequest(ValueError):
    pass


def featurize(frames, angle):
    if not isinstance(frames, str) or not isinstance(angle, int) or isinstance(angle, bool):
        raise BadRequest("expected {'frames': str, 'angle': int}")
    if angle not in ANGLES:
        raise BadRequest("angle must be 0-70 in steps of 5")
    if FRAME_RE.sub("", frames):
        raise BadRequest("frames must look like 'p4131r42p4200r43...'")
    holds = {}
    for p, r in FRAME_RE.findall(frames):
        p, r = int(p), int(r)
        if p not in HOLDS:
            raise BadRequest(f"placement {p} is not on the 10x12 Full Ride Homewall")
        if r not in ROLES:
            raise BadRequest(f"role {r} is not a Homewall role (42-45)")
        holds[p] = ROLES[r]  # a hold listed twice keeps its last role
    if not 1 <= len(holds) <= META["max_holds"]:
        raise BadRequest(f"a climb needs 1-{META['max_holds']} holds")
    tok = np.array([HOLDS[p] for p in holds], np.float32)
    return {
        "place": tok[None, :, 0].astype(np.int64),
        "role": np.array([list(holds.values())], np.int64),
        "set": tok[None, :, 1].astype(np.int64),
        "xy": tok[None, :, 2:4],
        "pad": np.zeros((1, len(holds)), bool),
        "angle": np.array([angle / META["angle_scale"]], np.float32),
    }


def v_of(d):
    return GRADES[int(np.clip(d, LO, HI))]["v"]


def confidence(probs, difficulty, v):
    bins = np.arange(META["probs_lo"], META["probs_lo"] + len(probs))
    bin_v = np.array([v_of(b) for b in bins])
    return {"within_1v": round(float(probs[np.abs(bin_v - v) <= 1].sum()), 3),
            "within_3": round(float(probs[np.abs(bins - difficulty) <= BAND].sum()), 3)}


def grade(frames, angle):
    out = SESSION.run(None, featurize(frames, angle))
    difficulty, spread = float(out[0][0]), float(out[1][0].std())
    g = GRADES[int(np.clip(np.rint(difficulty), LO, HI))]
    return {"grade": g["name"], "v": g["v"], "difficulty": round(difficulty, 2), "model": META["model"],
            "spread": round(spread, 3), "unusual": spread > META["spread_flag"],
            "confidence": confidence(out[2][0], difficulty, g["v"]) if len(out) > 2 else None}


class handler(BaseHTTPRequestHandler):
    def _send(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if not 0 < n <= MAX_BODY:
                raise BadRequest("missing or oversized body")
            req = json.loads(self.rfile.read(n))
            if not isinstance(req, dict):
                raise BadRequest("expected a JSON object")
            self._send(200, grade(req.get("frames"), req.get("angle")))
        except (BadRequest, json.JSONDecodeError, UnicodeDecodeError) as e:
            self._send(400, {"error": str(e)})

    def do_GET(self):
        self._send(405, {"error": "POST {'frames': ..., 'angle': ...}"})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f"grader on http://127.0.0.1:{port}/api/grade", flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()

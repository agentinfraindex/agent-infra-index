"""Timing, safe errors, and versioned raw results shared by sandbox adapters."""
import datetime
import json
import math
import os
import pathlib
import re
import shutil
import statistics
import time

RUNS = int(os.getenv("BENCH_RUNS", "10"))
DIAGNOSTIC = RUNS < 10 or os.getenv("BENCH_RESULT_SCOPE") == "diagnostic"


def now_ms():
    return time.perf_counter() * 1000


def redact(value):
    text = str(value)
    for name, secret in os.environ.items():
        if re.search(r"KEY|TOKEN|SECRET|PASSWORD", name, re.I) and secret:
            text = text.replace(secret, "[redacted]")
    text = re.sub(r"((?:https?|wss?)://[^\s<>\"']+)\?[^\s<>\"']*", r"\1?[redacted]", text)
    text = re.sub(r"Bearer\s+[^\s,\"'}]+", "Bearer [redacted]", text, flags=re.I)
    text = re.sub(r"((?:api[_-]?key|token|secret|password|authorization)[\"']?\s*[:=]\s*[\"']?)[^\s,\"'}]+", r"\1[redacted]", text, flags=re.I)
    return re.sub(r"Bearer\s+[^\s,\"'}]+", "Bearer [redacted]", text, flags=re.I)


def error_kind(error):
    status = getattr(error, "status_code", None) or getattr(getattr(error, "response", None), "status_code", None)
    message = str(error).lower()
    if status in (401, 403) or "unauthorized" in message or "invalid api key" in message:
        return "auth"
    if status == 429 or re.search(r"quota|credit.*exhaust|concurren|rate.limit", message):
        return "quota"
    if status and 500 <= status < 600:
        return "vendor_5xx"
    if "timeout" in type(error).__name__.lower() or "timed out" in message:
        return "timeout"
    if isinstance(error, (TypeError, AttributeError, ImportError, NameError)):
        return "harness"
    return "other"


def failure(error):
    return {"error": redact(error)[:600], "error_kind": error_kind(error)}


def week_dir():
    if not 1 <= RUNS <= 10:
        raise ValueError('Invalid result sample request')
    if os.getenv("BENCH_RESULT_SCOPE") not in (None, "", "diagnostic"):
        raise ValueError('Invalid result scope')
    explicit = os.getenv("BENCH_OUTPUT_DIR")
    y, w, _ = datetime.datetime.now(datetime.timezone.utc).isocalendar()
    root = pathlib.Path(__file__).resolve().parents[1]
    if explicit:
        dest = pathlib.Path(explicit).resolve()
    elif DIAGNOSTIC:
        import uuid
        attempt = str(uuid.uuid4())
        dest = root / 'data/diagnostics' / f'{y}-W{w:02d}' / attempt
    else:
        dest = root / 'data/runs' / f'{y}-W{w:02d}'
    target = dest.resolve()
    protected = (root / 'data/runs', root / 'site') if DIAGNOSTIC else (root / 'site',)
    if any(target == base.resolve() or base.resolve() in target.parents for base in protected):
        raise ValueError('Raw benchmark output cannot target public files or replace weekly data with diagnostics')
    dest.mkdir(parents=True, exist_ok=True)
    return dest


def summarize(samples, keys):
    ok = [s for s in samples if s.get("ok")]
    errors = {}
    for sample in samples:
        if not sample.get("ok"):
            kind = sample.get("error_kind", "other")
            errors[kind] = errors.get(kind, 0) + 1
    out = {"runs": len(samples), "success_rate": len(ok) / max(1, len(samples)), "error_counts": errors}
    for key in keys:
        values = sorted(s[key] for s in ok if key in s and math.isfinite(s[key]))
        if values:
            out[f"{key}_p50"] = statistics.median(values)
            out[f"{key}_p90"] = values[min(len(values) - 1, int(len(values) * 0.9))]
    return out


def pause_reason(samples, elapsed_ms=0, max_batch_ms=8 * 60 * 1000):
    last = samples[-1] if samples else {}
    if last.get("cleanup_error"): return "cleanup_failed"
    if last.get("error_kind") == "quota": return "quota_reached"
    if last.get("error_kind") == "auth": return "credentials_rejected"
    if len(samples) >= 3 and all(not s.get("ok") for s in samples[-3:]): return "three_consecutive_failures"
    if elapsed_ms >= max_batch_ms: return "batch_runtime_limit"
    return None


def write(kind, provider, samples, keys, metadata=None):
    res = {"schema_version": 2, "methodology_version": 2, "kind": kind, "provider": provider,
           "date": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
           "requested_runs": RUNS,
           "summary": summarize(samples, keys), "samples": samples, **(metadata or {}),
           "result_scope": "diagnostic" if DIAGNOSTIC else "weekly"}
    dest = week_dir() / f"{kind}-{provider}.json"
    if dest.exists():
        previous = json.loads(dest.read_text())
        history = dest.parent / "history"
        history.mkdir(exist_ok=True)
        stamp = re.sub(r"[^\dTZ]", "-", previous["date"])
        shutil.copyfile(dest, history / f"{stamp}-{kind}-{provider}.json")
    tmp = dest.with_name(dest.name + f'.{os.getpid()}.tmp')
    try:
        tmp.write_text(json.dumps(res, indent=2) + "\n")
        tmp.replace(dest)
    finally:
        if tmp.exists(): tmp.unlink()
    print(provider, res["summary"])
    return res

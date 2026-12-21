"""Sandbox benchmark: cold start -> run -> teardown. Each adapter is skipped if its API key env var is absent."""
import os, sys, json, subprocess, pathlib
import shlex
import time
from urllib.parse import quote
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from common import now_ms, write, RUNS, failure, pause_reason, week_dir
from contextlib import contextmanager


class CleanupError(Exception):
    pass


@contextmanager
def managed(resource, release):
    primary = None
    try:
        yield resource
    except Exception as error:
        primary = error
        raise
    finally:
        try:
            release(resource)
        except Exception as error:
            if primary is not None:
                primary.cleanup_error = error
            else:
                cleanup = CleanupError("Sandbox release failed")
                cleanup.cleanup_error = error
                raise cleanup from error

WORKLOAD = r'''
import time,hashlib,os,subprocess,json
t=time.perf_counter();subprocess.run(["pip","install","-q","requests"],check=True);pip=(time.perf_counter()-t)*1000
t=time.perf_counter();hashlib.sha256(os.urandom(50*1024*1024)).hexdigest();cpu=(time.perf_counter()-t)*1000
t=time.perf_counter();open("/tmp/x","wb").write(os.urandom(100*1024*1024));open("/tmp/x","rb").read();io=(time.perf_counter()-t)*1000
print(json.dumps({"pip_ms":pip,"cpu_ms":cpu,"io_ms":io}))
'''
KEYS = ["create_ms", "exec_ms", "pip_ms", "cpu_ms", "io_ms", "total_ms"]

def parse(stdout):
    return json.loads(stdout.strip().splitlines()[-1])

def e2b():
    from e2b_code_interpreter import Sandbox
    t0 = now_ms(); sb = Sandbox.create(timeout=300); t1 = now_ms()
    with managed(sb, lambda sandbox: sandbox.kill()):
        sb.files.write("/tmp/w.py", WORKLOAD)
        r = sb.commands.run("python /tmp/w.py", timeout=300); t2 = now_ms()
        return {"create_ms": t1 - t0, "exec_ms": t2 - t1, "total_ms": t2 - t0, **parse(r.stdout)}

def daytona():
    from daytona import Daytona
    d = Daytona(); t0 = now_ms(); sb = d.create(); t1 = now_ms()
    with managed(sb, lambda sandbox: d.delete(sandbox)):
        sb.fs.upload_file(WORKLOAD.encode(), "/tmp/w.py")
        r = sb.process.exec("python /tmp/w.py", timeout=300); t2 = now_ms()
        return {"create_ms": t1 - t0, "exec_ms": t2 - t1, "total_ms": t2 - t0, **parse(r.result)}

def modal_sb():
    import modal
    app = modal.App.lookup("aii-bench", create_if_missing=True)
    t0 = now_ms(); sb = modal.Sandbox.create(app=app, image=modal.Image.debian_slim(), timeout=300); t1 = now_ms()
    with managed(sb, lambda sandbox: sandbox.terminate()):
        p = sb.exec("python", "-c", WORKLOAD); p.wait(); t2 = now_ms()
        return {"create_ms": t1 - t0, "exec_ms": t2 - t1, "total_ms": t2 - t0, **parse(p.stdout.read())}

def workload_result(start, ready, stdout, exit_code):
    done = now_ms()
    if exit_code != 0:
        raise RuntimeError("Sandbox workload did not exit successfully")
    return {"create_ms": ready - start, "exec_ms": done - ready,
            "total_ms": done - start, **parse(stdout)}


def upstash_box():
    from upstash_box import Box
    start = now_ms()
    box = Box.create(api_key=os.environ["UPSTASH_BOX_API_KEY"], runtime="python", size="small", timeout=300_000)
    with managed(box, lambda resource: resource.delete()):
        ready = now_ms()
        result = box.exec.command("python3 -c " + shlex.quote(WORKLOAD))
        return workload_result(start, ready, result.stdout, result.exit_code)


def tensorlake():
    from tensorlake.sandbox import SandboxClient
    with SandboxClient.for_cloud(api_key=os.environ["TENSORLAKE_API_KEY"]) as client:
        start = now_ms()
        sandbox = client.create_and_connect(cpus=1, memory_mb=1024, timeout_secs=360,
                                            request_timeout=60, max_pending_secs=60,
                                            cancel_on_timeout=True)
        with managed(sandbox, lambda resource: resource.terminate()):
            ready = now_ms()
            result = sandbox.run("python3", ["-c", WORKLOAD], timeout=300)
            return workload_result(start, ready, result.stdout, result.exit_code)


def freestyle():
    import requests

    def call(method, path, payload=None, timeout=30):
        response = requests.request(method, "https://api.freestyle.sh/v5/vms" + path,
                                    headers={"Authorization": "Bearer " + os.environ["FREESTYLE_API_KEY"]},
                                    json=payload, timeout=timeout, allow_redirects=False)
        if not 200 <= response.status_code < 300:
            raise RuntimeError(f"Freestyle {method} returned HTTP {response.status_code}")
        return response.json() if response.content else None

    start = now_ms()
    vm = call("POST", "", {
        "snapshotId": "freestyle/ubuntu-sm", "ttlSeconds": 420,
        "firewall": {"rules": [{"action": "allow", "source": {}, "destination": {"public": True}}]},
    })
    path = "/" + quote(vm["id"], safe="")
    with managed(path, lambda resource: call("DELETE", resource)):
        while vm["state"] == "starting" and now_ms() - start < 60_000:
            time.sleep(0.5)
            vm = call("GET", path)
        if vm["state"] != "running":
            raise RuntimeError("Freestyle VM did not start within the startup window")
        ready = now_ms()
        result = call("POST", path + "/exec-await",
                      {"command": "python3 -c " + shlex.quote(WORKLOAD), "timeoutMs": 300_000},
                      timeout=310)
        return workload_result(start, ready, result.get("stdout", ""), result.get("statusCode"))


def heaven():
    import shlex
    from heaven import Heaven
    api = Heaven().sandboxes
    start = now_ms()
    box = api.create(seconds=420)
    with managed(box, lambda resource: resource.delete()):
        ready = now_ms()
        job = box.exec("python3 -c " + shlex.quote(WORKLOAD), timeout=300)
        return workload_result(start, ready, job.text, job.exit_code)


ADAPTERS = {  # provider: (required env var, fn)
    "e2b": ("E2B_API_KEY", e2b),
    "daytona": ("DAYTONA_API_KEY", daytona),
    "modal": ("MODAL_TOKEN_ID", modal_sb),
    "upstash-box": ("UPSTASH_BOX_API_KEY", upstash_box),
    "freestyle": ("FREESTYLE_API_KEY", freestyle),
    "tensorlake": ("TENSORLAKE_API_KEY", tensorlake),
    "heaven": ("HEAVEN_API_KEY", heaven),
    # TODO adapters: vercel-sandbox, blaxel, runloop, northflank, cloudflare
}

if __name__ == "__main__":
    if os.getenv("BENCH_ALLOW_PAID") != "1" or len(sys.argv) != 2:
        raise ValueError("Select one provider and set BENCH_ALLOW_PAID=1 after reviewing its costs")
    if not 1 <= RUNS <= 10:
        raise ValueError("BENCH_RUNS must be from 1 to 10")
    count = 0
    missing = []
    only = sys.argv[1:]
    config = json.loads((pathlib.Path(__file__).resolve().parents[1] / "providers.json").read_text())
    for name, (env, fn) in ADAPTERS.items():
        if only and name not in only: continue
        if config[name].get("benchmark_enrollment") == "held":
            if name in only:
                raise SystemExit(f"{name}: benchmark enrollment is disabled")
            continue
        required = [env, "MODAL_TOKEN_SECRET"] if name == "modal" else [env]
        if any(not os.getenv(key) for key in required):
            print(f"skip {name}: credentials not configured")
            missing.append(name)
            continue
        week_dir()  # Validate the result destination before creating resources.
        samples = []
        started = now_ms()
        for _ in range(RUNS):
            if pause_reason(samples, now_ms() - started):
                break
            t = now_ms()
            try: s = fn(); s.update(ok=True)
            except Exception as e:
                s = {"ok": False, **failure(e)}
                if getattr(e, "cleanup_error", None):
                    cleanup = failure(e.cleanup_error)
                    s.update(cleanup_error=cleanup["error"], cleanup_error_kind=cleanup["error_kind"])
            samples.append(s)
            if pause_reason(samples, now_ms() - started):
                break
        count += 1
        wall_ms = now_ms() - started
        write("sandbox", name, samples, KEYS, {"wall_ms": wall_ms, "stop_reason": pause_reason(samples, wall_ms) if len(samples) < RUNS else None})

    if missing:
        raise RuntimeError("Missing credentials for selected providers: " + ", ".join(missing))
    if not count:
        raise RuntimeError("No sandbox adapters ran; check credentials and provider names")

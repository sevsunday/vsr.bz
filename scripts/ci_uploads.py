#!/usr/bin/env python3
"""Upload-portal side of the vsr.bz publishing workflow.

Runs inside GitHub Actions. Standard library only, plus
scripts/adjudication.py for outcome entries in the process job.

Subcommands, one per workflow job:

  plan       (plan job)    decide whether this run works at all; pace uploads;
                           with nothing queued, check F9bomber's feed and run
                           in f9 mode when its vsr games changed
  preflight  (process job) disk, versions, the excluded-folder guard
  dry-run    (process job) run the pipeline on main and report Linux parity
  process    (process job) stage queued uploads, run the pipeline, apply
                           outcomes, check the result and pack an artifact
  publish    (publish job) check the artifact and commit it onto main
  report     (report job)  statuses, quarantine, cleanup, the issue

Untrusted input (branch names, file names, batch records, the artifact)
is read here, never interpolated into workflow shell lines.
"""

from __future__ import annotations

import argparse
import ast
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = REPO_ROOT / "scripts"
# Reports, logs and the artifact live outside the checkout so they are never
# mistaken for pipeline output.
WORK = Path(os.environ.get("RUNNER_TEMP") or tempfile.gettempdir()) / "ci-uploads"
WORK.mkdir(parents=True, exist_ok=True)

# Folders left out of the CI checkout. The pipeline must not read them.
EXCLUDED_DIRS = ("data/models", "data/lego", "data/audio")

# Files whose byte-identical output on Linux the dry run reports.
PARITY_FILES = (
    "data/processed/elo_history.json",
    "data/processed/matches.json",
    "data/processed/match_contributions.json",
)

# Keys that change on every run without carrying news.
NOISE_KEYS = frozenset({"computed_at", "generated_at"})
# Files that change on every run (validator history); never a reason to publish.
NOISE_FILES = frozenset({"data/processed/validation_summary.json"})

PUBLISH_MARKER = "[portal-publish]"
STATUS_CONTEXT = "vsr/upload"
ISSUE_TITLE = "Upload portal: publishing needs attention"

RECORD_PATH = ".portal/batch.json"
BATCH_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,100}$")
SESSION_PATH_RE = re.compile(
    r"^data/sessions/([A-Za-z0-9_-]{1,32})/(\d{4}-\d{2}-\d{2})-(\d{2}-\d{2}-\d{2})\.binpb\.gz$")
MAX_SESSION_BYTES = 100 * 1024 * 1024
MAX_BATCHES_PER_RUN = 10
MAX_ATTEMPTS = 3
PACE_SEC = 20 * 60
OUTCOME_TOKENS = ("team1", "team2", "draw", "cancelled")

# Everything a run may write. Code, workflows and curated inputs such as
# data/odf.min.json and data/steamid_to_name.txt are not on it.
OUTPUT_PATTERNS = tuple(re.compile(p) for p in (
    r"^data/sessions/[A-Za-z0-9_-]{1,32}/[^/]+\.binpb\.gz$",
    r"^data/processed/[A-Za-z0-9._-]+\.json$",
    r"^data/processed/replay/[A-Za-z0-9._-]+\.bin\.gz$",
    r"^data/match_outcome_adjudications\.json$",
    r"^data/duplicate_recordings\.json$",
    r"^data/joint_test_ledger\.json$",
    r"^data/removed_sessions\.json$",
    r"^data/combat_ship_odfs\.json$",
    r"^data/map-registry\.json$",
    r"^data/maps/[A-Za-z0-9._ -]+\.(png|json|jpg)$",
    r"^data/render/[A-Za-z0-9._-]+\.json$",
    r"^data/external/f9_(feed|ledger|community|row_ids|pull_log)\.json$",
    r"^player/[a-z0-9-]{1,64}/index\.html$",
    r"^map/[A-Za-z0-9._-]{1,64}/index\.html$",
    # Wrapped (scripts/build_wrapped.py run()): the year's numbers, one file
    # per player, terrain plates and one link page per player. The pipeline
    # adds and changes these and never deletes one.
    r"^data/processed/wrapped/\d{4}/(community|index)\.json$",
    r"^data/processed/wrapped/\d{4}/players/(\d{17}|n-[a-z0-9-]{1,64})\.json$",
    r"^data/processed/wrapped/terrain/[A-Za-z0-9._-]{1,64}\.json$",
    r"^wrapped/\d{4}/[a-z0-9][a-z0-9-]{0,63}/index\.html$",
))
STUB_RE = re.compile(r"^(player|map)/[^/]+/index\.html$")
WRAPPED_STUB_RE = re.compile(r"^wrapped/(\d{4})/[^/]+/index\.html$")
# Curated F9 inputs: a push that changes one starts an f9 run (held games
# can rate once their names resolve). The workflow never writes them.
F9_CURATED = ("data/external/f9_name_map.json", "data/external/f9_map_aliases.json")
F9_SNAPSHOT = "data/external/f9_feed.json"
PER_MATCH_RE = re.compile(r"^data/processed/(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})\.json$")
REPLAY_RE = re.compile(r"^data/processed/replay/(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})\.bin\.gz$")


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------

def sh(cmd: list[str], check: bool = True, capture: bool = True, cwd: Path | None = None,
       env: dict | None = None, input: bytes | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=cwd or REPO_ROOT, check=check, capture_output=capture, env=env, input=input)


def git(*args: str, check: bool = True, cwd: Path | None = None, env: dict | None = None) -> str:
    return sh(["git", *args], check=check, cwd=cwd, env=env).stdout.decode("utf-8", "replace").strip()


def git_env(token: str | None) -> dict:
    """Environment that hands git a token as an HTTP header, never in a URL,
    an argument or a config file."""
    env = dict(os.environ)
    env["GIT_TERMINAL_PROMPT"] = "0"
    if token:
        auth = base64.b64encode(f"x-access-token:{token}".encode()).decode()
        env.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="http.https://github.com/.extraheader",
                   GIT_CONFIG_VALUE_0=f"AUTHORIZATION: basic {auth}")
    return env


def summary(md: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(md.rstrip() + "\n\n")
    print(md)


def set_output(**values) -> None:
    path = os.environ.get("GITHUB_OUTPUT")
    lines = [f"{k}={v}" for k, v in values.items()]
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
    print("outputs:", ", ".join(lines))


def disk() -> dict:
    u = shutil.disk_usage(REPO_ROOT)
    return {"free_gb": round(u.free / 1e9, 2), "used_gb": round(u.used / 1e9, 2), "total_gb": round(u.total / 1e9, 2)}


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fence(text: str) -> str:
    """A code block whose fence is longer than any run of backticks inside."""
    longest = max((len(m) for m in re.findall(r"`+", text)), default=0)
    f = "`" * max(3, longest + 1)
    return f"{f}\n{text}\n{f}"


def on_output_list(path: str) -> bool:
    return ".." not in path.split("/") and any(p.match(path) for p in OUTPUT_PATTERNS)


def match_id_of(path: str) -> str | None:
    m = SESSION_PATH_RE.match(path)
    return f"{m.group(2)}T{m.group(3)}" if m else None


def code_pipeline_version(root: Path = REPO_ROOT) -> int | None:
    tree = ast.parse((root / "scripts" / "process_stats.py").read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(getattr(t, "id", "") == "PIPELINE_VERSION" for t in node.targets):
            return ast.literal_eval(node.value)
    return None


_PV_RE = re.compile(rb'"pipeline_version":\s*(\d+)')


def published_pipeline_versions() -> Counter:
    """pipeline_version stamped on each published match (read from the head
    of its JSON). Only matches in the manifest count: data/processed also
    holds a few orphan JSONs from old runs."""
    out = Counter()
    processed = REPO_ROOT / "data" / "processed"
    try:
        manifest = json.loads((processed / "matches.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        manifest = []
    for entry in manifest:
        p = processed / str(entry.get("file") or "")
        if not p.is_file():
            out[None] += 1
            continue
        with open(p, "rb") as f:
            m = _PV_RE.search(f.read(2048))
        out[int(m.group(1)) if m else None] += 1
    return out


def pipeline_modules() -> list[Path]:
    """process_stats.py and every scripts/ module it imports, transitively."""
    mods = {p.stem: p for p in SCRIPTS.glob("*.py")}
    imp = re.compile(r"^\s*(?:import|from)\s+([A-Za-z_]\w*)", re.M)
    seen, todo = set(), ["process_stats"]
    while todo:
        m = todo.pop()
        if m in seen or m not in mods:
            continue
        seen.add(m)
        for name in imp.findall(mods[m].read_text(encoding="utf-8", errors="replace")):
            if name in mods and name not in seen:
                todo.append(name)
    return [mods[m] for m in sorted(seen)]


_EXCLUDED_RE = re.compile(
    r"""data/(models|lego|audio)\b|["']data["']\s*/\s*["'](models|lego|audio)["']"""
)


def excluded_references() -> list[str]:
    hits = []
    for path in pipeline_modules():
        for n, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
            stripped = line.strip()
            if stripped.startswith("#"):
                continue
            if _EXCLUDED_RE.search(line):
                hits.append(f"{path.relative_to(REPO_ROOT)}:{n}: {stripped[:120]}")
    return hits


def strip_noise(value):
    if isinstance(value, dict):
        return {k: strip_noise(v) for k, v in value.items() if k not in NOISE_KEYS}
    if isinstance(value, list):
        return [strip_noise(v) for v in value]
    return value


def changed_paths() -> list[tuple[str, str]]:
    """(status, path) for every change in the working tree, untracked included."""
    out = sh(["git", "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"]).stdout
    items = []
    for rec in out.split(b"\0"):
        if not rec:
            continue
        status, path = rec[:2].decode(), rec[3:].decode("utf-8")
        items.append((status.strip(), path))
    return items


def is_noise_change(path: str) -> bool:
    if path in NOISE_FILES:
        return True
    if not path.endswith(".json"):
        return False
    try:
        old = json.loads(git("show", f"HEAD:{path}"))
        new = json.loads((REPO_ROOT / path).read_text(encoding="utf-8"))
    except (subprocess.CalledProcessError, OSError, ValueError):
        return False
    return strip_noise(old) == strip_noise(new)


def run_pipeline(force: bool = False, log_name: str = "pipeline.log") -> dict:
    t0 = time.monotonic()
    cmd = [sys.executable, "scripts/process_stats.py", "--no-sync", "--no-prompt"]
    if force:
        cmd.append("--force")
    proc = sh(cmd, check=False)
    log = (proc.stdout + proc.stderr).decode("utf-8", "replace")
    (WORK / log_name).write_text(log, encoding="utf-8")
    m = re.search(r"Done in [\d.]+s \((\d+) cached, (\d+) reprocessed\)", log)
    return {
        "returncode": proc.returncode,
        "seconds": round(time.monotonic() - t0, 1),
        "cached": int(m.group(1)) if m else None,
        "reprocessed": int(m.group(2)) if m else None,
        "tail": log[-3000:],
    }


# ---------------------------------------------------------------------------
# GitHub REST (plan and report jobs; the built-in token)
# ---------------------------------------------------------------------------

class Api:
    def __init__(self, token: str | None = None, repo: str | None = None):
        self.token = token or os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN", "")
        self.repo = repo or os.environ.get("GITHUB_REPOSITORY", "")
        self.base = os.environ.get("GITHUB_API_URL", "https://api.github.com")

    def call(self, method: str, path: str, body: dict | None = None, raw: bool = False, ok=(200, 201, 204)):
        url = path if path.startswith("http") else f"{self.base}{path}"
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, method=method, headers={
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "vsr-ci-uploads",
        })
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                payload = resp.read()
                status = resp.status
        except urllib.error.HTTPError as e:
            payload, status = e.read(), e.code
        if status not in ok:
            raise RuntimeError(f"{method} {path}: HTTP {status} {payload[:300]!r}")
        if raw:
            return payload
        return json.loads(payload) if payload else None

    def r(self, path: str) -> str:
        return f"/repos/{self.repo}{path}"

    def queue_refs(self, kind: str = "inbox") -> dict[str, str]:
        """{batch_id: commit} for one queue kind; names of the wrong form are ignored."""
        refs = self.call("GET", self.r(f"/git/matching-refs/heads/{kind}/")) or []
        out = {}
        for ref in refs:
            bid = ref["ref"].removeprefix(f"refs/heads/{kind}/")
            if BATCH_ID_RE.match(bid):
                out[bid] = ref["object"]["sha"]
        return out

    def main_sha(self) -> str:
        return self.call("GET", self.r("/git/ref/heads/main"))["object"]["sha"]


# ---------------------------------------------------------------------------
# preflight / dry-run
# ---------------------------------------------------------------------------

def cmd_preflight(args) -> int:
    info = {"disk": disk(), "python": sys.version.split()[0]}
    hits = excluded_references()
    code_pv = code_pipeline_version()
    pub = published_pipeline_versions()
    info.update({"code_pipeline_version": code_pv,
                 "published_pipeline_versions": {str(k): v for k, v in pub.items()}})
    lines = [
        "### Preflight",
        f"- Free disk: {info['disk']['free_gb']} GB of {info['disk']['total_gb']} GB",
        f"- Python {info['python']}",
        f"- Pipeline code version {code_pv}; published per-match versions {dict(pub)}",
    ]
    if hits:
        lines.append("- **A pipeline module references a folder left out of this checkout:**")
        lines += [f"  - `{h}`" for h in hits[:20]]
    summary("\n".join(lines))
    if args.json:
        Path(args.json).write_text(json.dumps(info, indent=2), encoding="utf-8")
    if hits:
        return 2
    if args.min_free_gb and info["disk"]["free_gb"] < args.min_free_gb:
        summary(f"**Stopping: under {args.min_free_gb} GB of disk free.**")
        return 3
    return 0


def cmd_dry_run(args) -> int:
    report = {"disk_before": disk()}
    code_pv = code_pipeline_version()
    pub = published_pipeline_versions()
    report["code_pipeline_version"] = code_pv
    report["published_pipeline_versions"] = {str(k): v for k, v in pub.items()}
    report["versions_match"] = set(pub) == {code_pv}
    report["pipeline"] = run_pipeline()
    report["disk_after"] = disk()

    parity = {}
    for path in PARITY_FILES:
        same = sh(["git", "diff", "--quiet", "HEAD", "--", path], check=False).returncode == 0
        parity[path] = "identical" if same else ("timestamps only" if is_noise_change(path) else "different")
    report["parity"] = parity

    changes = changed_paths()
    by_top = Counter()
    noise = 0
    off_list = []
    for _status, path in changes:
        top = "/".join(path.split("/")[:2]) if path.startswith("data/") else path.split("/")[0]
        by_top[top] += 1
        if is_noise_change(path):
            noise += 1
        if not on_output_list(path):
            off_list.append(path)
    report["changes"] = {"files": len(changes), "noise_only": noise, "by_folder": dict(by_top),
                         "off_output_list": off_list[:50]}

    if getattr(args, "extract_stem", ""):
        report["extract_check"] = extract_check(args.extract_stem)

    lines = [
        "### Dry run",
        f"- Pipeline: exit {report['pipeline']['returncode']} in {report['pipeline']['seconds']} s "
        f"({report['pipeline']['cached']} cached, {report['pipeline']['reprocessed']} reprocessed)",
        f"- Pipeline version: code {code_pv}, published {dict(pub)}"
        + ("" if report["versions_match"] else " **(mismatch: uploads would wait for a rebuild)**"),
        f"- Disk: {report['disk_before']['free_gb']} GB free before, {report['disk_after']['free_gb']} GB after",
        f"- Changed files: {len(changes)} ({noise} timestamp-only) {dict(by_top)}",
        "- Linux parity:",
    ]
    lines += [f"  - `{p}`: {v}" for p, v in parity.items()]
    if off_list:
        lines.append(f"- **{len(off_list)} changed path(s) are not on the output list:** "
                     + ", ".join(f"`{p}`" for p in off_list[:10]))
    if "extract_check" in report:
        ec = report["extract_check"]
        lines.append(f"- 3D extract `{args.extract_stem}`: {ec.get('result')} ({ec.get('seconds')} s)")
    summary("\n".join(lines))
    if getattr(args, "report", None):
        Path(args.report).write_text(json.dumps(report, indent=2), encoding="utf-8")
    return 0 if report["pipeline"]["returncode"] == 0 else 1


def extract_check(stem: str) -> dict:
    """Rebuild one committed 3D extract on this machine and compare bytes."""
    if not re.fullmatch(r"[a-z0-9_-]{1,64}", stem):
        return {"result": "not a map stem"}
    committed = REPO_ROOT / "data" / "render" / f"{stem}.3d.json"
    if not committed.exists():
        return {"result": "no committed extract to compare"}
    out = WORK / "extract" / f"{stem}.3d.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.monotonic()
    code = (
        "import sys; sys.path.insert(0, 'scripts'); import extract_3d; "
        f"extract_3d.extract_one({stem!r}, __import__('pathlib').Path({str(out)!r}))"
    )
    proc = sh([sys.executable, "-c", code], check=False)
    seconds = round(time.monotonic() - t0, 1)
    if proc.returncode != 0:
        return {"result": "failed", "seconds": seconds,
                "error": (proc.stderr or b"").decode("utf-8", "replace")[-1500:]}
    a, b = committed.read_bytes(), out.read_bytes()
    if a == b:
        return {"result": "identical", "seconds": seconds}
    try:
        same = json.loads(a) == json.loads(b)
    except ValueError:
        same = False
    return {"result": "same content, different bytes" if same else "different",
            "seconds": seconds, "committed_bytes": len(a), "rebuilt_bytes": len(b)}


# ---------------------------------------------------------------------------
# plan
# ---------------------------------------------------------------------------

def event_payload() -> dict:
    path = os.environ.get("GITHUB_EVENT_PATH")
    try:
        return json.loads(Path(path).read_text(encoding="utf-8")) if path else {}
    except (OSError, ValueError):
        return {}


def decide_mode(event: str, payload: dict, requested: str, actor: str, owner: str, ref: str) -> tuple[str | None, str]:
    """(mode or None to stop, reason). Pure: the plan job's first decision."""
    if event == "push":
        head = (payload.get("head_commit") or {}).get("message") or ""
        if PUBLISH_MARKER in head:
            return None, "This push is the workflow's own publish commit."
        touched = set()
        for c in payload.get("commits") or []:
            for key in ("added", "modified", "removed"):
                touched.update(c.get(key) or [])
        if "data/match_outcome_adjudications.json" in touched:
            return "outcomes", "The outcome file changed on main."
        if touched & set(F9_CURATED):
            return "f9", "An F9 alias file changed on main."
        return "process", "Output was pushed to main; queued uploads may go out."
    if event == "schedule":
        return "process", "Hourly sweep."
    if event == "workflow_dispatch":
        if ref != "refs/heads/main":
            raise SystemExit(f"Refusing to run from {ref}; runs start from main only.")
        mode = requested or "process"
        if mode not in ("process", "dry-run", "repair", "rebuild", "remove", "f9"):
            raise SystemExit(f"Unknown mode {mode!r}.")
        if mode in ("repair", "rebuild", "remove") and actor != owner:
            raise SystemExit(f"Mode {mode} runs only when the repository owner starts it ({actor} is not).")
        return mode, f"Started by {actor} ({mode})."
    return None, f"Nothing to do for a {event} event."


def published_version_from_api(api: Api) -> int | None:
    manifest = json.loads((REPO_ROOT / "data" / "processed" / "matches.json").read_text(encoding="utf-8"))
    if not manifest:
        return None
    newest = max(manifest, key=lambda m: m.get("date") or "")
    name = str(newest.get("file") or "")
    if not re.fullmatch(r"[A-Za-z0-9._-]+\.json", name):
        return None
    head = api.call("GET", api.r(f"/contents/data/processed/{name}?ref=main"), raw=True)[:4096]
    m = _PV_RE.search(head)
    return int(m.group(1)) if m else None


def last_portal_publish(api: Api) -> float | None:
    for c in api.call("GET", api.r("/commits?sha=main&per_page=30")) or []:
        commit = c.get("commit") or {}
        if PUBLISH_MARKER in (commit.get("message") or ""):
            when = (commit.get("committer") or {}).get("date")
            if when:
                return datetime.fromisoformat(when.replace("Z", "+00:00")).timestamp()
    return None


def f9_feed_changed(module=None) -> tuple[bool, str]:
    """Plan job: have the `vsr` games in F9bomber's feed changed since the
    committed snapshot? Never raises; a failed check starts no run."""
    try:
        if module is None:
            sys.path.insert(0, str(SCRIPTS))
            import f9_feed as module  # noqa: PLC0415 (sparse checkout: this file only)
        snapshot = load_json(REPO_ROOT / F9_SNAPSHOT, None)
        changed = module.feed_changed(module.fetch(), snapshot)
    except Exception as e:
        return False, f"F9 feed check skipped ({type(e).__name__}: {str(e)[:200]})."
    return changed, ("F9bomber's feed changed." if changed else "F9bomber's feed is unchanged.")


def cmd_plan(args) -> int:
    event = os.environ.get("GITHUB_EVENT_NAME", "")
    actor = os.environ.get("ACTOR", "")
    owner = os.environ.get("OWNER", "")
    try:
        mode, reason = decide_mode(event, event_payload(), os.environ.get("MODE", ""), actor, owner,
                                   os.environ.get("GITHUB_REF", ""))
    except SystemExit as e:
        summary(f"### Plan\n- **Refused:** {e}")
        set_output(run="false", wait="false", mode="none")
        return 1
    if mode is None:
        summary(f"### Plan\n- {reason} Nothing to do.")
        set_output(run="false", wait="false", mode="none")
        return 0

    api = Api()
    queued = api.queue_refs("inbox")
    lines = ["### Plan", f"- {reason}", f"- {len(queued)} upload(s) queued."]
    if mode == "process" and not queued:
        changed, why = f9_feed_changed()
        lines.append(f"- {why}")
        if not changed:
            summary("\n".join(lines + ["- Nothing queued; done."]))
            set_output(run="false", wait="false", mode=mode)
            return 0
        mode = "f9"

    if mode in ("process", "outcomes", "repair", "remove", "f9"):
        code_v = code_pipeline_version()
        data_v = published_version_from_api(api)
        lines.append(f"- Pipeline code version {code_v}, published data {data_v}.")
        if code_v is not None and data_v is not None and code_v > data_v:
            lines.append("- **Waiting for a rebuild**: push the reprocessed output or start the rebuild mode.")
            summary("\n".join(lines))
            set_output(run="false", wait="true", mode=mode)
            return 0

    # Pacing: uploads only. Runs the owner starts, dry runs and outcome edits go at once.
    paced = mode == "process" and not (event == "workflow_dispatch" and actor == owner)
    if paced:
        last = last_portal_publish(api)
        if last is not None:
            gap = time.time() - last
            if gap < PACE_SEC:
                wait = int(PACE_SEC - gap) + 5
                lines.append(f"- Last portal publish {int(gap // 60)} min ago; waiting {wait // 60} min.")
                summary("\n".join(lines))
                lines = []
                time.sleep(wait)
    summary("\n".join(lines + [f"- Running in mode {mode}."]) if lines else f"- Running in mode {mode}.")
    set_output(run="true", wait="false", mode=mode)
    return 0


# ---------------------------------------------------------------------------
# process: the queue
# ---------------------------------------------------------------------------

def remote_url() -> str:
    return os.environ.get("CI_UPLOADS_REMOTE") or f"https://github.com/{os.environ.get('GITHUB_REPOSITORY', '')}.git"


def remote_heads(prefix: str) -> dict[str, str]:
    """{ref: sha} on the remote under refs/heads/<prefix>."""
    out = git("ls-remote", remote_url(), f"refs/heads/{prefix}*", env=git_env(os.environ.get("GH_TOKEN")))
    refs = {}
    for line in out.splitlines():
        sha, ref = line.split("\t", 1)
        refs[ref] = sha
    return refs


def remote_main() -> str:
    refs = remote_heads("main")
    return refs.get("refs/heads/main", "")


def validate_batch(commit: str, batch_id: str) -> tuple[dict | None, list[dict], str | None]:
    """Read and check one queued batch commit. Returns (record, files, problem)."""
    try:
        raw = git("show", f"{commit}:{RECORD_PATH}")
        record = json.loads(raw)
    except (subprocess.CalledProcessError, ValueError):
        return None, [], "The batch record is missing or not JSON."
    if not isinstance(record, dict) or not isinstance(record.get("files"), list) or not record["files"]:
        return None, [], "The batch record lists no files."
    listing = {}
    for line in git("ls-tree", "-r", "-l", "-z", commit).split("\0"):
        if not line:
            continue
        meta, path = line.split("\t", 1)
        mode, kind, sha, size = meta.split()
        listing[path] = (mode, kind, sha, int(size) if size.isdigit() else -1)
    files, seen = [], set()
    for f in record["files"]:
        if not isinstance(f, dict):
            return record, [], "A file entry in the record is not an object."
        path = f.get("path")
        if not isinstance(path, str) or not SESSION_PATH_RE.match(path):
            return record, [], f"A file has a path of the wrong form: {str(path)[:100]!r}."
        if path in seen:
            return record, [], f"{path} is listed twice."
        seen.add(path)
        entry = listing.get(path)
        if not entry or entry[0] != "100644" or entry[1] != "blob":
            return record, [], f"{path} is not a regular file in the batch."
        if entry[2] != f.get("blob_sha"):
            return record, [], f"{path} does not match the record's blob SHA."
        if not 0 < entry[3] <= MAX_SESSION_BYTES:
            return record, [], f"{path} has a size outside the limits."
        outcome = f.get("outcome")
        if outcome is not None:
            if not isinstance(outcome, dict) or outcome.get("answer") not in OUTCOME_TOKENS:
                outcome = None
        files.append({"path": path, "blob_sha": entry[2], "size": entry[3], "match_id": match_id_of(path),
                      "outcome": outcome, "notices": [], "state": "queued"})
    extra = set(listing) - seen - {RECORD_PATH}
    if extra:
        return record, [], f"The batch holds files the record does not list: {sorted(extra)[:3]}."
    return record, files, None


def load_queue() -> list[dict]:
    """Fetch every inbox branch and check it. Each batch is a commit with
    no parent holding only its files and the batch record."""
    heads = remote_heads("inbox/")
    batches = []
    if not heads:
        return batches
    env = git_env(os.environ.get("GH_TOKEN"))
    git("fetch", "-q", "--no-tags", "--depth=1", remote_url(), "+refs/heads/inbox/*:refs/portal/inbox/*", env=env)
    for ref, sha in sorted(heads.items()):
        bid = ref.removeprefix("refs/heads/inbox/")
        if not BATCH_ID_RE.match(bid):
            continue
        record, files, problem = validate_batch(sha, bid)
        batches.append({
            "id": bid, "commit": sha, "files": files, "state": "failed" if problem else "queued",
            "error": problem, "uploader": (record or {}).get("uploader_name") or (record or {}).get("uploader_steam64"),
        })
    return batches


def main_blob(path: str) -> str | None:
    out = git("ls-tree", "HEAD", "--", path)
    return out.split()[2] if out else None


def plan_batches(batches: list[dict]) -> list[dict]:
    """Decide per file and per batch what this run does. Mutates the batches:
    files already on main are done, files differing from main are flagged,
    two batches sharing a match id set the later one aside, and only the
    first MAX_BATCHES_PER_RUN are staged."""
    ids_in_run: dict[str, str] = {}
    staged_batches = 0
    for b in batches:
        if b["state"] != "queued":
            continue
        clash = False
        for f in b["files"]:
            on_main = main_blob(f["path"])
            if on_main == f["blob_sha"]:
                f["state"] = "already_on_main"
            elif on_main:
                f["state"] = "main_differs"
                f["notices"].append("A different file with this name is already on main; main wins.")
            else:
                other = ids_in_run.get(f["match_id"])
                if other and other != f["path"]:
                    clash = True
        if clash or staged_batches >= MAX_BATCHES_PER_RUN:
            b["state"] = "set_aside"
            b["error"] = "Shares a match id with another upload in this run." if clash else "Over this run's limit."
            continue
        todo = [f for f in b["files"] if f["state"] == "queued"]
        if not todo:
            b["state"] = "done"
            continue
        for f in todo:
            ids_in_run[f["match_id"]] = f["path"]
        b["state"] = "staged"
        staged_batches += 1
    return batches


def stage(batches: list[dict]) -> None:
    for b in batches:
        if b["state"] != "staged":
            continue
        for f in b["files"]:
            if f["state"] != "queued":
                continue
            data = sh(["git", "cat-file", "blob", f["blob_sha"]]).stdout
            dest = REPO_ROOT / f["path"]
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            got = git("hash-object", "--", f["path"])
            if got != f["blob_sha"]:
                raise RuntimeError(f"Staged {f['path']} does not hash to its blob SHA.")
            f["state"] = "staged"


def reset_tree() -> None:
    git("reset", "-q", "--hard", "HEAD")
    git("clean", "-q", "-fd", "--", "data", "player", "map")


def checkout_main(sha: str) -> None:
    env = git_env(os.environ.get("GH_TOKEN"))
    git("fetch", "-q", "--no-tags", "--depth=1", remote_url(), "refs/heads/main", env=env)
    got = git("rev-parse", "FETCH_HEAD")
    git("checkout", "-q", "--force", "--detach", got)
    git("clean", "-q", "-fd", "--", "data", "player", "map")
    if got != sha:
        summary(f"- main moved again, to {got[:12]}.")


# ---------------------------------------------------------------------------
# process: outcomes
# ---------------------------------------------------------------------------

def load_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def receipts() -> dict:
    return load_json(REPO_ROOT / "data" / "duplicate_recordings.json", {}).get("recordings", {})


def receipt_for(path: str, recs: dict) -> tuple[str, dict] | None:
    m = SESSION_PATH_RE.match(path)
    if not m:
        return None
    folder, name = m.group(1), path.rsplit("/", 1)[1]
    for discarded_id, rec in recs.items():
        if isinstance(rec, dict) and rec.get("submitter") == folder and rec.get("source_file") == name:
            return discarded_id, rec
    return None


def apply_outcomes(batches: list[dict], main_adjudications: dict) -> int:
    """Write each answered upload's outcome with the pipeline's make_entry.
    main wins: a game already signed off on main keeps its answer. The
    answer is applied only when the pipeline's own commanders agree."""
    sys.path.insert(0, str(SCRIPTS))
    import adjudication  # noqa: E402  (vsr.bz scripts/)

    store = adjudication.load_adjudications()
    recs = receipts()
    written = 0
    for b in batches:
        if b["state"] != "staged":
            continue
        for f in b["files"]:
            o = f.get("outcome")
            if f["state"] != "staged" or not o:
                continue
            mid = f["match_id"]
            if receipt_for(f["path"], recs):
                f["outcome_result"] = "not applied: another recording of this game was kept"
                continue
            if mid in main_adjudications:
                f["outcome_result"] = f"not applied: main already has {main_adjudications[mid].get('outcome')}"
                continue
            if mid in store:
                f["outcome_result"] = "not applied: another upload answered first"
                continue
            md = load_json(REPO_ROOT / "data" / "processed" / f"{mid}.json", None)
            if not md:
                f["outcome_result"] = "not applied: the game was not published"
                continue
            leaders = (md.get("match") or {}).get("team_leaders") or {}
            want = o.get("commanders") or {}
            mismatch = [k for k in ("1", "2")
                        if want.get(k) and (leaders.get(k) or {}).get("s64") and
                        str((leaders.get(k) or {}).get("s64")) != str(want.get(k))]
            if mismatch:
                f["outcome_result"] = "not applied: the pipeline's commanders differ from the preview"
                continue
            entry = adjudication.make_entry(md, o["answer"])
            entry["note"] = f"Upload portal: answered by {str(b.get('uploader') or '?')[:64]}"
            store[mid] = entry
            f["outcome_result"] = f"applied: {o['answer']}"
            written += 1
    if written:
        adjudication.save_adjudications(store)
    return written


# ---------------------------------------------------------------------------
# process: checking the result
# ---------------------------------------------------------------------------

def rewrite_bound(mode: str, staged_files: int, outcomes: int) -> int | None:
    if mode in ("rebuild", "repair"):
        return None
    return 20 + 3 * staged_files + 2 * outcomes


def check_result(mode: str, batches: list[dict], remove_path: str | None, outcomes: int) -> dict:
    """What changed, whether it may be published, and why not."""
    changes = changed_paths()
    recs = receipts()
    manifest = load_json(REPO_ROOT / "data" / "processed" / "matches.json", [])
    published_ids = {m.get("id") for m in manifest if isinstance(m, dict)}
    staged = {f["path"]: f for b in batches if b["state"] == "staged" for f in b["files"] if f["state"] == "staged"}
    remove_id = match_id_of(remove_path) if remove_path else None
    problems, modified_matches, real_changes = [], 0, 0
    deletions, files = [], []

    for status, path in changes:
        if not on_output_list(path):
            problems.append(f"{path} is not on the output list.")
            continue
        deleted = status == "D"
        if deleted:
            deletions.append(path)
        else:
            files.append(path)
        if SESSION_PATH_RE.match(path) or path.startswith("data/sessions/"):
            if deleted:
                rc = receipt_for(path, recs)
                if path == remove_path:
                    pass
                elif not (rc and rc[1].get("raw_removed")):
                    problems.append(f"{path} was deleted without a duplicate receipt.")
            elif status in ("??", "A"):
                if path not in staged:
                    problems.append(f"{path} appeared but was not uploaded.")
            else:
                problems.append(f"{path} is an existing session file and was modified.")
        m = PER_MATCH_RE.match(path) or REPLAY_RE.match(path)
        if m and deleted and m.group(1) not in recs and m.group(1) != remove_id:
            problems.append(f"{path} was deleted without a duplicate receipt.")
        if PER_MATCH_RE.match(path) and status == "M" and not is_noise_change(path):
            modified_matches += 1
        if not deleted and status == "M" and is_noise_change(path):
            continue
        real_changes += 1

    for path, f in staged.items():
        mid = f["match_id"]
        if mid in published_ids or receipt_for(path, recs):
            f["state"] = "published" if mid in published_ids and not receipt_for(path, recs) else "merged"
        else:
            f["state"] = "unpublished"
            problems.append(f"{path} was neither published nor recorded as a duplicate.")

    bound = rewrite_bound(mode, len(staged), outcomes)
    if bound is not None and modified_matches > bound:
        problems.append(f"{modified_matches} existing matches were rewritten (limit {bound}).")
    return {"problems": problems, "files": files, "deletions": deletions,
            "real_changes": real_changes, "modified_matches": modified_matches, "bound": bound}


def pack(check: dict, result: dict) -> Path:
    out = WORK / "out"
    if out.exists():
        shutil.rmtree(out)
    (out / "files").mkdir(parents=True)
    listing = {}
    for path in check["files"]:
        src = REPO_ROOT / path
        if src.is_symlink() or not src.is_file():
            raise RuntimeError(f"{path} is not a regular file.")
        dest = out / "files" / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)
        listing[path] = {"blob_sha": git("hash-object", "--", path), "size": src.stat().st_size}
    (out / "files.json").write_text(json.dumps(listing, indent=1, sort_keys=True), encoding="utf-8")
    (out / "deletions.json").write_text(json.dumps(sorted(check["deletions"]), indent=1), encoding="utf-8")
    (out / "result.json").write_text(json.dumps(result, indent=1, sort_keys=True), encoding="utf-8")
    return out


def unstage(batches: list[dict]) -> None:
    for b in batches:
        for f in b["files"]:
            if f["state"] == "staged":
                f["state"] = "queued"


def run_with_isolation(batches: list[dict], force: bool) -> dict:
    """Run the pipeline on everything staged. If it fails, try each upload
    alone so a bad one is set aside and the rest still publish."""
    stage(batches)
    run = run_pipeline(force=force)
    staged = [b for b in batches if b["state"] == "staged"]
    if run["returncode"] == 0 or not staged or force:
        return run
    summary("- The pipeline failed with every upload staged; trying each upload alone.")
    good = []
    for b in staged:
        reset_tree()
        unstage(staged)
        stage([b])
        attempt = run_pipeline(log_name=f"pipeline-{b['id']}.log")
        if attempt["returncode"] == 0:
            good.append(b)
        else:
            b["error"] = "The pipeline failed on this upload:\n" + attempt["tail"][-1500:]
    reset_tree()
    unstage(staged)
    for b in staged:
        if b not in good:
            b["state"] = "failed"
    stage(good)
    return run_pipeline(log_name="pipeline-final.log")


def process_once(mode: str, remove_path: str | None) -> dict:
    base = git("rev-parse", "HEAD")
    result = {"mode": mode, "base_sha": base, "started_at": now_iso(), "batches": [], "publish": False,
              "stop": None, "outcomes_written": 0, "remove_path": remove_path}
    main_adjudications = load_json(REPO_ROOT / "data" / "match_outcome_adjudications.json", {}).get("adjudications", {})

    batches = []
    if mode in ("process", "outcomes", "repair", "rebuild", "f9"):
        batches = plan_batches(load_queue())
    if mode == "remove":
        if not remove_path or not SESSION_PATH_RE.match(remove_path) or not main_blob(remove_path):
            result["stop"] = f"{remove_path!r} is not a session file on main."
            return result
        mid = match_id_of(remove_path)
        blob = main_blob(remove_path)
        (REPO_ROOT / remove_path).unlink()
        for p in (f"data/processed/{mid}.json", f"data/processed/replay/{mid}.bin.gz"):
            (REPO_ROOT / p).unlink(missing_ok=True)
        removed_file = REPO_ROOT / "data" / "removed_sessions.json"
        removed = load_json(removed_file, {"schema_version": 1, "sessions": {}})
        removed.setdefault("sessions", {})[blob] = {"path": remove_path, "match_id": mid, "removed_at": now_iso()}
        removed_file.write_text(json.dumps(removed, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    run = run_with_isolation(batches, force=(mode == "rebuild"))
    result["pipeline"] = {k: run[k] for k in ("returncode", "seconds", "cached", "reprocessed")}
    if run["returncode"] != 0:
        result["stop"] = "The pipeline failed:\n" + run["tail"][-2000:]
        result["batches"] = batches
        return result

    outcomes = apply_outcomes(batches, main_adjudications)
    result["outcomes_written"] = outcomes
    if outcomes:
        second = run_pipeline(log_name="pipeline-pass2.log")
        result["pipeline_pass2"] = {k: second[k] for k in ("returncode", "seconds", "cached", "reprocessed")}
        if second["returncode"] != 0:
            result["stop"] = "The second pipeline pass (outcomes) failed:\n" + second["tail"][-2000:]
            result["batches"] = batches
            return result

    check = check_result(mode, batches, remove_path, outcomes)
    result["batches"] = batches
    result["check"] = {k: check[k] for k in ("problems", "real_changes", "modified_matches", "bound")}
    unpublished = [b for b in batches if any(f["state"] == "unpublished" for f in b["files"])]
    for b in unpublished:
        b["state"] = "failed"
        b["error"] = "The pipeline neither published nor merged a file of this upload."
    if check["problems"]:
        result["stop"] = "The result failed the checks:\n" + "\n".join(check["problems"][:30])
        return result
    if check["real_changes"] == 0:
        result["note"] = "Only timestamps changed; nothing to publish."
        return result
    result["publish"] = True
    result["files"] = len(check["files"])
    result["deletions"] = len(check["deletions"])
    pack(check, result)
    return result


def cmd_process(args) -> int:
    mode = os.environ.get("MODE") or "process"
    if mode == "dry-run":
        ns = argparse.Namespace(extract_stem=os.environ.get("EXTRACT_STEM", ""), report=str(WORK / "dry-run.json"))
        rc = cmd_dry_run(ns)
        write_result({"mode": mode, "publish": False, "batches": [], "stop": None if rc == 0 else "dry run failed"})
        set_output(publish="false")
        return rc
    remove_path = os.environ.get("REMOVE_PATH") or None
    if remove_path and mode != "remove":
        remove_path = None
    result = None
    for attempt in range(1, MAX_ATTEMPTS + 1):
        result = process_once(mode, remove_path)
        result["attempt"] = attempt
        if result["stop"] or not result["publish"]:
            break
        tip = remote_main()
        if tip == result["base_sha"]:
            break
        summary(f"- main moved to {tip[:12]} during the run; starting over ({attempt} of {MAX_ATTEMPTS}).")
        if attempt == MAX_ATTEMPTS:
            result["publish"] = False
            result["stop"] = "main kept moving during the run."
            break
        checkout_main(tip)
    write_result(result)
    lines = ["### Process", f"- Mode {mode}, base {result['base_sha'][:12]}."]
    for b in result["batches"]:
        lines.append(f"- `{b['id']}`: {b['state']}" + (f" ({b['error'].splitlines()[0]})" if b.get("error") else ""))
        for f in b["files"]:
            lines.append(f"  - `{f['path']}`: {f['state']}" + (f"; outcome {f['outcome_result']}" if f.get("outcome_result") else ""))
    if result.get("stop"):
        lines.append("- **Stopped:**\n" + fence(result["stop"]))
    elif result.get("note"):
        lines.append(f"- {result['note']}")
    elif result["publish"]:
        lines.append(f"- Ready to publish {result['files']} file(s), {result['deletions']} deletion(s).")
    summary("\n".join(lines))
    set_output(publish="true" if result["publish"] else "false")
    return 0


def write_result(result: dict) -> None:
    clean = json.loads(json.dumps(result, default=str))
    (WORK / "result.json").write_text(json.dumps(clean, indent=1, sort_keys=True), encoding="utf-8")


# ---------------------------------------------------------------------------
# publish
# ---------------------------------------------------------------------------

def template_parts(template: str) -> list[str]:
    return re.split(r"\{\{[A-Z_0-9]+\}\}", template)


_STUB_SAFE = re.compile(r'^[^<>\r\n]*$')


# generate_player_pages._alias_trampoline_html: an alias account's page
# forwards to its target's.
TRAMPOLINE_RE = re.compile(
    r'<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <title>VSR</title>\n'
    r'  <meta name="robots" content="noindex">\n'
    r'  <meta http-equiv="refresh" content="0;url=\.\./(?P<a>[a-z0-9-]{1,64})/">\n'
    r'  <link rel="canonical" href="https://vsr\.bz/player/(?P<b>[a-z0-9-]{1,64})/">\n'
    r'  <script>location\.replace\("\.\./(?P<c>[a-z0-9-]{1,64})/" \+ location\.search \+ location\.hash\);</script>\n'
    r'</head>\n<body></body>\n</html>\n')


WRAPPED_MARK = "<!-- Generated by scripts/generate_wrapped_pages.py. Edit wrapped/{year}/index.html instead. -->"


def wrapped_stub_template(page: str, year: int) -> str | None:
    """A Wrapped link page's template: the year page (wrapped/<year>/index.html)
    with {{NAME}}, {{PAGE}} and {{KEY}} where one player's values go. A copy
    of generate_wrapped_pages.stub_template, because the publish job runs this
    file alone; scripts/check_wrapped.py fails if the two differ. None when
    the year page lacks a place the generator edits."""
    title = f"{{{{NAME}}}}: {year} Wrapped · VSR"
    desc = f"{{{{NAME}}}} in {year}: games, hours, highlights, lowlights and where they rank in the VSR playerbase."
    home = f'"https://vsr.bz/wrapped/{year}/"'
    out = page.replace("../../", "../../../")
    out, n_title = re.subn(r"<title>.*?</title>", f"<title>{title}</title>", out, count=1, flags=re.S)
    out, n_desc = re.subn(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{desc}">', out, count=1)
    out, n_ogt = re.subn(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{title}">', out, count=1)
    out, n_ogd = re.subn(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{desc}">', out, count=1)
    n_home = out.count(home)
    out = out.replace(home, f'"https://vsr.bz/wrapped/{year}/{{{{PAGE}}}}/"')
    out, n_body = re.subn(r'<body data-year="(\d+)">', r'<body data-year="\1" data-player="{{KEY}}">', out, count=1)
    if not (n_title and n_desc and n_ogt and n_ogd and n_body) or n_home != 2:
        return None
    return out.replace("<!doctype html>", "<!doctype html>\n" + WRAPPED_MARK.format(year=year), 1)


def stub_ok(content: str, template: str, kind: str = "player") -> str | None:
    """A generated page stub must be its template with plain values in the
    marked places (or, for players, the alias redirect). Returns a problem
    or None."""
    # a Windows clone with core.autocrlf writes CRLF; the runner never does
    content, template = content.replace("\r\n", "\n"), template.replace("\r\n", "\n")
    if kind == "player":
        t = TRAMPOLINE_RE.fullmatch(content)
        if t:
            return None if t["a"] == t["b"] == t["c"] else "is a redirect with mismatched targets"
    names = re.findall(r"\{\{([A-Z_0-9]+)\}\}", template)
    parts = template_parts(template)
    pattern = "".join(re.escape(p) + ("(.*?)" if i < len(names) else "") for i, p in enumerate(parts))
    m = re.fullmatch(pattern, content, flags=re.S)
    if not m:
        return "does not match its template"
    for name, value in zip(names, m.groups()):
        if not _STUB_SAFE.match(value):
            return f"{name} holds markup or a line break"
        if name.endswith("_JS"):
            if re.search(r'(?<!\\)"', value) or "</" in value:
                return f"{name} breaks out of its string"
        elif '"' in value:
            return f"{name} holds a quote"
        if name in ("TEMPLATE_VERSION",) and not value.isdigit():
            return f"{name} is not a number"
    return None


def build_message(result: dict) -> str:
    batches = [b for b in result.get("batches", []) if b.get("state") == "staged"]
    files = [f for b in batches for f in b["files"] if f["state"] in ("published", "merged")]
    head = {
        "remove": f"{PUBLISH_MARKER} Remove {result.get('remove_path')}",
        "rebuild": f"{PUBLISH_MARKER} Full rebuild",
        "repair": f"{PUBLISH_MARKER} Repair",
        "outcomes": f"{PUBLISH_MARKER} Apply outcome edits",
        "f9": f"{PUBLISH_MARKER} Update F9bomber community games",
    }.get(result.get("mode"), f"{PUBLISH_MARKER} Publish {len(files)} game(s) from {len(batches)} upload(s)")
    lines = [head, ""]
    for b in batches:
        lines.append(f"inbox/{b['id']} ({b.get('uploader') or '?'})")
        for f in b["files"]:
            out = f"  {f['path']}  {f.get('match_id')}  {f['state']}"
            if f.get("outcome_result"):
                out += f"  outcome {f['outcome_result']}"
            lines.append(out)
    return "\n".join(lines).strip() + "\n"


def cmd_publish(args) -> int:
    gd = ["--git-dir", args.git_dir]
    art = Path(args.artifact)
    result = json.loads((art / "result.json").read_text(encoding="utf-8"))
    listing = json.loads((art / "files.json").read_text(encoding="utf-8"))
    deletions = json.loads((art / "deletions.json").read_text(encoding="utf-8"))
    mode = os.environ.get("MODE") or result.get("mode") or "process"
    actor, owner = os.environ.get("ACTOR", ""), os.environ.get("OWNER", "")
    remove_path = os.environ.get("REMOVE_PATH") or None

    def refuse(why: str) -> int:
        summary("### Publish\n- **Refused:**\n" + fence(why))
        set_output(pushed="false", moved="false", commit="")
        return 1

    tip = git(*gd, "rev-parse", "HEAD")
    if tip != result.get("base_sha"):
        summary(f"### Publish\n- main moved to {tip[:12]} after processing; nothing pushed.")
        set_output(pushed="false", moved="true", commit="")
        return 0
    if result.get("mode") != mode:
        return refuse("The artifact was made for another mode.")
    if mode == "remove" and (actor != owner or remove_path != result.get("remove_path")):
        return refuse("Remove mode runs only for the repository owner and the named file.")

    # The artifact holds exactly the listed files, all regular.
    root = art / "files"
    found = set()
    for p in root.rglob("*"):
        if p.is_symlink():
            return refuse(f"{p.relative_to(root)} is a link.")
        if p.is_file():
            found.add(p.relative_to(root).as_posix())
    if found != set(listing):
        return refuse("The artifact's files do not match its listing.")

    staged = {f["path"]: f for b in result.get("batches", []) if b.get("state") == "staged"
              for f in b["files"] if f.get("state") in ("published", "merged")}
    new_recs = {}
    if "data/duplicate_recordings.json" in listing:
        new_recs = json.loads((root / "data/duplicate_recordings.json").read_text(encoding="utf-8")).get("recordings", {})
    else:
        new_recs = json.loads(git(*gd, "show", "HEAD:data/duplicate_recordings.json") or "{}").get("recordings", {})
    templates = {}

    def main_entry(path: str) -> str | None:
        out = git(*gd, "ls-tree", "HEAD", "--", path)
        return out.split()[2] if out else None

    modified_matches = 0
    updates = []
    for path, info in sorted(listing.items()):
        if not on_output_list(path):
            return refuse(f"{path} is not on the output list.")
        blob = git(*gd, "hash-object", "-w", "--", str(root / path))
        if blob != info.get("blob_sha"):
            return refuse(f"{path} does not hash to its listed SHA.")
        current = main_entry(path)
        if path.startswith("data/sessions/"):
            if current and current != blob:
                return refuse(f"{path} would modify an existing session file.")
            if not current and (path not in staged or staged[path]["blob_sha"] != blob):
                return refuse(f"{path} is a new session file that was not uploaded.")
        if STUB_RE.match(path):
            kind = path.split("/", 1)[0]
            if kind not in templates:
                # raw bytes: git() strips the trailing newline the stub keeps
                templates[kind] = sh(["git", *gd, "show", f"HEAD:scripts/{kind}_template.html"]).stdout.decode("utf-8")
            problem = stub_ok((root / path).read_bytes().decode("utf-8"), templates[kind], kind)
            if problem:
                return refuse(f"{path} {problem}.")
        wrapped = WRAPPED_STUB_RE.match(path)
        if wrapped:
            year = wrapped.group(1)
            if year not in templates:
                page = sh(["git", *gd, "show", f"HEAD:wrapped/{year}/index.html"], check=False)
                templates[year] = (wrapped_stub_template(page.stdout.decode("utf-8"), int(year))
                                   if page.returncode == 0 else None)
            if templates[year] is None:
                return refuse(f"{path} has no year page on main to be checked against.")
            problem = stub_ok((root / path).read_bytes().decode("utf-8"), templates[year], "wrapped")
            if problem:
                return refuse(f"{path} {problem}.")
        if PER_MATCH_RE.match(path) and current and current != blob:
            modified_matches += 1
        if current != blob:
            updates.append((path, blob))

    remove_id = match_id_of(remove_path) if (mode == "remove" and remove_path) else None
    for path in deletions:
        if not on_output_list(path):
            return refuse(f"Deleting {path} is not allowed.")
        if not main_entry(path):
            continue
        if path.startswith("data/sessions/"):
            folder, name = path.split("/")[2], path.rsplit("/", 1)[1]
            receipted = any(isinstance(r, dict) and r.get("submitter") == folder and r.get("source_file") == name
                            and r.get("raw_removed") for r in new_recs.values())
            if not receipted and path != (remove_path if mode == "remove" else None):
                return refuse(f"Deleting {path} needs a duplicate receipt.")
            continue
        m = PER_MATCH_RE.match(path) or REPLAY_RE.match(path)
        if not m or (m.group(1) not in new_recs and m.group(1) != remove_id):
            return refuse(f"Deleting {path} is not allowed.")

    bound = rewrite_bound(mode, len(staged), int(result.get("outcomes_written") or 0))
    if bound is not None and modified_matches > bound:
        return refuse(f"{modified_matches} existing matches would be rewritten (limit {bound}).")
    if not updates and not deletions:
        summary("### Publish\n- Nothing differs from main; nothing pushed.")
        set_output(pushed="false", moved="false", commit="")
        return 0

    index = Path(tempfile.mkdtemp()) / "index"
    env = dict(os.environ, GIT_INDEX_FILE=str(index))
    git(*gd, "read-tree", "HEAD", env=env)
    # --index-info works without a working tree; mode 0 removes the entry
    info = "".join(f"100644 {blob}\t{path}\0" for path, blob in updates)
    info += "".join(f"0 {'0' * 40}\t{path}\0" for path in deletions)
    sh(["git", *gd, "update-index", "-z", "--index-info"], env=env, input=info.encode("utf-8"))
    # --missing-ok: main's blobs were never fetched, and checking them would fetch each one
    tree = git(*gd, "write-tree", "--missing-ok", env=env)
    ident = {"GIT_AUTHOR_NAME": "VSR upload portal", "GIT_AUTHOR_EMAIL": "upload-portal@users.noreply.github.com",
             "GIT_COMMITTER_NAME": "VSR upload portal", "GIT_COMMITTER_EMAIL": "upload-portal@users.noreply.github.com"}
    commit = sh(["git", *gd, "commit-tree", tree, "-p", tip, "-F", "-"], env=dict(os.environ, **ident),
                input=build_message(result).encode()).stdout.decode().strip()
    push = sh(["git", *gd, "push", "--porcelain", remote_url(), f"{commit}:refs/heads/main"], check=False,
              env=git_env(os.environ.get("PUBLISH_TOKEN")))
    if push.returncode != 0:
        text = (push.stdout + push.stderr).decode("utf-8", "replace")
        token = os.environ.get("PUBLISH_TOKEN")
        if token:
            text = text.replace(token, "***")
        moved = "rejected" in text or "fetch first" in text or "non-fast-forward" in text
        summary("### Publish\n- Push refused" + (" (main moved)" if moved else "") + ":\n" + fence(text[-1500:]))
        set_output(pushed="false", moved="true" if moved else "false", commit="")
        return 0 if moved else 1
    summary(f"### Publish\n- Pushed {commit[:12]}: {len(updates)} file(s), {len(deletions)} deletion(s).")
    set_output(pushed="true", moved="false", commit=commit)
    return 0


# ---------------------------------------------------------------------------
# report
# ---------------------------------------------------------------------------

def attempts_so_far(api: Api, commit: str) -> int:
    try:
        st = api.call("GET", api.r(f"/commits/{commit}/status"))
    except RuntimeError:
        return 0
    for s in st.get("statuses", []):
        if s.get("context") == STATUS_CONTEXT:
            m = re.search(r"attempt (\d+) of", s.get("description") or "")
            return int(m.group(1)) if m else 0
    return 0


def set_status(api: Api, commit: str, state: str, description: str, url: str | None) -> None:
    body = {"state": state, "context": STATUS_CONTEXT, "description": description[:139]}
    if url:
        body["target_url"] = url
    api.call("POST", api.r(f"/statuses/{commit}"), body)


def move_ref(api: Api, src_kind: str, dest_kind: str, bid: str, sha: str) -> None:
    api.call("POST", api.r("/git/refs"), {"ref": f"refs/heads/{dest_kind}/{bid}", "sha": sha}, ok=(201, 422))
    api.call("DELETE", api.r(f"/git/refs/heads/{src_kind}/{bid}"), ok=(204, 404, 422))


def on_main(api: Api, commit: str, path: str, blob: str) -> bool:
    folder = path.rsplit("/", 1)[0]
    try:
        items = api.call("GET", api.r(f"/contents/{folder}?ref={commit}"))
    except RuntimeError:
        return False
    return any(i.get("path") == path and i.get("sha") == blob for i in items or [])


def upsert_issue(api: Api, body: str, close: bool = False) -> None:
    issues = api.call("GET", api.r("/issues?state=open&per_page=50")) or []
    mine = next((i for i in issues if i.get("title") == ISSUE_TITLE and "pull_request" not in i), None)
    if close:
        if mine:
            api.call("POST", api.r(f"/issues/{mine['number']}/comments"), {"body": body})
            api.call("PATCH", api.r(f"/issues/{mine['number']}"), {"state": "closed"})
        return
    if mine:
        api.call("POST", api.r(f"/issues/{mine['number']}/comments"), {"body": body})
    else:
        api.call("POST", api.r("/issues"), {"title": ISSUE_TITLE, "body": body})


def cmd_report(args) -> int:
    api = Api()
    run_url = os.environ.get("RUN_URL") or None
    plan_run = os.environ.get("PLAN_RUN") == "true"
    plan_wait = os.environ.get("PLAN_WAIT") == "true"
    queued = api.queue_refs("inbox")
    lines = ["### Report"]

    if plan_wait:
        for bid, sha in queued.items():
            set_status(api, sha, "pending", "Waiting for a rebuild: the pipeline code is newer than the published data.",
                       run_url)
        summary("\n".join(lines + [f"- {len(queued)} upload(s) marked as waiting for a rebuild."]))
        return 0
    if not plan_run:
        summary("\n".join(lines + ["- Nothing ran."]))
        return 0

    result_path = Path(args.result) if args.result else WORK / "result.json"
    result = load_json(result_path, None)
    process_ok = os.environ.get("PROCESS_RESULT") == "success"
    publish_result = os.environ.get("PUBLISH_RESULT", "skipped")
    pushed = os.environ.get("PUSHED") == "true"
    moved = os.environ.get("MOVED") == "true"
    commit = os.environ.get("COMMIT") or ""
    problems = []

    if result is None or not process_ok:
        problems.append("The processing job failed before it could report.")
        result = {"batches": [], "stop": "The processing job failed; see the run log."}

    batches = [b for b in result.get("batches", []) if isinstance(b, dict) and BATCH_ID_RE.match(str(b.get("id", "")))]
    run_failed = bool(result.get("stop")) or (publish_result == "failure") or (not process_ok)

    for b in batches:
        bid, sha = b["id"], queued.get(b["id"])
        if not sha or sha != b.get("commit"):
            continue  # not in the queue any more, or replaced
        state = b.get("state")
        if state == "failed":
            move_ref(api, "inbox", "quarantine", bid, sha)
            set_status(api, sha, "failure", "Processing failed; moved to quarantine for the site admin.", run_url)
            problems.append(f"Upload `{bid}` was quarantined:\n" + fence(str(b.get("error") or "")[:1500]))
        elif state == "done":
            api.call("DELETE", api.r(f"/git/refs/heads/inbox/{bid}"), ok=(204, 404, 422))
            set_status(api, sha, "success", "Already on main.", run_url)
        elif state == "staged" and pushed and commit:
            confirmed = all(
                f["state"] in ("merged", "main_differs", "already_on_main")
                or on_main(api, commit, f["path"], f["blob_sha"])
                for f in b.get("files", []))
            if confirmed:
                api.call("DELETE", api.r(f"/git/refs/heads/inbox/{bid}"), ok=(204, 404, 422))
                set_status(api, sha, "success", f"Published in {commit[:12]}.", run_url)
            else:
                set_status(api, sha, "pending", "Published commit does not show every file yet; next run checks.", run_url)
        elif state == "set_aside":
            set_status(api, sha, "pending", f"Queued for the next run: {b.get('error') or ''}", run_url)
        elif run_failed and state in ("staged", "queued"):
            n = attempts_so_far(api, sha) + 1
            if n >= MAX_ATTEMPTS:
                move_ref(api, "inbox", "quarantine", bid, sha)
                set_status(api, sha, "failure", f"Publishing failed {n} times; moved to quarantine.", run_url)
            else:
                set_status(api, sha, "failure", f"Publishing failed (attempt {n} of {MAX_ATTEMPTS}); retrying.", run_url)

    redispatch = moved or any(b.get("state") == "set_aside" for b in batches)
    if redispatch:
        try:
            api.call("POST", api.r(f"/actions/workflows/{os.environ.get('WORKFLOW_FILE', 'process-uploads.yml')}/dispatches"),
                     {"ref": "main", "inputs": {"mode": "process"}})
            lines.append("- Started another run.")
        except RuntimeError as e:
            problems.append(f"Could not start another run: {e}")

    if result.get("stop"):
        problems.append("The run stopped:\n" + fence(str(result["stop"])[:3000]))
    if publish_result == "failure":
        problems.append("The publish job failed; see the run log.")

    if problems:
        body = "\n\n".join([f"Run: {run_url or '(unknown)'}"] + problems)
        upsert_issue(api, body)
        lines.append(f"- Problems reported in the issue ({len(problems)}).")
    elif pushed:
        upsert_issue(api, f"Publishing works again: {run_url or ''}", close=True)
        lines.append(f"- Published {commit[:12]}.")
    else:
        lines.append("- Nothing to publish.")
    summary("\n".join(lines))
    return 0


# ---------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("plan")
    p.set_defaults(func=cmd_plan)

    p = sub.add_parser("preflight")
    p.add_argument("--json", default=str(WORK / "preflight.json"))
    p.add_argument("--min-free-gb", type=float, default=0.0)
    p.set_defaults(func=cmd_preflight)

    p = sub.add_parser("dry-run")
    p.add_argument("--extract-stem", default="")
    p.add_argument("--report", default=str(WORK / "dry-run.json"))
    p.set_defaults(func=cmd_dry_run)

    p = sub.add_parser("process")
    p.set_defaults(func=cmd_process)

    p = sub.add_parser("publish")
    p.add_argument("--git-dir", required=True)
    p.add_argument("--artifact", required=True)
    p.set_defaults(func=cmd_publish)

    p = sub.add_parser("report")
    p.add_argument("--result", default="")
    p.set_defaults(func=cmd_report)

    args = ap.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())

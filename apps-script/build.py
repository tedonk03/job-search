"""Join src/ into the single file that gets pasted into Google Apps Script."""
import json
from pathlib import Path

here = Path(__file__).resolve().parent
src = here / "src"
page = ",\n".join(json.dumps(line, ensure_ascii=False) for line in (src / "page.html").read_text(encoding="utf-8").splitlines())
out = "\n".join([
    "// Lamaran Chef. Made by apps-script/build.py from apps-script/src; edit those files, not this one.",
    (src / "filter.js").read_text(encoding="utf-8"), (src / "server.js").read_text(encoding="utf-8"),
    f"const PAGE = [\n{page}\n].join('\\n');", ""])
(here / "lamaran-chef.gs").write_text(out, encoding="utf-8")
print("lamaran-chef.gs", len(out), "characters")

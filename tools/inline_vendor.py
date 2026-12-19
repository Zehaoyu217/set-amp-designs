#!/usr/bin/env python3
"""Paste three.js, the model data and the viewer source into plinth45-viewer.html.

Python standard library only. The viewer does not need this script to run; it is
only used when the three.js release, data/model.json or src/ changes.

    python3 tools/inline_vendor.py            # write plinth45-viewer.html
    python3 tools/inline_vendor.py --fetch    # download the pinned three.js first

three.js ships as two ES modules (three.core.js, three.module.js). An inline module
cannot import from disk on file://, so both are wrapped in plain functions and
exposed as one global, THREE, in a classic script.
"""
import io, json, pathlib, re, sys, tarfile, urllib.request

THREE_VERSION = "0.187.0"
ROOT = pathlib.Path(__file__).resolve().parent.parent
VENDOR = ROOT / "vendor" / f"three-{THREE_VERSION}"


def fetch():
    url = f"https://registry.npmjs.org/three/-/three-{THREE_VERSION}.tgz"
    data = urllib.request.urlopen(url).read()
    VENDOR.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        for name in ("three.core.js", "three.module.js", "LICENSE"):
            path = "package/" + ("LICENSE" if name == "LICENSE" else "build/" + name)
            (VENDOR / name).write_bytes(tar.extractfile(path).read())


def names(block):
    return [n.strip() for n in block.strip().strip("{}").split(",") if n.strip()]


def three_classic():
    core = (VENDOR / "three.core.js").read_text()
    mod = (VENDOR / "three.module.js").read_text()
    m = re.search(r"\nexport (\{[^}]*\});\s*$", core)
    core_body, core_names = core[: m.start()], names(m.group(1))
    imp = re.search(r"\nimport (\{[^}]*\}) from './three\.core\.js';", mod)
    reexp = re.search(r"\nexport \{[^}]*\} from './three\.core\.js';", mod)
    last = re.search(r"\nexport (\{[^}]*\});\s*$", mod)
    mod_body = mod[: imp.start()] + mod[imp.end(): reexp.start()] + mod[reexp.end(): last.start()]
    for text in (core_body, mod_body):
        assert not re.search(r"^(import|export) ", text, re.M), "unexpected module syntax"
    return (
        "var THREE = (function () {\n'use strict';\n"
        "const __core = (function () {\n" + core_body + "\nreturn { " + ", ".join(core_names) + " };\n})();\n"
        "const __gl = (function () {\nconst { " + ", ".join(names(imp.group(1))) + " } = __core;\n" + mod_body
        + "\nreturn { " + ", ".join(names(last.group(1))) + " };\n})();\n"
        "return Object.assign({}, __core, __gl);\n})();\n"
    )


def safe(text):
    return text.replace("</script", "<\\/script").replace("<!--", "<\\!--")


def main():
    if "--fetch" in sys.argv or not VENDOR.exists():
        fetch()
    model = json.loads((ROOT / "data" / "model.json").read_text())
    island = json.dumps(model, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    app = "\n".join(p.read_text() for p in sorted((ROOT / "src").glob("*.js")))
    page = (ROOT / "src" / "viewer.template.html").read_text()
    for mark, text in (("/*@THREE@*/", safe(three_classic())), ("/*@MODEL@*/", island),
                       ("/*@APP@*/", safe("(function () {\n'use strict';\n" + app + "\n})();"))):
        assert page.count(mark) == 1, mark
        page = page.replace(mark, text)
    out = ROOT / "plinth45-viewer.html"
    out.write_text(page)
    print(f"{out.name}: {len(page) / 1e6:.2f} MB, three {THREE_VERSION}, {len(model['parts'])} parts")


if __name__ == "__main__":
    main()

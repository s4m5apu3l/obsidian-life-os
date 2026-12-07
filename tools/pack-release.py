import os
import subprocess
import sys
import zipfile

version = sys.argv[1] if len(sys.argv) > 1 else "1.0.2"
source = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else ".")
output = os.path.join(source, "dist")
os.makedirs(output, exist_ok=True)

files = subprocess.check_output(
    ["git", "-C", source, "-c", "core.quotepath=false", "ls-files"],
    text=True,
    encoding="utf-8",
).splitlines()

archive = os.path.join(output, f"obsidian-life-os-{version}.zip")
if os.path.exists(archive):
    os.remove(archive)

with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as bundle:
    for name in files:
        full = os.path.join(source, name)
        if not os.path.isfile(full):
            continue
        bundle.write(full, f"obsidian-life-os/{name}")

print(archive)
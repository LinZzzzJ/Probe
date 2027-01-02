"""Pinned Windows x64 wheels. Keep Qt out of both the user's Python and the server path."""
from pathlib import PurePosixPath

WHEELS = (
    ("6f/f0/8db372b4730d9a847edd7c1007f23a468e5ee529a322a2e7d26fc788186f/pyside6_essentials",
     "b5b31abbf2d5c64e8b756d81b198744ef62b0a3c47f0e33ca87523fdd369a9ea"),
    ("0a/26/fcf4afdbba5c9594b3dab24891363561ef1aafbcbd966914ab834923315e/pyside6_addons",
     "14c5264550e47d0a0647cee989bb1568021c37c8cec976c39a492a14e9ca2bb7"),
    ("d7/6e/afda9ab9c5a148af65ac154815b1a857407e35c3b9a629bf08bceb308ff2/shiboken6",
     "2f1946526681a6b18c5cb9bc3dd40c30d1eb1e074d5ae092ab05ecdd9b50b8ff"),
)

MODULES = "Core Gui Network OpenGL Qml QmlMeta QmlModels QmlWorkerScript Quick Quick3D Quick3DRuntimeRender Quick3DUtils ShaderTools"
QML = "QtQml QtQml/Models QtQml/WorkerScript QtQuick QtQuick/Window QtQuick3D"
BINDINGS = {"Qt" + m + ".pyd" for m in "Core Gui Network OpenGL Qml Quick Quick3D".split()}
LIBS = {"Qt6" + m + ".dll" for m in MODULES.split()}
PLUGINS = {"plugins/platforms/qwindows.dll", "plugins/imageformats/qico.dll"}


def include(name):
    path = PurePosixPath(name)
    if path.parts[0] == "shiboken6":
        return len(path.parts) == 2 and path.suffix in (".py", ".dll", ".pyd")
    if path.parts[0] != "PySide6":
        return False
    rel = str(path.relative_to("PySide6"))
    if rel in BINDINGS | LIBS | PLUGINS:
        return True
    if len(path.parts) == 2:
        return path.suffix == ".py" or (path.suffix == ".dll" and
            path.name.startswith(("pyside6", "msvcp", "concrt", "vcruntime")))
    return str(path.parent) in {"PySide6/qml/" + m for m in QML.split()} and (
        path.name == "qmldir" or path.suffix in (".qml", ".dll"))


def bundle(files, read, dependency, offline):
    for name in ("main.py", "mesh.py", "Stage.qml", "Panel.qml", "Action.qml", "Glass.qml",
                 "Meter.qml", "PanelPage.qml", "lens.frag", "lens.qsb", "NOTICE.md"):
        files["spatial/" + name] = read("spatial/" + name)
    for license_name in ("GPL-3", "LGPL-3"):
        files["licenses/" + license_name + ".txt"] = read("spatial/" + license_name + ".txt")
    for package, digest in WHEELS:
        url = "https://files.pythonhosted.org/packages/" + package + "-6.12.1-cp310-abi3-win_amd64.whl"
        with dependency(url, digest, offline) as wheel:
            for name in wheel.namelist():
                if include(name):
                    files["spatial/qt/" + name] = wheel.read(name)
                elif name.endswith(("/METADATA", "/licenses/LicenseRef-Qt-Commercial.txt")):
                    files["licenses/" + name] = wheel.read(name)
    for rel in BINDINGS | LIBS | PLUGINS:
        if "spatial/qt/PySide6/" + rel not in files:
            raise SystemExit("Missing spatial dependency: " + rel)

"""Probe's isolated Qt Quick scene. No instrument, project DB or network access."""
import argparse
import json
from base64 import b64decode
import os
from pathlib import Path
import sys
from threading import Thread

HERE = Path(__file__).resolve().parent


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pipe", action="store_true")
    parser.add_argument("--verify", action="store_true")
    parser.add_argument("--capture", type=Path)
    parser.add_argument("--example", type=Path)
    parser.add_argument("--verify-pages", action="store_true")
    parser.add_argument("--page", default="")
    args = parser.parse_args()
    if args.pipe and sys.stdin.buffer.raw.readline().strip() != b"start":
        return 2
    vendor = HERE / "qt"
    if vendor.is_dir():
        sys.path.insert(0, str(vendor))
    from PySide6.QtCore import QObject, Signal, Slot, QUrl, QTimer, Property
    from PySide6.QtGui import QGuiApplication, QIcon
    from PySide6.QtQuick import QQuickView
    from PySide6.QtQuick3D import QQuick3DTextureData
    from PySide6.QtGui import QImage
    sys.path.insert(0, str(HERE))
    from mesh import PackageMesh

    class Session(QObject):
        arrived = Signal(str)
        changed = Signal()
        state = {}

        @Property("QVariantMap", notify=changed)
        def data(self):
            return self.state

        @Slot(str)
        def receive(self, line):
            if not line:
                app.quit()
                return
            patch = json.loads(line)
            if "top" in patch:
                for side, (texture, geometry) in faces.items():
                    face = patch.pop(side)
                    image = QImage.fromData(b64decode(face["url"].split(",",1)[1]), "PNG")
                    image = image.convertToFormat(QImage.Format.Format_RGBA8888).flipped()
                    texture.setSize(image.size())
                    texture.setFormat(QQuick3DTextureData.Format.RGBA8)
                    texture.setTextureData(image.constBits().tobytes())
                    geometry.rebuild(patch["w"], patch["h"], face["solids"])
                self.state.clear()
            self.state.update(patch)
            self.changed.emit()
            if args.verify and "current" in patch:
                args.verify = False
                QTimer.singleShot(800, lambda: view.rootObject().verifySelection())
                QTimer.singleShot(1850, lambda: view.rootObject().verifyRecord())

        @Slot(str)
        def request(self, command):
            if command in ("explore", "sequence", "report", "bench", "pilot"):
                view.lower()
            print(command, flush=True)

        def listen(self):
            with os.fdopen(os.dup(0), "rb") as channel:
                for line in channel:
                    self.arrived.emit(line.decode("utf-8"))
            self.arrived.emit("")

    app = QGuiApplication([sys.argv[0]])
    app.setWindowIcon(QIcon(str(HERE.parent / "public/probe.ico")))
    session = Session()
    session.arrived.connect(session.receive)
    view = QQuickView()
    faces = {}
    for side in ("top","bottom"):
        texture, geometry = QQuick3DTextureData(), PackageMesh()
        faces[side] = texture, geometry
        view.rootContext().setContextProperty(side+"Texture", texture)
        view.rootContext().setContextProperty(side+"Parts", geometry)
    if args.example:
        session.receive(args.example.read_text(encoding="utf-8"))
    view.setTitle("Probe  ·  空间视图")
    view.setResizeMode(QQuickView.ResizeMode.SizeRootObjectToView)
    view.rootContext().setContextProperty("session", session)
    view.setSource(QUrl.fromLocalFile(str(HERE / "Stage.qml")))
    if not view.rootObject():
        return 1
    if args.page:
        view.rootObject().setProperty("page", args.page)
    view.setMinimumWidth(740)
    view.setMinimumHeight(500)
    view.resize(1280, 800)
    view.show()
    if args.pipe:
        Thread(target=session.listen, daemon=True).start()
    if args.verify_pages:
        for name in ("home", "circuit", "sequence", "report", "settings", "pilot", "bench", "device"):
            view.rootObject().setProperty("page", name)
            app.processEvents()
            panel = view.rootObject().findChild(QObject, "nativePage")
            app.processEvents()
            if not panel or not panel.property("ready"):
                print("QML page did not load:", name, flush=True)
                return 1
            print("QML page:", name, flush=True)
        view.rootObject().setProperty("page", "")
        QTimer.singleShot(120, app.quit)
    if args.capture:
        def capture():
            image = view.grabWindow()
            print(view.rendererInterface().graphicsApi(), image.size(), flush=True)
            app.exit(0 if image.save(str(args.capture)) else 1)
        QTimer.singleShot(1800, capture)
    result = app.exec()
    view.close()
    return result


if __name__ == "__main__":
    sys.exit(run())

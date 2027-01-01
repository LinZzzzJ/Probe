"""Probe's isolated Qt Quick scene. No instrument, project DB or network access."""
import argparse
import json
import os
from pathlib import Path
import sys
from threading import Thread

HERE = Path(__file__).resolve().parent


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pipe", action="store_true")
    parser.add_argument("--capture", type=Path)
    args = parser.parse_args()
    if args.pipe and sys.stdin.buffer.readline().strip() != b"start":
        return 2
    vendor = HERE / "qt"
    if vendor.is_dir():
        sys.path.insert(0, str(vendor))
    from PySide6.QtCore import QObject, Signal, Slot, QUrl, QTimer, Property
    from PySide6.QtGui import QGuiApplication, QIcon
    from PySide6.QtQuick import QQuickView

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
            self.state.update(json.loads(line))
            self.changed.emit()

        @Slot(str)
        def request(self, command):
            print(command, flush=True)

        def listen(self):
            for line in sys.stdin.buffer:
                self.arrived.emit(line.decode("utf-8"))
            self.arrived.emit("")

    app = QGuiApplication([sys.argv[0]])
    app.setWindowIcon(QIcon(str(HERE.parent / "public/probe.ico")))
    session = Session()
    session.arrived.connect(session.receive)
    view = QQuickView()
    view.setTitle("Probe  ·  空间视图")
    view.setResizeMode(QQuickView.ResizeMode.SizeRootObjectToView)
    view.rootContext().setContextProperty("session", session)
    view.setSource(QUrl.fromLocalFile(str(HERE / "Stage.qml")))
    if not view.rootObject():
        return 1
    view.setMinimumWidth(740)
    view.setMinimumHeight(500)
    view.resize(1280, 800)
    view.show()
    if args.pipe:
        Thread(target=session.listen, daemon=True).start()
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

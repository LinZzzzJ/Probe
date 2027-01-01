# Probe spatial viewer · Windows x64

This separate process uses dynamically loaded PySide6, Shiboken6 and Qt 6.12.1,
including Qt Quick 3D. Copyright The Qt Company Ltd and other contributors.
The desktop package includes the viewer source, its shader source, unmodified
runtime files from the pinned wheels, their metadata, and GPLv3 / LGPLv3 texts.
These notices apply to the named dependencies; they do not change the terms
of other Probe components.

- [Qt source archives](https://download.qt.io/archive/qt/6.12/6.12.1/submodules/)
- [Qt for Python source](https://code.qt.io/cgit/pyside/pyside-setup.git/?h=v6.12.1)
- [Qt licensing](https://doc.qt.io/qt-6/licensing.html)
- [Qt Quick 3D licenses and attributions](https://doc.qt.io/qt-6/qtquick3d-index.html#licenses-and-attributions)

To use your own compatible Qt build, copy the spatial directory to a working
directory, replace the qt subdirectory with the new bindings and DLLs, or
remove it and use your own interpreter with the equivalent modules. Run
python main.py --example scene.json, or rebuild the desktop payload with
the replacement runtime. The program reads board data locally, not from Qt.

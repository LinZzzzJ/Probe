import QtQuick

Rectangle {
    id: control
    required property string label
    required property color ink
    property bool active: false
    property bool motion: true
    signal invoked()
    implicitWidth: title.implicitWidth + 32
    implicitHeight: 36
    radius: height / 2
    color: active ? "#0066cf" : hover.hovered ? Qt.alpha(ink, .09) : "transparent"
    border.color: activeFocus ? "#369bff" : "transparent"
    border.width: 2
    activeFocusOnTab: true
    Accessible.role: Accessible.Button
    Accessible.name: label
    Accessible.onPressAction: invoked()
    Keys.onSpacePressed: invoked()
    Keys.onReturnPressed: invoked()
    opacity: enabled ? 1 : .42
    scale: press.pressed ? .94 : 1
    Behavior on scale { enabled: control.motion; SpringAnimation { spring: 4; damping: .35 } }
    Behavior on color { enabled: control.motion; ColorAnimation { duration: 140 } }
    Text {
        id: title
        anchors.centerIn: parent
        color: control.active ? "white" : control.ink
        text: control.label
        textFormat: Text.PlainText
        font.pixelSize: 14
        font.weight: Font.Medium
    }
    HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
    TapHandler { id: press; onTapped: control.invoked() }
}

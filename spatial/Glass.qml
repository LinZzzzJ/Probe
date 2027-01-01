import QtQuick

Item {
    id: plate
    required property Item scene
    required property bool dark
    property bool solid: false
    property real corner: 24
    Rectangle {
        anchors.fill: parent
        anchors.topMargin: 3
        anchors.bottomMargin: -4
        radius: plate.corner
        color: plate.dark ? "#26000000" : "#0e153555"
    }
    Loader {
        anchors.fill: parent
        active: !plate.solid
        sourceComponent: ShaderEffect {
            property vector2d extent: Qt.vector2d(width, height)
            property real radius: plate.corner
            property real night: plate.dark ? 1 : 0
            property variant source: ShaderEffectSource {
                sourceItem: plate.scene
                sourceRect: Qt.rect(plate.x, plate.y, plate.width, plate.height)
                textureSize: Qt.size(Math.max(1,plate.width/8),Math.max(1,plate.height/8))
                smooth: true
            }
            fragmentShader: "lens.qsb"
        }
    }
    Rectangle {
        anchors.fill: parent
        radius: plate.corner
        color: !plate.solid ? "transparent" : plate.dark ? "#202531" : "#fcfdff"
        border.color: plate.dark ? "#29ffffff" : "#baffffff"
    }
}

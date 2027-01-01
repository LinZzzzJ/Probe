import QtQuick
import QtQuick3D

Rectangle {
    id: root
    property bool night: true
    gradient: Gradient {
        GradientStop { position: 0; color: "#344558" }
        GradientStop { position: 1; color: "#0d1016" }
    }

    View3D {
        id: scene
        anchors.fill: parent
        environment: SceneEnvironment {
            backgroundMode: SceneEnvironment.Transparent
            antialiasingMode: SceneEnvironment.MSAA
            antialiasingQuality: SceneEnvironment.High
        }
        PerspectiveCamera { z: 710 }
        DirectionalLight { eulerRotation: Qt.vector3d(-28, -32, 0); brightness: 1.6 }
        DirectionalLight { eulerRotation: Qt.vector3d(48, 45, 0); color: "#a8dcff" }
        Model {
            id: board
            source: "#Cube"
            scale: Qt.vector3d(5,3.2,0.10)
            eulerRotation: Qt.vector3d(-25, 0, 9)
            materials: PrincipledMaterial {
                baseColor: "#176557"
                metalness: 0.15
                roughness: 0.36
            }
            NumberAnimation on y {
                from: -60; to: 0; duration: 650
                easing.type: Easing.OutCubic
            }
        }
    }
    Glass {
        scene: scene
        dark: root.night
        width: 196; height: 48
        x: (parent.width - width)/2; y: 24
        Action {
            anchors.centerIn: parent
            label: "Probe  ·  空间视图"
            ink: root.night ? "white" : "black"
            onInvoked: root.night = !root.night
        }
    }
    Text {
        anchors.centerIn: parent
        color: "white"
        text: "Probe"
        font.pixelSize: 40
        font.weight: Font.DemiBold
    }
}

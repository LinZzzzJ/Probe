import QtQuick
import QtQuick3D

Rectangle {
    id: root
    readonly property var dataSet: session.data
    readonly property bool night: dataSet.dark ?? true
    readonly property bool motion: !dataSet.reduce
    readonly property color ink: night ? "#f4f8ff" : "#142033"
    readonly property color sub: night ? "#bdccdf" : "#435773"
    readonly property real bw: dataSet.w || 86
    readonly property real bh: dataSet.h || 56
    property bool reverse: false
    property bool flat: false
    property real tilt: -32
    property real turn: 11
    property real zoom: 1
    property bool clearView: false
    function reset() {
        turn = 11
        tilt = -32
        zoom = 1
    }
    Item {
        id: space
        anchors.fill: parent
        Rectangle {
            anchors.fill: parent
            gradient: Gradient {
                GradientStop { position: 0; color: root.night ? "#253448" : "#cdddee" }
                GradientStop { position: 1; color: root.night ? "#090c12" : "#f6f9ff" }
            }
        }
        Canvas {
            width: 256; height: 256
            transform: Scale { origin.x: 128; origin.y: 128; xScale: root.bw*lens.horizontalMagnification/210; yScale: root.bh*lens.horizontalMagnification/280 }
            anchors.centerIn: parent
            anchors.verticalCenterOffset: height*.22
            rotation: -root.turn
            onPaint: {
                const c = getContext("2d")
                c.reset()
                c.scale(width,height)
                const g = c.createRadialGradient(.5,.5,0,.5,.5,.5)
                g.addColorStop(0,"#68020a17")
                g.addColorStop(1,"transparent")
                c.fillStyle = g
                c.fillRect(0,0,1,1)
            }
        }
        View3D {
            id: viewport
            camera: lens
            anchors.fill: parent
            environment: SceneEnvironment {
                backgroundMode: SceneEnvironment.Transparent
                antialiasingMode: SceneEnvironment.MSAA
                antialiasingQuality: SceneEnvironment.High
                aoStrength: 45
                aoDistance: 4
            }
            OrthographicCamera {
                id: lens
                z: 1500
                clipFar: 5000
                horizontalMagnification: Math.max(.001,Math.min((root.width - (root.clearView ? 95 : 510))/root.bw,
                    (root.height - 228)/root.bh)) * root.zoom
                verticalMagnification: horizontalMagnification
                Behavior on horizontalMagnification { enabled: root.motion; NumberAnimation { duration: 170; easing.type: Easing.OutCubic } }
            }
            DirectionalLight { eulerRotation: Qt.vector3d(-24,-23,0); brightness: 1.05
                ambientColor: "#848b95" }
            DirectionalLight { eulerRotation: Qt.vector3d(52,48,0); color: "#b2dfff"; brightness: .4 }
            Node {
                eulerRotation.x: root.flat ? 0 : root.tilt
                Behavior on eulerRotation.x { enabled: root.motion && !drag.active; NumberAnimation { duration: 360; easing.type: Easing.OutCubic } }
                Node {
                    id: carrier
                    eulerRotation.z: root.flat ? 0 : root.turn
                    eulerRotation.y: root.reverse ? 180 : 0
                    Behavior on eulerRotation.z { enabled: root.motion && !drag.active; NumberAnimation { duration: 360 } }
                    Behavior on eulerRotation.y { enabled: root.motion; NumberAnimation { duration: 480; easing.type: Easing.InOutCubic } }
                    visible: !!root.dataSet.w
                    Model {
                        source: "#Cube"
                        scale: Qt.vector3d(root.bw/100, root.bh/100, .0158)
                        materials: PrincipledMaterial { baseColor: "#145343"; roughness: .44 }
                    }
                    component Face: Node {
                        required property var image
                        required property var mesh
                        Texture { id: artwork; textureData: image; generateMipmaps: true; mipFilter: Texture.Linear }
                        Model {
                            source: "#Rectangle"
                            scale: Qt.vector3d(root.bw/100, root.bh/100, 1)
                            materials: PrincipledMaterial { baseColorMap: artwork; roughness: .58 }
                        }
                        Model {
                            visible: !root.flat
                            geometry: mesh
                            materials: PrincipledMaterial { baseColorMap: artwork; metalness: .12; roughness: .45; cullMode: Material.NoCulling }
                        }
                    }
                    Face { z: .8; image: topTexture; mesh: topParts }
                    Face { z: -.8; eulerRotation.y: 180; scale.x: -1; image: bottomTexture; mesh: bottomParts }
                }
            }
        }
    }
    DragHandler {
        id: drag
        target: null
        onTranslationChanged: (delta) => {
            root.turn += delta.x * .3
            root.tilt = Math.max(-75, Math.min(75,root.tilt + delta.y * .3))
        }
    }
    WheelHandler {
        target: null
        onWheel: e => root.zoom = Math.min(5, Math.max(.45,root.zoom * (e.angleDelta.y > 0 ? 1.12 : .89)))
    }
    Glass {
        scene: space; dark: root.night; solid: !!root.dataSet.solid
        width: tools.width+12; height: 48
        x: (parent.width-width)/2; y: parent.height-height-24
        Row {
            id: tools
            anchors.centerIn: parent
            Action { label: "3D"; ink: root.ink; active: !root.flat; onInvoked: root.flat=false }
            Action { label: "2D"; ink: root.ink; active: root.flat; onInvoked: root.flat=true }
            Action { label: root.reverse ? "背面" : "正面"; ink: root.ink; onInvoked: root.reverse=!root.reverse }
            Action { label: "复位"; ink: root.ink; onInvoked: root.reset() }
            Action { label: root.clearView ? "显示面板" : "专注"; ink: root.ink; onInvoked: root.clearView=!root.clearView }
        }
    }
}

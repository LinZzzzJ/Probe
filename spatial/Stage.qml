import QtQuick
import QtQuick3D

Rectangle {
    id: root
    readonly property var dataSet: session?.data ?? ({})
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
    property string page: ""
    readonly property string target: dataSet.point ? JSON.stringify(dataSet.point) : ""
    onTargetChanged: {
        reverse = dataSet.point?.side === "bottom"
        reset()
    }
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
                horizontalMagnification: Math.max(.001,Math.min((root.width - (root.clearView ? 95 : 534))/(root.bw+root.bh*.19),
                    (root.height - 210)/(root.bh + root.bw*.08))) * root.zoom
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
                        id: face
                        property bool back: false
                        required property var image
                        required property var mesh
                        Texture { id: artwork; textureData: image; generateMipmaps: true; mipFilter: Texture.Linear }
                        Model {
                            source: "#Rectangle"
                            scale: Qt.vector3d(root.bw/100, root.bh/100, 1)
                            materials: PrincipledMaterial { baseColorMap: artwork; roughness: .58; cullMode: Material.NoCulling
                                lighting: face.back ? PrincipledMaterial.NoLighting : PrincipledMaterial.FragmentLighting }
                        }
                        Model {
                            visible: !root.flat
                            geometry: mesh
                            materials: PrincipledMaterial { baseColorMap: artwork; metalness: .12; roughness: .45; cullMode: Material.NoCulling }
                        }
                    }
                    Face { z: .8; image: topTexture; mesh: topParts }
                    Face { back: true; z: -.8; eulerRotation.y: 180; scale.x: -1; image: bottomTexture; mesh: bottomParts }
                }
            }
        }
    }
    Repeater {
        model: [root.dataSet.point,root.dataSet.ground]
        Item {
            id: marker
            required property var modelData
            required property int index
            readonly property bool isBack: modelData?.side==="bottom"
            readonly property vector3d pos: {
                // mapTo... is imperative; track model, lens and viewport transforms explicitly.
                const transform = carrier.sceneTransform
                const size = viewport.width + viewport.height + lens.horizontalMagnification
                if (!modelData) return Qt.vector3d(0,0,0)
                return viewport.mapFrom3DScene(carrier.mapPositionToScene(Qt.vector3d(
                    modelData.x-root.bw/2, root.bh/2-modelData.y, isBack ? -.83 : .83)))
            }
            visible: !!modelData && (isBack ? carrier.eulerRotation.y>91 : carrier.eulerRotation.y<89)
            x: pos.x; y: pos.y
            Rectangle {
                x: -12; y: -12; width: 24; height: 24; radius: 12
                color: marker.index ? "#222832" : "#d1322d"
                border.color: "white"; border.width: 2
                Rectangle { anchors.centerIn: parent; width: 7; height: 7; radius: 4; color: "white" }
                Rectangle {
                    anchors.centerIn: parent; width: 38; height: 38; radius: 19
                    color: "transparent"; border.color: parent.color; border.width: 2
                }
            }
            Rectangle {
                width: Math.min(170,pin.implicitWidth+24); height: 30; radius: 15
                x: -width/2; y: marker.index ? 22 : -52
                color: marker.index ? "#222832" : "#bc2c28"
                Text {
                    id: pin; anchors.centerIn: parent; width: parent.width-20
                    text: marker.modelData?.ref || ""; textFormat: Text.PlainText
                    elide: Text.ElideRight; horizontalAlignment: Text.AlignHCenter
                    color: "white"; font.pixelSize: 13; font.weight: Font.DemiBold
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
    Shortcut { sequence: "F"; onActivated: root.clearView = !root.clearView }
    Shortcut { sequence: "Escape"; onActivated: root.page.length ? root.page="" : root.clearView ? root.clearView=false : session.request("return") }
    Glass {
        scene: space; dark: root.night; solid: !!root.dataSet.solid
        width: Math.min(root.width-32, 840); height: 52
        x: (parent.width-width)/2; y: 22
        Text {
            x: 22; width: parent.width-routes.width-42; anchors.verticalCenter: parent.verticalCenter
            textFormat: Text.PlainText; elide: Text.ElideRight; color: root.ink
            text: root.dataSet.name || "Probe"; font.pixelSize: 17; font.weight: Font.DemiBold
        }
        Row {
            id: routes
            spacing: 3
            x: parent.width-width-7; anchors.verticalCenter: parent.verticalCenter
            Repeater {
                model: ["电路", "序列", "报告", "仪器", "AI 引导", "设置"]
                Action {
                    required property string modelData
                    required property int index
                    ink: root.ink; label: modelData; motion: root.motion
                    enabled: !root.dataSet.blocked
                    onInvoked: root.page=["circuit","sequence","report","bench","pilot","settings"][index]
                }
            }
            Action {
                ink: root.ink; label: "返回工作台"; motion: root.motion; active: true
                onInvoked: root.page=""
            }
        }
    }
    PanelPage {
        id:nativePage
        objectName:"nativePage"
        state: root.dataSet; scene: space; dark: root.night; solid: !!root.dataSet.solid
        ink: root.ink; sub: root.sub; page: root.page
        x:(parent.width-width)/2; y:(parent.height-height)/2
        onRequest: command => {
            if(command.startsWith("native:open:")) {
                root.page=""
                session.request(command.slice(12))
            } else if(command.startsWith("native:report:export:")) {
                if(command.includes(":print:")) root.page=""
                session.request(command.slice(7))
            } else if(command.startsWith("native:")) {
                session.request(command.slice(7))
            }
        }
    }
    property int verifyHistory: -1
    property bool verification: false
    property bool verifyRecordSent: false
    function verifySelection() {
        if (root.dataSet.point?.ref === "TP3" && root.dataSet.ground?.ref === "TP1"
            && root.dataSet.steps?.length === 8 && root.dataSet.mode === "模拟") {
            verification=true
            verifyHistory=root.dataSet.historyCount
            navigator.select(3)
        }
    }
    function verifyRecord() {
        if (!verification) return
        if (root.dataSet.current===3 && root.dataSet.canRecord && !verifyRecordSent) {
            verifyRecordSent=true
            meterCard.recordRequested()
            Qt.callLater(verifyRecord)
            return
        }
        if (root.dataSet.current===4 && root.dataSet.historyCount===verifyHistory+1) {
            session.request("verified:record")
            verifyNativePage(0)
        } else {
            Qt.callLater(verifyRecord)
        }
    }
    property var verifyRoutes: ["home","circuit","sequence","report","settings","pilot","bench","device"]
    function verifyNativePage(index) {
        if (index>=verifyRoutes.length) {
            page=""
            session.request("verified:panels")
            return
        }
        page=verifyRoutes[index]
        Qt.callLater(() => {
            if (nativePage.visible && nativePage.ready) {
                if(page==="report") {
                    nativePage.request("native:report:export:csv:all")
                    nativePage.request("native:report:export:excel:all")
                }
                verifyNativePage(index+1)
            }
            else Qt.callLater(() => verifyNativePage(index))
        })
    }
    Panel {
        id: navigator
        state: root.dataSet; scene: space; dark: root.night; solid: !!root.dataSet.solid
        ink: root.ink; sub: root.sub
        x: root.clearView ? -width-12 : 18
        y: (parent.height-height)/2
        Behavior on x { enabled: root.motion; NumberAnimation { duration: 290; easing.type: Easing.OutCubic } }
        enabled: !root.dataSet.blocked
        onSelect: step => session.request("step:"+step)
    }
    Meter {
        id:meterCard
        state: root.dataSet; scene: space; dark: root.night; solid: !!root.dataSet.solid
        ink: root.ink; sub: root.sub
        onShowPage: page => root.page=page
        onRecordRequested: session.request("record")
        x: root.clearView ? parent.width+12 : parent.width-width-18
        y: (parent.height-height)/2
        Behavior on x { enabled: root.motion; NumberAnimation { duration: 290; easing.type: Easing.OutCubic } }
    }
    Glass {
        scene: space; dark: root.night; solid: !!root.dataSet.solid
        width: tools.width+12; height: 48
        x: (parent.width-width)/2; y: parent.height-height-24
        Row {
            id: tools
            anchors.centerIn: parent
            Action { motion: root.motion; label: "3D"; ink: root.ink; active: !root.flat; onInvoked: root.flat=false }
            Action { motion: root.motion; label: "2D"; ink: root.ink; active: root.flat; onInvoked: root.flat=true }
            Action { motion: root.motion; label: root.reverse ? "背面" : "正面"; ink: root.ink; onInvoked: root.reverse=!root.reverse }
            Action { motion: root.motion; label: "复位"; ink: root.ink; onInvoked: root.reset() }
            Action { motion: root.motion; label: root.clearView ? "显示面板" : "专注"; ink: root.ink; onInvoked: root.clearView=!root.clearView }
        }
    }
}

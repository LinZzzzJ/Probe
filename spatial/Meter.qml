import QtQuick

Glass {
    id: meter
    required property var state
    required property color ink
    required property color sub
    width: 224
    height: 258
    component Label: Text {
        textFormat: Text.PlainText
        font.pixelSize: 13
        color: meter.sub
        elide: Text.ElideRight
    }
    Label {
        x: 18; y: 18; width: 120
        text: (meter.state.mode || "") + "读数"
    }
    Label {
        anchors.right: parent.right; anchors.rightMargin: 18; y: 18
        text: meter.state.verdict || ""
        color: text === "异常" ? (meter.dark ? "#ff998d" : "#aa3025")
              : text === "通过" ? (meter.dark ? "#67eabc" : "#006846") : meter.sub
    }
    Label {
        x: 16; y: 42; width: parent.width-32; height: 59
        font.weight: Font.DemiBold; font.pixelSize: 44
        fontSizeMode: Text.HorizontalFit; minimumPixelSize: 13
        color: meter.ink
        text: (meter.state.reading || "—") + " " + (meter.state.unit || "")
    }
    Item {
        x: 18; y: 110; width: parent.width-36; height: 20
        visible: meter.state.position != null
        Repeater {
            model: 31
            Rectangle {
                required property int index
                x: index*parent.width/30; width: 1; height: index%5===0 ? 12 : 6
                y: 12-height; color: Qt.alpha(meter.sub,.68)
            }
        }
        Rectangle {
            width: parent.width; y: 15; height: 3; radius: 2
            color: Qt.alpha(meter.sub,.28)
            Rectangle { x: parent.width*.1; width: parent.width*.8; height: 3; color: "#28ba86" }
        }
        Rectangle {
            width: 4; height: 22; radius: 2
            color: meter.state.verdict==="异常" ? "#ff634d" : "#308fff"
            x: parent.width*(meter.state.position || 0)/100-2
            Behavior on x { enabled: !meter.state.reduce; NumberAnimation { duration: 145 } }
        }
    }
    Label { x: 18; y: 140; width: parent.width-36; text: meter.state.range || "未设范围" }
    Repeater {
        model: [meter.state.point, meter.state.ground]
        Row {
            required property var modelData
            required property int index
            x: 18; y: 180+index*32; spacing: 9
            Rectangle {
                width: 9; height: 9; y: 5; radius: 5
                color: index === 0 ? "#ff514c" : meter.ink
            }
            Label { text: index===0 ? "信号" : "参考" }
            Label {
                width: 132; color: meter.ink; horizontalAlignment: Text.AlignRight
                text: modelData ? modelData.ref+"  "+modelData.net : "—"
            }
        }
    }
}

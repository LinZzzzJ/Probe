import QtQuick

Glass {
    id: panel
    required property var state
    required property color ink
    required property color sub
    signal select(int step)
    width: 232
    height: Math.min(460, parent.height-170, 98 + list.count*43)
    Text {
        x: 20; y: 19
        text: "测试流程"
        color: panel.ink
        font.pixelSize: 16
        font.weight: Font.DemiBold
    }
    Text {
        anchors.right: parent.right; anchors.rightMargin: 18; y: 22
        text: ((panel.state.current ?? -1)+1) + " / " + list.count
        color: panel.sub
        font.pixelSize: 12
    }
    Rectangle {
        x: 20; y: 57; width: parent.width-40; height: 3; radius: 2
        color: Qt.alpha(panel.ink,.1)
        Rectangle {
            height: parent.height
            width: list.count ? parent.width*((panel.state.current ?? -1)+1)/list.count : 0
            radius: 2; color: "#308fff"
            Behavior on width { enabled: !panel.state.reduce; NumberAnimation { duration: 200 } }
        }
    }
    ListView {
        id: list
        clip: true
        x: 10; y: 76; width: parent.width-20; height: parent.height-88
        model: panel.state.steps || []
        currentIndex: panel.state.current ?? -1
        boundsBehavior: Flickable.StopAtBounds
        highlightMoveDuration: panel.state.reduce ? 0 : 190
        delegate: Rectangle {
            id: step
            required property int index
            required property var modelData
            property bool selected: ListView.isCurrentItem
            width: list.width; height: 41; radius: 13
            activeFocusOnTab: true
            Accessible.name: modelData.title
            Accessible.role: Accessible.Button
            Accessible.onPressAction: panel.select(index)
            Keys.onReturnPressed: panel.select(index)
            Keys.onSpacePressed: panel.select(index)
            border.color: activeFocus ? "#69b7ff" : "transparent"
            color: selected ? "#0064cf" : hover.hovered ? Qt.alpha(panel.ink,.075) : "transparent"
            Behavior on color { enabled: !panel.state.reduce; ColorAnimation { duration: 150 } }
            HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
            TapHandler { onTapped: panel.select(step.index) }
            Text {
                x: 10; width: 24; anchors.verticalCenter: parent.verticalCenter
                text: step.index+1
                color: step.selected ? "white" : panel.sub
                font.pixelSize: 12
            }
            Text {
                x: 35; width: parent.width-42; anchors.verticalCenter: parent.verticalCenter
                textFormat: Text.PlainText; elide: Text.ElideRight
                text: step.modelData.title
                color: step.selected ? "white" : panel.ink
                font.pixelSize: 14
                font.weight: step.selected ? Font.DemiBold : Font.Normal
            }
        }
    }
}

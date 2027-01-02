import QtQuick

Glass {
    id: root
    required property var state
    required property color ink
    required property color sub
    property string page: ""
    readonly property bool ready: body.status===Loader.Ready
    signal request(string command)
    width: Math.min(parent.width-40,720)
    height: Math.min(parent.height-150,600)
    visible: page.length>0

    Column {
        anchors.fill: parent
        anchors.margins: 22
        spacing: 14
        Row {
            width:parent.width
            spacing:10
            Action {label:"‹";ink:root.ink;implicitWidth:40;onInvoked:root.page=""}
            Text {
                width:parent.width-60
                anchors.verticalCenter:parent.verticalCenter
                text:({
                    home:"工程概览",circuit:"电路与元件",sequence:"测试序列",report:"调试报告",
                    pilot:"AI 调试向导",bench:"仪器管理",device:"仪器设置",settings:"工作台设置",
                    wave:"波形工作台"
                })[root.page] || root.page
                color:root.ink;font.pixelSize:21;font.weight:Font.DemiBold
            }
        }
        Rectangle {width:parent.width;height:1;color:Qt.alpha(root.sub,.22)}
        Loader {
            id:body
            width:parent.width;height:parent.height-64
            sourceComponent: {
                switch(root.page){
                case "report":return report
                case "sequence":return sequence
                case "device":return device
                case "circuit":return circuit
                case "settings":return settings
                case "home":return home
                default:return launch
                }
            }
        }
    }
    Component {
        id: report
        Column {
            spacing:12
            Row {
                spacing:10
                Repeater {
                    model:root.state.summary || []
                    Rectangle {
                        required property var modelData
                        width:153;height:74;radius:16;color:Qt.alpha(root.ink,.055)
                        Text {anchors.centerIn:parent;text:modelData.count+"\n"+modelData.name;color:root.ink;textFormat:Text.PlainText;horizontalAlignment:Text.AlignHCenter;font.pixelSize:14}
                    }
                }
            }
            Text {text:(root.state.records || []).length+" 条最近记录 · 点击步骤可定位";color:root.sub;font.pixelSize:13}
            ListView {
                width:parent.width;height:parent.height-110;clip:true;spacing:5
                model:root.state.records || []
                delegate:Rectangle {
                    required property var modelData
                    width:ListView.view.width;height:54;radius:13
                    color:Qt.alpha(root.ink,.055)
                    Row {
                        anchors.fill:parent;anchors.margins:12;spacing:10
                        Column {
                            width:parent.width-150
                            Text {text:modelData.title;textFormat:Text.PlainText;color:root.ink;font.pixelSize:14;font.weight:Font.Medium;elide:Text.ElideRight;width:parent.width}
                            Text {text:modelData.point+" · "+modelData.mode+" · "+modelData.when;color:root.sub;font.pixelSize:11;elide:Text.ElideRight;width:parent.width}
                        }
                        Text {text:modelData.value+" "+modelData.unit;color:root.ink;font.pixelSize:14;font.weight:Font.DemiBold;anchors.verticalCenter:parent.verticalCenter}
                        Text {text:modelData.verdict;color:modelData.verdict==="异常"?"#ff776e":"#42c99b";font.pixelSize:12;anchors.verticalCenter:parent.verticalCenter}
                    }
                    HoverHandler {id:hover;cursorShape:Qt.PointingHandCursor}
                    TapHandler {onTapped:root.request("native:step:"+modelData.index)}
                }
            }
            Row {
                spacing:8
                Action {label:"完整报告与导出";ink:root.ink;active:true;onInvoked:root.request("native:open:report")}
                Action {label:"打印 / PDF";ink:root.ink;onInvoked:root.request("native:open:report")}
            }
        }
    }
    Component {
        id: sequence
        Column {
            id:sequencePage
            spacing:8
            property var ordered: root.state.sequence || (root.state.steps || []).map(s=>s.id)
            function move(from,to) {
                if(to<0||to>=ordered.length)return
                const next=ordered.slice()
                const item=next.splice(from,1)[0]
                next.splice(to,0,item)
                ordered=next
            }
            function save() {root.request("native:sequence:set:"+JSON.stringify(ordered))}
            Text {text:"按当前步骤排序 · "+ordered.length+" 项";color:root.sub;font.pixelSize:13}
            ListView {
                width:parent.width;height:parent.height-122;clip:true;spacing:3
                model:sequencePage.ordered
                delegate:Rectangle {
                    required property string modelData
                    required property int index
                    readonly property var step:(root.state.steps || []).find(s=>s.id===modelData) || ({})
                    width:ListView.view.width;height:52;radius:13
                    color:index===root.state.current ? "#0066cf" : Qt.alpha(root.ink,.055)
                    Row {
                        anchors.fill:parent;anchors.margins:8;spacing:7
                        Text {text:(index+1)+"";color:index===root.state.current?"white":root.sub;font.pixelSize:13;width:20;anchors.verticalCenter:parent.verticalCenter}
                        Column {
                            width:parent.width-118;anchors.verticalCenter:parent.verticalCenter
                            Text {text:step.title||"步骤";textFormat:Text.PlainText;color:index===root.state.current?"white":root.ink;font.pixelSize:13;font.weight:Font.Medium;elide:Text.ElideRight;width:parent.width}
                            Text {text:(step.point||"")+" · "+(step.range||"");color:index===root.state.current?"#d7ebff":root.sub;font.pixelSize:10;elide:Text.ElideRight;width:parent.width}
                        }
                        Action {label:"↑";ink:index===root.state.current?"white":root.ink;implicitWidth:30;implicitHeight:32;onInvoked:sequencePage.move(index,index-1)}
                        Action {label:"↓";ink:index===root.state.current?"white":root.ink;implicitWidth:30;implicitHeight:32;onInvoked:sequencePage.move(index,index+1)}
                        Action {label:"›";ink:index===root.state.current?"white":root.ink;implicitWidth:30;implicitHeight:32;onInvoked:root.request("native:step:"+step.index)}
                    }
                }
            }
            Row {
                spacing:5
                Action {label:"保存顺序";ink:root.ink;active:true;onInvoked:sequencePage.save()}
                Action {label:"全部步骤";ink:root.ink;onInvoked:sequencePage.ordered=(root.state.steps||[]).map(s=>s.id)}
                Action {label:"AI 规划";ink:root.ink;onInvoked:root.request("native:open:pilot")}
                Action {label:"启动";ink:root.ink;onInvoked:root.request("native:open:sequence")}
            }
        }
    }
    Component {
        id: device
        Column {
            spacing:14
            Text {text:"读数来源";color:root.sub;font.pixelSize:13}
            Row {
                spacing:8
                Action {label:"模拟仪表";ink:root.ink;active:root.state.instrumentMode==="demo";onInvoked:root.request("device:mode:demo")}
                Action {label:"手动输入";ink:root.ink;active:root.state.instrumentMode==="manual";onInvoked:root.request("device:mode:manual")}
                Action {label:"openEXP";ink:root.ink;active:root.state.instrumentMode==="openexp";onInvoked:root.request("device:mode:openexp")}
            }
            Text {text:"当前设备 · "+(root.state.instrumentModel||"未配置");color:root.ink;font.pixelSize:15}
            Rectangle {
                width:parent.width;height:46;radius:13;color:Qt.alpha(root.ink,.055)
                TextInput {
                    id:resource
                    anchors.fill:parent;anchors.margins:12
                    text:root.state.instrumentResource||""
                    color:root.ink;font.pixelSize:14
                    selectByMouse:true
                    verticalAlignment:TextInput.AlignVCenter
                    Accessible.name:"仪器 VISA 地址"
                    clip:true
                }
            }
            Row {
                spacing:8
                Action {label:"应用";ink:root.ink;active:true;onInvoked:root.request("device:apply:"+resource.text)}
                Action {label:"型号、通道与能力";ink:root.ink;onInvoked:root.request("native:open:device")}
                Action {label:"仪器管理中心";ink:root.ink;onInvoked:root.request("native:open:bench")}
            }
            Text {
                width:parent.width;wrapMode:Text.WordWrap;color:root.sub;font.pixelSize:12
                text:"实机读取沿用原来的接线确认、测量范围和 openEXP 安全流程。保存的地址仍由主工作台管理。"
            }
        }
    }
    Component {
        id: circuit
        Column {
            spacing:8
            Text {text:root.state.name+" · "+root.state.format+" · "+(root.state.components || []).length+" 个器件";color:root.sub;font.pixelSize:13}
            ListView {
                width:parent.width;height:parent.height-105;clip:true;spacing:3
                model:root.state.components || []
                delegate:Rectangle {
                    required property var modelData
                    width:ListView.view.width;height:44;radius:12
                    color:Qt.alpha(root.ink,.05)
                    Row {
                        anchors.fill:parent;anchors.margins:11;spacing:10
                        Text {text:modelData.ref;color:root.ink;font.pixelSize:14;font.weight:Font.DemiBold;width:58}
                        Text {text:modelData.value;color:root.ink;font.pixelSize:14;width:parent.width-200;elide:Text.ElideRight}
                        Text {text:modelData.module+" · "+modelData.side;color:root.sub;font.pixelSize:12;width:112;elide:Text.ElideRight}
                    }
                    TapHandler {onTapped:root.request("native:component:"+modelData.ref)}
                }
            }
            Row {
                spacing:8
                Action {label:"图层与机械结构";ink:root.ink;onInvoked:root.request("native:open:explore")}
                Action {label:"资料与拓扑";ink:root.ink;onInvoked:root.request("native:open:explore")}
            }
        }
    }
    Component {
        id: settings
        Column {
            spacing:12
            Text {text:"外观";color:root.sub;font.pixelSize:13}
            Row {
                spacing:8
                Repeater {
                    model:[["浅色","light"],["深色","dark"],["跟随系统","auto"]]
                    Action {
                        required property var modelData
                        label:modelData[0];ink:root.ink;active:root.state.theme===modelData[1]
                        onInvoked:root.request("native:theme:"+modelData[1])
                    }
                }
            }
            Text {text:"运行环境、仪器地址和 AI 密钥仍由原设置流程管理。";color:root.sub;font.pixelSize:13;wrapMode:Text.WordWrap;width:parent.width}
            Action {label:"仪器设置";ink:root.ink;onInvoked:root.request("native:open:device")}
            Action {label:"AI 模型设置";ink:root.ink;onInvoked:root.request("native:open:settings")}
            Action {label:"完整偏好设置";ink:root.ink;onInvoked:root.request("native:open:preferences")}
        }
    }
    Component {
        id: home
        Column {
            spacing:16
            Text {text:root.state.name;color:root.ink;font.pixelSize:28;font.weight:Font.DemiBold}
            Text {text:(root.state.format||"本地工程")+" · "+(root.state.components||[]).length+" 个器件 · "+(root.state.total||0)+" 项测试 · "+(root.state.historyCount||0)+" 条记录";color:root.sub;font.pixelSize:14}
            Row {
                spacing:8
                Action {label:"继续调试";ink:root.ink;active:true;onInvoked:root.page=""}
                Action {label:"引导调试";ink:root.ink;onInvoked:root.page="pilot"}
                Action {label:"自动化测试";ink:root.ink;onInvoked:root.page="bench"}
            }
            Text {text:"当前测点 · "+root.state.point?.ref+" → "+root.state.ground?.ref;color:root.sub;font.pixelSize:14}
        }
    }
    Component {
        id: launch
        Column {
            spacing:15
            Text {
                width:parent.width
                text:root.page==="pilot" ? "逐点测量 · 按结果继续 · 随时复核异常" :
                     root.page==="bench" ? "连接、配置与编排仪器。实机动作沿用原确认和保护流程。" :
                     root.page==="device" ? "当前来源 · "+root.state.device :
                     root.page==="wave" ? "读取缓存波形或导入 CSV。波形分析仍使用原采样规则。" : root.page
                color:root.ink;font.pixelSize:16;wrapMode:Text.WordWrap
            }
            Action {
                label:root.page==="pilot"?"打开 AI 调试向导":
                      root.page==="bench"?"打开仪器管理中心":
                      root.page==="device"?"切换读数来源":
                      root.page==="wave"?"打开波形工作台":"打开完整功能"
                ink:root.ink;active:true
                onInvoked:root.request("native:open:"+({
                    pilot:"pilot",bench:"bench",device:"device",wave:"wave"
                })[root.page])
            }
        }
    }
}
